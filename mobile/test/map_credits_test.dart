import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/features/legal/legal_content.dart';

Future<void> _show(WidgetTester tester, Widget screen) async {
  tester.view.physicalSize = const Size(780, 3200); // tall: the whole page fits
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(theme: AppTheme.light(), home: screen));
  await tester.pump(const Duration(milliseconds: 500));
}

void main() {
  testWidgets('the app credits OpenStreetMap and its licence', (tester) async {
    await _show(tester, LegalContent.credits());
    expect(find.text('Map credits'), findsOneWidget);
    expect(find.textContaining('© OpenStreetMap contributors'), findsOneWidget);
    expect(find.textContaining('Open Database Licence'), findsOneWidget);
    expect(find.textContaining('openstreetmap.org/copyright'), findsOneWidget);
  });

  testWidgets('the privacy policy says the map comes from OpenStreetMap', (
    tester,
  ) async {
    await _show(tester, LegalContent.privacy());
    expect(find.text('Map pictures'), findsOneWidget);
    expect(find.textContaining('OpenStreetMap'), findsWidgets);
  });
}
