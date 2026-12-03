import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';

import 'package:movio_mobile/core/storage/token_storage.dart';
import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/features/auth/state/auth_provider.dart';
import 'package:movio_mobile/features/tracking/data/freshness.dart';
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
              home: LiveMapScreen(socketUrl: 'http://127.0.0.1:9'),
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
        await tester.pump(const Duration(milliseconds: 500));
        expect(find.text('2 vehicles on a trip'), findsOneWidget);
        expect(find.text('1 reporting now'), findsOneWidget);
        // Close the sheet by tapping the barrier above it.
        await tester.tapAt(const Offset(390, 40));
        await tester.pump(const Duration(milliseconds: 500));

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
}
