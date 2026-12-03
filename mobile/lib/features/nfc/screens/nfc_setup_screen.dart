import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_radius.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_system_ui.dart';
import '../../../core/theme/app_typography.dart';
import '../../../core/utils/format.dart';
import '../../auth/state/auth_provider.dart';
import '../../../shared/widgets/app_background.dart';
import '../../../shared/widgets/app_snackbar.dart';
import '../../../shared/widgets/entrance.dart';
import '../../../shared/widgets/primary_button.dart';
import '../data/nfc_capability_service.dart';
import '../data/phone_link_repository.dart';

/// Tap-to-board setup / status (PSD-104, MOB-6).
///
/// Probes the phone's *real* NFC + HCE capability with a short sonar-scan
/// moment, then reveals one of four honest outcomes:
///   - ready (NFC on + HCE)      -> link this phone to the account (the main
///                                  action), so a tap on TapTrace is charged
///                                  to this person; then finish setup
///   - NFC off                   -> guided fix: jump to settings, auto re-check
///   - HCE missing / no NFC      -> "physical card required", gracefully — most
///                                  FUTA students are on this path (Ch.2 survey)
///
/// Opened from Home's "Board a trip" card: first visit runs as the setup flow
/// ([statusMode] false, ready ends with "Finish setup" and pops `true`);
/// once setup is done it reopens as a status/re-check screen.
///
/// Linking: the backend gives the phone a token and MovioHceService.kt answers
/// TapTrace with it (a phone's NFC UID changes on every tap, so it can't be
/// used). See [PhoneLinkRepository].
class NfcSetupScreen extends StatefulWidget {
  NfcSetupScreen({
    super.key,
    this.statusMode = false,
    NfcCapabilityService? service,
    this.probe,
    this.scanTheatre = const Duration(milliseconds: 1800),
    PhoneLinkRepository? phoneLink,
    this.authToken,
  })  : service = service ?? NfcCapabilityService(),
        phoneLink = phoneLink ?? PhoneLinkRepository();

  /// False on first run (setup flow), true once setup was completed before.
  final bool statusMode;

  final NfcCapabilityService service;

  final PhoneLinkRepository phoneLink;

  /// Test seam: the session token. Defaults to [AuthProvider.token].
  final String? authToken;

  /// Test seam — lets widget tests inject a fake capability without platform
  /// channels. Defaults to [NfcCapabilityService.probe].
  final Future<NfcCapability> Function()? probe;

  /// How long the scanning animation plays even if the probe answers
  /// instantly — the check *feeling* real is part of the UX. Zero in tests.
  final Duration scanTheatre;

  @override
  State<NfcSetupScreen> createState() => _NfcSetupScreenState();
}

class _NfcSetupScreenState extends State<NfcSetupScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  // Drives the sonar rings + breathing disc; only runs while scanning, so the
  // revealed screen is animation-free (cheap, and widget tests can settle).
  late final AnimationController _sonar = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1800),
  );

  bool _scanning = true;
  NfcCapability? _cap;

  // The account's phone link; only looked up when this phone can tap (hceReady).
  PhoneLinkStatus? _link;
  bool _linkBusy = false; // loading the status, linking or unlinking
  String? _linkError; // last failure, shown on the link card

  String? get _authToken =>
      widget.authToken ?? context.read<AuthProvider>().token;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _runScan();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sonar.dispose();
    super.dispose();
  }

  /// Re-probe when the app comes back to the foreground and the last verdict
  /// was "NFC off" — the user most likely just flipped the toggle in settings.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        !_scanning &&
        _cap?.readiness == NfcReadiness.nfcOff) {
      _runScan();
    }
  }

  Future<void> _runScan() async {
    setState(() {
      _scanning = true;
      _cap = null;
    });
    _sonar.repeat();
    // The probe is near-instant; the parallel delay gives the scan its moment.
    final results = await Future.wait<Object?>([
      (widget.probe ?? widget.service.probe)(),
      Future<void>.delayed(widget.scanTheatre),
    ]);
    if (!mounted) return;
    _sonar.stop();
    final cap = results.first! as NfcCapability;
    setState(() {
      _scanning = false;
      _cap = cap;
    });
    if (cap.readiness == NfcReadiness.hceReady) _loadLink();
    // A little physical punctuation on the reveal.
    if (cap.readiness == NfcReadiness.hceReady) {
      HapticFeedback.mediumImpact();
    } else {
      HapticFeedback.selectionClick();
    }
  }

  Future<void> _openNfcSettings() async {
    HapticFeedback.selectionClick();
    final opened = await widget.service.openNfcSettings();
    if (!opened && mounted) {
      AppSnackbar.info(
          context, 'Couldn’t open NFC settings — look for “NFC” in Settings');
    }
  }

  /// Runs one phone-link request with the busy flag and error capture shared.
  Future<void> _linkAction(
    Future<PhoneLinkStatus?> Function(String) action,
  ) async {
    final token = _authToken;
    if (token == null) return; // signed out: the app is leaving this screen
    setState(() {
      _linkBusy = true;
      _linkError = null;
    });
    try {
      final status = await action(token);
      if (!mounted) return;
      setState(() => _link = status ?? _link);
    } on ApiException catch (e) {
      if (mounted) setState(() => _linkError = e.message);
    } catch (_) {
      if (mounted) {
        setState(
          () => _linkError = 'Couldn’t save this phone. Please try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _linkBusy = false);
    }
  }

  Future<void> _loadLink() => _linkAction(widget.phoneLink.status);

  Future<void> _linkThisPhone() async {
    HapticFeedback.mediumImpact();
    await _linkAction(widget.phoneLink.link);
    if (mounted &&
        _link?.state == PhoneLinkState.thisPhone &&
        _linkError == null) {
      AppSnackbar.success(context, 'This phone is linked to your account');
    }
  }

  /// Unlinks the account's phone: this one, or (from [PhoneLinkState.otherPhone])
  /// the other one, e.g. a lost phone, without having to link this one.
  Future<void> _confirmUnlink() async {
    HapticFeedback.selectionClick();
    final other = _link?.state == PhoneLinkState.otherPhone;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(other ? 'Unlink the other phone?' : 'Unlink this phone?',
            style: AppTypography.headingMd),
        content: Text(
          '${other ? 'Taps with your other phone (for example a lost one)' : 'Taps with this phone'} '
          'will no longer board you. Your card and Transit Credit are not '
          'affected. You can link a phone again any time.',
          style: AppTypography.bodyMd.copyWith(color: AppColors.inkMuted),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(
              'Cancel',
              style: AppTypography.button.copyWith(color: AppColors.inkMuted),
            ),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(
              'Unlink',
              style: AppTypography.button.copyWith(color: AppColors.error),
            ),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _linkAction((token) async {
      await widget.phoneLink.unlink(token);
      return const PhoneLinkStatus(PhoneLinkState.notLinked);
    });
  }

  Future<void> _finishSetup() async {
    HapticFeedback.mediumImpact();
    await widget.service.markSetupDone();
    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppSystemUi.dark,
      child: Scaffold(
        backgroundColor: AppColors.paper,
        body: AppBackground(
          child: SafeArea(
            child: Column(
              children: [
                _Header(
                  title: widget.statusMode
                      ? 'Tap-to-board status'
                      : 'Set up tap-to-board',
                ),
                Expanded(
                  child: SingleChildScrollView(
                    physics: const BouncingScrollPhysics(),
                    padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.page),
                    child: Column(
                      children: [
                        const SizedBox(height: AppSpacing.lg),
                        _ScanStage(
                          sonar: _sonar,
                          scanning: _scanning,
                          readiness: _cap?.readiness,
                        ),
                        const SizedBox(height: AppSpacing.xl),
                        // Crossfade scanning caption <-> revealed verdict.
                        AnimatedSwitcher(
                          duration: const Duration(milliseconds: 350),
                          child: _scanning
                              ? const _ScanningCaption()
                              : _ResultBody(
                                  key: ValueKey(_cap!.readiness),
                                  cap: _cap!,
                                  linkCard: _cap!.readiness ==
                                          NfcReadiness.hceReady
                                      ? _PhoneLinkCard(
                                          link: _link,
                                          busy: _linkBusy,
                                          error: _linkError,
                                        )
                                      : null,
                                ),
                        ),
                        const SizedBox(height: AppSpacing.xl),
                      ],
                    ),
                  ),
                ),
                if (!_scanning) _buildActions(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildActions() {
    final readiness = _cap!.readiness;
    return Padding(
      padding: const EdgeInsets.fromLTRB(
          AppSpacing.page, 0, AppSpacing.page, AppSpacing.lg),
      child: Column(
        children: [
          SizedBox(
            width: double.infinity,
            child: switch (readiness) {
              // Linking is the main action whenever this phone isn't the
              // account's linked phone yet.
              NfcReadiness.hceReady when _link == null => PrimaryButton(
                  label: _linkError != null ? 'Try again' : 'Link this phone',
                  icon: Icons.refresh_rounded,
                  loading: _linkBusy,
                  onPressed: _linkBusy ? null : _loadLink,
                ),
              NfcReadiness.hceReady
                  when _link!.state != PhoneLinkState.thisPhone =>
                PrimaryButton(
                  label: _link!.state == PhoneLinkState.otherPhone
                      ? 'Link this phone instead'
                      : 'Link this phone',
                  icon: Icons.contactless_rounded,
                  loading: _linkBusy,
                  onPressed: _linkBusy ? null : _linkThisPhone,
                ),
              NfcReadiness.hceReady when !widget.statusMode => PrimaryButton(
                  label: 'Finish setup',
                  icon: Icons.check_rounded,
                  onPressed: _finishSetup,
                ),
              NfcReadiness.hceReady => PrimaryButton(
                  label: 'Done',
                  icon: Icons.check_rounded,
                  onPressed: () => Navigator.of(context).pop(),
                ),
              NfcReadiness.nfcOff => PrimaryButton(
                  label: 'Turn on NFC',
                  icon: Icons.settings_rounded,
                  onPressed: _openNfcSettings,
                ),
              _ => PrimaryButton(
                  label: 'Got it',
                  onPressed: () => Navigator.of(context).pop(),
                ),
            },
          ),
          if (readiness == NfcReadiness.hceReady &&
              _link != null &&
              _link!.state != PhoneLinkState.notLinked)
            TextButton.icon(
              onPressed: _linkBusy ? null : _confirmUnlink,
              icon: const Icon(Icons.link_off_rounded,
                  size: 18, color: AppColors.inkMuted),
              label: Text(
                _link!.state == PhoneLinkState.otherPhone
                    ? 'Unlink the other phone'
                    : 'Unlink this phone',
                style: AppTypography.button.copyWith(color: AppColors.inkMuted),
              ),
            )
          else
            TextButton.icon(
              onPressed: _runScan,
              icon: const Icon(Icons.refresh_rounded,
                  size: 18, color: AppColors.brand700),
              label: Text(
                'Run the check again',
                style: AppTypography.button.copyWith(color: AppColors.brand700),
              ),
            ),
        ],
      ),
    );
  }
}

// ─── Header ──────────────────────────────────────────────────────────────────

class _Header extends StatelessWidget {
  const _Header({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg, AppSpacing.md, AppSpacing.page, 0),
      child: Row(
        children: [
          Material(
            color: AppColors.surface,
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: () => Navigator.of(context).maybePop(),
              child: Container(
                height: 42,
                width: 42,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: AppColors.line),
                ),
                child: const Icon(Icons.arrow_back_rounded,
                    size: 20, color: AppColors.ink),
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.headingMd,
            ),
          ),
        ],
      ),
    );
  }
}

// ─── Scan stage (the centrepiece visual) ─────────────────────────────────────

/// While scanning: sonar rings ripple outward around a breathing brand disc.
/// Once revealed: the disc pops (elastic) into the verdict badge and all
/// continuous animation stops.
class _ScanStage extends StatelessWidget {
  const _ScanStage({
    required this.sonar,
    required this.scanning,
    this.readiness,
  });

  final Animation<double> sonar;
  final bool scanning;
  final NfcReadiness? readiness;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 240,
      width: 240,
      child: scanning
          ? AnimatedBuilder(
              animation: sonar,
              builder: (context, _) {
                final t = sonar.value;
                // Gentle breathing: ±4% scale over one sonar cycle.
                final breath = 1 + 0.04 * math.sin(t * 2 * math.pi);
                return Stack(
                  alignment: Alignment.center,
                  children: [
                    CustomPaint(
                      size: const Size.square(240),
                      painter: _SonarPainter(t),
                    ),
                    Transform.scale(
                      scale: breath,
                      child: const _Disc(
                        color: AppColors.brand600,
                        icon: Icons.contactless_rounded,
                      ),
                    ),
                  ],
                );
              },
            )
          : _ResultBadge(readiness: readiness!),
    );
  }
}

/// Three staggered, expanding-and-fading rings — the "actively probing" signal
/// (same visual language as the live map's pulse markers).
class _SonarPainter extends CustomPainter {
  _SonarPainter(this.t);

  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final maxR = size.width / 2;
    for (var i = 0; i < 3; i++) {
      final p = (t + i / 3) % 1.0;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = AppColors.brand500.withValues(alpha: (1 - p) * 0.45);
      canvas.drawCircle(center, 44 + (maxR - 44) * p, paint);
    }
  }

  @override
  bool shouldRepaint(_SonarPainter old) => old.t != t;
}

/// The verdict badge: soft halo + coloured disc + icon, popping in with an
/// elastic one-shot scale so the reveal feels like a landing, not a swap.
class _ResultBadge extends StatelessWidget {
  const _ResultBadge({required this.readiness});

  final NfcReadiness readiness;

  @override
  Widget build(BuildContext context) {
    final style = _readinessStyle(readiness);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0.6, end: 1),
      duration: const Duration(milliseconds: 650),
      curve: Curves.elasticOut,
      builder: (context, scale, child) => Opacity(
        // elasticOut overshoots past 1; clamp so Opacity stays legal.
        opacity: ((scale - 0.6) / 0.4).clamp(0.0, 1.0),
        child: Transform.scale(scale: scale, child: child),
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            height: 190,
            width: 190,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: style.accent.withValues(alpha: 0.10),
            ),
          ),
          Container(
            height: 150,
            width: 150,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: style.accent.withValues(alpha: 0.16),
            ),
          ),
          _Disc(color: style.accent, icon: style.icon),
        ],
      ),
    );
  }
}

/// The 110px centre disc used by both the scanning and revealed states.
class _Disc extends StatelessWidget {
  const _Disc({required this.icon, required this.color});

  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 110,
      width: 110,
      decoration: BoxDecoration(shape: BoxShape.circle, color: color),
      child: Icon(icon, color: AppColors.onBrand, size: 46),
    );
  }
}

// ─── Copy + result body ──────────────────────────────────────────────────────

class _ScanningCaption extends StatelessWidget {
  const _ScanningCaption();

  @override
  Widget build(BuildContext context) {
    return Column(
      key: const ValueKey('scanning'),
      children: [
        Text('Checking your phone…', style: AppTypography.titleMd),
        const SizedBox(height: 6),
        Text(
          'Looking for NFC hardware and card-emulation (HCE) support.',
          textAlign: TextAlign.center,
          style: AppTypography.caption,
        ),
      ],
    );
  }
}

/// Headline + the literal diagnostic line + explanation + capability breakdown.
class _ResultBody extends StatelessWidget {
  const _ResultBody({super.key, required this.cap, this.linkCard});

  final NfcCapability cap;

  /// The phone-link card, shown only when this phone can tap (hceReady).
  final Widget? linkCard;

  @override
  Widget build(BuildContext context) {
    final style = _readinessStyle(cap.readiness);
    return Column(
      children: [
        Entrance(child: Text(style.headline, style: AppTypography.headingMd)),
        const SizedBox(height: AppSpacing.sm),
        // The machine-truth line, verbatim per the PSD-104 acceptance example.
        Entrance(
          delay: const Duration(milliseconds: 60),
          child: Container(
            padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.md, vertical: 5),
            decoration: BoxDecoration(
              color: style.accent.withValues(alpha: 0.10),
              borderRadius: AppRadius.brSm,
            ),
            child: Text(
              style.diagnostic,
              textAlign: TextAlign.center,
              style: AppTypography.caption.copyWith(
                fontFamily: AppTypography.mono,
                color: style.accent,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        Entrance(
          delay: const Duration(milliseconds: 120),
          child: Text(
            style.explanation,
            textAlign: TextAlign.center,
            style: AppTypography.bodyMd.copyWith(color: AppColors.inkMuted),
          ),
        ),
        const SizedBox(height: AppSpacing.xl),
        if (linkCard != null) ...[
          Entrance(
            delay: const Duration(milliseconds: 150),
            child: linkCard!,
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        Entrance(
          delay: const Duration(milliseconds: 180),
          child: _CapabilityCard(cap: cap),
        ),
        if (linkCard != null) ...[
          const SizedBox(height: AppSpacing.lg),
          Entrance(
            delay: const Duration(milliseconds: 240),
            // Honest: TapTrace readers need a firmware update to read phones.
            child: Text(
              'Phone tapping is coming to TapTrace readers. Hold your phone '
              'unlocked, NFC on. If a reader doesn’t respond to it, tap your '
              'MovIO card.',
              textAlign: TextAlign.center,
              style: AppTypography.caption,
            ),
          ),
        ],
      ],
    );
  }
}

/// The three raw facts behind the verdict, so the result never feels like
/// magic: hardware, toggle, HCE — each with its own honest chip.
class _CapabilityCard extends StatelessWidget {
  const _CapabilityCard({required this.cap});

  final NfcCapability cap;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.brLg,
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        children: [
          _CapabilityRow(
            label: 'NFC hardware',
            chip: cap.hasHardware
                ? const _Chip.good('Present')
                : const _Chip.absent('Not found'),
          ),
          const Divider(height: 1, color: AppColors.lineSoft),
          _CapabilityRow(
            label: 'NFC turned on',
            chip: cap.enabled
                ? const _Chip.good('On')
                : cap.hasHardware
                    ? const _Chip.fixable('Off')
                    : const _Chip.absent('—'),
          ),
          const Divider(height: 1, color: AppColors.lineSoft),
          _CapabilityRow(
            label: 'Card emulation (HCE)',
            chip: switch (cap.hceSupported) {
              true => const _Chip.good('Supported'),
              false => const _Chip.absent('Not supported'),
              null => const _Chip.fixable('Couldn’t confirm'),
            },
          ),
        ],
      ),
    );
  }
}

class _CapabilityRow extends StatelessWidget {
  const _CapabilityRow({required this.label, required this.chip});

  final String label;
  final Widget chip;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
      child: Row(
        children: [
          Expanded(child: Text(label, style: AppTypography.bodyMd)),
          chip,
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip.good(this.text)
      : bg = AppColors.brand50,
        fg = AppColors.brand700,
        icon = Icons.check_rounded;

  const _Chip.fixable(this.text)
      : bg = AppColors.warningContainer,
        fg = AppColors.onWarningContainer,
        icon = Icons.priority_high_rounded;

  const _Chip.absent(this.text)
      : bg = AppColors.lineSoft,
        fg = AppColors.inkMuted,
        icon = Icons.close_rounded;

  final String text;
  final Color bg;
  final Color fg;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: 3),
      decoration: ShapeDecoration(color: bg, shape: const StadiumBorder()),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: fg),
          const SizedBox(width: 4),
          Text(
            text,
            style: AppTypography.caption.copyWith(
              color: fg,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

// ─── Phone link card ─────────────────────────────────────────────────────────

/// Whether a tap with this phone resolves to this account, in plain words.
class _PhoneLinkCard extends StatelessWidget {
  const _PhoneLinkCard({required this.link, required this.busy, this.error});

  final PhoneLinkStatus? link;
  final bool busy;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final (
      IconData icon,
      Color accent,
      String title,
      String body,
    ) = switch (link?.state) {
      PhoneLinkState.thisPhone => (
        Icons.verified_rounded,
        AppColors.brand600,
        'This phone is linked',
        link!.linkedAt != null
            ? 'Since ${formatDay(link!.linkedAt!.toLocal())}. A tap with it '
                  'boards you and uses your Transit Credit.'
            : 'A tap with it boards you and uses your Transit Credit.',
      ),
      PhoneLinkState.otherPhone => (
        Icons.phonelink_erase_rounded,
        AppColors.warning,
        'Linked to another phone',
        'Your account taps with a different phone (or this one before the '
            'app was reinstalled). Linking this phone turns the other off.',
      ),
      PhoneLinkState.notLinked => (
        Icons.add_link_rounded,
        AppColors.brand600,
        'Not linked yet',
        'Link this phone so a tap on TapTrace is charged to your account. '
            'One phone per account; your card keeps working too.',
      ),
      null => (
        Icons.link_rounded,
        AppColors.inkMuted,
        busy ? 'Checking your account…' : 'Couldn’t check your account',
        busy
            ? 'Looking up whether this phone is linked.'
            : 'Check your connection, then try again.',
      ),
    };

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: 0.06),
        borderRadius: AppRadius.brLg,
        border: Border.all(color: accent.withValues(alpha: 0.25)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: accent, size: 22),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppTypography.titleMd),
                const SizedBox(height: 4),
                Text(
                  body,
                  style: AppTypography.bodyMd.copyWith(
                    color: AppColors.inkMuted,
                  ),
                ),
                if (error != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    error!,
                    style: AppTypography.caption.copyWith(
                      color: AppColors.error,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ─── Per-readiness presentation ──────────────────────────────────────────────

class _ReadinessStyle {
  const _ReadinessStyle({
    required this.accent,
    required this.icon,
    required this.headline,
    required this.diagnostic,
    required this.explanation,
  });

  final Color accent;
  final IconData icon;
  final String headline;

  /// The literal capability report (PSD-104's acceptance example strings).
  final String diagnostic;
  final String explanation;
}

_ReadinessStyle _readinessStyle(NfcReadiness readiness) {
  switch (readiness) {
    case NfcReadiness.hceReady:
      return const _ReadinessStyle(
        accent: AppColors.brand600,
        icon: Icons.check_rounded,
        headline: 'Your phone can tap to board',
        diagnostic: 'NFC available — HCE mode supported',
        explanation:
            'Link it to your account, then hold it to the TapTrace reader on '
            'a shuttle: one Transit Credit is deducted from your wallet.',
      );
    case NfcReadiness.nfcOff:
      return const _ReadinessStyle(
        accent: AppColors.warning,
        icon: Icons.nfc_rounded,
        headline: 'Almost there — NFC is off',
        diagnostic: 'NFC hardware found — currently turned off',
        explanation:
            'Turn NFC on in your phone’s settings. We’ll re-check '
            'automatically the moment you come back.',
      );
    case NfcReadiness.cardOnly:
      return const _ReadinessStyle(
        accent: AppColors.inkMuted,
        icon: Icons.credit_card_rounded,
        headline: 'You’ll board with a card',
        diagnostic: 'NFC available — HCE not supported — physical card required',
        explanation:
            'This phone can’t emulate a transit card, so you’ll tap a '
            'physical MovIO card instead. Everything else works normally.',
      );
    case NfcReadiness.noNfc:
      return const _ReadinessStyle(
        accent: AppColors.inkMuted,
        icon: Icons.credit_card_rounded,
        headline: 'You’ll board with a card',
        diagnostic: 'NFC not available — physical card required',
        explanation:
            'No NFC on this phone — and that’s fine: you’ll tap a physical '
            'MovIO card at the door. Every other feature works without NFC.',
      );
  }
}
