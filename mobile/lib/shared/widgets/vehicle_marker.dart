import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../features/tracking/data/freshness.dart';

/// Backend enum: bus | cab | tricycle.
IconData vehicleIcon(String type) => switch (type) {
  'cab' => Icons.local_taxi_rounded,
  'tricycle' => Icons.electric_rickshaw,
  _ => Icons.directions_bus_rounded,
};

String vehicleLabel(String type) => switch (type) {
  'cab' => 'Cab',
  'tricycle' => 'Keke',
  _ => 'Bus',
};

Color freshnessColor(Freshness state) => switch (state) {
  Freshness.live => AppColors.live,
  Freshness.delayed => AppColors.delayed,
  Freshness.offline => AppColors.offline,
};

/// A vehicle as drawn on every MovIO map. Colour says how fresh the position is;
/// the icon says what kind of vehicle it is. The states also differ in fill and
/// border (filled / solid ring / dashed ring), so colour is never the only cue.
class VehicleMarker extends StatelessWidget {
  const VehicleMarker({
    super.key,
    required this.freshness,
    this.type,
    this.size = 40,
    this.selected = false,
    this.shadow = true,
  });

  final Freshness freshness;

  /// Null draws the state shape alone (used in the map legend).
  final String? type;
  final double size;
  final bool selected;
  final bool shadow;

  @override
  Widget build(BuildContext context) {
    final color = freshnessColor(freshness);
    final filled = freshness == Freshness.live;

    Widget marker = Container(
      height: size,
      width: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: filled ? color : AppColors.surface,
        border: switch (freshness) {
          Freshness.live => Border.all(
            color: AppColors.surface,
            width: size / 20,
          ),
          Freshness.delayed => Border.all(color: color, width: size / 18),
          Freshness.offline => null, // dashed, painted below
        },
        boxShadow: shadow
            ? [
                BoxShadow(
                  color: AppColors.ink.withValues(alpha: 0.2),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ]
            : null,
      ),
      child: type == null
          ? null
          : Icon(
              vehicleIcon(type!),
              size: size * 0.52,
              color: filled ? AppColors.onBrand : color,
            ),
    );

    if (freshness == Freshness.offline) {
      marker = CustomPaint(
        foregroundPainter: _DashedCircle(color, size / 18),
        child: marker,
      );
    }
    if (selected) {
      // The ring has the marker's own state colour, so a selected vehicle still
      // says whether its position is live, delayed or offline.
      marker = Container(
        padding: const EdgeInsets.all(2),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: color, width: 2.5),
        ),
        child: marker,
      );
    }
    return marker;
  }
}

class _DashedCircle extends CustomPainter {
  const _DashedCircle(this.color, this.width);

  final Color color;
  final double width;

  @override
  void paint(Canvas canvas, Size size) {
    const dashes = 10;
    const sweep = 2 * math.pi / dashes;
    final rect = (Offset.zero & size).deflate(width / 2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width;
    for (var i = 0; i < dashes; i++) {
      canvas.drawArc(rect, i * sweep, sweep * 0.6, false, paint);
    }
  }

  @override
  bool shouldRepaint(_DashedCircle old) =>
      old.color != color || old.width != width;
}
