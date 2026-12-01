import 'package:flutter/material.dart';

/// MovIO colour tokens - the same values as the website and the admin dashboard
/// (docs/DESIGN_SYSTEM.md). Light theme only.
///
/// Screens should mostly read roles off `Theme.of(context).colorScheme`, which
/// `AppTheme` builds from these values. Keeping the tokens in one place means a
/// rebrand is a one-file change.
class AppColors {
  AppColors._();

  // --- Brand ramp (green) -----------------------------------------------------
  static const Color brand50 = Color(0xFFEEF7F2);
  static const Color brand100 = Color(0xFFCFEBDD); // primary container
  static const Color brand200 = Color(0xFFA7DAC1);
  static const Color brand300 = Color(0xFF6EE7B7); // accents on dark
  static const Color brand500 = Color(0xFF22C55E); // logo gradient, light stop
  static const Color brand600 = Color(0xFF0F7A52); // primary
  static const Color brand700 = Color(0xFF0F7A52); // primary
  static const Color brand800 = Color(0xFF09503A);
  static const Color brand900 = Color(0xFF05351F); // text on primary container

  /// Dark brand panels: sign-in header, splash, the wallet card.
  static const Color deep = Color(0xFF0B3326);

  // --- Neutrals ---------------------------------------------------------------
  static const Color ink = Color(0xFF141C18); // primary text / headers
  static const Color inkMuted = Color(0xFF4B5951); // secondary text
  static const Color inkFaint = Color(0xFF6F7D76); // hints, disabled, captions
  static const Color paper = Color(0xFFF6F8F7); // page background
  static const Color surface = Color(0xFFFFFFFF); // cards / sheets
  static const Color line = Color(0xFFD7DFDA); // borders, dividers
  static const Color lineSoft = Color(0xFFE9EFEC); // subtle fills, tracks

  // --- Semantic. Each means one thing, so state reads at a glance -------------
  static const Color success = brand600;
  static const Color warning = Color(0xFFA15C06);
  static const Color warningContainer = Color(0xFFFCEBCB);
  static const Color onWarningContainer = Color(0xFF4A2A02);
  static const Color error = Color(0xFFB3261E);
  static const Color errorContainer = Color(0xFFFBE3E1);
  static const Color onBrand = Color(0xFFFFFFFF); // text/icons on a brand fill

  // --- Vehicle position freshness (see features/tracking/data/freshness.dart) -
  static const Color live = brand600;
  static const Color delayed = Color(0xFFD97706);
  static const Color offline = Color(0xFF7C8A83);
}
