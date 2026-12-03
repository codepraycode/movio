import 'package:flutter_test/flutter_test.dart';

import 'package:movio_mobile/features/routes/data/routes_repository.dart';

Map<String, dynamic> _route(Object? path) => {
  'route_id': 'r1',
  'route_name': 'Test route',
  'stops': [
    {'name': 'A', 'lat': 7.30, 'lng': 5.13},
    {'name': 'B', 'lat': 7.31, 'lng': 5.14},
  ],
  'path': path,
};

void main() {
  group('TransitRoute road line', () {
    test('reads the drawn points in order', () {
      final route = TransitRoute.fromJson(
        _route([
          {'lat': 7.30, 'lng': 5.13},
          {'lat': 7.305, 'lng': 5.135},
          {'lat': 7.31, 'lng': 5.14},
        ]),
      );
      expect(route.path, hasLength(3));
      expect(route.path![1].latitude, 7.305);
      expect(route.path![1].longitude, 5.135);
    });

    test('no line drawn yet (null) means no path', () {
      expect(TransitRoute.fromJson(_route(null)).path, isNull);
    });

    test('an older backend without the field means no path', () {
      final json = _route(null)..remove('path');
      expect(TransitRoute.fromJson(json).path, isNull);
    });

    test('fewer than two usable points is not a line', () {
      final route = TransitRoute.fromJson(
        _route([
          {'lat': 7.30, 'lng': 5.13},
          {'lat': 'bad', 'lng': 5.14}, // skipped
        ]),
      );
      expect(route.path, isNull);
    });
  });
}
