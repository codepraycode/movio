import 'package:flutter/services.dart';

/// Formats the local part of a Nigerian mobile number as `803 123 4567`.
/// The country code (+234) is shown as a field prefix, not stored here; a single
/// leading 0 is dropped so `0803…` and `803…` both normalise to 10 digits.
class NigerianPhoneFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue _, TextEditingValue next) {
    var digits = next.text.replaceAll(RegExp('[^0-9]'), '');
    if (digits.startsWith('0')) digits = digits.substring(1);
    if (digits.length > 10) digits = digits.substring(0, 10);

    final b = StringBuffer();
    for (var i = 0; i < digits.length; i++) {
      if (i == 3 || i == 6) b.write(' ');
      b.write(digits[i]);
    }

    final text = b.toString();
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}

/// Strips a formatted Nigerian local number down to its 10 digits (no spaces,
/// no leading 0) — for validation and for building the E.164 value to send.
String nigerianLocalDigits(String formatted) {
  var d = formatted.replaceAll(RegExp('[^0-9]'), '');
  if (d.startsWith('0')) d = d.substring(1);
  return d;
}
