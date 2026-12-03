import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:movio_mobile/core/network/api_client.dart';
import 'package:movio_mobile/features/nfc/data/phone_link_repository.dart';

/// The repository against a fake backend and a fake Android side
/// (the `movio/nfc` channel that MainActivity.kt answers on a phone).
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('movio/nfc');
  const token = 'P0123456789ABCDEF0123456789ABCDEF';

  late String? storedToken; // what PhoneTokenStore would hold
  late List<http.Request> requests;

  setUp(() {
    storedToken = null;
    requests = [];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      switch (call.method) {
        case 'setPhoneToken':
          storedToken = (call.arguments as Map)['token'] as String;
          return true;
        case 'clearPhoneToken':
          storedToken = null;
          return true;
        case 'phoneTokenHint':
          return storedToken?.substring(storedToken!.length - 8);
      }
      return null;
    });
  });

  PhoneLinkRepository repoWith(Map<String, dynamic> data, {int status = 200}) =>
      PhoneLinkRepository(
        client: ApiClient(
          baseUrl: 'http://test',
          httpClient: MockClient((req) async {
            requests.add(req);
            return http.Response(
                jsonEncode({'success': true, 'message': 'ok', 'data': data}),
                status);
          }),
        ),
      );

  test('link stores the token for the HCE service', () async {
    final repo = repoWith({
      'linked': true,
      'linked_at': '2026-12-03T10:00:00Z',
      'token_hint': '89ABCDEF',
      'token': token,
    }, status: 201);
    final result = await repo.link('jwt');

    expect(result.state, PhoneLinkState.thisPhone);
    expect(storedToken, token);
    expect(requests.single.method, 'POST');
    expect(requests.single.url.path, '/users/me/phone');
    expect(requests.single.headers['Authorization'], 'Bearer jwt');
  });

  test('status: matching hint = this phone, token kept', () async {
    storedToken = token;
    final s = await repoWith({'linked': true, 'token_hint': '89ABCDEF'})
        .status('jwt');
    expect(s.state, PhoneLinkState.thisPhone);
    expect(storedToken, token);
  });

  test('status: another phone is linked = this phone\'s token dropped',
      () async {
    storedToken = token;
    final s = await repoWith({'linked': true, 'token_hint': '11112222'})
        .status('jwt');
    expect(s.state, PhoneLinkState.otherPhone);
    expect(storedToken, isNull);
  });

  test('status: nothing linked = stale token dropped', () async {
    storedToken = token;
    final s = await repoWith({'linked': false}).status('jwt');
    expect(s.state, PhoneLinkState.notLinked);
    expect(storedToken, isNull);
  });

  test('sign-out unlinks on the backend and forgets the token', () async {
    storedToken = token;
    await repoWith({'linked': false}).forgetOnSignOut('jwt');
    expect(storedToken, isNull);
    expect(requests.single.method, 'DELETE');
  });

  test('sign-out with no linked phone sends nothing', () async {
    await repoWith({'linked': false}).forgetOnSignOut('jwt');
    expect(requests, isEmpty);
  });

  test('sign-out offline still forgets the token', () async {
    storedToken = token;
    final repo = PhoneLinkRepository(
      client: ApiClient(
        baseUrl: 'http://test',
        httpClient: MockClient((_) async => throw http.ClientException('x')),
      ),
    );
    await repo.forgetOnSignOut('jwt');
    expect(storedToken, isNull);
  });
}
