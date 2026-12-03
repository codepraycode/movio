import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_radius.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_system_ui.dart';
import '../../core/theme/app_typography.dart';
import '../../shared/widgets/app_background.dart';
import '../../shared/widgets/app_snackbar.dart';
import '../../shared/widgets/double_back_to_exit.dart';
import '../../shared/widgets/entrance.dart';
import '../../shared/widgets/loaders/shimmer_box.dart';
import '../auth/state/auth_provider.dart';
import '../complaints/screens/complaint_screen.dart';
import '../nfc/data/phone_link_repository.dart';
import '../nfc/screens/ways_to_board_screen.dart';
import '../profile/screens/profile_screen.dart';
import '../routes/screens/routes_screen.dart';
import '../tracking/screens/live_map_screen.dart';
import '../trips/screens/my_trips_screen.dart';
import '../wallet/data/topup_launcher.dart';
import '../notifications/push_service.dart';
import '../wallet/data/wallet_repository.dart';
import '../wallet/screens/credit_history_screen.dart';

/// Home landing shown once authenticated. The student's transit hub: how much
/// Transit Credit they hold, boarding, spend history, reporting, and a live view
/// of shuttles moving on campus.
///
/// Honesty note (project rule): Transit Credit is a *count of trips*, not money —
/// 1 credit = 1 boarding. The balance and the boarding/history/report flows have
/// no mobile endpoint yet, so they read as "Soon" and never show invented data.
/// The live map is real and wired to `GET /tracking/active` + the socket stream.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  final ScrollController _scroll = ScrollController();
  final WalletRepository _walletRepo = WalletRepository();

  // Drives the status-bar scrim: transparent at the very top (hero/glow shows
  // through), solid paper + hairline once the content starts sliding under it.
  bool _scrolled = false;

  // Real Transit Credit balance (PSD-103). null while first loading; the card
  // shimmers when both are null, shows a dash on error, else the count.
  int? _credits;
  String? _walletError;

  // True from the moment the top-up page is opened in the browser until the
  // student comes back, so the balance is re-read once on return.
  bool _topUpOpened = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scroll.addListener(() {
      final scrolled = _scroll.offset > 6;
      if (scrolled != _scrolled) setState(() => _scrolled = scrolled);
    });
    _loadWallet();
    _loadWays();
    // A tap on TapTrace while the app is open: say what happened and show the
    // new balance (with the app closed, Android shows the notification itself).
    _boardingSub =
        context.read<AuthProvider>().push.boardings.listen(_onBoarding);
  }

  StreamSubscription<BoardingPush>? _boardingSub;

  // What boards on this account, for the "Board a trip" card's summary line.
  // Null while loading or when it couldn't be read (the card then says how
  // boarding works instead).
  MyCredentials? _ways;

  Future<void> _loadWays() async {
    final token = context.read<AuthProvider>().token;
    if (token == null) return;
    try {
      final ways = await PhoneLinkRepository().credentials(token);
      if (mounted) setState(() => _ways = ways);
    } catch (_) {
      // Offline or an older backend: keep the generic line.
    }
  }

  void _onBoarding(BoardingPush push) {
    if (!mounted) return;
    final text = '${push.title}. ${push.body}';
    if (push.refused) {
      AppSnackbar.error(context, text);
    } else if (push.charged) {
      AppSnackbar.success(context, text);
    } else {
      AppSnackbar.info(context, text);
    }
    if (push.balance != null) {
      setState(() => _credits = push.balance);
    } else {
      _loadWallet();
    }
  }

  /// Fetches the live balance. Pull-to-refresh re-runs this — that's how the
  /// count drops after a simulated boarding deducts a credit (PSD-103 AC).
  Future<void> _loadWallet() async {
    final token = context.read<AuthProvider>().token;
    if (token == null) return;
    try {
      final wallet = await _walletRepo.myWallet(token);
      if (!mounted) return;
      setState(() {
        _credits = wallet.balanceCredits;
        _walletError = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _walletError = 'Couldn’t load balance');
    }
  }

  /// Opens the website's top-up page in the browser with the account already
  /// filled in. The payment itself happens there (Paystack), not in the app.
  Future<void> _addCredit() async {
    final user = context.read<AuthProvider>().user;
    if (user == null) return;
    final opened = await openTopUpPage(user);
    if (!mounted) return;
    if (opened) {
      _topUpOpened = true;
    } else {
      AppSnackbar.error(context, 'Couldn’t open the top-up page. Try again.');
    }
  }

  // Coming back from the browser: show the new balance without a manual refresh.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _topUpOpened) {
      _topUpOpened = false;
      _loadWallet();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _boardingSub?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final greetingName = user?.shortName ?? 'there';
    final topInset = MediaQuery.of(context).padding.top;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppSystemUi.dark,
      child: DoubleBackToExit(
        child: Scaffold(
          backgroundColor: AppColors.paper,
          body: AppBackground(
            child: Stack(
              children: [
                RefreshIndicator(
                  onRefresh: _loadWallet,
                  color: AppColors.brand600,
                  backgroundColor: AppColors.surface,
                  child: ListView(
                  controller: _scroll,
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: EdgeInsets.fromLTRB(
                    AppSpacing.page,
                    topInset + AppSpacing.md,
                    AppSpacing.page,
                    AppSpacing.xxxl,
                  ),
                  children: [
                    Entrance(child: _GreetingBar(name: greetingName)),
                  const SizedBox(height: AppSpacing.xl),
                  Entrance(
                    delay: const Duration(milliseconds: 60),
                    child: _TransitCreditCard(
                      credits: _credits,
                      error: _walletError,
                      onAddCredit: _addCredit,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  Entrance(
                    delay: const Duration(milliseconds: 120),
                    child: _BoardTripCard(ways: _ways, onReturn: _loadWays),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  Entrance(
                    delay: const Duration(milliseconds: 180),
                    child: const _LiveMapCta(),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  Entrance(
                    delay: const Duration(milliseconds: 240),
                    child: Row(
                      children: [
                        Expanded(
                          child: _MiniTile(
                            icon: Icons.receipt_long_rounded,
                            title: 'My trips',
                            subtitle: 'Credits you’ve spent',
                            screenBuilder: () => const MyTripsScreen(),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.lg),
                        Expanded(
                          child: _MiniTile(
                            icon: Icons.flag_outlined,
                            title: 'Report',
                            subtitle: 'Tell us what happened',
                            screenBuilder: () => const ComplaintScreen(),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  Entrance(
                    delay: const Duration(milliseconds: 300),
                    child: Row(
                      children: [
                        Expanded(
                          child: _MiniTile(
                            icon: Icons.route_rounded,
                            title: 'Routes',
                            subtitle: 'Lines & stops',
                            screenBuilder: () => const RoutesScreen(),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.lg),
                        Expanded(
                          child: _MiniTile(
                            icon: Icons.swap_vert_rounded,
                            title: 'Credit history',
                            subtitle: 'Top-ups & trip fares',
                            screenBuilder: () => const CreditHistoryScreen(),
                          ),
                        ),
                      ],
                    ),
                    ),
                  ],
                  ),
                ),
                // Status-bar scrim — fades in on scroll so the system icons
                // always sit on a clean, on-brand surface.
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: IgnorePointer(
                    child: AnimatedOpacity(
                      opacity: _scrolled ? 1 : 0,
                      duration: const Duration(milliseconds: 220),
                      child: Container(
                        height: topInset,
                        decoration: BoxDecoration(
                          color: AppColors.paper,
                          border: Border(
                            bottom: BorderSide(
                              color: AppColors.line.withValues(alpha: 0.7),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ─── Greeting ────────────────────────────────────────────────────────────────

class _GreetingBar extends StatelessWidget {
  const _GreetingBar({required this.name});

  final String name;

  String get _timeGreeting {
    final h = DateTime.now().hour;
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('$_timeGreeting,', style: AppTypography.caption),
              const SizedBox(height: 2),
              Text(
                name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.headingLg,
              ),
            ],
          ),
        ),
        // Profile (logout now lives inside the profile screen, confirmed).
        Material(
          color: AppColors.surface,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: () {
              HapticFeedback.selectionClick();
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const ProfileScreen()),
              );
            },
            child: Container(
              height: 42,
              width: 42,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(color: AppColors.line),
              ),
              child: const Icon(Icons.person_outline_rounded,
                  size: 20, color: AppColors.inkMuted),
            ),
          ),
        ),
      ],
    );
  }
}

// ─── Transit Credit hero ─────────────────────────────────────────────────────

/// The centrepiece: the student's Transit Credit balance — a *count of trips*,
/// not a cash figure (PSD-103). The real balance is fetched from the backend;
/// while it loads we shimmer, and on failure we show a dash — never a fake count.
class _TransitCreditCard extends StatelessWidget {
  const _TransitCreditCard({this.credits, this.error, required this.onAddCredit});

  final int? credits;
  final String? error;
  final VoidCallback onAddCredit;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.xl),
      decoration: BoxDecoration(
        color: AppColors.deep,
        borderRadius: AppRadius.brXl,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.confirmation_number_outlined,
                  color: AppColors.onBrand, size: 18),
              const SizedBox(width: AppSpacing.sm),
              Text(
                'Transit Credit',
                style: AppTypography.label.copyWith(color: AppColors.brand100),
              ),
              const Spacer(),
              Text(
                '1 credit = 1 trip',
                style:
                    AppTypography.caption.copyWith(color: AppColors.brand100),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xl),
          // Real balance + unit. Shimmer while first loading; dash on error.
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              if (credits != null)
                Text('$credits',
                    style: AppTypography.dataXl.copyWith(color: AppColors.onBrand))
              else if (error != null)
                Text('—',
                    style: AppTypography.dataXl.copyWith(color: AppColors.brand100))
              else
                ShimmerBox(
                  width: 58,
                  height: 40,
                  radius: 8,
                  baseColor: AppColors.onBrand.withValues(alpha: 0.22),
                  highlightColor: AppColors.onBrand.withValues(alpha: 0.42),
                ),
              const SizedBox(width: AppSpacing.md),
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  credits == 1 ? 'credit' : 'credits',
                  style: AppTypography.titleMd.copyWith(color: AppColors.brand100),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            error != null
                ? 'Pull down to refresh your balance.'
                : credits == null
                    ? 'Loading your balance…'
                    : credits == 0
                        ? 'No credits left — add some to board.'
                        : 'Good for $credits ${credits == 1 ? 'trip' : 'trips'} — 1 credit per boarding.',
            style: AppTypography.caption.copyWith(color: AppColors.brand100),
          ),
          const SizedBox(height: AppSpacing.xl),
          _HeroButton(
            icon: Icons.add_rounded,
            label: 'Add Transit Credit',
            onTap: onAddCredit,
          ),
        ],
      ),
    );
  }
}

/// A full-width light button that sits on the green hero.
class _HeroButton extends StatelessWidget {
  const _HeroButton({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.onBrand,
      shape: const StadiumBorder(),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 20, color: AppColors.brand700),
              const SizedBox(width: AppSpacing.sm),
              Text(
                label,
                style: AppTypography.button.copyWith(
                  color: AppColors.brand700,
                  fontSize: 15,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ─── Board a trip (NFC) ──────────────────────────────────────────────────────

/// The key everyday action. Shows what boards on this account (card, Phone
/// Pass) at a glance and opens "Ways to board" to see or add more.
class _BoardTripCard extends StatelessWidget {
  const _BoardTripCard({required this.ways, required this.onReturn});

  final MyCredentials? ways;

  /// Called when "Ways to board" closes: something may have been linked.
  final VoidCallback onReturn;

  /// One line: what this account taps with, or what to do first.
  String get _summary {
    final w = ways;
    if (w == null) return 'Tap your card or phone on TapTrace. 1 credit per trip.';
    final parts = <String>[
      if (w.card != null) 'Card •••• ${w.card!.uidHint}',
      switch (w.phone.state) {
        PhoneLinkState.thisPhone => 'Phone Pass on this phone',
        PhoneLinkState.otherPhone => 'Phone Pass on another phone',
        PhoneLinkState.notLinked => '',
      },
    ].where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return 'Nothing linked yet. Set up Phone Pass or get a card.';
    if (w.card == null) parts.add('no card yet');
    return parts.join(' · ');
  }

  Future<void> _open(BuildContext context) async {
    HapticFeedback.selectionClick();
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => WaysToBoardScreen()),
    );
    onReturn();
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.brand50,
      borderRadius: AppRadius.brLg,
      child: InkWell(
        borderRadius: AppRadius.brLg,
        onTap: () => _open(context),
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.lg),
          decoration: BoxDecoration(
            borderRadius: AppRadius.brLg,
            border: Border.all(color: AppColors.brand200),
          ),
          child: Row(
            children: [
              Container(
                height: 48,
                width: 48,
                decoration: BoxDecoration(
                  color: AppColors.brand600,
                  borderRadius: AppRadius.brMd,
                ),
                child: const Icon(Icons.contactless_rounded,
                    color: AppColors.onBrand, size: 26),
              ),
              const SizedBox(width: AppSpacing.lg),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Board a trip', style: AppTypography.titleMd),
                    const SizedBox(height: 3),
                    Text(
                      _summary,
                      style: AppTypography.caption.copyWith(color: AppColors.brand800),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              const Icon(Icons.chevron_right_rounded,
                  size: 22, color: AppColors.brand700),
            ],
          ),
        ),
      ),
    );
  }
}

// ─── Live map entry ──────────────────────────────────────────────────────────

/// Opens the campus map, which loads every active vehicle itself and shows its
/// own empty state.
class _LiveMapCta extends StatelessWidget {
  const _LiveMapCta();

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: AppRadius.brLg,
        side: BorderSide(color: AppColors.line),
      ),
      child: InkWell(
        borderRadius: AppRadius.brLg,
        onTap: () {
          HapticFeedback.selectionClick();
          Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => LiveMapScreen()),
          );
        },
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Row(
            children: [
              Container(
                height: 48,
                width: 48,
                decoration: const BoxDecoration(
                  color: AppColors.brand100,
                  borderRadius: AppRadius.brMd,
                ),
                child: const Icon(Icons.map_outlined,
                    color: AppColors.brand900, size: 24),
              ),
              const SizedBox(width: AppSpacing.lg),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Live map', style: AppTypography.titleMd),
                    const SizedBox(height: 3),
                    Text('See where shuttles are on campus right now.',
                        style: AppTypography.caption),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              const Icon(Icons.chevron_right_rounded,
                  size: 22, color: AppColors.brand700),
            ],
          ),
        ),
      ),
    );
  }
}

// ─── Secondary tiles ─────────────────────────────────────────────────────────

/// A small navigation tile — every one of these now opens a real screen
/// (My trips, Report, Routes, Credit history), so the "Soon" tag is gone.
class _MiniTile extends StatelessWidget {
  const _MiniTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.screenBuilder,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Widget Function() screenBuilder;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: AppRadius.brLg,
      child: InkWell(
        borderRadius: AppRadius.brLg,
        onTap: () {
          HapticFeedback.selectionClick();
          Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => screenBuilder()),
          );
        },
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.lg),
          decoration: BoxDecoration(
            borderRadius: AppRadius.brLg,
            border: Border.all(color: AppColors.line),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                height: 40,
                width: 40,
                decoration: BoxDecoration(
                  color: AppColors.brand50,
                  borderRadius: AppRadius.brMd,
                ),
                child: Icon(icon, color: AppColors.brand700, size: 20),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.titleMd),
              const SizedBox(height: 2),
              // Two lines are reserved so neighbouring tiles stay level.
              SizedBox(
                height: MediaQuery.textScalerOf(context).scale(36),
                child: Text(subtitle,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.caption),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
