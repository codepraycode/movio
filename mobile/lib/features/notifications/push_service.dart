import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../core/config/env.dart';
import '../../core/network/api_client.dart';

/// One tap's result, as the backend pushed it (backend: features/push/push.service.ts).
class BoardingPush {
  const BoardingPush({
    required this.result,
    required this.title,
    required this.body,
    this.balance,
  });

  /// `tap_in`, `already_boarded` or `insufficient_credits`.
  final String result;
  final String title;
  final String body;

  /// Credits left after the tap, when the backend knew it.
  final int? balance;

  bool get charged => result == 'tap_in';
  bool get refused => result == 'insufficient_credits';
}

/// The app's side of push notifications (Firebase Cloud Messaging).
///
/// How it fits together:
///  - after sign-in, [start] asks Android for permission to notify, reads this
///    phone's FCM token and sends it to the backend (POST /users/me/push-token);
///  - when a card or phone of this account is tapped on TapTrace, the backend
///    sends the result to that token. With the app closed or in the background,
///    Android shows it as a normal notification by itself;
///  - with the app open, Android does NOT show it, so [boardings] hands it to the
///    screen (home shows a snackbar and re-reads the balance);
///  - [stop] on sign-out removes the token, so this phone stops getting this
///    account's notifications.
///
/// Why the deprecated token calls: firebase_messaging 17 added register() /
/// onRegistered, which give a Firebase Installation ID for a newer "direct send"
/// path. Our backend sends with FCM HTTP v1 `message.token`, which takes the
/// classic REGISTRATION TOKEN that getToken() returns (verified against Google on
/// 3 Dec 2026). Switch both sides together, once the direct-send API is checked.
///
/// Push is best effort. If Firebase isn't set up in this build (no
/// google-services.json) or the student says no to notifications, taps still
/// work; the student just isn't told.
class PushService {
  PushService({ApiClient? client}) : _client = client ?? ApiClient();

  final ApiClient _client;
  final _boardings = StreamController<BoardingPush>.broadcast();
  StreamSubscription<String>? _refreshSub;
  StreamSubscription<RemoteMessage>? _messageSub;
  bool _firebaseReady = false;

  /// Tap results that arrive while the app is open.
  Stream<BoardingPush> get boardings => _boardings.stream;

  Future<bool> _ensureFirebase() async {
    if (_firebaseReady) return true;
    try {
      // Reads android/app/google-services.json through the Gradle plugin.
      await Firebase.initializeApp();
      _firebaseReady = true;
    } catch (e) {
      debugPrint('Push off: Firebase is not set up in this build ($e)');
    }
    return _firebaseReady;
  }

  /// Registers this phone for the signed-in account. Never throws.
  Future<void> start(String jwt) async {
    try {
      if (!await _ensureFirebase()) return;
      final messaging = FirebaseMessaging.instance;
      // Android 13+ shows the system "Allow notifications?" dialog once.
      final settings = await messaging.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;

      // ignore: deprecated_member_use
      final token = await messaging.getToken();
      if (token != null) await _save(jwt, token);

      // Google may replace the token (app data cleared, restored phone).
      await _refreshSub?.cancel();
      // ignore: deprecated_member_use
      _refreshSub = messaging.onTokenRefresh.listen((t) => _save(jwt, t));

      await _messageSub?.cancel();
      _messageSub = FirebaseMessaging.onMessage.listen(_onForegroundMessage);
    } catch (e) {
      debugPrint('Push not started: $e');
    }
  }

  /// Sign-out: this phone stops getting this account's taps. Never throws.
  Future<void> stop(String? jwt) async {
    await _refreshSub?.cancel();
    await _messageSub?.cancel();
    _refreshSub = null;
    _messageSub = null;
    if (!_firebaseReady) return;
    try {
      // ignore: deprecated_member_use
      final token = await FirebaseMessaging.instance.getToken();
      if (jwt != null && token != null) {
        await _client.delete(
          ApiRoutes.myPushToken,
          token: jwt,
          body: {'token': token},
        );
      }
      // A fresh token next sign-in, so an old one can never reach a new account.
      // ignore: deprecated_member_use
      await FirebaseMessaging.instance.deleteToken();
    } catch (e) {
      debugPrint('Push token not removed: $e');
    }
  }

  Future<void> _save(String jwt, String token) async {
    try {
      await _client.post(
        ApiRoutes.myPushToken,
        token: jwt,
        body: {'token': token},
      );
    } catch (e) {
      debugPrint(
        'Push token not saved (tried again next sign-in or refresh): $e',
      );
    }
  }

  void _onForegroundMessage(RemoteMessage message) {
    final push = parseBoardingPush(
      message.data,
      message.notification?.title,
      message.notification?.body,
    );
    if (push != null) _boardings.add(push);
  }
}

/// Reads a boarding push's data (all strings, an FCM rule). Null for anything else.
@visibleForTesting
BoardingPush? parseBoardingPush(
  Map<String, dynamic> data,
  String? title,
  String? body,
) {
  if (data['type'] != 'boarding') return null;
  return BoardingPush(
    result: '${data['result']}',
    title: title ?? 'MovIO',
    body: body ?? '',
    balance: int.tryParse('${data['balance']}'),
  );
}
