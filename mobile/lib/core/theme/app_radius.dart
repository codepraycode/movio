import 'package:flutter/widgets.dart';

/// Corner-radius scale (docs/DESIGN_SYSTEM.md §5). Buttons and chips are fully
/// rounded; keeping the rest named means the whole app rounds consistently.
class AppRadius {
  AppRadius._();

  static const double sm = 8; // inputs, small tags
  static const double md = 12; // icon tiles, snackbars
  static const double lg = 16; // cards
  static const double xl = 16; // hero surfaces
  static const double sheet = 28; // dialogs, bottom sheets
  static const double pill = 999; // fully rounded (buttons, avatars)

  static const BorderRadius brSm = BorderRadius.all(Radius.circular(sm));
  static const BorderRadius brMd = BorderRadius.all(Radius.circular(md));
  static const BorderRadius brLg = BorderRadius.all(Radius.circular(lg));
  static const BorderRadius brXl = BorderRadius.all(Radius.circular(xl));
}
