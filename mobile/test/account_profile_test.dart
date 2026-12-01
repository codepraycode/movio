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
import 'package:movio_mobile/features/auth/screens/register_screen.dart';
import 'package:movio_mobile/features/auth/state/auth_provider.dart';
import 'package:movio_mobile/features/profile/screens/profile_screen.dart';
import 'package:movio_mobile/shared/utils/validators.dart';

/// Sign-up takes username/email/password; name, matric number and phone are
/// added later from the profile screen. A fake backend records what is sent.
class _MemoryStorage extends TokenStorage {
  _MemoryStorage({this.token, this.userJson});
  String? token;
  String? userJson;

  @override
  Future<bool> readOnboarded() async => true;
  @override
  Future<String?> readToken() async => token;
  @override
  Future<String?> readUserJson() async => userJson;
  @override
  Future<void> saveSession(
      {required String token, required String userJson}) async {
    this.token = token;
    this.userJson = userJson;
  }

  @override
  Future<void> clear() async {
    token = null;
    userJson = null;
  }
}

Map<String, dynamic> _user({String? fullName, String? matricNo, String? phone}) => {
      'user_id': 'u1',
      'username': 'ada_obi',
      'email': 'ada@example.com',
      'role': 'user',
      'full_name': fullName,
      'matric_no': matricNo,
      'phone': phone,
    };

void main() {
  late List<http.Request> sent;

  AuthRepository repository(http.Response Function(http.Request) reply) {
    sent = [];
    return AuthRepository(
      client: ApiClient(
        httpClient: MockClient((request) async {
          sent.add(request);
          return reply(request);
        }),
      ),
    );
  }

  http.Response ok(Object data) =>
      http.Response(jsonEncode({'success': true, 'data': data}), 200);

  Future<void> pumpScreen(
      WidgetTester tester, AuthProvider auth, Widget screen) async {
    tester.view.physicalSize = const Size(1600, 3600);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ChangeNotifierProvider.value(
      value: auth,
      child: MaterialApp(theme: AppTheme.light(), home: screen),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('sign-up sends only username, email, password',
      (tester) async {
    final auth = AuthProvider(
      repository: repository((_) => ok({'user': _user(), 'token': 't'})),
      storage: _MemoryStorage(),
    );
    await pumpScreen(tester, auth, const RegisterScreen());

    final fields = find.byType(TextFormField);
    expect(fields, findsNWidgets(4)); // the fourth is "confirm password"
    await tester.enterText(fields.at(0), 'Ada_Obi');
    await tester.enterText(fields.at(1), 'Ada@Example.com');
    await tester.enterText(fields.at(2), 'secret123');
    await tester.enterText(fields.at(3), 'secret123');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pump(const Duration(seconds: 1));

    expect(jsonDecode(sent.single.body), {
      'username': 'ada_obi',
      'email': 'ada@example.com',
      'password': 'secret123',
    });
    expect(auth.isAuthenticated, isTrue);
    expect(auth.user!.displayName, 'ada_obi');
  });

  testWidgets('a bad username is stopped before any request', (tester) async {
    final auth = AuthProvider(
      repository: repository((_) => ok(const {})),
      storage: _MemoryStorage(),
    );
    await pumpScreen(tester, auth, const RegisterScreen());
    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'ada obi');
    await tester.enterText(fields.at(1), 'ada@example.com');
    await tester.enterText(fields.at(2), 'secret123');
    await tester.enterText(fields.at(3), 'secret123');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();

    expect(find.text('Letters and numbers, with single "_" or "." between them'),
        findsOneWidget);
    expect(sent, isEmpty);
  });

  test('username shape matches the backend rule', () {
    for (final ok in ['ada', 'Ada_Obi', 'ada.obi2', 'a1_b2.c3']) {
      expect(Validators.username(ok), isNull, reason: ok);
    }
    for (final bad in [
      'ab', '1ada', '08012345678', '_ada', 'ada_', 'ada.', 'a..da', 'ada@obi',
      'csc/17/1234', 'a' * 31,
    ]) {
      expect(Validators.username(bad), isNotNull, reason: bad);
    }
  });

  testWidgets('passwords that differ, or an empty confirmation, are stopped',
      (tester) async {
    final auth = AuthProvider(
      repository: repository((_) => ok(const {})),
      storage: _MemoryStorage(),
    );
    await pumpScreen(tester, auth, const RegisterScreen());
    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'ada_obi');
    await tester.enterText(fields.at(1), 'ada@example.com');
    await tester.enterText(fields.at(2), 'secret123');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Re-enter your password'), findsWidgets);
    expect(sent, isEmpty);

    await tester.enterText(fields.at(3), 'secret124');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Passwords do not match'), findsOneWidget);
    expect(sent, isEmpty);
  });

  testWidgets('profile invitation → add details → invitation disappears',
      (tester) async {
    final storage = _MemoryStorage(token: 't', userJson: jsonEncode(_user()));
    final auth = AuthProvider(
      repository: repository((request) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        return ok(_user(
          fullName: body['full_name'] as String,
          matricNo: (body['matric_no'] as String).toUpperCase(),
          phone: body['phone'] as String,
        ));
      }),
      storage: storage,
    );
    await auth.bootstrap();
    await pumpScreen(tester, auth, const ProfileScreen());

    expect(find.text('Complete your profile'), findsOneWidget);
    await tester.tap(find.text('Complete your profile'));
    await tester.pumpAndSettle();

    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'Ada Obi');
    // A postgraduate-style number: nothing may reshape or reject it.
    await tester.enterText(fields.at(1), 'pg/sen/23/0001');
    await tester.enterText(fields.at(2), '08031234567');
    await tester.ensureVisible(find.text('Save'));
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(sent.single.method, 'PATCH');
    expect(sent.single.url.path, endsWith('/users/me'));
    expect(sent.single.headers['Authorization'], 'Bearer t');
    expect(jsonDecode(sent.single.body), {
      'full_name': 'Ada Obi',
      'matric_no': 'pg/sen/23/0001',
      'phone': '+2348031234567',
    });
    expect(find.text('Complete your profile'), findsNothing);
    expect(find.text('PG/SEN/23/0001'), findsOneWidget);
    expect(storage.userJson, contains('Ada Obi'), reason: 'saved for next start');
  });

  testWidgets('a server refusal is shown and the form stays open',
      (tester) async {
    final auth = AuthProvider(
      repository: repository((_) => http.Response(
          jsonEncode({
            'success': false,
            'message': 'That matric number is already on another account'
          }),
          409)),
      storage: _MemoryStorage(token: 't', userJson: jsonEncode(_user())),
    );
    await auth.bootstrap();
    await pumpScreen(tester, auth, const ProfileScreen());
    await tester.tap(find.text('Edit profile'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Save'));
    await tester.tap(find.text('Save'));
    await tester.pump(const Duration(seconds: 1));

    expect(find.text('That matric number is already on another account'),
        findsOneWidget);
    expect(find.text('Your profile'), findsOneWidget);
  });

  test('a session saved by the old app version is treated as signed out',
      () async {
    final auth = AuthProvider(
      storage: _MemoryStorage(
        token: 'old',
        userJson: '{"user_id":"u1","first_name":"Ada","last_name":"Obi",'
            '"email":"a@b.com","role":"student"}',
      ),
    );
    await auth.bootstrap();
    expect(auth.status, AuthStatus.unauthenticated);
  });
}
