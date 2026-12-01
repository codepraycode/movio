import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'core/theme/app_theme.dart';
import 'features/auth/screens/login_screen.dart';
import 'features/auth/state/auth_provider.dart';
import 'features/home/home_screen.dart';
import 'features/onboarding/onboarding_screen.dart';
import 'features/splash/splash_screen.dart';
import 'shared/widgets/connectivity_banner.dart';
import 'shared/widgets/tap_outside_to_blur.dart';

/// Root of the app: applies the theme and hands off to [AuthGate].
class MovIOApp extends StatelessWidget {
  const MovIOApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MovIO',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      // The connectivity banner wraps every screen once, here, so no individual
      // screen has to think about the offline state (MOB-9).
      // TapOutsideToBlur does the same for "tap outside an input to close it".
      builder: (context, child) => TapOutsideToBlur(
        child: ConnectivityBanner(child: child ?? const SizedBox.shrink()),
      ),
      home: const AuthGate(),
    );
  }
}

/// Chooses the top-level screen from [AuthProvider.status] — a single, central
/// routing decision, so no individual screen has to navigate on auth changes:
///
///   unknown                          → SplashScreen (also runs bootstrap)
///   authenticated                    → HomeScreen
///   unauthenticated & !onboarded     → OnboardingScreen (first-run intro)
///   unauthenticated & onboarded      → Login/Register flow (its own nested Navigator)
class AuthGate extends StatelessWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final status = auth.status;
    final onboarded = auth.onboarded;

    final Widget child = switch ((status, onboarded)) {
      (AuthStatus.unknown, _) => const SplashScreen(),
      (AuthStatus.authenticated, _) => const HomeScreen(),
      (AuthStatus.unauthenticated, false) => const OnboardingScreen(),
      (AuthStatus.unauthenticated, true) => const _SignedOutFlow(),
    };

    // Gentle cross-fade between the three top-level states.
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 300),
      child: KeyedSubtree(key: ValueKey((status, onboarded)), child: child),
    );
  }
}

/// Login and Register live in their own [Navigator], so that when the status
/// flips to authenticated the whole subtree (and any pushed route) is dropped
/// and HomeScreen takes over cleanly.
///
/// Android's back button only reaches the app's ROOT navigator. Without
/// [NavigatorPopHandler] passing it down, the root sees nothing to pop and
/// closes the app, even from Register.
class _SignedOutFlow extends StatefulWidget {
  const _SignedOutFlow();

  @override
  State<_SignedOutFlow> createState() => _SignedOutFlowState();
}

class _SignedOutFlowState extends State<_SignedOutFlow> {
  final _navigator = GlobalKey<NavigatorState>();

  @override
  Widget build(BuildContext context) {
    return NavigatorPopHandler(
      onPopWithResult: (_) => _navigator.currentState?.maybePop(),
      child: Navigator(
        key: _navigator,
        onGenerateRoute: (_) =>
            MaterialPageRoute(builder: (_) => const LoginScreen()),
      ),
    );
  }
}
