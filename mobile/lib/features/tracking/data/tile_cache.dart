import 'package:flutter/foundation.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_cache/flutter_map_cache.dart';
import 'package:http_cache_file_store/http_cache_file_store.dart';
import 'package:path_provider/path_provider.dart';

/// OpenStreetMap rejects requests that don't say who is asking.
const _headers = {
  'User-Agent': 'MovIO/1.0 (FUTA campus transit; final-year project)',
};

/// The map's tile provider.
///
/// Tiles are kept on the phone's cache folder for 30 days. A tile already seen
/// loads at once, shows with no signal, and is not downloaded again from
/// OpenStreetMap (their public servers are for light use, and the campus is a
/// small, repeated area, so most views are served from the phone).
///
/// If the cache folder can't be opened, the map still works: it falls back to
/// plain network tiles instead of failing.
Future<TileProvider> buildTileProvider() async {
  try {
    final folder = await getTemporaryDirectory(); // the app's cache directory
    return cachedTileProvider('${folder.path}/map_tiles');
  } catch (e) {
    debugPrint('Tile cache unavailable, using the network only: $e');
    return plainTileProvider();
  }
}

/// Tiles cached in [path].
// flutter_map's TileLayer calls putIfAbsent on the provider's headers, which
// throws on a const map and leaves the live map grey. So each provider gets
// its own modifiable copy.
@visibleForTesting
TileProvider cachedTileProvider(String path) => CachedTileProvider(
  store: FileCacheStore(path),
  maxStale: const Duration(days: 30),
  headers: {..._headers},
);

/// No cache. Also what the tests use, so they can answer tile requests themselves.
// flutter_map calls putIfAbsent on the headers, so the map must not be const.
TileProvider plainTileProvider() => NetworkTileProvider(headers: {..._headers});
