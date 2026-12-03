import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';

import 'package:movio_mobile/core/network/api_client.dart';
import 'package:movio_mobile/core/storage/token_storage.dart';
import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/features/auth/data/auth_repository.dart';
import 'package:movio_mobile/features/auth/state/auth_provider.dart';
import 'package:movio_mobile/features/profile/screens/profile_screen.dart';
import 'package:movio_mobile/features/update/data/update_service.dart';

/// The profile shows "Update available" when GitHub's latest release is newer
/// than this build, and nothing otherwise. GitHub is faked.
class _MemoryStorage extends TokenStorage {
  _MemoryStorage(this.userJson);
  final String userJson;

  @override
  Future<bool> readOnboarded() async => true;
  @override
  Future<String?> readToken() async => 't';
  @override
  Future<String?> readUserJson() async => userJson;
  @override
  Future<void> saveSession({
    required String token,
    required String userJson,
  }) async {}
  @override
  Future<void> clear() async {}
}

void main() {
  group('isNewer', () {
    test('compares each part as a number', () {
      expect(isNewer('1.0.1', '1.0.0'), isTrue);
      expect(isNewer('1.10.0', '1.9.0'), isTrue); // not text order
      expect(isNewer('2.0.0', '1.99.99'), isTrue);
      expect(isNewer('1.0.0', '1.0.0'), isFalse);
      expect(isNewer('1.0.0', '1.0.1'), isFalse); // older release
      expect(isNewer('1.2', '1.2.0'), isFalse); // missing part = 0
      expect(isNewer('1.2.1', '1.2'), isTrue);
    });

    test('never calls something unreadable newer', () {
      expect(isNewer('beta', '1.0.0'), isFalse);
      expect(isNewer('1.1.0-rc1', '1.0.0'), isFalse);
      expect(isNewer('1.1.0', ''), isFalse);
    });
  });

  group('UpdateService.check', () {
    late int requests;

    UpdateService service(String current, http.Response reply) {
      requests = 0;
      return UpdateService(
        currentVersion: current,
        client: MockClient((request) async {
          requests++;
          expect(
            request.url.toString(),
            'https://api.github.com/repos/codepraycode/movio/releases/latest',
          );
          return reply;
        }),
      );
    }

    http.Response release(String tag) =>
        http.Response(jsonEncode({'tag_name': tag, 'assets': []}), 200);

    test('newer release → update', () async {
      final update = await service('1.0.0', release('v1.1.0')).check();
      expect(update?.latest, '1.1.0');
      expect(update?.current, '1.0.0');
    });

    test('same or older release → nothing', () async {
      expect(await service('1.1.0', release('v1.1.0')).check(), isNull);
      expect(await service('1.2.0', release('v1.1.0')).check(), isNull);
    });

    test('no release, rate limit, garbage → nothing', () async {
      expect(await service('1.0.0', http.Response('{}', 404)).check(), isNull);
      expect(await service('1.0.0', http.Response('{}', 403)).check(), isNull);
      expect(
        await service('1.0.0', http.Response('<html>', 200)).check(),
        isNull,
      );
      expect(await service('1.0.0', http.Response('[]', 200)).check(), isNull);
    });

    test('network error → nothing', () async {
      final s = UpdateService(
        currentVersion: '1.0.0',
        client: MockClient((_) async => throw http.ClientException('offline')),
      );
      expect(await s.check(), isNull);
    });

    test('development build never asks GitHub', () async {
      final s = service('', release('v9.0.0'));
      expect(await s.check(), isNull);
      expect(requests, 0);
    });

    test('asks GitHub once per app session', () async {
      final s = service('1.0.0', release('v1.1.0'));
      await s.check();
      await s.check();
      expect(requests, 1);
    });
  });

  group('profile screen', () {
    Future<void> pumpProfile(WidgetTester tester, UpdateService updates) async {
      tester.view.physicalSize = const Size(1600, 3600);
      tester.view.devicePixelRatio = 2.5;
      addTearDown(tester.view.reset);
      final auth = AuthProvider(
        repository: AuthRepository(
          client: ApiClient(
            httpClient: MockClient((_) async => http.Response('{}', 500)),
          ),
        ),
        storage: _MemoryStorage(
          jsonEncode({
            'user_id': 'u1',
            'username': 'ada_obi',
            'email': 'ada@example.com',
            'role': 'user',
            'full_name': 'Ada Obi',
            'matric_no': null,
            'phone': null,
          }),
        ),
      );
      await auth.bootstrap();
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: auth,
          child: MaterialApp(
            theme: AppTheme.light(),
            home: ProfileScreen(updateService: updates),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    UpdateService fakeGithub(String current, String tag) => UpdateService(
      currentVersion: current,
      client: MockClient(
        (_) async => http.Response(jsonEncode({'tag_name': tag}), 200),
      ),
    );

    testWidgets('shows the update card when a newer version is out', (
      tester,
    ) async {
      await pumpProfile(tester, fakeGithub('1.0.0', 'v1.1.0'));
      expect(find.text('Update available'), findsOneWidget);
      expect(
        find.textContaining('Version 1.1.0 is out (you have 1.0.0)'),
        findsOneWidget,
      );
    });

    testWidgets('no card when up to date', (tester) async {
      await pumpProfile(tester, fakeGithub('1.1.0', 'v1.1.0'));
      expect(find.text('Update available'), findsNothing);
      expect(find.text('Account'), findsOneWidget); // the rest still renders
    });
  });
}
