import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:movio_mobile/app.dart';
import 'package:movio_mobile/core/network/connectivity_service.dart';
import 'package:movio_mobile/core/storage/token_storage.dart';
import 'package:movio_mobile/features/auth/screens/login_screen.dart';
import 'package:movio_mobile/features/auth/screens/register_screen.dart';
import 'package:movio_mobile/features/auth/state/auth_provider.dart';
import 'package:movio_mobile/features/onboarding/onboarding_screen.dart';

/// Storage stand-in: signed out, so AuthGate shows onboarding or login without
/// touching the Android keystore.
class _SignedOutStorage extends TokenStorage {
  _SignedOutStorage({required this.onboarded});
  final bool onboarded;

  @override
  Future<bool> readOnboarded() async => onboarded;
  @override
  Future<String?> readToken() async => null;
  @override
  Future<String?> readUserJson() async => null;
}

void main() {
  /// Counts how often the app asked Android to close it.
  late int exits;

  setUp(() {
    exits = 0;
    TestWidgetsFlutterBinding.ensureInitialized()
        .defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'SystemNavigator.pop') exits++;
      return null;
    });
  });

  // The screens animate forever in places, so pump a fixed time, not settle.
  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 20; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> pumpApp(WidgetTester tester, {required bool onboarded}) async {
    tester.view.physicalSize = const Size(1600, 3200);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);

    final auth = AuthProvider(storage: _SignedOutStorage(onboarded: onboarded));
    await auth.bootstrap();
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: auth),
          ChangeNotifierProvider(create: (_) => ConnectivityProvider()),
        ],
        child: const MovIOApp(),
      ),
    );
    await settle(tester);
  }

  /// The Android back button / gesture.
  Future<void> pressBack(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await settle(tester);
  }

  group('back button', () {
    testWidgets('login: first back warns, second back exits', (tester) async {
      await pumpApp(tester, onboarded: true);
      expect(find.byType(LoginScreen), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pump(const Duration(milliseconds: 300));
      expect(exits, 0, reason: 'one press must not close the app');
      expect(find.text('Press back again to exit'), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pump(const Duration(milliseconds: 300));
      expect(exits, 1);
    });

    testWidgets('register: back returns to login, app stays open',
        (tester) async {
      await pumpApp(tester, onboarded: true);
      await tester.ensureVisible(find.text('Create one'));
      await tester.tap(find.text('Create one'));
      await settle(tester);
      expect(find.byType(RegisterScreen), findsOneWidget);

      await pressBack(tester);
      expect(exits, 0);
      expect(find.byType(RegisterScreen), findsNothing);
      expect(find.byType(LoginScreen), findsOneWidget);
    });

    testWidgets('onboarding: first back warns, second back exits',
        (tester) async {
      await pumpApp(tester, onboarded: false);
      expect(find.byType(OnboardingScreen), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pump(const Duration(milliseconds: 300));
      expect(exits, 0);

      await tester.binding.handlePopRoute();
      await tester.pump(const Duration(milliseconds: 300));
      expect(exits, 1);
    });
  });

  group('tap outside an input', () {
    testWidgets('blurs the field and hides the keyboard', (tester) async {
      await pumpApp(tester, onboarded: true);
      final email = find.byType(EditableText).first;
      await tester.ensureVisible(email);
      await tester.tap(email);
      await tester.pump();
      expect(tester.widget<EditableText>(email).focusNode.hasFocus, isTrue);
      expect(tester.testTextInput.isVisible, isTrue);

      // The screen title is plain text: nothing there takes focus.
      await tester.tap(find.text('Welcome back'));
      await settle(tester);
      expect(tester.widget<EditableText>(email).focusNode.hasFocus, isFalse);
      expect(tester.testTextInput.isVisible, isFalse);
    });

    testWidgets('moving to another field keeps the keyboard up',
        (tester) async {
      await pumpApp(tester, onboarded: true);
      final fields = find.byType(EditableText);
      await tester.ensureVisible(fields.at(1));
      await tester.tap(fields.at(0));
      await tester.pump();
      await tester.tap(fields.at(1));
      await tester.pump();
      expect(tester.widget<EditableText>(fields.at(1)).focusNode.hasFocus, isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
    });
  });
}
