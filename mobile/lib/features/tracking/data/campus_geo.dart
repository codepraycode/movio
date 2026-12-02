import 'dart:math' as math;

import 'package:latlong2/latlong.dart';

/// The campus fence. Every MovIO map is held inside it. The same corners are
/// written in website/src/lib/geo.ts and dashboard/src/components/map/campus.ts:
/// change them together.
const double campusSouth = 7.28887;
const double campusWest = 5.10894;
const double campusNorth = 7.31914;
const double campusEast = 5.15525;

bool isOnCampus(LatLng p) =>
    p.latitude >= campusSouth &&
    p.latitude <= campusNorth &&
    p.longitude >= campusWest &&
    p.longitude <= campusEast;

const Distance _distance = Distance(roundResult: false);

/// Straight-line distance between two points, in metres.
double distanceMeters(LatLng a, LatLng b) => _distance.distance(a, b);

/// How far a point is from the nearest edge of the campus fence; 0 when inside.
double distanceToCampusMeters(LatLng p) {
  // The closest point of a box to an outside point is the point clamped into it.
  final nearest = LatLng(
    math.min(math.max(p.latitude, campusSouth), campusNorth),
    math.min(math.max(p.longitude, campusWest), campusEast),
  );
  return distanceMeters(p, nearest);
}

/// "7.30374° N, 5.13873° E": five decimals is about one metre, as good as the GPS.
String formatCoords(LatLng p) {
  final ns = p.latitude >= 0 ? 'N' : 'S';
  final ew = p.longitude >= 0 ? 'E' : 'W';
  return '${p.latitude.abs().toStringAsFixed(5)}° $ns, '
      '${p.longitude.abs().toStringAsFixed(5)}° $ew';
}

/// "80 m" under a kilometre (rounded to 10 m), "2.3 km" above.
String formatDistance(double meters) {
  if (meters < 10) return 'under 10 m';
  if (meters < 995) return '${(meters / 10).round() * 10} m';
  return '${(meters / 1000).toStringAsFixed(1)} km';
}
