import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../../core/config/env.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_radius.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_system_ui.dart';
import '../../../core/theme/app_typography.dart';
import '../../../shared/widgets/vehicle_marker.dart';
import '../../auth/state/auth_provider.dart';
import '../data/campus_geo.dart';
import '../data/freshness.dart';
import '../data/tracking_repository.dart';
import '../data/user_location.dart';

// "You are here". Blue, because nothing else on the map is.
const Color _userBlue = Color(0xFF2563EB);

/// Socket payload from the backend `location:update` event.
class LocationUpdate {
  final String tripId;
  final double latitude;
  final double longitude;

  LocationUpdate({
    required this.tripId,
    required this.latitude,
    required this.longitude,
  });

  LatLng get latLng => LatLng(latitude, longitude);

  factory LocationUpdate.fromJson(Map<String, dynamic> json) {
    double toD(dynamic v) =>
        v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
    return LocationUpdate(
      tripId: json['trip_id'] as String,
      latitude: toD(json['latitude']),
      longitude: toD(json['longitude']),
    );
  }
}

/// One tracked vehicle: its metadata plus a smoothly-interpolated position. All
/// vehicles share a single ticker; each stores a from→to segment with a start
/// time so its marker glides between GPS pings instead of teleporting.
class _VehicleTrack {
  _VehicleTrack({
    required this.meta,
    required LatLng position,
    required this.lastUpdateAt,
  }) : _from = position,
       _to = position,
       _start = DateTime.now(),
       _dur = const Duration(milliseconds: 1);

  ActiveTrip meta;
  LatLng _from;
  LatLng _to;
  DateTime _start;
  Duration _dur;
  DateTime lastUpdateAt;

  LatLng get target => _to;

  LatLng positionAt(DateTime now) {
    final ms = _dur.inMilliseconds;
    if (ms <= 0) return _to;
    final raw = (now.difference(_start).inMilliseconds / ms).clamp(0.0, 1.0);
    final t = Curves.easeInOut.transform(raw);
    return LatLng(
      _from.latitude + (_to.latitude - _from.latitude) * t,
      _from.longitude + (_to.longitude - _from.longitude) * t,
    );
  }

  void moveTo(LatLng destination, DateTime now) {
    _from = positionAt(now);
    _to = destination;
    _start = now;
    _dur = const Duration(milliseconds: 900);
    lastUpdateAt = now;
  }
}

/// Campus live map: shows **every active vehicle** on campus at once. The map is
/// for *reading* — pan/zoom freely; tapping a vehicle opens an info panel for it,
/// tapping the map dismisses it. Positions stream over Socket.io; the roster is
/// seeded and reconciled from `GET /tracking/active`.
class LiveMapScreen extends StatefulWidget {
  final String socketUrl;
  final UserLocationSource location;

  LiveMapScreen({super.key, String? socketUrl, UserLocationSource? location})
    : socketUrl = socketUrl ?? Env.socketUrl,
      location = location ?? GeolocatorLocationSource();

  @override
  State<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends State<LiveMapScreen>
    with SingleTickerProviderStateMixin {
  final MapController _mapController = MapController();
  final TrackingRepository _repo = TrackingRepository();

  late io.Socket _socket;
  final Map<String, _VehicleTrack> _tracks = {};

  // Trips announced via `trip:started` that have no GPS fix yet — promoted to a
  // real track the moment their first `location:update` arrives.
  final Map<String, ActiveTrip> _pendingTrips = {};
  String? _selectedTripId;

  bool _loading = true;
  bool _connected = false;
  String? _error;
  bool _firstFitDone = false;
  bool _tileError = false; // map tiles failed to load (offline / OSM blocked)
  int _tileEpoch = 0; // bump to force the tile layer to remount and retry
  bool _disposed = false; // guards late socket/timer callbacks during teardown
  Timer? _pollTimer;
  Timer? _clock;
  Timer? _refreshDebounce;

  // The user's own position. Asked for only when they tap the locate button, except
  // when they already said yes before, which is picked up quietly.
  StreamSubscription<UserFix>? _fixSub;
  UserFix? _me;
  LocationStatus _locStatus = LocationStatus.idle;
  bool _flyToMeWhenReady = false; // set by the button, cleared by the first fix
  bool _locNoticeDismissed = false;

  // Drives both marker interpolation and the selected-pin pulse.
  late final AnimationController _ticker;

  // Zoom limits. Any zoom used to frame vehicles must sit between min and max:
  // asking for a fit with a maximum below the minimum throws.
  // _minZoom 16: the campus fence is ~1420 px tall at zoom 16 but only ~710 px
  // at 15, which is shorter than a phone screen (the fence then throws). 16 fits
  // every phone with room to spare. Don't lower it without redoing that sum.
  static const double _minZoom = 16.0;
  static const double _maxZoom = 19.0;
  static const double _focusZoom = 18.0;
  static const double _homeZoom =
      18.5; // where the map opens, and "reset" returns

  // Southgate — where the camera starts.
  static const LatLng _southgateCenter = LatLng(7.303739, 5.138726);

  // FUTA campus fence — the camera is hard-locked inside this box (see
  // cameraConstraint below). Edit these two corners to widen/narrow it.
  final LatLngBounds _futaBounds = LatLngBounds(
    const LatLng(7.31914, 5.15525), // NE corner - Top
    const LatLng(7.28887, 5.10894), // SW corner - Bottom
  );

  @override
  void initState() {
    super.initState();
    _ticker = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 1),
    )..repeat();

    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      // Re-render so ages, states and the "reporting now" count keep moving.
      if (!_disposed && mounted && _tracks.isNotEmpty) setState(() {});
    });

    _loadRoster();
    _initSocket();
    _resumeLocationQuietly();

    // Reconcile the roster periodically (new/ended trips, passenger counts).
    _pollTimer = Timer.periodic(
      const Duration(seconds: 20),
      (_) => _loadRoster(silent: true),
    );
  }

  @override
  void dispose() {
    // Set first: disconnect() below fires socket callbacks synchronously, and
    // those must not call setState on an element that's already being unmounted.
    _disposed = true;
    _pollTimer?.cancel();
    _clock?.cancel();
    _refreshDebounce?.cancel();
    _fixSub?.cancel();
    _socket.clearListeners();
    _socket.dispose();
    _ticker.dispose();
    _mapController.dispose();
    super.dispose();
  }

  // ─── Data ─────────────────────────────────────────────────────────────────

  Future<void> _loadRoster({bool silent = false}) async {
    final token = context.read<AuthProvider>().token;
    if (token == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    try {
      final trips = await _repo.activeTrips(token);
      if (!mounted) return;
      final now = DateTime.now();
      setState(() {
        // Drop pending (no-GPS-yet) trips the server no longer lists — covers a
        // trip:ended broadcast missed while briefly disconnected.
        final allIds = trips.map((t) => t.tripId).toSet();
        _pendingTrips.removeWhere((id, _) => !allIds.contains(id));
        final activeIds = <String>{};
        for (final t in trips) {
          if (!t.hasLocation) {
            // Running, but no GPS fix yet: counted, and drawn once a fix arrives.
            if (!_tracks.containsKey(t.tripId)) _pendingTrips[t.tripId] = t;
            continue;
          }
          _pendingTrips.remove(t.tripId);
          activeIds.add(t.tripId);
          final pos = LatLng(t.latitude!, t.longitude!);
          final existing = _tracks[t.tripId];
          if (existing == null) {
            _tracks[t.tripId] = _VehicleTrack(
              meta: t,
              position: pos,
              lastUpdateAt: t.lastLocationAt ?? now,
            );
          } else {
            existing.meta = t; // refresh capacity / passenger count / status
            // If the socket missed pings, the roster has a newer position.
            final fixAt = t.lastLocationAt;
            if (fixAt != null && fixAt.isAfter(existing.lastUpdateAt)) {
              existing.moveTo(pos, now);
              existing.lastUpdateAt = fixAt;
            }
          }
        }
        _tracks.removeWhere((id, _) => !activeIds.contains(id));
        if (_selectedTripId != null && !_tracks.containsKey(_selectedTripId)) {
          _selectedTripId = null;
        }
        _loading = false;
        _error = null;
      });
      _maybeFitAll();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (!silent) _error = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (!silent) _error = 'Could not load the live map';
      });
    }
  }

  void _initSocket() {
    // Backend socketAuth accepts (and will eventually require) a JWT in the
    // handshake — send it now so tightening the server later won't break us.
    final token = context.read<AuthProvider>().token;
    _socket = io.io(
      widget.socketUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': ?token})
          .disableAutoConnect()
          .build(),
    );
    _socket.connect();
    _socket.onConnect((_) {
      if (!_disposed && mounted) setState(() => _connected = true);
    });
    _socket.onDisconnect((_) {
      if (!_disposed && mounted) setState(() => _connected = false);
    });
    _socket.onConnectError((_) {
      if (!_disposed && mounted) setState(() => _connected = false);
    });

    _socket.on('location:update', (data) {
      if (_disposed || data == null) return;
      final update = LocationUpdate.fromJson(data as Map<String, dynamic>);
      final track = _tracks[update.tripId];
      if (track != null) {
        track.moveTo(update.latLng, DateTime.now());
        // No setState needed: the ticker rebuilds the marker layer every frame.
        return;
      }
      final pending = _pendingTrips.remove(update.tripId);
      if (pending != null) {
        // First GPS fix for a trip announced via `trip:started` — it becomes a
        // visible marker right now, no roster round-trip needed.
        setState(() {
          _tracks[update.tripId] = _VehicleTrack(
            meta: pending,
            position: update.latLng,
            lastUpdateAt: DateTime.now(),
          );
          _loading = false;
        });
        _maybeFitAll();
        return;
      }
      // A trip we don't know at all (started before this screen opened and the
      // roster hasn't caught it) — pull a fresh roster soon.
      _scheduleRosterRefresh();
    });

    // Trip lifecycle, live. `trip:started` carries the same row shape as
    // GET /tracking/active, so the roster grows without an extra fetch.
    _socket.on('trip:started', (data) {
      if (_disposed || data == null) return;
      final trip = ActiveTrip.fromJson(data as Map<String, dynamic>);
      if (_tracks.containsKey(trip.tripId)) return;
      if (trip.hasLocation) {
        setState(() {
          _tracks[trip.tripId] = _VehicleTrack(
            meta: trip,
            position: LatLng(trip.latitude!, trip.longitude!),
            lastUpdateAt: trip.lastLocationAt ?? DateTime.now(),
          );
        });
        _maybeFitAll();
      } else {
        // No GPS fix yet — hold it until its first location:update.
        _pendingTrips[trip.tripId] = trip;
      }
    });

    _socket.on('trip:ended', (data) {
      if (_disposed || data == null) return;
      final tripId = (data as Map<String, dynamic>)['trip_id'] as String?;
      if (tripId == null) return;
      _pendingTrips.remove(tripId);
      if (!_tracks.containsKey(tripId)) return;
      setState(() {
        _tracks.remove(tripId);
        if (_selectedTripId == tripId) _selectedTripId = null;
      });
    });

    // Live occupancy: a student tapped in or out. Updates the count shown in
    // the info sheet instantly instead of waiting for the 20s roster poll.
    _socket.on('trip:passengers', (data) {
      if (_disposed || data == null) return;
      final map = data as Map<String, dynamic>;
      final tripId = map['trip_id'] as String?;
      final count = map['passenger_count'];
      if (tripId == null || count is! num) return;
      final track = _tracks[tripId];
      if (track != null) {
        setState(() {
          track.meta = track.meta.copyWith(passengerCount: count.toInt());
        });
      } else if (_pendingTrips.containsKey(tripId)) {
        _pendingTrips[tripId] = _pendingTrips[tripId]!.copyWith(
          passengerCount: count.toInt(),
        );
      }
    });
  }

  void _scheduleRosterRefresh() {
    if (_refreshDebounce?.isActive ?? false) return;
    _refreshDebounce = Timer(
      const Duration(seconds: 2),
      () => _loadRoster(silent: true),
    );
  }

  // ─── Camera ───────────────────────────────────────────────────────────────

  void _maybeFitAll() {
    if (_firstFitDone) return;
    final points = _onMapPoints();
    if (points.isEmpty) return;
    _firstFitDone = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (points.length == 1) {
        _mapController.move(points.first, _focusZoom);
      } else {
        _mapController.fitCamera(
          CameraFit.coordinates(
            coordinates: points,
            padding: const EdgeInsets.all(64),
            maxZoom: _focusZoom,
          ),
        );
      }
    });
  }

  /// Top-right button: put the map back the way it opened. Turns it to north
  /// first, then frames the vehicles on campus, or returns to Southgate at the
  /// opening zoom when there are none (so the button always does something).
  void _resetView() {
    HapticFeedback.selectionClick();
    // Rotate first: fitCamera frames the points for the *current* rotation.
    _mapController.rotate(0);
    final points = _onMapPoints();
    if (points.isEmpty) {
      _mapController.move(_southgateCenter, _homeZoom);
    } else if (points.length == 1) {
      _mapController.move(points.first, _focusZoom);
    } else {
      _mapController.fitCamera(
        CameraFit.coordinates(
          coordinates: points,
          padding: const EdgeInsets.all(64),
          maxZoom: _focusZoom,
        ),
      );
    }
  }

  /// Vehicle positions the camera can show: the map can't scroll past the campus
  /// fence, so a vehicle outside it must not be framed.
  List<LatLng> _onMapPoints() =>
      _tracks.values.map((t) => t.target).where(isOnCampus).toList();

  // ─── The user's own location ──────────────────────────────────────────────

  Future<void> _resumeLocationQuietly() async {
    final access = await widget.location.access(prompt: false);
    if (!mounted || access != LocationAccess.granted) return;
    _listenToFixes();
  }

  Future<void> _onLocateTap() async {
    HapticFeedback.selectionClick();
    setState(() => _locNoticeDismissed = false);
    final me = _me;
    if (_locStatus == LocationStatus.ready && me != null) {
      // Off campus: the notice already says so, and the map can't go there.
      if (isOnCampus(me.point)) _mapController.move(me.point, _focusZoom);
      return;
    }
    final access = await widget.location.access(prompt: true);
    if (!mounted) return;
    switch (access) {
      case LocationAccess.granted:
        _flyToMeWhenReady = true;
        _listenToFixes();
      case LocationAccess.denied:
        setState(() => _locStatus = LocationStatus.denied);
      case LocationAccess.deniedForever:
        setState(() => _locStatus = LocationStatus.deniedForever);
      case LocationAccess.serviceOff:
        setState(() => _locStatus = LocationStatus.serviceOff);
      case LocationAccess.undecided:
        setState(() => _locStatus = LocationStatus.unavailable);
    }
  }

  void _listenToFixes() {
    _fixSub?.cancel();
    setState(
      () => _locStatus = _me == null
          ? LocationStatus.locating
          : LocationStatus.ready,
    );
    _fixSub = widget.location.fixes().listen(
      (fix) {
        if (!mounted) return;
        setState(() {
          _me = fix;
          _locStatus = LocationStatus.ready;
        });
        if (_flyToMeWhenReady) {
          _flyToMeWhenReady = false;
          if (isOnCampus(fix.point)) _mapController.move(fix.point, _focusZoom);
        }
      },
      onError: (_) {
        // A failure after a good fix keeps the last position; before one it is reported.
        if (mounted && _me == null) {
          setState(() => _locStatus = LocationStatus.unavailable);
        }
      },
    );
  }

  void _select(String tripId) {
    HapticFeedback.selectionClick();
    // The info panel simply overlays the map — the map never re-centres or
    // halts, so vehicles keep gliding while a panel is open.
    setState(() => _selectedTripId = tripId);
  }

  void _deselect() {
    if (_selectedTripId != null) setState(() => _selectedTripId = null);
  }

  /// The left button: the summary that used to sit permanently over the map.
  /// The sheet re-reads the screen's data every second (see [_MapInfoSheet]),
  /// so ages and counts stay live while it is open.
  void _openInfoSheet() {
    HapticFeedback.selectionClick();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => _MapInfoSheet(
        read: _readSummary,
        onPickVehicle: (tripId) {
          Navigator.of(sheetContext).pop();
          _focusVehicle(tripId);
        },
      ),
    );
  }

  /// A vehicle tapped in the sheet: show its panel and bring it into view.
  void _focusVehicle(String tripId) {
    final track = _tracks[tripId];
    if (track == null) return;
    _select(tripId);
    _mapController.move(track.target, _focusZoom);
  }

  _MapSummary _readSummary() {
    final tracks = _tracks.values.toList()
      ..sort((a, b) => b.lastUpdateAt.compareTo(a.lastUpdateAt));
    return _MapSummary(
      onCampus: tracks.where((t) => isOnCampus(t.target)).toList(),
      offCampus: tracks.where((t) => !isOnCampus(t.target)).toList(),
      waitingForGps: _pendingTrips.length,
      me: _me,
      loading: _loading,
      error: _error,
    );
  }

  // ─── Build ────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final selected = _selectedTripId == null ? null : _tracks[_selectedTripId];

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppSystemUi.dark,
      child: Scaffold(
        backgroundColor: AppColors.paper,
        body: Stack(
          children: [
            Positioned.fill(child: _buildMap()),
            _buildBackButton(),
            _buildResetButton(),
            if (_loading) _buildLoadingPill(),
            _buildConnectivityBanner(),
            _buildLocationNotice(),
            Align(
              alignment: Alignment.bottomCenter,
              // The two round buttons float just above whichever panel is
              // showing. The map is otherwise left clear; the "what's on
              // campus" details live behind the left button (a bottom sheet).
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(
                      left: AppSpacing.lg,
                      right: AppSpacing.lg,
                      bottom: AppSpacing.md,
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        _MapChipButton(
                          icon: Icons.directions_bus_filled_rounded,
                          // How many vehicles are on a trip, at a glance.
                          badge: _loading
                              ? 0
                              : _tracks.length + _pendingTrips.length,
                          onTap: _openInfoSheet,
                        ),
                        _buildLocateButton(),
                      ],
                    ),
                  ),
                  selected != null
                      ? _VehicleInfoSheet(
                          key: ValueKey(selected.meta.tripId),
                          track: selected,
                          me: _me,
                          onClose: _deselect,
                        )
                      : SizedBox(
                          height:
                              MediaQuery.of(context).padding.bottom +
                              AppSpacing.lg,
                        ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMap() {
    return FlutterMap(
      mapController: _mapController,
      options: MapOptions(
        // Camera always opens on Southgate; _maybeFitAll re-frames onto the
        // vehicles once positions arrive (all of which are on campus anyway).
        initialCenter: _southgateCenter,
        initialZoom: _homeZoom,
        // IMPORTANT: keep minZoom ≥ 16 (see _minZoom). With the hard-contain
        // fence below, a lower minZoom lets the viewport outgrow the FUTA bounds
        // and trips flutter_map's "MapCamera is no longer within the
        // cameraConstraint" assertion. If it ever fires, raise minZoom slightly —
        // don't loosen the constraint.
        minZoom: _minZoom,
        maxZoom: _maxZoom,
        // Hard fence: the entire visible area is kept inside FUTA — this is a
        // campus map, not a world map, so Akure/Ondo beyond it is unreachable.
        cameraConstraint: CameraConstraint.contain(bounds: _futaBounds),
        // Pan, pinch/double-tap zoom and two-finger rotation are all enabled.
        // The pins below counter-rotate (`rotate: true`) so they stay upright.
        interactionOptions: const InteractionOptions(
          flags: InteractiveFlag.all,
        ),
        backgroundColor: AppColors.lineSoft,
        onTap: (_, _) => _deselect(),
      ),
      children: [
        TileLayer(
          key: ValueKey(_tileEpoch),
          urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          userAgentPackageName: 'com.movio.app',
          // OSM's tile policy rejects requests without a descriptive User-Agent;
          // set one explicitly (kept via putIfAbsent by flutter_map).
          // NOTE: not a const map — flutter_map calls putIfAbsent on it.
          tileProvider: NetworkTileProvider(
            headers: {
              'User-Agent':
                  'MovIO/1.0 (FUTA campus transit; final-year project)',
            },
          ),
          // Surface tile failures (offline / blocked) as an on-screen indicator
          // instead of a silently blank map.
          errorTileCallback: (tile, error, stackTrace) {
            if (mounted && !_tileError) {
              setState(() => _tileError = true);
            }
          },
        ),
        if (_me != null && isOnCampus(_me!.point)) ...[
          CircleLayer(
            circles: [
              CircleMarker(
                point: _me!.point,
                radius: _me!.accuracyMeters,
                useRadiusInMeter: true,
                color: _userBlue.withValues(alpha: 0.12),
                borderColor: _userBlue.withValues(alpha: 0.5),
                borderStrokeWidth: 1,
              ),
            ],
          ),
          MarkerLayer(
            markers: [
              Marker(
                point: _me!.point,
                width: 20,
                height: 20,
                rotate: true, // stays upright when the map is turned
                child: Container(
                  decoration: BoxDecoration(
                    color: _userBlue,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 3),
                    boxShadow: [
                      BoxShadow(
                        color: AppColors.ink.withValues(alpha: 0.25),
                        blurRadius: 6,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ],
        AnimatedBuilder(
          animation: _ticker,
          builder: (context, _) {
            final now = DateTime.now();
            return MarkerLayer(
              // A vehicle outside the fence can't be shown; the summary lists it.
              markers: _tracks.values
                  .where((t) => isOnCampus(t.positionAt(now)))
                  .map((track) {
                    return Marker(
                      point: track.positionAt(now),
                      width: 78,
                      height: 78,
                      rotate: true, // stays upright when the map is turned
                      child: _VehiclePin(
                        type: track.meta.vehicleType,
                        freshness: freshnessOf(track.lastUpdateAt, now),
                        selected: track.meta.tripId == _selectedTripId,
                        onTap: () => _select(track.meta.tripId),
                      ),
                    );
                  })
                  .toList(),
            );
          },
        ),
      ],
    );
  }

  Widget _buildBackButton() {
    return Positioned(
      top: MediaQuery.of(context).padding.top + AppSpacing.sm,
      left: AppSpacing.lg,
      child: _MapChipButton(
        icon: Icons.arrow_back_rounded,
        onTap: () => Navigator.of(context).maybePop(),
      ),
    );
  }

  Widget _buildResetButton() {
    return Positioned(
      top: MediaQuery.of(context).padding.top + AppSpacing.sm,
      right: AppSpacing.lg,
      child: _MapChipButton(
        icon: Icons.explore_rounded, // compass: back to north, framed
        onTap: _resetView,
      ),
    );
  }

  Widget _buildLocateButton() {
    return _MapChipButton(
      icon: _locStatus == LocationStatus.ready
          ? Icons.my_location_rounded
          : Icons.location_searching_rounded,
      color: _locStatus == LocationStatus.ready ? _userBlue : AppColors.ink,
      onTap: _onLocateTap,
    );
  }

  /// What to tell the user about their location, or null when there is nothing to
  /// say: when it works and they are on campus, the summary bar says so quietly.
  _LocationNoticeData? _locationNotice() {
    switch (_locStatus) {
      case LocationStatus.idle:
        return null;
      case LocationStatus.locating:
        return const _LocationNoticeData(
          title: 'Finding your location…',
          dismissible: false,
        );
      case LocationStatus.ready:
        final me = _me;
        if (me == null || isOnCampus(me.point)) return null;
        return _LocationNoticeData(
          title: "You're off campus",
          body:
              '${formatDistance(distanceToCampusMeters(me.point))} '
              'from the campus premises. Live vehicles are shown on campus.',
          warn: true,
        );
      case LocationStatus.denied:
        return _LocationNoticeData(
          title: 'Location is turned off',
          body: _whyLocation,
          warn: true,
          actionLabel: 'Allow',
          onAction: _onLocateTap,
        );
      case LocationStatus.deniedForever:
        return _LocationNoticeData(
          title: 'Location is blocked for MovIO',
          body: '$_whyLocation Turn it on for MovIO in your phone settings.',
          warn: true,
          actionLabel: 'Settings',
          onAction: () => widget.location.openSettings(_locStatus),
        );
      case LocationStatus.serviceOff:
        return _LocationNoticeData(
          title: 'Your phone location is off',
          body: '$_whyLocation Switch location on, then try again.',
          warn: true,
          actionLabel: 'Settings',
          onAction: () => widget.location.openSettings(_locStatus),
        );
      case LocationStatus.unavailable:
        return const _LocationNoticeData(
          title: "Couldn't work out where you are",
          body: 'Check that location is on and try again, ideally outdoors.',
          warn: true,
        );
    }
  }

  static const String _whyLocation =
      'MovIO uses it to show where you are on the campus map, how far each '
      "vehicle is from you, and to tell you when you're off campus.";

  Widget _buildLocationNotice() {
    final data = _locationNotice();
    if (data == null) return const SizedBox.shrink();
    if (_locNoticeDismissed && data.dismissible) return const SizedBox.shrink();
    return Positioned(
      // Under the loading / connection pills, which sit at +56.
      top: MediaQuery.of(context).padding.top + 100,
      left: AppSpacing.lg,
      right: AppSpacing.lg,
      child: _LocationNotice(
        data: data,
        onDismiss: data.dismissible
            ? () => setState(() => _locNoticeDismissed = true)
            : null,
      ),
    );
  }

  Widget _buildLoadingPill() {
    return Positioned(
      top: MediaQuery.of(context).padding.top + 56,
      left: 0,
      right: 0,
      child: const Center(
        child: _Pill(text: 'Loading live map…', spinner: true),
      ),
    );
  }

  void _retryTiles() {
    HapticFeedback.selectionClick();
    setState(() {
      _tileError = false;
      _tileEpoch++; // remounts the tile layer → re-requests tiles
    });
  }

  /// Offline / can't-load-tiles indicator. Socket-down takes priority (the live
  /// feed itself is gone); otherwise a tile failure offers a retry.
  Widget _buildConnectivityBanner() {
    final socketDown = !_connected;
    final tileDown = _tileError && _connected;
    if (!socketDown && !tileDown) return const SizedBox.shrink();

    // While first loading the socket is legitimately not connected yet — don't
    // flash the banner until we've settled.
    if (socketDown && _loading) return const SizedBox.shrink();

    return Positioned(
      top: MediaQuery.of(context).padding.top + 56,
      left: 0,
      right: 0,
      child: Center(
        child: _WarningPill(
          text: socketDown
              ? 'Live tracking disconnected — reconnecting…'
              : 'Map tiles unavailable — tap to retry',
          onRetry: tileDown ? _retryTiles : null,
        ),
      ),
    );
  }
}

// ─── Vehicle pin ──────────────────────────────────────────────────────────────

class _VehiclePin extends StatelessWidget {
  const _VehiclePin({
    required this.type,
    required this.freshness,
    required this.selected,
    required this.onTap,
  });

  final String type;
  final Freshness freshness;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final size = selected ? 44.0 : 38.0;
    // 0 → 1 every two seconds. The marker layer is rebuilt every frame.
    final pulse = (DateTime.now().millisecondsSinceEpoch % 2000) / 2000;

    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // The only looping motion on the map: "this position is current".
          if (freshness == Freshness.live)
            Container(
              width: size * (1 + pulse),
              height: size * (1 + pulse),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: AppColors.live.withValues(alpha: (1 - pulse) * 0.35),
              ),
            ),
          VehicleMarker(
            freshness: freshness,
            type: type,
            size: size,
            selected: selected,
          ),
        ],
      ),
    );
  }
}

// ─── Info panel (a vehicle is selected) ──────────────────────────────────────

class _VehicleInfoSheet extends StatelessWidget {
  const _VehicleInfoSheet({
    super.key,
    required this.track,
    required this.me,
    required this.onClose,
  });

  final _VehicleTrack track;
  final UserFix? me;
  final VoidCallback onClose;

  String get _lastSeen => _ageLabel(track.lastUpdateAt);

  @override
  Widget build(BuildContext context) {
    final meta = track.meta;
    final freshness = freshnessOf(track.lastUpdateAt, DateTime.now());
    final bottomInset = MediaQuery.of(context).padding.bottom;
    final occupancy = meta.capacity > 0
        ? (meta.passengerCount / meta.capacity).clamp(0.0, 1.0)
        : 0.0;

    return Container(
      margin: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        bottomInset + AppSpacing.lg,
      ),
      padding: const EdgeInsets.all(AppSpacing.xl),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.brXl,
        boxShadow: [
          BoxShadow(
            color: AppColors.ink.withValues(alpha: 0.18),
            blurRadius: 30,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              VehicleMarker(
                freshness: freshness,
                type: meta.vehicleType,
                size: 42,
                shadow: false,
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      meta.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.titleMd,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      vehicleLabel(meta.vehicleType),
                      style: AppTypography.caption,
                    ),
                  ],
                ),
              ),
              _CloseButton(onTap: onClose),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          Row(
            children: [
              Expanded(
                child: _InfoCell(
                  icon: Icons.person_outline_rounded,
                  label: 'Driver',
                  value: meta.driverName.isEmpty ? '—' : meta.driverName,
                ),
              ),
              Container(width: 1, height: 34, color: AppColors.line),
              Expanded(
                child: _InfoCell(
                  icon: Icons.confirmation_number_outlined,
                  label: 'Vehicle no.',
                  value: meta.plateNumber,
                  mono: true,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          // Occupancy — onboarded vs capacity, with a bar.
          Row(
            children: [
              Text('Onboarded', style: AppTypography.caption),
              const Spacer(),
              Text(
                '${meta.passengerCount} / ${meta.capacity} seats',
                style: AppTypography.dataMd.copyWith(fontSize: 13),
              ),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: occupancy,
              minHeight: 7,
              backgroundColor: AppColors.lineSoft,
              valueColor: const AlwaysStoppedAnimation(AppColors.brand600),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          Row(
            children: [
              VehicleMarker(freshness: freshness, size: 12, shadow: false),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  '${freshness.label} · position updated $_lastSeen',
                  style: AppTypography.caption,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          // Where it is, in numbers, and how far from the user when they are located.
          Text(
            [
              formatCoords(track.target),
              if (me != null)
                '${formatDistance(distanceMeters(me!.point, track.target))} from you',
              if (!isOnCampus(track.target)) 'off campus',
            ].join(' · '),
            style: AppTypography.caption.copyWith(fontFamily: 'monospace'),
          ),
        ],
      ),
    );
  }
}

class _InfoCell extends StatelessWidget {
  const _InfoCell({
    required this.icon,
    required this.label,
    required this.value,
    this.mono = false,
  });

  final IconData icon;
  final String label;
  final String value;
  final bool mono;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, size: 14, color: AppColors.inkMuted),
            const SizedBox(width: 5),
            Text(label, style: AppTypography.caption),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: mono
              ? AppTypography.dataMd.copyWith(fontSize: 14)
              : AppTypography.label,
        ),
      ],
    );
  }
}

// ─── Summary bar (nothing selected) ──────────────────────────────────────────

/// "5 s ago" style age of a position, shared by the vehicle panel and the sheet.
String _ageLabel(DateTime at) {
  final s = DateTime.now().difference(at).inSeconds;
  if (s <= 1) return 'just now';
  if (s < 60) return '${s}s ago';
  return '${s ~/ 60}m ago';
}

/// A snapshot of everything the info sheet shows, taken from the screen's state.
class _MapSummary {
  const _MapSummary({
    required this.onCampus,
    required this.offCampus,
    required this.waitingForGps,
    required this.me,
    required this.loading,
    required this.error,
  });

  final List<_VehicleTrack> onCampus; // drawn on the map
  final List<_VehicleTrack> offCampus; // positioned, but outside the fence
  final int waitingForGps; // running, but no GPS fix yet
  final UserFix? me;
  final bool loading;
  final String? error;

  int get count => onCampus.length + offCampus.length + waitingForGps;

  int get reporting => [...onCampus, ...offCampus]
      .where(
        (t) => freshnessOf(t.lastUpdateAt, DateTime.now()) == Freshness.live,
      )
      .length;
}

/// The bottom sheet behind the left map button: what is running on campus right
/// now, vehicle by vehicle, what the marker colours mean and where you are.
///
/// It is a modal route, so the map screen's `setState` doesn't reach it. Instead
/// it asks the screen for a fresh [_MapSummary] every second (the ages and the
/// "reporting now" count move with the clock, like the old summary card did).
class _MapInfoSheet extends StatefulWidget {
  const _MapInfoSheet({required this.read, required this.onPickVehicle});

  final _MapSummary Function() read;
  final void Function(String tripId) onPickVehicle;

  @override
  State<_MapInfoSheet> createState() => _MapInfoSheetState();
}

class _MapInfoSheetState extends State<_MapInfoSheet> {
  Timer? _clock;

  @override
  void initState() {
    super.initState();
    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.read();
    final bottomInset = MediaQuery.of(context).padding.bottom;

    final String headline;
    if (data.error != null) {
      headline = data.error!;
    } else if (data.loading) {
      headline = 'Finding active shuttles…';
    } else if (data.count == 0) {
      headline = 'No vehicle active on campus';
    } else {
      headline = '${data.count} vehicle${data.count == 1 ? '' : 's'} on a trip';
    }

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.55,
      minChildSize: 0.3,
      maxChildSize: 0.92,
      builder: (context, scroll) => Container(
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: const BorderRadius.vertical(
            top: Radius.circular(AppRadius.xl),
          ),
          boxShadow: [
            BoxShadow(
              color: AppColors.ink.withValues(alpha: 0.18),
              blurRadius: 30,
              offset: const Offset(0, -6),
            ),
          ],
        ),
        child: ListView(
          controller: scroll,
          padding: EdgeInsets.fromLTRB(
            AppSpacing.xl,
            AppSpacing.md,
            AppSpacing.xl,
            bottomInset + AppSpacing.xl,
          ),
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.line,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              children: [
                Expanded(
                  child: Text(
                    headline,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.titleMd,
                  ),
                ),
                if (data.count > 0)
                  Text(
                    '${data.reporting} reporting now',
                    style: AppTypography.caption,
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.lg),

            // Vehicles drawn on the map: tap one to find it.
            if (data.onCampus.isEmpty &&
                !data.loading &&
                data.error == null &&
                data.count == 0)
              Text(
                'Shuttles show up here, and on the map, as soon as a driver '
                'starts a trip.',
                style: AppTypography.bodyMd,
              ),
            for (final t in data.onCampus)
              _VehicleRow(
                track: t,
                me: data.me,
                onTap: () => widget.onPickVehicle(t.meta.tripId),
              ),

            if (data.waitingForGps > 0) ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                '${data.waitingForGps} vehicle'
                '${data.waitingForGps == 1 ? '' : 's'} '
                'waiting for a GPS fix.',
                style: AppTypography.caption,
              ),
            ],
            if (data.offCampus.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.sm),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(AppSpacing.sm + 2),
                decoration: BoxDecoration(
                  color: AppColors.warningContainer,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Off campus right now:',
                      style: AppTypography.caption.copyWith(
                        color: AppColors.onWarningContainer,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    for (final t in data.offCampus)
                      Text(
                        '${t.meta.plateNumber} · ${formatCoords(t.target)}',
                        style: AppTypography.caption.copyWith(
                          color: AppColors.onWarningContainer,
                          fontFamily: 'monospace',
                        ),
                      ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: AppSpacing.lg),
            const Divider(height: 1, color: AppColors.lineSoft),
            const SizedBox(height: AppSpacing.md),
            Text('Marker colours', style: AppTypography.label),
            const SizedBox(height: 4),
            Text(
              'The colour shows how recent a vehicle\'s position is.',
              style: AppTypography.caption,
            ),
            const SizedBox(height: AppSpacing.sm),
            const Wrap(
              spacing: AppSpacing.lg,
              runSpacing: 6,
              children: [
                _LegendChip(Freshness.live),
                _LegendChip(Freshness.delayed),
                _LegendChip(Freshness.offline),
              ],
            ),

            const SizedBox(height: AppSpacing.lg),
            const Divider(height: 1, color: AppColors.lineSoft),
            const SizedBox(height: AppSpacing.md),
            if (data.me != null) ...[
              Row(
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(
                      color: _userBlue,
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 2),
                      boxShadow: [
                        BoxShadow(
                          color: _userBlue.withValues(alpha: 0.4),
                          blurRadius: 3,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      isOnCampus(data.me!.point)
                          ? "You're on campus"
                          : "You're off campus · "
                                '${formatDistance(distanceToCampusMeters(data.me!.point))} '
                                'from the campus premises',
                      style: AppTypography.label,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                '${formatCoords(data.me!.point)} · ±${data.me!.accuracyMeters.round()} m',
                style: AppTypography.caption.copyWith(fontFamily: 'monospace'),
              ),
            ] else
              Text(
                'Tap the location button on the map to see where you are and '
                'how far each vehicle is from you.',
                style: AppTypography.caption,
              ),
          ],
        ),
      ),
    );
  }
}

/// One vehicle in the sheet: who it is, how full, how fresh, how far from you.
class _VehicleRow extends StatelessWidget {
  const _VehicleRow({
    required this.track,
    required this.me,
    required this.onTap,
  });

  final _VehicleTrack track;
  final UserFix? me;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final meta = track.meta;
    final freshness = freshnessOf(track.lastUpdateAt, DateTime.now());
    final details = [
      '${freshness.label} · ${_ageLabel(track.lastUpdateAt)}',
      if (me != null)
        '${formatDistance(distanceMeters(me!.point, track.target))} from you',
    ].join(' · ');

    return InkWell(
      onTap: onTap,
      borderRadius: AppRadius.brMd,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
        child: Row(
          children: [
            VehicleMarker(
              freshness: freshness,
              type: meta.vehicleType,
              size: 38,
              shadow: false,
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    meta.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.label,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${meta.plateNumber} · ${vehicleLabel(meta.vehicleType)}',
                    style: AppTypography.caption,
                  ),
                  Text(details, style: AppTypography.caption),
                ],
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Text(
              '${meta.passengerCount}/${meta.capacity}',
              style: AppTypography.dataMd.copyWith(fontSize: 13),
            ),
            const SizedBox(width: 2),
            const Icon(
              Icons.event_seat_outlined,
              size: 14,
              color: AppColors.inkMuted,
            ),
          ],
        ),
      ),
    );
  }
}

class _LegendChip extends StatelessWidget {
  const _LegendChip(this.state);

  final Freshness state;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        VehicleMarker(freshness: state, size: 12, shadow: false),
        const SizedBox(width: 6),
        Text(state.label, style: AppTypography.caption),
      ],
    );
  }
}

// ─── Location notice ─────────────────────────────────────────────────────────

class _LocationNoticeData {
  const _LocationNoticeData({
    required this.title,
    this.body,
    this.warn = false,
    this.dismissible = true,
    this.actionLabel,
    this.onAction,
  });

  final String title;
  final String? body;
  final bool warn; // amber: needs the user's attention
  final bool dismissible;
  final String? actionLabel;
  final VoidCallback? onAction;
}

/// A card under the top buttons: what is wrong with the user's location (or that
/// they're off campus), why MovIO wants it, and what to do about it.
class _LocationNotice extends StatelessWidget {
  const _LocationNotice({required this.data, this.onDismiss});

  final _LocationNoticeData data;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final fg = data.warn ? AppColors.onWarningContainer : AppColors.ink;
    return Material(
      color: data.warn ? AppColors.warningContainer : AppColors.surface,
      elevation: 4,
      shadowColor: AppColors.ink.withValues(alpha: 0.25),
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.sm,
          AppSpacing.md,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: data.dismissible
                  ? Icon(Icons.location_off_rounded, size: 18, color: fg)
                  : const SizedBox(
                      height: 16,
                      width: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        valueColor: AlwaysStoppedAnimation(AppColors.brand600),
                      ),
                    ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    data.title,
                    style: AppTypography.label.copyWith(color: fg),
                  ),
                  if (data.body != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      data.body!,
                      style: AppTypography.caption.copyWith(color: fg),
                    ),
                  ],
                  if (data.actionLabel != null) ...[
                    const SizedBox(height: AppSpacing.xs),
                    TextButton(
                      onPressed: data.onAction,
                      style: TextButton.styleFrom(
                        foregroundColor: fg,
                        padding: EdgeInsets.zero,
                        minimumSize: const Size(0, 32),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        alignment: Alignment.centerLeft,
                      ),
                      child: Text(
                        data.actionLabel!,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (onDismiss != null)
              IconButton(
                onPressed: onDismiss,
                visualDensity: VisualDensity.compact,
                icon: Icon(Icons.close_rounded, size: 18, color: fg),
              ),
          ],
        ),
      ),
    );
  }
}

// ─── Small shared pieces ─────────────────────────────────────────────────────

class _MapChipButton extends StatelessWidget {
  const _MapChipButton({
    required this.icon,
    required this.onTap,
    this.color = AppColors.ink,
    this.badge = 0,
  });

  final IconData icon;
  final VoidCallback onTap;
  final Color color;
  final int badge; // small count in the corner; 0 = none

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Container(
          height: 44,
          width: 44,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: AppColors.line),
            boxShadow: [
              BoxShadow(
                color: AppColors.ink.withValues(alpha: 0.10),
                blurRadius: 12,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: badge > 0
              ? Stack(
                  alignment: Alignment.center,
                  clipBehavior: Clip.none,
                  children: [
                    Icon(icon, size: 20, color: color),
                    Positioned(
                      top: -6,
                      right: -6,
                      child: Container(
                        constraints: const BoxConstraints(minWidth: 18),
                        padding: const EdgeInsets.symmetric(horizontal: 5),
                        height: 18,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: AppColors.brand600,
                          borderRadius: BorderRadius.circular(9),
                          border: Border.all(
                            color: AppColors.surface,
                            width: 2,
                          ),
                        ),
                        child: Text(
                          '$badge',
                          style: AppTypography.caption.copyWith(
                            color: AppColors.onBrand,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            height: 1,
                          ),
                        ),
                      ),
                    ),
                  ],
                )
              : Icon(icon, size: 20, color: color),
        ),
      ),
    );
  }
}

class _CloseButton extends StatelessWidget {
  const _CloseButton({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.lineSoft,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: const SizedBox(
          height: 32,
          width: 32,
          child: Icon(Icons.close_rounded, size: 18, color: AppColors.inkMuted),
        ),
      ),
    );
  }
}

/// Amber connectivity warning pill, optionally tappable to retry.
class _WarningPill extends StatelessWidget {
  const _WarningPill({required this.text, this.onRetry});

  final String text;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: onRetry,
        child: Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.sm,
          ),
          decoration: BoxDecoration(
            color: AppColors.ink,
            borderRadius: BorderRadius.circular(999),
            boxShadow: [
              BoxShadow(
                color: AppColors.ink.withValues(alpha: 0.25),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                onRetry != null ? Icons.wifi_off_rounded : Icons.sync_rounded,
                size: 14,
                color: AppColors.warningContainer,
              ),
              const SizedBox(width: AppSpacing.sm),
              Flexible(
                child: Text(
                  text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.caption.copyWith(
                    color: AppColors.onBrand,
                  ),
                ),
              ),
              if (onRetry != null) ...[
                const SizedBox(width: AppSpacing.sm),
                const Icon(
                  Icons.refresh_rounded,
                  size: 15,
                  color: AppColors.onBrand,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.text, this.spinner = false});

  final String text;
  final bool spinner;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.lg,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.pill == 999
            ? BorderRadius.circular(999)
            : AppRadius.brLg,
        boxShadow: [
          BoxShadow(
            color: AppColors.ink.withValues(alpha: 0.12),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (spinner) ...[
            const SizedBox(
              height: 14,
              width: 14,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation(AppColors.brand600),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
          ],
          Text(text, style: AppTypography.caption),
        ],
      ),
    );
  }
}
