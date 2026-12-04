import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';

import 'package:movio_mobile/core/storage/token_storage.dart';
import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/features/auth/state/auth_provider.dart';
import 'package:movio_mobile/features/tracking/data/freshness.dart';
import 'package:movio_mobile/features/tracking/data/tile_cache.dart';
import 'package:movio_mobile/features/tracking/screens/live_map_screen.dart';
import 'package:movio_mobile/shared/widgets/vehicle_marker.dart';

class _SignedInStorage extends TokenStorage {
  _SignedInStorage({this.role = 'user'});

  final String role;

  @override
  Future<bool> readOnboarded() async => true;
  @override
  Future<String?> readToken() async => 't';
  @override
  Future<String?> readUserJson() async => jsonEncode({
    'user_id': 'u1',
    'username': 'ada_obi',
    'email': 'ada@example.com',
    'role': role,
  });
}

Map<String, Object?> _trip(String id, double lat, Duration age) => {
  'trip_id': id,
  'plate_number': 'TEST-$id',
  'vehicle_type': 'bus',
  'capacity': 18,
  'passenger_count': 0,
  'status': 'active',
  'driver_name': 'Test Driver',
  'latitude': lat,
  'longitude': 5.1387,
  'last_location_at': DateTime.now().subtract(age).toUtc().toIso8601String(),
};

/// A 1x1 PNG, so map tiles "load" without any network.
final _tile = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

/// A server with one running trip on a route that has a drawn line.
http.Client _routeLineServer() => MockClient((request) async {
  if (request.url.path.endsWith('/tracking/active')) {
    return http.Response(
      jsonEncode({
        'success': true,
        'data': [
          {
            ..._trip('1', 7.3037, const Duration(seconds: 1)),
            'route_id': 'r1',
            'route_name': 'South Gate to West Gate',
          },
        ],
      }),
      200,
    );
  }
  if (request.url.path.endsWith('/routes')) {
    return http.Response(
      jsonEncode({
        'success': true,
        'data': [
          {
            'route_id': 'r1',
            'route_name': 'South Gate to West Gate',
            'stops': [
              {'name': 'South Gate', 'lat': 7.3030, 'lng': 5.1380},
              {'name': 'West Gate', 'lat': 7.3050, 'lng': 5.1400},
            ],
            'path': [
              {'lat': 7.3030, 'lng': 5.1380},
              {'lat': 7.3045, 'lng': 5.1383},
              {'lat': 7.3050, 'lng': 5.1400},
            ],
          },
        ],
      }),
      200,
    );
  }
  return http.Response.bytes(_tile, 200);
});

/// A server with [count] running vehicles, all on campus, no routes.
http.Client _fleetServer(int count) => MockClient((request) async {
  if (request.url.path.endsWith('/tracking/active')) {
    return http.Response(
      jsonEncode({
        'success': true,
        'data': [
          for (var i = 1; i <= count; i++)
            _trip('$i', 7.3000 + i * 0.00025, const Duration(seconds: 1)),
        ],
      }),
      200,
    );
  }
  return http.Response.bytes(_tile, 200);
});

/// A sheet or route transition only moves on later frames, so one long pump
/// isn't enough: step a few times.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Opens the live map as a student against [server] and lets it load.
Future<void> _openMap(
  WidgetTester tester,
  http.Client Function() server,
  Future<void> Function() body, {
  Duration followPause = const Duration(seconds: 6),
}) async {
  tester.view.physicalSize = const Size(780, 1640);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await http.runWithClient(() async {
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
            followPause: followPause,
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
  }, server);
}

void main() {
  test('a position is live up to 10 s, delayed up to 30 s, then offline', () {
    final now = DateTime(2026, 12, 1, 12);
    Freshness at(int seconds) =>
        freshnessOf(now.subtract(Duration(seconds: seconds)), now);

    expect(at(0), Freshness.live);
    expect(at(10), Freshness.live);
    expect(at(11), Freshness.delayed);
    expect(at(30), Freshness.delayed);
    expect(at(31), Freshness.offline);
    expect(freshnessOf(null, now), Freshness.offline);
  });

  // Fitting the camera around two or more vehicles used to throw, because the
  // fit asked for a maximum zoom below the map's minimum.
  testWidgets('two vehicles: the map frames them and counts the live one', (
    tester,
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
              // Nothing listens here: the screen works from the roster request.
              home: LiveMapScreen(
                socketUrl: 'http://127.0.0.1:9',
                tileProvider: plainTileProvider(),
              ),
            ),
          ),
        );
        // The map animates forever, so pump a fixed time rather than settle.
        for (var i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }

        expect(tester.takeException(), isNull);
        // The summary is behind the bus button now; the badge shows the count.
        expect(find.text('2'), findsOneWidget);
        await tester.tap(find.byIcon(Icons.directions_bus_filled_rounded));
        await _settle(tester);
        expect(find.text('2 vehicles on a trip'), findsOneWidget);
        expect(find.text('1 reporting now'), findsOneWidget);
        // Close the sheet by tapping the barrier above it.
        await tester.tapAt(const Offset(100, 40));
        await _settle(tester);
        expect(find.text('2 vehicles on a trip'), findsNothing); // it closed

        // The top-right compass resets the view (north up, vehicles framed).
        await tester.tap(find.byIcon(Icons.explore_rounded));
        await tester.pump(const Duration(milliseconds: 100));
        expect(tester.takeException(), isNull);

        // Close the screen and let the socket's retry timers run out.
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 30));
      },
      () => MockClient((request) async {
        if (!request.url.path.endsWith('/tracking/active')) {
          return http.Response.bytes(_tile, 200);
        }
        return http.Response(
          jsonEncode({
            'success': true,
            'data': [
              _trip('1', 7.3037, const Duration(seconds: 1)),
              _trip('2', 7.3050, const Duration(minutes: 5)),
            ],
          }),
          200,
        );
      }),
    );
  });

  // A running vehicle's route is drawn from the line an admin traced on the
  // dashboard (GET /routes), matched to the trip by route_id.
  testWidgets('a driver sees a running vehicle\'s route line on the map', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(780, 1640);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await http.runWithClient(() async {
      final auth = AuthProvider(storage: _SignedInStorage(role: 'driver'));
      await auth.bootstrap();
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: auth,
          child: MaterialApp(
            theme: AppTheme.light(),
            home: LiveMapScreen(
              socketUrl: 'http://127.0.0.1:9',
              tileProvider: plainTileProvider(),
            ),
          ),
        ),
      );
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }

      expect(tester.takeException(), isNull);
      expect(find.byType(PolylineLayer), findsOneWidget);
      final layer = tester.widget<PolylineLayer>(find.byType(PolylineLayer));
      expect(layer.polylines, hasLength(1));
      // The drawn line (3 points), not the 2 stops joined straight.
      expect(layer.polylines.single.points, hasLength(3));
      expect(layer.polylines.single.pattern, const StrokePattern.solid());

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 30));
    }, _routeLineServer);
  });

  // Students only need to see where the vehicles are, so they get no route line.
  testWidgets('a student sees no route line', (tester) async {
    tester.view.physicalSize = const Size(780, 1640);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await http.runWithClient(() async {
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
            ),
          ),
        ),
      );
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(tester.takeException(), isNull);
      expect(find.byType(PolylineLayer), findsNothing);

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 30));
    }, _routeLineServer);
  });

  // The colour key is behind a "?" button and goes away by itself.
  testWidgets('the ? button shows the colour key briefly', (tester) async {
    await _openMap(tester, () => _fleetServer(2), () async {
      await tester.tap(find.byIcon(Icons.directions_bus_filled_rounded));
      await _settle(tester);
      const key = "The colour shows how recent a vehicle's position is.";
      expect(find.text(key), findsNothing);

      await tester.tap(find.byIcon(Icons.help_outline_rounded));
      await _settle(tester);
      expect(find.text(key), findsOneWidget);

      await tester.pump(const Duration(seconds: 7)); // it hides itself
      expect(find.text(key), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });

  // Twenty-five vehicles: only the rows on screen are built, and search narrows it.
  testWidgets('a long vehicle list builds lazily and can be searched', (
    tester,
  ) async {
    await _openMap(tester, () => _fleetServer(25), () async {
      await tester.tap(find.byIcon(Icons.directions_bus_filled_rounded));
      await _settle(tester);
      expect(find.text('25 vehicles on a trip'), findsOneWidget);

      // Each row has the plate twice (title and detail line). All 25 built would
      // be 50 texts; a lazy list builds only what fits on screen.
      final built = tester.widgetList(find.textContaining('TEST-')).length;
      expect(built, greaterThan(0));
      expect(built, lessThan(40));

      await tester.enterText(find.byType(TextField), 'test-7');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.textContaining('TEST-7'), findsWidgets);
      expect(find.textContaining('TEST-8'), findsNothing);

      await tester.enterText(find.byType(TextField), 'zzz');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('No vehicle matches "zzz".'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  // Tapping a vehicle makes the camera follow it. Dragging the map pauses that,
  // and it resumes by itself: no button needed.
  testWidgets('following pauses while the map is dragged, then resumes alone', (
    tester,
  ) async {
    await _openMap(tester, () => _fleetServer(2), () async {
      expect(find.byIcon(Icons.center_focus_strong_rounded), findsNothing);

      await tester.tap(find.byType(VehicleMarker).first);
      await _settle(tester);
      expect(find.byIcon(Icons.center_focus_strong_rounded), findsOneWidget);

      // Looking around pauses it...
      await tester.drag(find.byType(FlutterMap), const Offset(120, 0));
      await _settle(tester);
      expect(find.byIcon(Icons.center_focus_weak_rounded), findsOneWidget);

      // ...and after the pause the camera is back on the vehicle by itself.
      // (The app's clock is the real one, so let real time pass.)
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 400)),
      );
      await _settle(tester);
      expect(find.byIcon(Icons.center_focus_strong_rounded), findsOneWidget);

      // The button brings it back at once.
      await tester.drag(find.byType(FlutterMap), const Offset(120, 0));
      await _settle(tester);
      await tester.tap(find.byIcon(Icons.center_focus_weak_rounded));
      await _settle(tester);
      expect(find.byIcon(Icons.center_focus_strong_rounded), findsOneWidget);
      expect(tester.takeException(), isNull);
    }, followPause: const Duration(milliseconds: 200));
  });

  // A replay of a recorded trip moves like a live vehicle, but its sheet says
  // what it is instead of seats and live status (engineer's decision, 4 Dec 2026).
  testWidgets('a replayed trip says "Recorded trip" and shows no seats', (
    tester,
  ) async {
    final recorded = DateTime(2026, 12, 4, 8, 15);
    await _openMap(
      tester,
      () => MockClient((request) async {
        if (!request.url.path.endsWith('/tracking/active')) {
          return http.Response.bytes(_tile, 200);
        }
        return http.Response(
          jsonEncode({
            'success': true,
            'data': [
              {
                ..._trip('1', 7.3037, const Duration(seconds: 1)),
                'replay_of': recorded.toUtc().toIso8601String(),
              },
            ],
          }),
          200,
        );
      }),
      () async {
        await tester.tap(find.byType(VehicleMarker).first);
        await _settle(tester);
        expect(find.textContaining('Recorded trip · '), findsOneWidget);
        expect(find.textContaining('8:15 AM'), findsOneWidget);
        expect(find.text('Onboarded'), findsNothing);
        expect(find.textContaining('position updated'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  });

  testWidgets('a live trip still shows seats and live status', (tester) async {
    await _openMap(tester, () => _fleetServer(1), () async {
      await tester.tap(find.byType(VehicleMarker).first);
      await _settle(tester);
      expect(find.textContaining('Recorded trip'), findsNothing);
      expect(find.text('Onboarded'), findsOneWidget);
      expect(find.textContaining('position updated'), findsOneWidget);
    });
  });

  // Users can zoom out to see the whole campus.
  testWidgets('the map can be zoomed out to see the whole campus', (
    tester,
  ) async {
    await _openMap(tester, () => _fleetServer(1), () async {
      final map = tester.widget<FlutterMap>(find.byType(FlutterMap));
      expect(map.options.minZoom, lessThanOrEqualTo(14));
    });
  });

  // The map licence asks for a visible credit; it is one small line.
  testWidgets('the map carries a small OpenStreetMap credit', (tester) async {
    await _openMap(tester, () => _fleetServer(1), () async {
      expect(find.text('© OpenStreetMap contributors'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
