import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:movio_mobile/core/network/api_client.dart';
import 'package:movio_mobile/core/network/api_exception.dart';
import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/features/nfc/data/nfc_capability_service.dart';
import 'package:movio_mobile/features/nfc/data/phone_link_repository.dart';
import 'package:movio_mobile/features/nfc/screens/ways_to_board_screen.dart';

/// "Ways to board": lists the account's card and Phone Pass, and offers to set
/// up Phone Pass only when this phone can do it.
class FakeCreds extends PhoneLinkRepository {
  FakeCreds(this.result, {this.fail = false});

  MyCredentials result;
  bool fail;
  int calls = 0;

  @override
  Future<MyCredentials> credentials(String token) async {
    calls++;
    if (fail) throw ApiException.network();
    return result;
  }
}

const _hce = NfcCapability(hasHardware: true, enabled: true, hceSupported: true);
const _cardOnly =
    NfcCapability(hasHardware: true, enabled: true, hceSupported: false);
final _card = LinkedCard(uidHint: '606A', linkedAt: DateTime(2026, 12, 1));

void main() {
  Widget screen(
    PhoneLinkRepository repo, {
    NfcCapability cap = _hce,
    Future<void> Function(BuildContext)? open,
  }) =>
      MaterialApp(
        theme: AppTheme.light(),
        home: WaysToBoardScreen(
          phoneLink: repo,
          probe: () async => cap,
          authToken: 'jwt',
          username: 'ada',
          openPhonePass: open ?? (_) async {},
        ),
      );

  testWidgets('card + Phone Pass on this phone: both listed, no offer',
      (tester) async {
    await tester.pumpWidget(screen(FakeCreds(MyCredentials(
      card: _card,
      phone: PhoneLinkStatus(PhoneLinkState.thisPhone,
          linkedAt: DateTime(2026, 12, 3)),
    ))));
    await tester.pumpAndSettle();

    expect(find.text('MovIO card'), findsOneWidget);
    expect(find.textContaining('•••• 606A'), findsOneWidget);
    expect(find.text('Phone Pass'), findsOneWidget);
    expect(find.textContaining('This phone'), findsOneWidget);
    expect(find.text('Active'), findsNWidgets(2));
    expect(find.text('Set up Phone Pass'), findsNothing);
  });

  testWidgets('nothing linked on an HCE phone: how to get a card + the offer',
      (tester) async {
    var opened = 0;
    final repo = FakeCreds(const MyCredentials(
      phone: PhoneLinkStatus(PhoneLinkState.notLinked),
    ));
    await tester.pumpWidget(screen(repo, open: (_) async => opened++));
    await tester.pumpAndSettle();

    expect(find.text('No card yet'), findsOneWidget);
    expect(find.textContaining('@ada'), findsOneWidget);
    expect(find.text('Not set up'), findsOneWidget);
    await tester.tap(find.text('Set up Phone Pass'));
    await tester.pumpAndSettle();
    expect(opened, 1);
    expect(repo.calls, 2); // reloaded after the setup screen closed
  });

  testWidgets('Phone Pass on another phone offers to move it here',
      (tester) async {
    await tester.pumpWidget(screen(FakeCreds(MyCredentials(
      card: _card,
      phone: const PhoneLinkStatus(PhoneLinkState.otherPhone),
    ))));
    await tester.pumpAndSettle();

    expect(find.text('Other phone'), findsOneWidget);
    expect(find.text('Move Phone Pass'), findsOneWidget);
  });

  testWidgets('a phone that cannot emulate a card gets no offer',
      (tester) async {
    await tester.pumpWidget(screen(
      FakeCreds(const MyCredentials(
          phone: PhoneLinkStatus(PhoneLinkState.notLinked))),
      cap: _cardOnly,
    ));
    await tester.pumpAndSettle();

    expect(find.text('Set up Phone Pass'), findsNothing);
    expect(find.textContaining('can’t be a Phone Pass'), findsOneWidget);
  });

  testWidgets('load failure shows Try again, which reloads', (tester) async {
    final repo = FakeCreds(
        const MyCredentials(phone: PhoneLinkStatus(PhoneLinkState.notLinked)),
        fail: true);
    await tester.pumpWidget(screen(repo));
    await tester.pumpAndSettle();
    expect(find.text('Try again'), findsOneWidget);

    repo.fail = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('No card yet'), findsOneWidget);
  });

  group('repository', () {
    TestWidgetsFlutterBinding.ensureInitialized();
    const channel = MethodChannel('movio/nfc');

    PhoneLinkRepository repoWith(Map<String, dynamic> data,
            List<http.Request> requests) =>
        PhoneLinkRepository(
          client: ApiClient(
            baseUrl: 'http://test',
            httpClient: MockClient((req) async {
              requests.add(req);
              return http.Response(
                  jsonEncode({'success': true, 'message': 'ok', 'data': data}),
                  200);
            }),
          ),
        );

    void hint(String? value) => TestDefaultBinaryMessengerBinding
        .instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async => value);

    test('credentials: card hint, this phone by matching hint', () async {
      hint('89ABCDEF');
      final requests = <http.Request>[];
      final c = await repoWith({
        'card': {'uid_hint': '606A', 'linked_at': '2026-12-01T09:00:00Z'},
        'phone': {
          'linked': true,
          'linked_at': '2026-12-03T10:00:00Z',
          'token_hint': '89ABCDEF',
        },
      }, requests)
          .credentials('jwt');

      expect(requests.single.url.path, '/users/me/credentials');
      expect(requests.single.headers['Authorization'], 'Bearer jwt');
      expect(c.card!.uidHint, '606A');
      expect(c.phone.state, PhoneLinkState.thisPhone);
    });

    test('credentials: other phone, no card', () async {
      hint('00000000');
      final c = await repoWith({
        'card': null,
        'phone': {'linked': true, 'linked_at': null, 'token_hint': '89ABCDEF'},
      }, [])
          .credentials('jwt');
      expect(c.card, isNull);
      expect(c.phone.state, PhoneLinkState.otherPhone);
    });

    test('credentials: nothing linked', () async {
      hint(null);
      final c = await repoWith({
        'card': null,
        'phone': {'linked': false, 'linked_at': null, 'token_hint': null},
      }, [])
          .credentials('jwt');
      expect(c.phone.state, PhoneLinkState.notLinked);
    });
  });
}
