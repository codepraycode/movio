import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_system_ui.dart';
import '../../../core/theme/app_typography.dart';
import '../../../shared/utils/input_formatters.dart';
import '../../../shared/utils/validators.dart';
import '../../../shared/widgets/app_background.dart';
import '../../../shared/widgets/app_snackbar.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/primary_button.dart';
import '../../../shared/widgets/screen_header.dart';
import '../../auth/state/auth_provider.dart';

/// The details sign-up doesn't ask for: full name, matric number and phone.
/// All optional; clearing a field removes it from the account.
class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullName = TextEditingController();
  final _matricNo = TextEditingController();
  final _phone = TextEditingController();
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    _fullName.text = user?.fullName ?? '';
    _matricNo.text = user?.matricNo ?? '';
    // Stored as +234XXXXXXXXXX; the field shows only the local part.
    final local = (user?.phone ?? '').replaceFirst('+234', '');
    _phone.text = NigerianPhoneFormatter()
        .formatEditUpdate(TextEditingValue.empty, TextEditingValue(text: local))
        .text;
  }

  @override
  void dispose() {
    _fullName.dispose();
    _matricNo.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    if (!_formKey.currentState!.validate()) return;

    final local = nigerianLocalDigits(_phone.text);
    final auth = context.read<AuthProvider>();
    final navigator = Navigator.of(context);

    setState(() => _saving = true);
    try {
      await auth.updateProfile(
        fullName: _fullName.text,
        matricNo: _matricNo.text,
        phone: local.isEmpty ? '' : '+234$local',
      );
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      AppSnackbar.success(context, 'Profile saved');
      navigator.pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      // The session ended: unwind so the login screen underneath is visible.
      if (!auth.isAuthenticated) {
        navigator.popUntil((route) => route.isFirst);
        return;
      }
      setState(() => _saving = false);
      // Prefer the field's own message ("matric_no must be ...") when there is one.
      AppSnackbar.error(context, e.fieldErrors?.first ?? e.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _saving = false);
      AppSnackbar.error(context, 'Something went wrong — please try again');
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppSystemUi.dark,
      child: Scaffold(
        backgroundColor: AppColors.paper,
        body: AppBackground(
          child: SafeArea(
            child: Column(
              children: [
                const ScreenHeader(title: 'Your profile'),
                Expanded(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(AppSpacing.page),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          AppTextField(
                            label: 'Full name',
                            controller: _fullName,
                            hint: 'Enter your full name',
                            prefixIcon: Icons.person_outline,
                            textCapitalization: TextCapitalization.words,
                            textInputAction: TextInputAction.next,
                            inputFormatters: [
                              LengthLimitingTextInputFormatter(150),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.xl),
                          // No mask: undergraduate, postgraduate and older
                          // matric numbers don't share one pattern.
                          AppTextField(
                            label: 'Matric number (optional)',
                            controller: _matricNo,
                            hint: 'If you are or were a student',
                            prefixIcon: Icons.badge_outlined,
                            textCapitalization: TextCapitalization.characters,
                            textInputAction: TextInputAction.next,
                            inputFormatters: [
                              LengthLimitingTextInputFormatter(30),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          Text(
                            'MovIO doesn’t verify matric numbers yet.',
                            style: AppTypography.caption,
                          ),
                          const SizedBox(height: AppSpacing.xl),
                          AppTextField(
                            label: 'Phone (optional)',
                            controller: _phone,
                            hint: '803 123 4567',
                            keyboardType: TextInputType.phone,
                            textInputAction: TextInputAction.done,
                            inputFormatters: [NigerianPhoneFormatter()],
                            validator: Validators.nigerianPhone,
                            onFieldSubmitted: (_) => _save(),
                            prefix: Padding(
                              padding:
                                  const EdgeInsets.only(left: 16, right: 10),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text('🇳🇬', style: AppTypography.bodyLg),
                                  const SizedBox(width: 6),
                                  Text('+234', style: AppTypography.dataMd),
                                  const SizedBox(width: 10),
                                  Container(
                                      width: 1,
                                      height: 22,
                                      color: AppColors.line),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xxl),
                          PrimaryButton(
                            label: 'Save',
                            loading: _saving,
                            onPressed: _save,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
