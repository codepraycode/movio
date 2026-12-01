import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_radius.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_system_ui.dart';
import '../../../core/theme/app_typography.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/app_background.dart';
import '../../../shared/widgets/entrance.dart';
import '../../../shared/widgets/list_states.dart';
import '../../../shared/widgets/screen_header.dart';
import '../../../shared/widgets/vehicle_marker.dart';
import '../../auth/state/auth_provider.dart';
import '../data/trips_history_repository.dart';

/// "My trips" (MOB-7 companion): the student's boarding history — every trip
/// they tapped onto, with the vehicle, driver, route and times. One tap-in is
/// one Transit Credit, so this doubles as the account of where credits went.
class MyTripsScreen extends StatefulWidget {
  const MyTripsScreen({super.key});

  @override
  State<MyTripsScreen> createState() => _MyTripsScreenState();
}

class _MyTripsScreenState extends State<MyTripsScreen> {
  final TripsHistoryRepository _repo = TripsHistoryRepository();

  List<BoardedTrip>? _trips;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final token = context.read<AuthProvider>().token;
    if (token == null) return;
    try {
      final trips = await _repo.myTrips(token);
      if (!mounted) return;
      setState(() {
        _trips = trips;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Couldn’t load your trips');
    }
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
                const ScreenHeader(title: 'My trips'),
                Expanded(child: _buildBody()),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildBody() {
    final trips = _trips;

    if (_error != null && trips == null) {
      return ListMessage(
        icon: Icons.cloud_off_rounded,
        title: _error!,
        body: 'Pull down to try again.',
        onRefresh: _load,
      );
    }
    if (trips == null) return const ListLoading();
    if (trips.isEmpty) {
      return ListMessage(
        icon: Icons.directions_bus_rounded,
        title: 'No trips yet',
        body:
            'When you board a shuttle, every trip shows up here with its '
            'vehicle, driver and route.',
        onRefresh: _load,
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      color: AppColors.brand600,
      backgroundColor: AppColors.surface,
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppSpacing.page),
        itemCount: trips.length,
        separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.md),
        itemBuilder: (context, i) => Entrance(
          // Stagger only the first screenful; later rows appear instantly.
          delay: Duration(milliseconds: 50 * (i < 8 ? i : 0)),
          child: _TripCard(trip: trips[i]),
        ),
      ),
    );
  }
}

// ─── Trip card ───────────────────────────────────────────────────────────────

class _TripCard extends StatelessWidget {
  const _TripCard({required this.trip});

  final BoardedTrip trip;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.brLg,
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                height: 42,
                width: 42,
                decoration: const BoxDecoration(
                  color: AppColors.brand100,
                  borderRadius: AppRadius.brMd,
                ),
                child: Icon(vehicleIcon(trip.vehicleType),
                    size: 22, color: AppColors.brand900),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      trip.routeName ?? '${vehicleLabel(trip.vehicleType)} ride',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.titleMd,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${trip.plateNumber} · ${trip.driverName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.caption,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              trip.isAboard
                  ? const _AboardBadge()
                  : Text(
                      '−1 credit',
                      style: AppTypography.dataMd.copyWith(
                        fontSize: 13,
                        color: AppColors.inkMuted,
                      ),
                    ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          const Divider(height: 1, color: AppColors.lineSoft),
          const SizedBox(height: AppSpacing.md),
          _TimeRow(label: 'Tapped in', time: trip.boardedAt),
          const SizedBox(height: AppSpacing.xs),
          if (trip.alightedAt != null)
            _TimeRow(label: 'Tapped out', time: trip.alightedAt!)
          else
            Text(
              trip.isAboard ? 'Still aboard' : 'Trip ended before tap-out',
              style: AppTypography.caption,
            ),
        ],
      ),
    );
  }
}

class _TimeRow extends StatelessWidget {
  const _TimeRow({required this.label, required this.time});

  final String label;
  final DateTime time;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Text(label, style: AppTypography.caption),
        const SizedBox(width: AppSpacing.md),
        Expanded(
          child: Text(
            formatDayTime(time),
            textAlign: TextAlign.end,
            style: AppTypography.caption.copyWith(
              fontFamily: AppTypography.mono,
              color: AppColors.ink,
            ),
          ),
        ),
      ],
    );
  }
}

/// Small live badge for a boarding that's still open on an active trip.
class _AboardBadge extends StatelessWidget {
  const _AboardBadge();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: const ShapeDecoration(
        color: AppColors.brand100,
        shape: StadiumBorder(),
      ),
      child: Text(
        'Aboard',
        style: AppTypography.caption.copyWith(
          color: AppColors.brand900,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

