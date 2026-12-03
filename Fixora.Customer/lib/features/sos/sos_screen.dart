import 'dart:async';

import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';

import '../../core/core.dart';
import '../../core/backend/api_client.dart';
import '../../data/remote/customer_backend.dart';

enum _SosState { idle, searching, matched }

/// Roadside SOS (USP 2): online + offline (save & retry, Bluetooth relay).
class SosScreen extends StatefulWidget {
  final bool showNav;
  const SosScreen({super.key, this.showNav = true});

  @override
  State<SosScreen> createState() => _SosScreenState();
}

class _SosScreenState extends State<SosScreen> with SingleTickerProviderStateMixin {
  static const _problems = [
    (Icons.car_crash_outlined, 'Breakdown'),
    (Icons.tire_repair_rounded, 'Flat tyre'),
    (Icons.battery_alert_rounded, 'Battery'),
    (Icons.thermostat_rounded, 'Overheating'),
    (Icons.key_off_outlined, 'Locked out'),
    (Icons.warning_amber_rounded, 'Accident'),
  ];

  late final AnimationController _pulse =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1800))..repeat();
  int _problem = 0;
  bool _offline = false;
  _SosState _state = _SosState.idle;
  int _accepted = -1;
  int _escalateSecs = 15 * 60;
  Timer? _timer;
  String? _sosKey;
  String? _receipt;

  /// Where the SOS will point: the device GPS, or a point the customer tapped on the map.
  SosFix? _fix;
  bool _locating = false;
  String? _place;
  /// Changes on every new GPS fix so the map re-centres (taps on the map do not move it).
  int _gpsVersion = 0;

  @override
  void initState() {
    super.initState();
    CustomerBackend.instance.sos.addListener(_onSosUpdate);
    // Ask for the real location as soon as the screen is shown (not inside initState).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _locate();
    });
  }

  Future<void> _locate() async {
    setState(() => _locating = true);
    final fix = await CustomerBackend.instance.locate();
    if (!mounted) return;
    setState(() {
      _locating = false;
      if (fix != null) {
        _fix = fix;
        _place = null;
        _gpsVersion++;
      }
    });
    if (fix != null) {
      _lookupPlace(fix);
    } else {
      showFxSnack(context, 'Could not get your location. Turn on location, or tap the map where you are.',
          icon: Icons.location_off_rounded);
    }
  }

  Future<void> _lookupPlace(SosFix fix) async {
    final name = await CustomerBackend.instance.placeName(fix.lat, fix.lng);
    if (!mounted || !identical(_fix, fix)) return;
    setState(() => _place = name);
  }

  void _setOnMap(LatLng point) {
    final fix = SosFix(point.latitude, point.longitude, manual: true);
    setState(() {
      _fix = fix;
      _place = null;
    });
    _lookupPlace(fix);
  }

  String get _locationTitle {
    final fix = _fix;
    if (fix == null) return _locating ? 'Finding your location…' : 'Location not set';
    return _place ?? (fix.manual ? 'Location set on the map' : 'Your current location');
  }

  String get _locationSubtitle {
    final fix = _fix;
    if (fix == null) return 'Allow location access, or tap the map where you are.';
    final source = fix.manual ? 'Set by you' : 'GPS ±${(fix.accuracyM ?? 0).round()} m';
    return '$source · ${fix.lat.toStringAsFixed(5)}, ${fix.lng.toStringAsFixed(5)}';
  }

  @override
  void dispose() {
    CustomerBackend.instance.sos.removeListener(_onSosUpdate);
    _pulse.dispose();
    _timer?.cancel();
    super.dispose();
  }

  /// Manager acknowledged / dispatched / resolved: follows the server state live.
  void _onSosUpdate() {
    final s = CustomerBackend.instance.sos.value;
    if (!mounted || s == null || _receipt == null || s['id'] != _receipt) return;
    final status = s['status'] as String?;
    if (status == 'Dispatched' || status == 'OnSite') {
      _timer?.cancel();
      setState(() {
        _state = _SosState.matched;
        _accepted = 0;
      });
      showFxSnack(context, status == 'OnSite' ? 'Your mechanic is on site.' : 'A mechanic is on the way.');
    } else if (status == 'Acknowledged') {
      setState(() => _state = _SosState.matched);
      showFxSnack(context, 'The garage has your SOS and is arranging help.');
    } else if (status == 'Resolved' || status == 'Cancelled') {
      _timer?.cancel();
      setState(() {
        _state = _SosState.idle;
        _accepted = -1;
        _receipt = null;
      });
      showFxSnack(context, status == 'Resolved' ? 'SOS resolved. Drive safe!' : 'SOS cancelled.');
    }
  }

  Future<void> _sendLive() async {
    setState(() {
      _state = _SosState.searching;
      _accepted = -1;
      _escalateSecs = 15 * 60;
    });
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return;
      setState(() => _escalateSecs = (_escalateSecs - 1).clamp(0, 15 * 60).toInt());
    });
    _sosKey ??= ApiClient.newIdempotencyKey();
    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        final r = await CustomerBackend.instance.raiseSos(problem: _problems[_problem].$2, idempotencyKey: _sosKey, at: _fix);
        if (!mounted) return;
        final at = DateTime.tryParse((r['receivedAt'] as String?) ?? '')?.toLocal() ?? DateTime.now();
        _sosKey = null;
        setState(() {
          _receipt = r['receiptId'] as String?;
          _state = _SosState.matched;
        });
        showFxSnack(context, 'Delivered ${time12(at)} · receipt ${(_receipt ?? '').substring(0, 8).toUpperCase()}');
        return;
      } on ApiException catch (e) {
        if (!e.isNetwork) {
          if (!mounted) return;
          _cancel();
          showFxSnack(context, e.message, icon: Icons.error_outline_rounded);
          return;
        }
        // Pending: not delivered yet. Retry with the same key so the garage never gets two.
        await Future<void>.delayed(const Duration(seconds: 4));
        if (!mounted || _state == _SosState.idle) return;
      }
    }
    if (!mounted) return;
    _cancel();
    final phone = CustomerBackend.instance.garagePhone;
    showFxSnack(context, 'SOS not delivered. Call the garage${phone.isEmpty ? '' : ' on $phone'}.', icon: Icons.error_outline_rounded);
  }

  void _send() {
    if (_fix == null) {
      showFxSnack(context, 'Set your location first: allow location access or tap the map.',
          icon: Icons.location_off_rounded);
      if (!_locating) _locate();
      return;
    }
    if (CustomerBackend.instance.live && !_offline) {
      _sendLive();
      return;
    }
    setState(() {
      _state = _SosState.searching;
      _accepted = -1;
      _escalateSecs = 15 * 60;
    });
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return;
      setState(() => _escalateSecs = (_escalateSecs - 1).clamp(0, 15 * 60).toInt());
    });
    if (_offline) return; // stays "saved, retrying" until back online
    Future<void>.delayed(const Duration(milliseconds: 2200), () {
      if (!mounted || _state != _SosState.searching) return;
      setState(() => _state = _SosState.matched);
      Future<void>.delayed(const Duration(milliseconds: 2600), () {
        if (!mounted || _state != _SosState.matched) return;
        setState(() => _accepted = 0);
        _timer?.cancel();
      });
    });
  }

  void _cancel() {
    if (_receipt != null && CustomerBackend.instance.live) {
      CustomerBackend.instance.cancelSos().catchError((Object _) {});
      _receipt = null;
    }
    _timer?.cancel();
    setState(() {
      _state = _SosState.idle;
      _accepted = -1;
    });
  }

  String get _countdown {
    final m = (_escalateSecs ~/ 60).toString().padLeft(2, '0');
    final s = (_escalateSecs % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    return FxPage(
      title: 'Roadside SOS',
      subtitle: 'Stuck? We find a garage that can actually fix it.',
      showNav: widget.showNav,
      topRight: GestureDetector(
        onTap: () => setState(() => _offline = !_offline),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: _offline ? AppColors.ink : AppColors.surface,
            borderRadius: BorderRadius.circular(30),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(_offline ? Icons.wifi_off_rounded : Icons.wifi_rounded,
                  size: 16, color: _offline ? Colors.white : AppColors.success),
              const SizedBox(width: 6),
              Text(_offline ? 'Offline (demo)' : 'Online',
                  style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: _offline ? Colors.white : AppColors.navy)),
            ],
          ),
        ),
      ),
      children: [
        // Emergency call reminder
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppColors.dangerSoft,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.danger.o(0.25)),
          ),
          child: Row(
            children: [
              const Icon(Icons.local_hospital_outlined, color: AppColors.danger),
              const SizedBox(width: 10),
              Expanded(
                child: Text.rich(
                  const TextSpan(children: [
                    TextSpan(text: 'Anyone hurt? Call '),
                    TextSpan(text: '1990', style: TextStyle(fontWeight: FontWeight.w800)),
                    TextSpan(text: ' (Suwa Seriya) or '),
                    TextSpan(text: '119', style: TextStyle(fontWeight: FontWeight.w800)),
                    TextSpan(text: ' (Police) first.'),
                  ]),
                  style: AppText.body.copyWith(fontSize: 12.5),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 350),
          child: _state == _SosState.idle ? _idle() : _active(),
        ),
      ],
    );
  }

  Widget _idle() {
    return Column(
      key: const ValueKey('idle'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('What happened?', style: AppText.h3),
        const SizedBox(height: 10),
        GridView.count(
          crossAxisCount: 3,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 1.35,
          children: [
            for (var i = 0; i < _problems.length; i++)
              GestureDetector(
                onTap: () => setState(() => _problem = i),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  decoration: BoxDecoration(
                    color: i == _problem ? AppColors.dangerSoft : AppColors.surface,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                        color: i == _problem ? AppColors.danger : AppColors.border,
                        width: i == _problem ? 1.5 : 1),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(_problems[i].$1,
                          color: i == _problem ? AppColors.danger : AppColors.navy, size: 26),
                      const SizedBox(height: 4),
                      Text(_problems[i].$2,
                          style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: i == _problem ? AppColors.dangerText : AppColors.navy)),
                    ],
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 14),
        FxCard(
          padding: const EdgeInsets.all(12),
          shadow: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const IconTile(icon: Icons.my_location_rounded, size: 44),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_locationTitle, style: AppText.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
                        Text(_locationSubtitle, style: AppText.small),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Find my location again',
                    onPressed: _locating ? null : _locate,
                    icon: _locating
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : Icon(Icons.gps_fixed_rounded, color: AppColors.link),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              FxOsmMap(
                key: ValueKey('sos-map-$_gpsVersion'),
                center: _fix == null ? LatLng(9.6615, 80.0255) : LatLng(_fix!.lat, _fix!.lng),
                zoom: _fix == null ? 12 : 16,
                height: 190,
                pins: [
                  if (_fix != null)
                    FxMapPin(LatLng(_fix!.lat, _fix!.lng), pulse: true, label: 'Your SOS location'),
                ],
                onTap: _setOnMap,
              ),
              const SizedBox(height: 6),
              Text('Pin not where you are? Tap the map at your exact spot.', style: AppText.small),
            ],
          ),
        ),
        const SizedBox(height: 22),
        Center(
          child: GestureDetector(
            onTap: _send,
            child: SizedBox(
              width: 220,
              height: 220,
              child: AnimatedBuilder(
                animation: _pulse,
                builder: (_, child) {
                  return Stack(
                    alignment: Alignment.center,
                    children: [
                      for (var k = 0; k < 3; k++)
                        Builder(builder: (_) {
                          final t = (_pulse.value + k / 3) % 1;
                          return Transform.scale(
                            scale: 0.6 + t * 0.45,
                            child: Container(
                              width: 220,
                              height: 220,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: AppColors.danger.o(0.18 * (1 - t)),
                              ),
                            ),
                          );
                        }),
                      child!,
                    ],
                  );
                },
                child: Container(
                  width: 140,
                  height: 140,
                  decoration: BoxDecoration(
                    gradient: AppColors.sosGradient,
                    shape: BoxShape.circle,
                    border: Border.all(color: AppColors.surface, width: 6),
                    boxShadow: [
                      BoxShadow(color: AppColors.danger.o(0.45), blurRadius: 30, offset: const Offset(0, 12)),
                    ],
                  ),
                  child: const Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text('SOS', style: TextStyle(color: Colors.white, fontSize: 36, fontWeight: FontWeight.w900, letterSpacing: 2)),
                      Text('Tap to send', style: TextStyle(color: Colors.white70, fontSize: 11.5, fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          _offline
              ? 'No internet? Your SOS is saved on the phone and sent the moment you get signal.'
              : 'Your location, vehicle and problem are sent to nearby garages that have the right tools.',
          textAlign: TextAlign.center,
          style: AppText.muted.copyWith(fontSize: 12.5),
        ),
      ],
    );
  }

  Widget _active() {
    final searching = _state == _SosState.searching;
    return Column(
      key: const ValueKey('active'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FxCard(
          gradient: _accepted >= 0 ? AppColors.successGradient : AppColors.sosGradient,
          borderColor: Colors.transparent,
          child: Row(
            children: [
              SizedBox(
                width: 46,
                height: 46,
                child: _accepted >= 0
                    ? const Icon(Icons.check_circle_rounded, color: Colors.white, size: 42)
                    : const CircularProgressIndicator(color: Colors.white, strokeWidth: 3),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _accepted >= 0
                          ? 'Help is on the way!'
                          : _offline
                              ? 'SOS saved · retrying...'
                              : searching
                                  ? 'Finding capable garages...'
                                  : 'Waiting for a garage to accept',
                      style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _accepted >= 0
                          ? '${MockData.garages[0].name} accepted · arriving in ${MockData.garages[0].etaMin} min'
                          : '${_problems[_problem].$2} · ${_place ?? (_fix == null ? 'Location not set' : '${_fix!.lat.toStringAsFixed(4)}, ${_fix!.lng.toStringAsFixed(4)}')}',
                      style: TextStyle(color: Colors.white.o(0.88), fontSize: 12.5),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (_offline)
          FxCard(
            padding: const EdgeInsets.all(14),
            shadow: false,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.bluetooth_searching_rounded, color: AppColors.link),
                    const SizedBox(width: 8),
                    Expanded(child: Text('Bluetooth relay (best-effort)', style: AppText.h3)),
                    SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.primary.o(0.8)),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text('Looking for nearby phones with Fixora that have internet to pass your SOS on. '
                    'We also retry by SMS every 30 seconds.',
                    style: AppText.muted.copyWith(fontSize: 12.5)),
                const SizedBox(height: 10),
                OutlineButton2(
                  label: 'I am back online - send now',
                  icon: Icons.wifi_rounded,
                  height: 46,
                  fontSize: 14,
                  onPressed: () {
                    setState(() => _offline = false);
                    _send();
                  },
                ),
              ],
            ),
          )
        else ...[
          Row(
            children: [
              Expanded(child: Text('Matched garages', style: AppText.h3)),
              if (_accepted < 0)
                StatusPill('Auto-reassign in $_countdown', color: AppColors.warning, icon: Icons.timer_outlined),
            ],
          ),
          const SizedBox(height: 10),
          if (searching)
            for (var i = 0; i < 2; i++)
              Container(
                height: 76,
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: const Center(child: LinearProgressIndicator(minHeight: 2)),
              )
          else
            for (var i = 0; i < MockData.garages.length && i < 3; i++)
              FadeSlide(index: i, child: _garageCard(i)),
        ],
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppColors.warningSoft,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            children: [
              const Icon(Icons.alarm_rounded, color: AppColors.warning),
              const SizedBox(width: 10),
              Expanded(
                child: Text('We will remind you in 5 hours to call emergency services if you are still stuck.',
                    style: AppText.small.copyWith(color: AppColors.text, fontSize: 11.5)),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        OutlineButton2(
          label: _accepted >= 0 ? 'Done' : 'Cancel SOS',
          icon: _accepted >= 0 ? Icons.check_rounded : Icons.close_rounded,
          color: _accepted >= 0 ? AppColors.primary : AppColors.danger,
          onPressed: _cancel,
        ),
      ],
    );
  }

  Widget _garageCard(int i) {
    final g = MockData.garages[i];
    final accepted = _accepted == i;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: FxCard(
        padding: const EdgeInsets.all(12),
        shadow: false,
        borderColor: accepted ? AppColors.success : null,
        color: accepted ? AppColors.successSoft : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                IconTile(
                  icon: g.towing ? Icons.local_shipping_outlined : Icons.home_repair_service_outlined,
                  color: accepted ? AppColors.success : AppColors.primary,
                  size: 44,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(g.name, style: AppText.h3.copyWith(fontSize: 14)),
                      const SizedBox(height: 2),
                      Text('${g.distanceKm} km · ~${g.etaMin} min · ★ ${g.rating}',
                          style: AppText.small.copyWith(fontSize: 11.5)),
                    ],
                  ),
                ),
                if (accepted)
                  const StatusPill('Accepted', color: AppColors.success, icon: Icons.check_rounded)
                else if (i == 0 && _accepted < 0)
                  const StatusPill('Requested', color: AppColors.warning),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final c in g.capabilities)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: AppColors.primarySofter,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(c, style: AppText.small.copyWith(color: AppColors.primaryDark, fontWeight: FontWeight.w600)),
                  ),
              ],
            ),
            if (accepted) ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: PrimaryButton(
                      label: 'Call Garage',
                      icon: Icons.call_rounded,
                      height: 44,
                      fontSize: 14,
                      gradient: AppColors.successGradient,
                      onPressed: () => showFxSnack(context, 'Calling ${g.name}...', icon: Icons.call_rounded),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlineButton2(
                      label: 'Share Live',
                      icon: Icons.share_location_rounded,
                      height: 44,
                      fontSize: 14,
                      color: AppColors.success,
                      onPressed: () => showFxSnack(context, 'Live location shared with the garage'),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
