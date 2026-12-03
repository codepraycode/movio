import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../../core/config/env.dart';

/// A newer version of the app than the one installed.
class AppUpdate {
  const AppUpdate({required this.latest, required this.current});

  final String latest;
  final String current;
}

/// Asks GitHub which app version is the newest release, and says whether it is
/// newer than this build.
///
/// The app is distributed from the website's /download page, which serves the
/// files of the latest GitHub Release (published by `mobile/release.sh publish`).
/// The same release tells us the newest version number: tag `v1.2.0` → 1.2.0.
///
/// Never throws. No answer, a failed lookup or a development build all mean
/// "no update to show": a missed notice is harmless, a wrong one isn't.
class UpdateService {
  UpdateService({http.Client? client, String? currentVersion})
    : _client = client ?? http.Client(),
      _current = currentVersion ?? Env.appVersion;

  static final UpdateService instance = UpdateService();

  static final Uri _latestRelease = Uri.parse(
    'https://api.github.com/repos/codepraycode/movio/releases/latest',
  );

  final http.Client _client;
  final String _current;

  // One lookup per app session: GitHub allows 60 lookups an hour per network
  // address, and students on the same mobile network can share one.
  Future<AppUpdate?>? _check;

  Future<AppUpdate?> check() => _check ??= _lookUp();

  Future<AppUpdate?> _lookUp() async {
    if (parseVersion(_current) == null) return null; // development build
    try {
      final res = await _client
          .get(
            _latestRelease,
            headers: {'Accept': 'application/vnd.github+json'},
          )
          .timeout(const Duration(seconds: 10));
      if (res.statusCode != 200) return null;
      final body = jsonDecode(res.body);
      if (body is! Map) return null;
      final latest = (body['tag_name'] as String?)?.replaceFirst(
        RegExp('^v'),
        '',
      );
      if (latest == null || !isNewer(latest, _current)) return null;
      return AppUpdate(latest: latest, current: _current);
    } catch (_) {
      return null; // offline, timed out, or an unexpected reply
    }
  }

  /// Where the student goes to get the new version.
  static Uri get downloadPage => Uri.parse('${Env.webBaseUrl}/download');
}

/// "1.2.0" → [1, 2, 0]. Null when it isn't a plain dotted version.
List<int>? parseVersion(String version) {
  if (!RegExp(r'^\d+(\.\d+)*$').hasMatch(version)) return null;
  return version.split('.').map(int.parse).toList();
}

/// Whether [latest] is a higher version than [current]. Missing parts count as
/// 0, so 1.2 == 1.2.0. Anything unreadable is never "newer".
bool isNewer(String latest, String current) {
  final a = parseVersion(latest);
  final b = parseVersion(current);
  if (a == null || b == null) return false;
  for (var i = 0; i < (a.length > b.length ? a.length : b.length); i++) {
    final x = i < a.length ? a[i] : 0;
    final y = i < b.length ? b[i] : 0;
    if (x != y) return x > y;
  }
  return false;
}
