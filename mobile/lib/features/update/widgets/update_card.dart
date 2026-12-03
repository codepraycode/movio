import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_radius.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_typography.dart';
import '../data/update_service.dart';

/// "Update available" card at the top of the profile. Tapping it opens the
/// website's download page, which explains how to install over the old version.
class UpdateCard extends StatelessWidget {
  const UpdateCard({super.key, required this.update, required this.onTap});

  final AppUpdate update;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.brand50,
      borderRadius: AppRadius.brLg,
      child: InkWell(
        borderRadius: AppRadius.brLg,
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.lg),
          decoration: BoxDecoration(
            borderRadius: AppRadius.brLg,
            border: Border.all(color: AppColors.brand200),
          ),
          child: Row(
            children: [
              const Icon(
                Icons.system_update_rounded,
                size: 26,
                color: AppColors.brand700,
              ),
              const SizedBox(width: AppSpacing.lg),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Update available', style: AppTypography.titleMd),
                    const SizedBox(height: 3),
                    Text(
                      'Version ${update.latest} is out (you have ${update.current}). '
                      'Tap to download it. You’ll stay signed in.',
                      style: AppTypography.caption.copyWith(
                        color: AppColors.brand800,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              const Icon(
                Icons.open_in_new_rounded,
                size: 20,
                color: AppColors.brand700,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
