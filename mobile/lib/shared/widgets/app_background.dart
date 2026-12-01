import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';

/// The page background: one flat surface colour, so cards and real data are
/// what the eye lands on.
class AppBackground extends StatelessWidget {
  const AppBackground({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    // Expands like a Scaffold body, whatever size the child asks for.
    return ColoredBox(
      color: AppColors.paper,
      child: SizedBox.expand(child: child),
    );
  }
}
