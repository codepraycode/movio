import 'package:flutter/material.dart';

/// Touching anywhere outside a text field removes its focus, which also hides
/// the keyboard. Installed once above the whole app, so every field gets it.
///
/// Flutter already reports "touched outside this field" as an
/// [EditableTextTapOutsideIntent], but on phones its default action does nothing
/// for finger touches. This replaces that action.
///
/// Touching another text field, or a field's own button (show password), does
/// not count as outside.
class TapOutsideToBlur extends StatelessWidget {
  const TapOutsideToBlur({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Actions(
      actions: {
        EditableTextTapOutsideIntent:
            CallbackAction<EditableTextTapOutsideIntent>(
          onInvoke: (intent) {
            intent.focusNode.unfocus();
            return null;
          },
        ),
      },
      child: child,
    );
  }
}
