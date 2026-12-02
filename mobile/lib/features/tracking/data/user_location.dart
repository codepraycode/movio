import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

/// Where the app stands on the user's location, for the map to show.
enum LocationStatus {
  idle, // not asked
  locating, // allowed, waiting for the first position
  ready, // have a position
  denied, // the user said no (Android will ask again)
  deniedForever, // "don't ask again": only the phone's settings can undo it
  serviceOff, // allowed, but the phone's location switch is off
  unavailable, // allowed and on, but no position could be worked out
}

/// What the phone lets us do about location right now.
enum LocationAccess { granted, denied, deniedForever, serviceOff, undecided }

/// One position of the user.
class UserFix {
  const UserFix({required this.point, required this.accuracyMeters});

  final LatLng point;

  /// Radius within which the phone says the user probably is.
  final double accuracyMeters;
}

/// The map's only link to the phone's location. An interface so tests can supply a
/// fake and so the screen never touches the plugin directly.
abstract class UserLocationSource {
  /// Where permission stands. With [prompt] false it never shows the system
  /// dialog (used to quietly resume when the user already said yes); with true it
  /// asks when it needs to.
  Future<LocationAccess> access({required bool prompt});

  /// Positions, as they change. Only listen once [access] said granted.
  Stream<UserFix> fixes();

  /// Opens the phone settings page that can fix [why].
  Future<void> openSettings(LocationStatus why);
}

class GeolocatorLocationSource implements UserLocationSource {
  @override
  Future<LocationAccess> access({required bool prompt}) async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied && prompt) {
        permission = await Geolocator.requestPermission();
      }
      switch (permission) {
        case LocationPermission.deniedForever:
          return LocationAccess.deniedForever;
        case LocationPermission.denied:
          return prompt ? LocationAccess.denied : LocationAccess.undecided;
        case LocationPermission.unableToDetermine:
          return LocationAccess.undecided;
        case LocationPermission.whileInUse:
        case LocationPermission.always:
          break;
      }
      if (!await Geolocator.isLocationServiceEnabled()) {
        return LocationAccess.serviceOff;
      }
      return LocationAccess.granted;
    } catch (_) {
      // No plugin (tests, unsupported device): act as if nothing was decided.
      return LocationAccess.undecided;
    }
  }

  @override
  Stream<UserFix> fixes() {
    return Geolocator.getPositionStream(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 5, // metres moved before a new position is sent
      ),
    ).map(
      (p) => UserFix(
        point: LatLng(p.latitude, p.longitude),
        accuracyMeters: p.accuracy,
      ),
    );
  }

  @override
  Future<void> openSettings(LocationStatus why) async {
    if (why == LocationStatus.serviceOff) {
      await Geolocator.openLocationSettings();
    } else {
      await Geolocator.openAppSettings();
    }
  }
}
