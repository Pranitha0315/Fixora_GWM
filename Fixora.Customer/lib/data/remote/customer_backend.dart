import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;

import '../../core/backend/api_client.dart';
import '../../core/backend/fixora_config.dart';
import '../../core/backend/fixora_hub.dart';
import '../../core/backend/google_auth.dart';
import '../mock/mock_data.dart';
import '../models/models.dart';
import '../repositories/app_state.dart';
import '../repositories/job_store.dart';
import '../repositories/loyalty_store.dart';
import '../repositories/saved_card_store.dart';

/// Connects the customer app to Fixora.Customer.Api (/api/v1/customer/*) and the realtime hub.
///
/// The screens keep listening to [AppState] and [JobStore]; this class fills those stores from
/// the backend and keeps them current over SignalR. Every hand-off with the garage goes through
/// the service manager: an approval decision goes to the manager (who releases the work to the
/// mechanic), and a change request goes to the manager (who forwards it to the mechanic).
///
/// When the backend cannot be reached at login the app falls back to its bundled demo data.
class CustomerBackend extends ChangeNotifier {
  CustomerBackend._();
  static final CustomerBackend instance = CustomerBackend._();

  final ApiClient api = ApiClient('fixora.customer.session');
  late final FixoraHub hub = FixoraHub(api.freshToken);

  /// true once signed in against the real backend; false in demo mode.
  bool live = false;
  String garagePhone = '';
  String garageName = MockData.garageName;
  final List<Map<String, dynamic>> services = [];

  /// The proposal the customer is asked to decide on (ProposalDto), if any.
  Map<String, dynamic>? pendingProposal;

  /// Latest SOS from the server (SosDto); the SOS screen listens to this.
  final ValueNotifier<Map<String, dynamic>?> sos = ValueNotifier(null);

  bool get enabled => !FixoraConfig.demoOnly;

  // ------------------------------------------------------------------ session

  /// Called once at start-up: a saved session goes straight to live mode.
  Future<bool> restore() async {
    if (!enabled) return false;
    await api.restore();
    if (!api.signedIn) return false;
    try {
      await _afterLogin();
      return true;
    } on ApiException catch (e) {
      if (e.status == 401) await api.clear();
      live = false;
      return false;
    }
  }

  /// null on success; otherwise the server's message. Throws [ApiException] when the server is unreachable.
  Future<String?> login(String email, String password) async {
    try {
      final tokens = await api.post('/customer/auth/login', body: {'email': email, 'password': password});
      await api.saveSession(tokens as Map<String, dynamic>);
    } on ApiException catch (e) {
      if (e.isNetwork) rethrow;
      return e.message;
    }
    await _afterLogin();
    return null;
  }

  /// Google Sign-In: the backend checks the Google token, then logs in (or creates the account).
  /// Send [idToken] (phone) or [accessToken] (web popup).
  /// null on success; otherwise the server's message. Throws [ApiException] when the server is unreachable.
  Future<String?> googleLogin({String? idToken, String? accessToken}) async {
    try {
      final tokens = await api.post('/customer/auth/google', body: {
        if (idToken != null) 'idToken': idToken,
        if (accessToken != null) 'accessToken': accessToken,
      });
      await api.saveSession(tokens as Map<String, dynamic>);
    } on ApiException catch (e) {
      if (e.isNetwork) rethrow;
      return e.message;
    }
    await _afterLogin();
    return null;
  }

  /// Starts registration: the server emails a one-time code. Returns the demo code when the server exposes it.
  Future<String?> register({required String name, required String email, required String phone, required String password}) async {
    final r = await api.post('/customer/auth/register', body: {'name': name, 'email': email, 'phone': phone, 'password': password});
    return (r as Map<String, dynamic>)['devCode'] as String?;
  }

  /// Sends a new sign-up code. Returns the demo code only when the server has no email set up.
  Future<String?> resendOtp(String email) async {
    final r = await api.post('/customer/auth/resend-otp', body: {'email': email});
    return (r as Map<String, dynamic>)['devCode'] as String?;
  }

  /// Forgot password: the server emails a 6-digit code (same answer for unknown emails).
  /// Returns the demo code only when the server has no email set up.
  Future<String?> forgotPassword(String email) async {
    final r = await api.post('/customer/auth/forgot-password', body: {'email': email});
    return (r as Map<String, dynamic>)['devCode'] as String?;
  }

  /// Code from the email + new password. Throws [ApiException] with the server's reason.
  Future<void> resetPassword(String email, String code, String newPassword) async {
    await api.post('/customer/auth/reset-password', body: {'email': email, 'code': code, 'newPassword': newPassword});
  }

  Future<void> verifyOtp(String email, String code) async {
    final tokens = await api.post('/customer/auth/verify-otp', body: {'email': email, 'code': code});
    await api.saveSession(tokens as Map<String, dynamic>);
    await _afterLogin();
  }

  /// Mobile login: ask the garage to SMS a 6-digit code (Notify.lk).
  /// Returns the demo code when SMS is not configured on the server.
  Future<String?> sendPhoneLoginOtp(String phone) async {
    final r = await api.post('/customer/auth/phone/send-otp', body: {'phone': phone});
    return (r as Map<String, dynamic>)['devCode'] as String?;
  }

  /// Checks the SMS code and signs in. null on success; otherwise the server's message.
  /// Throws [ApiException] when the server is unreachable.
  Future<String?> verifyPhoneLoginOtp(String phone, String code) async {
    try {
      final tokens = await api.post('/customer/auth/phone/verify-otp', body: {'phone': phone, 'code': code});
      await api.saveSession(tokens as Map<String, dynamic>);
    } on ApiException catch (e) {
      if (e.isNetwork) rethrow;
      return e.message;
    }
    await _afterLogin();
    return null;
  }

  Future<void> logout() async {
    await hub.stop();
    hub.clearHandlers();
    await api.logout();
    await GoogleAuth.instance.signOut();
    live = false;
    pendingProposal = null;
    LoyaltyStore.instance.resetDemo();
    notifyListeners();
  }

  Future<void> _afterLogin() async {
    live = true;
    final profile = await api.get('/customer/profile') as Map<String, dynamic>;
    AppState.instance.updateProfile(
      name: profile['name'] as String?,
      email: profile['email'] as String?,
      phone: profile['phone'] as String?,
    );
    await Future.wait([_loadGarage(), _loadVehicles(), refreshJob(), refreshNotifications(), refreshLoyalty(), refreshBookings()]);
    // This account's saved card (kept on this device: brand, last 4 digits, expiry).
    unawaited(SavedCardStore.instance.load());
    _wireRealtime();
    await hub.start();
    notifyListeners();
  }

  Future<void> _loadGarage() async {
    final g = await api.get('/customer/garage') as Map<String, dynamic>;
    garagePhone = (g['phone'] as String?) ?? '';
    garageName = (g['name'] as String?) ?? garageName;
    LoyaltyStore.instance.applyGarage(g);
    final list = await api.get('/customer/garage/services') as List<dynamic>;
    services
      ..clear()
      ..addAll(list.cast<Map<String, dynamic>>());
  }

  // ------------------------------------------------------------------ loyalty

  /// Points balance and ledger (LoyaltyDto). Also re-reads the garage's discount rules,
  /// since the owner can change them in Workshop settings at any time.
  Future<void> refreshLoyalty() async {
    if (!live) return;
    final results = await Future.wait([api.get('/customer/loyalty'), api.get('/customer/garage')]);
    LoyaltyStore.instance
      ..applyGarage(results[1] as Map<String, dynamic>)
      ..applyRemote(results[0] as Map<String, dynamic>);
  }

  // ------------------------------------------------------------------ vehicles

  Future<void> _loadVehicles() async {
    final list = (await api.get('/customer/vehicles') as List<dynamic>).cast<Map<String, dynamic>>();
    final app = AppState.instance;
    // The server's list is the truth, also when it is empty (a new customer): never keep demo cars,
    // because a booking for a demo car id cannot reach the garage.
    app.vehicles
      ..clear()
      ..addAll(list.map(_vehicle));
    if (app.vehicles.isNotEmpty) app.selectVehicle(app.vehicles.first.id);
  }

  /// Saves a vehicle on the server (POST, or PUT when [id] is a server id) and returns it as the app model.
  Future<Vehicle> saveVehicle({
    String? id,
    required String plate,
    required String make,
    required String model,
    required int year,
    required VehicleType type,
    required int mileageKm,
    String? color,
    String? fuel,
  }) async {
    final body = {
      'registrationNo': plate,
      'make': make,
      'model': model,
      'year': year,
      'type': switch (type) {
        VehicleType.twoWheeler => 'Bike',
        VehicleType.threeWheeler => 'ThreeWheeler',
        VehicleType.fourWheeler => 'Car',
      },
      'mileageKm': mileageKm,
      'color': color,
      'fuel': fuel,
    };
    final r = id != null && id.length == 36
        ? await api.put('/customer/vehicles/$id', body: body)
        : await api.post('/customer/vehicles', body: body);
    return _vehicle(r as Map<String, dynamic>);
  }

  static Vehicle _vehicle(Map<String, dynamic> v) {
    final type = switch (v['type']) {
      'Bike' => VehicleType.twoWheeler,
      'ThreeWheeler' => VehicleType.threeWheeler,
      _ => VehicleType.fourWheeler,
    };
    final make = (v['make'] as String?) ?? '';
    final image = switch (make.toLowerCase()) {
      'toyota' => Img.corollaThumb,
      'honda' => type == VehicleType.twoWheeler ? Img.bikeDio : Img.vezel,
      'nissan' => Img.xtrail,
      'yamaha' => Img.bikeFz,
      _ => type == VehicleType.fourWheeler ? Img.carThumb : null,
    };
    return Vehicle(
      id: v['id'] as String,
      make: make,
      model: (v['model'] as String?) ?? '',
      year: (v['year'] as num?)?.toInt() ?? DateTime.now().year,
      plate: (v['registrationNo'] as String?) ?? '',
      image: image,
      mileageKm: (v['mileageKm'] as num?)?.toInt() ?? 0,
      fuel: (v['fuel'] as String?) ?? 'Petrol',
      transmission: 'Manual',
      color: (v['color'] as String?) ?? 'White',
      bodyType: type == VehicleType.fourWheeler ? (v['type'] == 'VanSuv' ? 'SUV' : 'Hatchback') : type.label,
      type: type,
      nextServiceNote: v['driveSenseOptIn'] == true ? 'DriveSense is watching wear on rough roads' : 'Turn on DriveSense for early-wear alerts',
      healthScore: 0.8,
    );
  }

  // ------------------------------------------------------------------ job + approvals

  /// Re-reads the active job, its FixProof report and any proposal waiting for the customer.
  Future<void> refreshJob() async {
    // All jobs, not only active ones: a Completed job is the one whose invoice the customer still has to pay
    // (Closed = paid). The garage-done job comes first, then the newest job still in the workshop.
    final all = (await api.get('/customer/jobs', query: {'activeOnly': 'false'}) as List<dynamic>).cast<Map<String, dynamic>>();
    final jobs = [
      ...all.where((j) => j['status'] == 'Completed'),
      ...all.where((j) => j['status'] != 'Completed' && j['status'] != 'Closed'),
    ];
    final pending = (await api.get('/customer/approvals/pending') as List<dynamic>).cast<Map<String, dynamic>>();
    if (jobs.isEmpty) {
      pendingProposal = null;
      JobStore.instance.clearRemote();
      return;
    }
    final summary = jobs.first;
    final detail = await api.get('/customer/jobs/${summary['id']}') as Map<String, dynamic>;
    pendingProposal = pending.where((p) => p['jobCardId'] == summary['id']).firstOrNull;
    JobStore.instance.applyRemote(detail, pendingProposal);
    notifyListeners();
  }

  /// Per-item decision (BR-FP-07). Goes to the service manager, who releases approved work to the mechanic.
  /// The same idempotency key is reused on a retry, so a double tap never records two decisions.
  Future<void> decide(Map<String, bool> approveByItemId, {String? note}) async {
    final p = pendingProposal;
    if (p == null) throw ApiException(409, 'nothing_pending', 'There is nothing waiting for your approval.');
    final items = (p['items'] as List<dynamic>).cast<Map<String, dynamic>>();
    final decisions = [
      for (final it in items)
        if (it['status'] == 'AwaitingCustomer')
          {'itemId': it['id'], 'approve': approveByItemId[it['id']] ?? true, 'version': it['version']},
    ];
    final key = ApiClient.newIdempotencyKey();
    try {
      await api.post('/customer/approvals/${p['id']}/decisions',
          body: {'decisions': decisions, 'note': (note == null || note.isEmpty) ? null : note},
          headers: {'Idempotency-Key': key});
    } on ApiException catch (e) {
      if (!e.isNetwork) {
        await refreshJob();
        rethrow;
      }
      // One retry with the SAME key: if the first call landed, the server returns the same answer.
      await Future<void>.delayed(const Duration(seconds: 2));
      await api.post('/customer/approvals/${p['id']}/decisions',
          body: {'decisions': decisions, 'note': note}, headers: {'Idempotency-Key': key});
    }
    await refreshJob();
  }

  /// Pays the issued invoice with the saved card. Test mode: only the brand and last four
  /// digits go to the server; no card is charged. The garage sees it as paid straight away.
  Future<void> payInvoiceByCard(SavedCard card) async {
    final id = JobStore.instance.invoiceId;
    if (id == null) throw ApiException(404, 'no_invoice', 'The garage has not issued your invoice yet.');
    try {
      final r = await api.post('/customer/invoices/$id/pay-card', body: {'brand': card.brand, 'last4': card.last4});
      JobStore.instance.applyPaidInvoice(Map<String, dynamic>.from(r as Map));
    } on ApiException catch (e) {
      if (e.isConflict) await _refreshJobQuietly();
      rethrow;
    }
    await _refreshJobQuietly();
  }

  Future<void> _refreshJobQuietly() async {
    try {
      await refreshJob();
    } catch (_) {
      // The payment itself is done; the next refresh catches up.
    }
  }

  /// Customer → manager. The mechanic only sees it if the manager forwards it.
  Future<ChangeRequest> requestChanges(List<String> changes, String details) async {
    final jobId = JobStore.instance.remoteJobId;
    if (jobId == null) throw ApiException(404, 'no_job', 'You have no active job at the garage.');
    final r = await api.post('/customer/jobs/$jobId/change-requests', body: {'changes': changes, 'details': details}) as Map<String, dynamic>;
    await refreshJob();
    return JobStore.changeRequestFrom(r);
  }

  // ------------------------------------------------------------------ notifications

  Future<void> refreshNotifications() async {
    final list = (await api.get('/notifications', query: {'take': '60'}) as List<dynamic>).cast<Map<String, dynamic>>();
    JobStore.instance.replaceNotifications(list.map(notificationFrom).toList());
  }

  void markRead(String id) {
    if (live && id.length == 36) unawaited(api.post('/notifications/$id/read').catchError((Object _) => null));
  }

  void markAllRead() {
    if (live) unawaited(api.post('/notifications/read-all').catchError((Object _) => null));
  }

  static AppNotification notificationFrom(Map<String, dynamic> n) {
    final type = (n['type'] as String?) ?? '';
    final kind = switch (type.split('.').first) {
      'approval' || 'proposal' || 'change' => type == 'approval.confirmed' ? NotificationKind.progress : NotificationKind.estimate,
      'booking' => NotificationKind.booking,
      'job' => type == 'job.completed' ? NotificationKind.completed : NotificationKind.progress,
      'queue' => NotificationKind.queue,
      'sos' => NotificationKind.sos,
      'invoice' => NotificationKind.payment,
      'drivesense' => NotificationKind.serviceDue,
      _ => NotificationKind.reminder,
    };
    return AppNotification(
      id: n['id'] as String,
      title: (n['title'] as String?) ?? '',
      body: (n['body'] as String?) ?? '',
      time: DateTime.tryParse((n['createdAt'] as String?) ?? '')?.toLocal() ?? DateTime.now(),
      kind: kind,
      unread: n['read'] != true,
    );
  }

  // ------------------------------------------------------------------ realtime

  void _wireRealtime() {
    hub.clearHandlers();
    hub.on('notification', (payload) {
      if (payload is! Map) return;
      final n = Map<String, dynamic>.from(payload);
      JobStore.instance.push(notificationFrom(n));
      final type = (n['type'] as String?) ?? '';
      if (type.startsWith('approval') || type.startsWith('change') || type.startsWith('job') || type.startsWith('queue') || type.startsWith('invoice')) {
        unawaited(refreshJob().catchError((Object _) {}));
      }
      if (type.startsWith('sos') && n['entityId'] is String) {
        unawaited(refreshSos(n['entityId'] as String).catchError((Object _) {}));
      }
      if (type.startsWith('booking')) unawaited(refreshBookings().catchError((Object _) {}));
      // Paying an invoice earns points, billing uses them, a good DriveSense week adds them.
      if (type.startsWith('invoice') || type.startsWith('drivesense') || type.startsWith('loyalty')) {
        unawaited(refreshLoyalty().catchError((Object _) {}));
      }
    });
    // A realtime event never proves completion: re-read the authoritative state.
    hub.on('approval.updated', (_) => unawaited(refreshJob().catchError((Object _) {})));
    hub.on('sos.updated', (payload) {
      if (payload is Map) sos.value = Map<String, dynamic>.from(payload);
    });
    hub.onConnected(() {
      unawaited(refreshJob().catchError((Object _) {}));
      unawaited(refreshNotifications().catchError((Object _) {}));
      unawaited(refreshLoyalty().catchError((Object _) {}));
    });
  }

  // ------------------------------------------------------------------ bookings (USP 5)

  /// Requests a booking against real bay capacity. 409 means the slot was just taken.
  /// [useLoyaltyPoints]: the customer wants their safe-driving points taken off this job's invoice.
  Future<Map<String, dynamic>> book({required String vehicleId, required String serviceName, required DateTime slotStart, String? notes, bool useLoyaltyPoints = false}) async {
    final svc = services.where((s) => _sameService(s['name'] as String, serviceName)).firstOrNull ?? services.firstOrNull;
    if (svc == null) throw ApiException(404, 'no_services', 'The garage has no services to book yet.');
    final r = await api.post('/customer/appointments',
        body: {
          'vehicleId': vehicleId,
          'serviceId': svc['id'],
          'slotStart': slotStart.toUtc().toIso8601String(),
          'notes': notes,
          'promoCode': null,
          'suggestionId': null,
          'useLoyaltyPoints': useLoyaltyPoints,
        },
        headers: {'Idempotency-Key': ApiClient.newIdempotencyKey()});
    return r as Map<String, dynamic>;
  }

  /// Cancels on the server (the garage sees it at once), then re-reads the list.
  Future<void> cancelBooking(String id) async {
    await api.post('/customer/appointments/$id/cancel');
    await refreshBookings();
  }

  /// Moves the booking to [start] on the server; 409 means that slot was just taken.
  Future<void> rescheduleBooking(String id, DateTime start) async {
    await api.post('/customer/appointments/$id/reschedule', body: {'slotStart': start.toUtc().toIso8601String()});
    await refreshBookings();
  }

  /// Start times the garage can really take for [serviceId] on [day] (at least one free bay, still ahead).
  Future<List<DateTime>> freeSlots(String serviceId, DateTime day) async {
    final d = '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';
    final list = (await api.get('/customer/appointments/slots', query: {'date': d, 'serviceId': serviceId}) as List<dynamic>)
        .cast<Map<String, dynamic>>();
    final now = DateTime.now();
    return [
      for (final s in list)
        if (((s['freeBays'] as num?) ?? 0) > 0)
          if (DateTime.tryParse((s['start'] as String?) ?? '')?.toLocal() case final start? when start.isAfter(now)) start,
    ];
  }

  Future<void> refreshBookings() async {
    final list = (await api.get('/customer/appointments') as List<dynamic>).cast<Map<String, dynamic>>();
    AppState.instance.applyRemoteBookings(list);
  }

  static bool _sameService(String a, String b) {
    String n(String s) => s.toLowerCase().replaceAll(RegExp(r'[^a-z]'), '');
    final x = n(a), y = n(b);
    return x == y || x.contains(y) || y.contains(x) || (x.contains('brake') && y.contains('brake')) || (x.contains('oil') && y.contains('oil'));
  }

  // ------------------------------------------------------------------ SOS (USP 4)

  static const Map<String, String> sosCategories = {
    'Breakdown': 'WontStart',
    'Flat tyre': 'FlatTyre',
    'Battery': 'WontStart',
    'Overheating': 'Overheating',
    'Locked out': 'Other',
    'Accident': 'Accident',
  };

  /// Sends the SOS and returns the server receipt (SosReceipt). "Delivered" may only be shown after this returns.
  /// Retries with the same idempotency key, so a retry never creates a second request.
  /// [at] is the location the customer confirmed on the SOS screen (GPS, or a point they tapped on the map).
  /// There is no silent fallback: without a real location the SOS is not sent.
  Future<Map<String, dynamic>> raiseSos({required String problem, String? note, String? idempotencyKey, SosFix? at}) async {
    final fix = at ?? await locate();
    if (fix == null) {
      throw ApiException(400, 'location_required', 'Set your location first: allow location access or tap the map.');
    }
    final key = idempotencyKey ?? ApiClient.newIdempotencyKey();
    final vehicleId = AppState.instance.selectedVehicle.id;
    final accuracy = fix.accuracyM;
    final r = await api.post('/customer/sos/requests',
        body: {
          'lat': fix.lat,
          'lng': fix.lng,
          'category': sosCategories[problem] ?? 'Other',
          'vehicleId': vehicleId.length == 36 ? vehicleId : null,
          'note': [
            problem,
            if (fix.manual) 'Location set on the map by the customer'
            else if (accuracy != null && accuracy > 100) 'GPS accuracy about ${accuracy.round()} m',
            if (note != null && note.isNotEmpty) note,
          ].join(' · '),
          'locationConsent': true,
        },
        headers: {'Idempotency-Key': key}) as Map<String, dynamic>;
    await refreshSos(r['receiptId'] as String);
    return r;
  }

  Future<void> refreshSos(String id) async {
    sos.value = await api.get('/customer/sos/requests/$id') as Map<String, dynamic>;
  }

  Future<void> cancelSos() async {
    final id = sos.value?['id'] as String?;
    if (id == null) return;
    sos.value = await api.post('/customer/sos/requests/$id/cancel') as Map<String, dynamic>;
  }

  /// The device's real location (GPS / browser location), or null when location is off,
  /// refused or times out. Never invents a place: the SOS screen then asks the customer to tap the map.
  Future<SosFix?> locate() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return null;
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) return null;
      final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.best, timeLimit: Duration(seconds: 15)),
      );
      return SosFix(p.latitude, p.longitude, accuracyM: p.accuracy);
    } catch (_) {
      try {
        final last = kIsWeb ? null : await Geolocator.getLastKnownPosition();
        return last == null ? null : SosFix(last.latitude, last.longitude, accuracyM: last.accuracy);
      } catch (_) {
        return null;
      }
    }
  }

  /// Short place name for a point (street, area, town) from OpenStreetMap Nominatim, or null.
  /// Display only; the SOS always sends the exact coordinates.
  Future<String?> placeName(double lat, double lng) async {
    try {
      final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
        'format': 'jsonv2',
        'lat': lat.toStringAsFixed(6),
        'lon': lng.toStringAsFixed(6),
        'zoom': '17',
        'accept-language': 'en',
      });
      final res = await http.get(uri, headers: kIsWeb ? const {} : const {'User-Agent': 'lk.fixora.customer'}).timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) return null;
      final body = jsonDecode(res.body);
      final a = body is Map ? body['address'] : null;
      if (a is! Map) return null;
      final parts = <String>[
        for (final k in ['road', 'suburb', 'village', 'town', 'city'])
          if (a[k] is String && (a[k] as String).isNotEmpty) a[k] as String,
      ];
      return parts.isEmpty ? null : parts.take(2).join(', ');
    } catch (_) {
      return null;
    }
  }
}

/// A location for a Roadside SOS: where the customer is, how precise the GPS was,
/// and whether the customer placed it by hand on the map.
class SosFix {
  const SosFix(this.lat, this.lng, {this.accuracyM, this.manual = false});

  final double lat;
  final double lng;

  /// GPS accuracy radius in metres (null when set on the map).
  final double? accuracyM;
  final bool manual;
}
