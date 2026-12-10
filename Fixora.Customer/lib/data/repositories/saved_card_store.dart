import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app_state.dart';

/// A card the customer typed in once. Only what is safe to keep is stored:
/// the name, brand, last four digits and expiry. Never the full number or the CVV.
@immutable
class SavedCard {
  const SavedCard({
    required this.holder,
    required this.brand,
    required this.last4,
    required this.expMonth,
    required this.expYear,
  });

  final String holder;

  /// Visa, Mastercard, Amex or Card.
  final String brand;
  final String last4;
  final int expMonth;
  final int expYear;

  String get label => '$brand •••• $last4';

  String get expiry => '${expMonth.toString().padLeft(2, '0')}/${(expYear % 100).toString().padLeft(2, '0')}';

  /// A card works until the last day of its expiry month.
  bool get expired {
    final now = DateTime.now();
    return DateTime(expYear, expMonth + 1).isBefore(DateTime(now.year, now.month + 1));
  }

  Map<String, dynamic> toJson() => {
        'holder': holder,
        'brand': brand,
        'last4': last4,
        'expMonth': expMonth,
        'expYear': expYear,
      };

  static SavedCard? fromJson(Map<String, dynamic> j) {
    final last4 = j['last4'];
    final brand = j['brand'];
    final month = j['expMonth'];
    final year = j['expYear'];
    if (last4 is! String || !RegExp(r'^\d{4}$').hasMatch(last4)) return null;
    if (brand is! String || month is! int || year is! int) return null;
    return SavedCard(
      holder: (j['holder'] as String?) ?? '',
      brand: brand,
      last4: last4,
      expMonth: month,
      expYear: year,
    );
  }
}

/// The customer's saved card, kept on this device per signed-in account.
class SavedCardStore extends ChangeNotifier {
  SavedCardStore._();
  static final SavedCardStore instance = SavedCardStore._();

  SavedCard? _card;
  String? _loadedFor;

  SavedCard? get card => _card;

  String get _account => AppState.instance.profile.email.trim().toLowerCase();
  String _key(String account) => 'fixora.customer.savedCard.$account';

  /// Reads the saved card of the account that is signed in now.
  Future<SavedCard?> load() async {
    final account = _account;
    if (_loadedFor == account) return _card;
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key(account));
    SavedCard? card;
    if (raw != null) {
      try {
        card = SavedCard.fromJson(jsonDecode(raw) as Map<String, dynamic>);
      } catch (_) {
        card = null;
      }
    }
    _set(card, account);
    return card;
  }

  Future<void> save(SavedCard card) async {
    final account = _account;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key(account), jsonEncode(card.toJson()));
    _set(card, account);
  }

  Future<void> remove() async {
    final account = _account;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_key(account));
    _set(null, account);
  }

  void _set(SavedCard? card, String account) {
    _card = card;
    _loadedFor = account;
    AppState.instance.savedCardLast4 = card?.last4;
    notifyListeners();
  }
}
