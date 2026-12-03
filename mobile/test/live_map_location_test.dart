import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import 'package:movio_mobile/core/storage/token_storage.dart';
import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/features/auth/state/auth_provider.dart';
import 'package:movio_mobile/features/tracking/data/campus_geo.dart';
import 'package:movio_mobile/features/tracking/data/user_location.dart';
import 'package:movio_mobile/features/tracking/data/tile_cache.dart';
import 'package:movio_mobile/features/tracking/screens/live_map_screen.dart';

class _SignedInStorage extends TokenStorage {
  @override
  Future<bool> readOnboarded() async => true;
  @override
  Future<String?> readToken() async => 't';
  @override
  Future<String?> readUserJson() async => jsonEncode({
    'user_id': 'u1',
    'username': 'ada_obi',
    'email': 'ada@example.com',
    'role': 'user',
  });
}

/// A phone whose location answers are set by the test.
class _FakeLocation implements UserLocationSource {
  _FakeLocation(this.answer, {this.fix});

  final LocationAccess answer;
  final UserFix? fix;
  final _controller = StreamController<UserFix>();
  int settingsOpened = 0;

  @override
  Future<LocationAccess> access({required bool prompt}) async =>
      prompt ? answer : LocationAccess.undecided; // never granted before the tap

  @override
  Stream<UserFix> fixes() {
    if (fix != null) scheduleMicrotask(() => _controller.add(fix!));
    return _controller.stream;
  }

  @override
  Future<void> openSettings(LocationStatus why) async => settingsOpened++;
}

Map<String, Object?> _trip(String id, double lat, double lng) => {
  'trip_id': id,
  'plate_number': 'PLATE-$id',
  'vehicle_type': 'bus',
  'capacity': 18,
  'passenger_count': 0,
  'status': 'active',
  'driver_name': 'Test Driver',
  'latitude': lat,
  'longitude': lng,
  'last_location_at': DateTime.now().toUtc().toIso8601String(),
};

final _tile = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

/// Opens the live map with [trips] on the roster and [location] as the phone.
Future<void> _open(
  WidgetTester tester,
  List<Map<String, Object?>> trips,
  UserLocationSource location,
  Future<void> Function() body,
) async {
  tester.view.physicalSize = const Size(780, 1640);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  await http.runWithClient(
    () async {
      final auth = AuthProvider(storage: _SignedInStorage());
      await auth.bootstrap();
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: auth,
          child: MaterialApp(
            theme: AppTheme.light(),
            home: LiveMapScreen(
              socketUrl: 'http://127.0.0.1:9',
              tileProvider: plainTileProvider(),
              location: location,
            ),
          ),
        ),
      );
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      await body();
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 30));
    },
    () => MockClient((request) async {
      if (!request.url.path.endsWith('/tracking/active')) {
        return http.Response.bytes(_tile, 200);
      }
      return http.Response(jsonEncode({'success': true, 'data': trips}), 200);
    }),
  );
}

Future<void> _tapLocate(WidgetTester tester) async {
  await tester.tap(find.byIcon(Icons.location_searching_rounded));
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The summary lives in a bottom sheet behind the bus button.
Future<void> _openSheet(WidgetTester tester) async {
  await tester.tap(find.byIcon(Icons.directions_bus_filled_rounded));
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  group('campus geometry', () {
    test('the campus fence', () {
      expect(isOnCampus(const LatLng(7.303739, 5.138726)), isTrue); // Southgate
      expect(isOnCampus(const LatLng(6.5244, 3.3792)), isFalse); // Lagos
      expect(distanceToCampusMeters(const LatLng(7.30, 5.13)), 0);
    });

    test('the reader\'s GPS test spot is about 50 m outside the fence', () {
      final d = distanceToCampusMeters(const LatLng(7.2884, 5.1505));
      expect(d, inInclusiveRange(40, 70));
    });

    test('writing coordinates and distances', () {
      expect(
        formatCoords(const LatLng(7.303739, 5.138726)),
        '7.30374° N, 5.13873° E',
      );
      expect(formatCoords(const LatLng(-1.5, -2.25)), '1.50000° S, 2.25000° W');
      expect(formatDistance(4), 'under 10 m');
      expect(formatDistance(84), '80 m');
      expect(formatDistance(996), '1.0 km');
      expect(formatDistance(2340), '2.3 km');
    });
  });

  testWidgets('permission denied: warns, and says why location is needed', (
    tester,
  ) async {
    await _open(tester, [], _FakeLocation(LocationAccess.denied), () async {
      expect(
        find.text('Location is turned off'),
        findsNothing,
      ); // not asked yet
      await _tapLocate(tester);
      expect(find.text('Location is turned off'), findsOneWidget);
      expect(
        find.textContaining('MovIO uses it to show where you are'),
        findsOneWidget,
      );
      expect(find.text('Allow'), findsOneWidget); // asks again
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('blocked for good: the notice opens the phone settings', (
    tester,
  ) async {
    final phone = _FakeLocation(LocationAccess.deniedForever);
    await _open(tester, [], phone, () async {
      await _tapLocate(tester);
      expect(find.text('Location is blocked for MovIO'), findsOneWidget);
      await tester.tap(find.text('Settings'));
      await tester.pump();
      expect(phone.settingsOpened, 1);
    });
  });

  testWidgets('phone location switched off: says so', (tester) async {
    await _open(tester, [], _FakeLocation(LocationAccess.serviceOff), () async {
      await _tapLocate(tester);
      expect(find.text('Your phone location is off'), findsOneWidget);
    });
  });

  testWidgets('off campus: "You\'re off campus" with the distance', (
    tester,
  ) async {
    final phone = _FakeLocation(
      LocationAccess.granted,
      // Akure town, east of the campus fence.
      fix: const UserFix(point: LatLng(7.3042, 5.1600), accuracyMeters: 20),
    );
    await _open(tester, [], phone, () async {
      await _tapLocate(tester);
      expect(find.text("You're off campus"), findsOneWidget);
      expect(find.textContaining('from the campus premises'), findsOneWidget);
      // ...and the info sheet repeats it with the coordinates.
      await _openSheet(tester);
      expect(find.textContaining("You're off campus ·"), findsOneWidget);
      expect(find.textContaining('7.30420° N, 5.16000° E'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('on campus: no warning, summary shows where you are', (
    tester,
  ) async {
    final phone = _FakeLocation(
      LocationAccess.granted,
      fix: const UserFix(point: LatLng(7.3042, 5.1391), accuracyMeters: 15),
    );
    await _open(tester, [], phone, () async {
      await _tapLocate(tester);
      expect(find.text("You're off campus"), findsNothing);
      await _openSheet(tester);
      expect(find.text("You're on campus"), findsOneWidget);
      expect(
        find.textContaining('7.30420° N, 5.13910° E · ±15 m'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets(
    'a vehicle outside the fence, and one with no fix, are listed, not lost',
    (tester) async {
      final trips = [
        _trip('on', 7.3037, 5.1387),
        _trip('off', 7.2884, 5.1505), // the reader's test spot
        {..._trip('nofix', 0, 0), 'latitude': null, 'longitude': null},
      ];
      await _open(
        tester,
        trips,
        _FakeLocation(LocationAccess.undecided),
        () async {
          await _openSheet(tester);
          expect(find.text('3 vehicles on a trip'), findsOneWidget);
          expect(
            find.textContaining('1 vehicle waiting for a GPS fix'),
            findsOneWidget,
          );
          expect(find.text('Off campus right now:'), findsOneWidget);
          expect(
            find.textContaining('PLATE-off · 7.28840° N, 5.15050° E'),
            findsOneWidget,
          );
          expect(tester.takeException(), isNull);
        },
      );
    },
  );
}
