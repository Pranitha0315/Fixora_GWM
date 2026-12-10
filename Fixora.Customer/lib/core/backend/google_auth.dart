import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

/// Web OAuth client ID from Google Cloud (project fixora-gwms). Public, not a secret:
/// the backend checks every Google ID token against this same ID.
const String kGoogleWebClientId = '79928583411-ef68kr8d3094e3hb0v7vvuon5lnd5n8o.apps.googleusercontent.com';

/// Real Google Sign-In; the backend (POST /customer/auth/google) checks every token with Google.
///
/// Web: our own "Continue with Google" button opens Google's popup and gets an access token
/// ([webAccessToken]). Phone: Google's account sheet returns an ID token on [idTokens].
class GoogleAuth {
  GoogleAuth._();
  static final GoogleAuth instance = GoogleAuth._();

  static const _scopes = ['openid', 'email', 'profile'];

  Future<void>? _ready;
  String? _lastAccessToken;
  final _idTokens = StreamController<String>.broadcast();
  final _errors = StreamController<Object>.broadcast();

  /// Fires with a fresh Google ID token each time someone signs in.
  Stream<String> get idTokens => _idTokens.stream;

  /// Fires when Google sign-in fails or is cancelled.
  Stream<Object> get errors => _errors.stream;

  /// Starts the Google SDK once (calling initialize twice is an error).
  Future<void> ensureReady() => _ready ??= _start();

  Future<void> _start() async {
    final google = GoogleSignIn.instance;
    await google.initialize(
      clientId: kIsWeb ? kGoogleWebClientId : null,
      // On Android the ID token is minted for the web client, so the backend accepts it.
      serverClientId: kIsWeb ? null : kGoogleWebClientId,
    );
    google.authenticationEvents.listen((event) {
      if (event is GoogleSignInAuthenticationEventSignIn) {
        final token = event.user.authentication.idToken;
        if (token == null || token.isEmpty) {
          _errors.add(StateError('Google did not return an ID token.'));
        } else {
          _idTokens.add(token);
        }
      }
    }, onError: (Object e) => _errors.add(e));
  }

  /// Phone builds only: opens Google's account chooser. The web uses Google's button instead.
  Future<void> signInNative() async {
    await ensureReady();
    if (!GoogleSignIn.instance.supportsAuthenticate()) return;
    await GoogleSignIn.instance.authenticate();
  }

  /// Web only: opens Google's account popup and returns an access token for the backend.
  /// Call it straight from a tap, otherwise the browser blocks the popup.
  Future<String> webAccessToken() async {
    await ensureReady();
    final auth = await GoogleSignIn.instance.authorizationClient.authorizeScopes(_scopes);
    _lastAccessToken = auth.accessToken;
    return auth.accessToken;
  }

  /// Forget the Google choice so the next sign-in can pick another account.
  Future<void> signOut() async {
    if (_ready == null) return;
    try {
      await _ready;
      final token = _lastAccessToken;
      _lastAccessToken = null;
      if (token != null) await GoogleSignIn.instance.authorizationClient.clearAuthorizationToken(accessToken: token);
      await GoogleSignIn.instance.signOut();
    } catch (_) {
      // Signing out of Google is best effort; the Fixora session is already cleared.
    }
  }
}
