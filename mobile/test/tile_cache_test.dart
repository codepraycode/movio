import 'dart:io';

import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:movio_mobile/features/tracking/data/tile_cache.dart';

/// flutter_map's TileLayer adds a User-Agent to the tile provider's headers
/// (putIfAbsent). A provider built on an unmodifiable map throws there, and the
/// live map renders as a grey screen in release builds (3 Dec 2026, on a phone:
/// "Cannot modify unmodifiable map" from TileLayer). The widget tests use the
/// plain provider, so the cached one needs its own check.
void main() {
  late Directory dir;
  setUp(() => dir = Directory.systemTemp.createTempSync('movio_tiles'));
  tearDown(() => dir.deleteSync(recursive: true));

  TileLayer layerWith(TileProvider provider) => TileLayer(
    urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    userAgentPackageName: 'com.movioapp.app',
    tileProvider: provider,
  );

  test('cached provider accepts flutter_map\'s User-Agent', () {
    final provider = cachedTileProvider('${dir.path}/map_tiles');
    expect(() => layerWith(provider), returnsNormally);
    // Ours wins: flutter_map only adds one when none is set.
    expect(provider.headers['User-Agent'], startsWith('MovIO/'));
  });

  test('plain provider accepts it too', () {
    final provider = plainTileProvider();
    expect(() => layerWith(provider), returnsNormally);
    expect(provider.headers['User-Agent'], startsWith('MovIO/'));
  });
}
