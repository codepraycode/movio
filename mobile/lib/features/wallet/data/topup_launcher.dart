import 'package:url_launcher/url_launcher.dart';

import '../../../core/config/env.dart';
import '../../auth/data/auth_models.dart';

/// Opens the website's top-up page in the phone's browser, with the signed-in
/// account already filled in:
///
///   https://…/topup?username=ada&email=ada@example.com&from=app
///
/// `from=app` makes the page offer a "Back to MovIO" button after payment. The
/// email is only a convenience: the page lets the student change it, and
/// Paystack sends its receipt there.
///
/// Returns false if no browser could be opened.
Future<bool> openTopUpPage(AuthUser user) async {
  final uri = Uri.parse('${Env.webBaseUrl}/topup').replace(
    queryParameters: {
      'username': user.username,
      'email': user.email,
      'from': 'app',
    },
  );
  try {
    // A real browser, not an in-app view: Paystack's payment window works best there.
    return await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    return false;
  }
}
