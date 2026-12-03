import 'package:flutter/services.dart';

import '../../../core/config/env.dart';
import '../../../core/network/api_client.dart';

/// Where this account's tap-to-board phone stands, as the screen needs it.
enum PhoneLinkState {
  /// No phone is linked to the account.
  notLinked,

  /// This phone is linked: it holds the token the backend has on file.
  thisPhone,

  /// The account has a phone linked, but not this one (another phone, or this
  /// phone before a reinstall, which wipes the token).
  otherPhone,
}

/// The account's MovIO card, as the app may show it: only the UID's last 4
/// characters (the backend never sends the whole UID).
class LinkedCard {
  const LinkedCard({required this.uidHint, this.linkedAt});

  final String uidHint;
  final DateTime? linkedAt;
}

/// Everything that boards on this account ("Ways to board").
class MyCredentials {
  const MyCredentials({this.card, required this.phone});

  final LinkedCard? card;
  final PhoneLinkStatus phone;
}

class PhoneLinkStatus {
  const PhoneLinkStatus(this.state, {this.linkedAt});

  final PhoneLinkState state;
  final DateTime? linkedAt;
}

/// Links this phone to the signed-in account so a tap on TapTrace resolves to it.
///
/// Why a token and not the phone's NFC UID: an Android phone acting as a card
/// shows the reader a new random UID on every tap. So the backend gives the
/// phone a token (POST /users/me/phone) and the phone answers TapTrace with it
/// (MovioHceService.kt). The token goes straight to the Kotlin side over the
/// `movio/nfc` channel, because Android runs that service without Flutter.
class PhoneLinkRepository {
  PhoneLinkRepository({ApiClient? client, MethodChannel? channel})
    : _client = client ?? ApiClient(),
      _channel = channel ?? const MethodChannel('movio/nfc');

  final ApiClient _client;
  final MethodChannel _channel;

  /// The backend's view, compared with the token this phone holds. Only the
  /// last 8 characters are compared: the backend never sends the token again.
  /// A token here that isn't the account's active one is dropped, so this phone
  /// never answers a reader for an account it no longer belongs to.
  Future<PhoneLinkStatus> status(String token) async {
    final data = await _client.get(ApiRoutes.myPhone, token: token);
    final linked = data['linked'] == true;
    final local = await _localHint();
    final mine = linked && local != null && local == data['token_hint'];
    if (!mine) await _clearLocal();
    if (!linked) return const PhoneLinkStatus(PhoneLinkState.notLinked);
    return PhoneLinkStatus(
      mine ? PhoneLinkState.thisPhone : PhoneLinkState.otherPhone,
      linkedAt: DateTime.tryParse('${data['linked_at']}'),
    );
  }

  /// The account's card and Phone Pass in one call (GET /users/me/credentials).
  /// Same "is it this phone?" rule as [status], without dropping anything:
  /// this is a read for display only.
  Future<MyCredentials> credentials(String token) async {
    final data = await _client.get(ApiRoutes.myCredentials, token: token);
    final card = data['card'];
    final phone = data['phone'] is Map ? data['phone'] as Map : const {};
    final linked = phone['linked'] == true;
    final mine = linked && (await _localHint()) == phone['token_hint'];
    return MyCredentials(
      card: card is Map
          ? LinkedCard(
              uidHint: '${card['uid_hint']}',
              linkedAt: DateTime.tryParse('${card['linked_at']}'),
            )
          : null,
      phone: PhoneLinkStatus(
        !linked
            ? PhoneLinkState.notLinked
            : mine
            ? PhoneLinkState.thisPhone
            : PhoneLinkState.otherPhone,
        linkedAt: DateTime.tryParse('${phone['linked_at']}'),
      ),
    );
  }

  /// After signing in: keep this phone's token only if it is the account's.
  /// Best effort (offline = try again next time the screen or a sign-in runs).
  Future<void> reconcileAfterSignIn(String token) async {
    if (await _localHint() == null) return;
    try {
      await status(token);
    } catch (_) {}
  }

  /// Links this phone. Any phone linked before stops working at once.
  Future<PhoneLinkStatus> link(String token) async {
    final data = await _client.post(
      ApiRoutes.myPhone,
      token: token,
      body: const {},
    );
    await _channel.invokeMethod<bool>('setPhoneToken', {
      'token': data['token'],
    });
    return PhoneLinkStatus(
      PhoneLinkState.thisPhone,
      linkedAt: DateTime.tryParse('${data['linked_at']}'),
    );
  }

  /// Unlinks the account's phone and forgets the token here.
  Future<void> unlink(String token) async {
    await _client.delete(ApiRoutes.myPhone, token: token);
    await _clearLocal();
  }

  /// On sign-out: this phone must stop boarding on the account it leaves.
  /// Best effort: tells the backend if it can, always forgets the token here.
  Future<void> forgetOnSignOut(String? token) async {
    final hadToken = await _localHint() != null;
    await _clearLocal();
    if (!hadToken || token == null) return;
    try {
      await _client.delete(ApiRoutes.myPhone, token: token);
    } catch (_) {
      // Offline or already unlinked: the token is gone from this phone anyway,
      // and the account can link again (which replaces it) after signing in.
    }
  }

  Future<String?> _localHint() async {
    try {
      return await _channel.invokeMethod<String>('phoneTokenHint');
    } catch (_) {
      // Not on Android (tests, or a future iOS build): no token is stored.
      return null;
    }
  }

  Future<void> _clearLocal() async {
    try {
      await _channel.invokeMethod<bool>('clearPhoneToken');
    } catch (_) {
      // Not on Android (tests, or a future iOS build): nothing is stored.
    }
  }
}
