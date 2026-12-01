import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';
import 'movio_mark.dart';

/// The MovIO lockup: the vector mark plus the "MovIO" wordmark. Drawn in code, so
/// it matches the website and dashboard exactly and stays sharp at any size.
class MovioWordmark extends StatelessWidget {
  const MovioWordmark({super.key, this.height = 32, this.onDark = false});

  /// Height of the mark; the text scales with it.
  final double height;

  /// True on the deep brand colour.
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final text = AppTypography.headingLg.copyWith(
      fontSize: height * 0.7,
      color: onDark ? AppColors.onBrand : AppColors.ink,
    );
    return Semantics(
      label: 'MovIO',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          MovioMark(size: height),
          SizedBox(width: height * 0.28),
          Text.rich(
            TextSpan(
              text: 'Mov',
              children: [
                TextSpan(
                  text: 'IO',
                  style: TextStyle(
                    color: onDark ? AppColors.brand300 : AppColors.brand600,
                  ),
                ),
              ],
            ),
            style: text,
          ),
        ],
      ),
    );
  }
}
