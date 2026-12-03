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
import '../../../shared/widgets/app_background.dart';
import '../../../shared/widgets/app_snackbar.dart';
import '../../../shared/widgets/entrance.dart';
import '../../../shared/widgets/primary_button.dart';
import '../../auth/state/auth_provider.dart';
import '../data/nfc_capability_service.dart';
import '../data/phone_link_repository.dart';
import 'nfc_setup_screen.dart';

/// "Ways to board": everything that boards on this account, and how to add more.
///
///  - the MovIO card (linked by staff at the transport desk; shown as its last 4
///    characters only), or how to get one;
///  - Phone Pass: this phone acting as a MovIO card (Android HCE). Set up and
///    managed on [NfcSetupScreen];
///  - the rule students ask about: one credit per trip, later taps are free.
///
/// Opened from Home's "Board a trip" card and Profile.
class WaysToBoardScreen extends StatefulWidget {
  WaysToBoardScreen({
    super.key,
    PhoneLinkRepository? phoneLink,
    this.probe,
    this.authToken,
    this.username,
    this.openPhonePass,
  }) : phoneLink = phoneLink ?? PhoneLinkRepository();

  final PhoneLinkRepository phoneLink;

  /// Test seam: the phone's NFC capability. Defaults to [NfcCapabilityService.probe].
  final Future<NfcCapability> Function()? probe;

  /// Test seam: the session token. Defaults to [AuthProvider.token].
  final String? authToken;

  /// Test seam: the username named in "how to get a card". Defaults to the
  /// signed-in user's.
  final String? username;

  /// Test seam: what "Set up Phone Pass" opens. Defaults to [NfcSetupScreen].
  final Future<void> Function(BuildContext context)? openPhonePass;

  @override
  State<WaysToBoardScreen> createState() => _WaysToBoardScreenState();
}

class _WaysToBoardScreenState extends State<WaysToBoardScreen> {
  MyCredentials? _creds;
  NfcReadiness? _readiness;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final token = widget.authToken ?? context.read<AuthProvider>().token;
    if (token == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    // The capability check is local and near-instant; ask both at once.
    final probe = (widget.probe ?? NfcCapabilityService().probe)().then(
      (c) => c.readiness,
      onError: (_) => NfcReadiness.noNfc,
    );
    try {
      final creds = await widget.phoneLink.credentials(token);
      final readiness = await probe;
      if (!mounted) return;
      setState(() {
        _creds = creds;
        _readiness = readiness;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Couldn’t load your account.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openPhonePass() async {
    HapticFeedback.selectionClick();
    if (widget.openPhonePass != null) {
      await widget.openPhonePass!(context);
    } else {
      final setupDone = await NfcCapabilityService().isSetupDone();
      if (!mounted) return;
      final finished = await Navigator.of(context).push<bool>(
        MaterialPageRoute(
          builder: (_) => NfcSetupScreen(statusMode: setupDone),
        ),
      );
      if (finished == true && mounted) {
        AppSnackbar.success(context, 'Phone Pass is set up on this phone');
      }
    }
    if (mounted) _load(); // linked, moved or unlinked: show the new state
  }

  /// Phone Pass can be set up here: the phone can emulate a card (or only
  /// needs NFC switched on), and this phone isn't the account's Phone Pass yet.
  bool get _canOfferPhonePass =>
      (_readiness == NfcReadiness.hceReady ||
          _readiness == NfcReadiness.nfcOff) &&
      _creds?.phone.state != PhoneLinkState.thisPhone;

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
                const _Header(title: 'Ways to board'),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: _load,
                    color: AppColors.brand700,
                    child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(
                        parent: BouncingScrollPhysics(),
                      ),
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.page,
                        AppSpacing.lg,
                        AppSpacing.page,
                        AppSpacing.xl,
                      ),
                      children: _body(),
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

  List<Widget> _body() {
    if (_loading && _creds == null) {
      return const [
        SizedBox(height: 120),
        Center(child: CircularProgressIndicator(color: AppColors.brand600)),
      ];
    }
    if (_creds == null) {
      return [
        const SizedBox(height: 80),
        const Icon(Icons.cloud_off_rounded, size: 40, color: AppColors.inkMuted),
        const SizedBox(height: AppSpacing.md),
        Text(
          _error ?? 'Couldn’t load your account.',
          textAlign: TextAlign.center,
          style: AppTypography.bodyMd.copyWith(color: AppColors.inkMuted),
        ),
        const SizedBox(height: AppSpacing.lg),
        Center(
          child: TextButton.icon(
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded, color: AppColors.brand700),
            label: Text(
              'Try again',
              style: AppTypography.button.copyWith(color: AppColors.brand700),
            ),
          ),
        ),
      ];
    }

    final creds = _creds!;
    final username =
        widget.username ?? context.read<AuthProvider>().user?.username;
    return [
      Entrance(
        child: Text(
          'Tap any of these on the TapTrace reader by the door. One credit '
          'pays for the trip; tapping again on the same trip is free.',
          style: AppTypography.bodyMd.copyWith(color: AppColors.inkMuted),
        ),
      ),
      const SizedBox(height: AppSpacing.xl),
      const _SectionLabel('Linked to your account'),
      const SizedBox(height: AppSpacing.sm),
      Entrance(
        delay: const Duration(milliseconds: 60),
        child: _CredentialTile(
          icon: Icons.credit_card_rounded,
          title: creds.card != null ? 'MovIO card' : 'No card yet',
          subtitle: creds.card != null
              ? '•••• ${creds.card!.uidHint}'
                    '${creds.card!.linkedAt != null ? ' · linked ${formatDay(creds.card!.linkedAt!.toLocal())}' : ''}'
              : 'Get a MovIO card at the transport desk. Staff link it to '
                    '${username != null ? '@$username' : 'your account'}.',
          chip: creds.card != null
              ? const _Chip.good('Active')
              : const _Chip.absent('Not linked'),
        ),
      ),
      const SizedBox(height: AppSpacing.sm),
      Entrance(
        delay: const Duration(milliseconds: 100),
        child: _phonePassTile(creds.phone),
      ),
      if (_canOfferPhonePass) ...[
        const SizedBox(height: AppSpacing.xl),
        Entrance(
          delay: const Duration(milliseconds: 140),
          child: _PhonePassOffer(
            moving: creds.phone.state == PhoneLinkState.otherPhone,
            onPressed: _openPhonePass,
          ),
        ),
      ],
      if (_readiness == NfcReadiness.cardOnly ||
          _readiness == NfcReadiness.noNfc) ...[
        const SizedBox(height: AppSpacing.lg),
        Text(
          'This phone can’t be a Phone Pass (it can’t act as a card). '
          'Your MovIO card works on every reader.',
          textAlign: TextAlign.center,
          style: AppTypography.caption,
        ),
      ],
      const SizedBox(height: AppSpacing.xl),
      // Honest: readers read phones only from firmware 12.2 on.
      Text(
        'Phone Pass is coming to TapTrace readers. If a reader doesn’t '
        'respond to your phone, tap your MovIO card.',
        textAlign: TextAlign.center,
        style: AppTypography.caption,
      ),
    ];
  }

  Widget _phonePassTile(PhoneLinkStatus phone) {
    final since = phone.linkedAt != null
        ? ' · since ${formatDay(phone.linkedAt!.toLocal())}'
        : '';
    return switch (phone.state) {
      PhoneLinkState.thisPhone => _CredentialTile(
        icon: Icons.contactless_rounded,
        title: 'Phone Pass',
        subtitle: 'This phone$since',
        chip: const _Chip.good('Active'),
        onTap: _openPhonePass,
      ),
      PhoneLinkState.otherPhone => _CredentialTile(
        icon: Icons.contactless_rounded,
        title: 'Phone Pass',
        subtitle: 'On another phone$since',
        chip: const _Chip.warn('Other phone'),
        onTap: _openPhonePass,
      ),
      PhoneLinkState.notLinked => const _CredentialTile(
        icon: Icons.contactless_rounded,
        title: 'Phone Pass',
        subtitle: 'Not set up',
        chip: _Chip.absent('Off'),
      ),
    };
  }
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

class _Header extends StatelessWidget {
  const _Header({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.page,
        0,
      ),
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
                child: const Icon(
                  Icons.arrow_back_rounded,
                  size: 20,
                  color: AppColors.ink,
                ),
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(child: Text(title, style: AppTypography.headingMd)),
        ],
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Text(
      text.toUpperCase(),
      style: AppTypography.label.copyWith(color: AppColors.inkMuted),
    );
  }
}

/// One way to board: icon, what it is, its detail line and a status chip.
class _CredentialTile extends StatelessWidget {
  const _CredentialTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.chip,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Widget chip;
  final VoidCallback? onTap;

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
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Row(
            children: [
              Container(
                height: 44,
                width: 44,
                decoration: const BoxDecoration(
                  color: AppColors.brand50,
                  borderRadius: AppRadius.brMd,
                ),
                child: Icon(icon, color: AppColors.brand700, size: 24),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: AppTypography.titleMd),
                    const SizedBox(height: 2),
                    Text(subtitle, style: AppTypography.caption),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              chip,
              if (onTap != null) ...[
                const SizedBox(width: 4),
                const Icon(
                  Icons.chevron_right_rounded,
                  size: 20,
                  color: AppColors.inkMuted,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// The call to action: make this phone a Phone Pass (or move it here).
class _PhonePassOffer extends StatelessWidget {
  const _PhonePassOffer({required this.moving, required this.onPressed});

  final bool moving;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.brand50,
        borderRadius: AppRadius.brLg,
        border: Border.all(color: AppColors.brand200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.phone_android_rounded,
                color: AppColors.brand700,
                size: 22,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  moving ? 'Move Phone Pass here' : 'Board with your phone',
                  style: AppTypography.titleMd,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            moving
                ? 'Your Phone Pass is on another phone. Move it to this one; '
                      'the other phone stops boarding at once.'
                : 'Turn this phone into your MovIO card: hold it, unlocked, '
                      'to the reader. Your card keeps working too.',
            style: AppTypography.bodyMd.copyWith(color: AppColors.brand800),
          ),
          const SizedBox(height: AppSpacing.lg),
          SizedBox(
            width: double.infinity,
            child: PrimaryButton(
              label: moving ? 'Move Phone Pass' : 'Set up Phone Pass',
              icon: Icons.contactless_rounded,
              onPressed: onPressed,
            ),
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip.good(this.text)
    : bg = AppColors.brand50,
      fg = AppColors.brand700;

  const _Chip.warn(this.text)
    : bg = AppColors.warningContainer,
      fg = AppColors.onWarningContainer;

  const _Chip.absent(this.text) : bg = AppColors.lineSoft, fg = AppColors.inkMuted;

  final String text;
  final Color bg;
  final Color fg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: 3),
      decoration: ShapeDecoration(color: bg, shape: const StadiumBorder()),
      child: Text(
        text,
        style: AppTypography.caption.copyWith(
          color: fg,
          fontSize: 11,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
