import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:movio_mobile/core/theme/app_theme.dart';
import 'package:movio_mobile/core/network/api_exception.dart';
import 'package:movio_mobile/features/nfc/data/nfc_capability_service.dart';
import 'package:movio_mobile/features/nfc/data/phone_link_repository.dart';
import 'package:movio_mobile/features/nfc/screens/nfc_setup_screen.dart';

/// PSD-104: the screen must report the phone's *real* capability and handle
/// the no-NFC path gracefully. These tests inject fake probes (the `probe`
/// test seam) so no platform channel is touched.

/// Stands in for the backend + Android side of phone linking.
class FakePhoneLink extends PhoneLinkRepository {
  FakePhoneLink(this.state, {this.failStatus = false});

  PhoneLinkState state;
  bool failStatus;
  int statusCalls = 0;
  int linkCalls = 0;
  int unlinkCalls = 0;

  @override
  Future<PhoneLinkStatus> status(String token) async {
    statusCalls++;
    if (failStatus) throw ApiException.network();
    return PhoneLinkStatus(state, linkedAt: DateTime(2026, 12, 3));
  }

  @override
  Future<PhoneLinkStatus> link(String token) async {
    linkCalls++;
    state = PhoneLinkState.thisPhone;
    return PhoneLinkStatus(state, linkedAt: DateTime(2026, 12, 3));
  }

  @override
  Future<void> unlink(String token) async {
    unlinkCalls++;
    state = PhoneLinkState.notLinked;
  }
}

const _hceReady =
    NfcCapability(hasHardware: true, enabled: true, hceSupported: true);

void main() {
  Widget screenWith(NfcCapability cap, {FakePhoneLink? link}) => MaterialApp(
        theme: AppTheme.light(),
        home: NfcSetupScreen(
          probe: () async => cap,
          scanTheatre: Duration.zero, // skip the scan theatre in tests
          phoneLink: link ?? FakePhoneLink(PhoneLinkState.thisPhone),
          authToken: 'jwt',
        ),
      );

  testWidgets('no-NFC phone reports "physical card required" without crashing',
      (tester) async {
    await tester.pumpWidget(screenWith(const NfcCapability(
      hasHardware: false,
      enabled: false,
      hceSupported: false,
    )));
    await tester.pumpAndSettle();

    expect(
        find.text('NFC not available — physical card required'), findsOneWidget);
    expect(find.text('Got it'), findsOneWidget); // graceful, actionable exit
  });

  testWidgets('NFC + HCE phone reports HCE mode supported', (tester) async {
    await tester.pumpWidget(screenWith(const NfcCapability(
      hasHardware: true,
      enabled: true,
      hceSupported: true,
    )));
    await tester.pumpAndSettle();

    expect(find.text('NFC available — HCE mode supported'), findsOneWidget);
    expect(find.text('Finish setup'), findsOneWidget); // setup (not status) mode
  });

  testWidgets('HCE phone not linked: the main action links it to the account',
      (tester) async {
    final link = FakePhoneLink(PhoneLinkState.notLinked);
    await tester.pumpWidget(screenWith(_hceReady, link: link));
    await tester.pumpAndSettle();

    expect(find.text('Not linked yet'), findsOneWidget);
    expect(find.text('Finish setup'), findsNothing);
    await tester.tap(find.text('Link this phone'));
    await tester.pumpAndSettle();

    expect(link.linkCalls, 1);
    expect(find.text('This phone is linked'), findsOneWidget);
    expect(find.text('Finish setup'), findsOneWidget);
    expect(find.text('Unlink this phone'), findsOneWidget);
  });

  testWidgets('account linked to another phone offers to link this one instead',
      (tester) async {
    await tester.pumpWidget(screenWith(_hceReady,
        link: FakePhoneLink(PhoneLinkState.otherPhone)));
    await tester.pumpAndSettle();

    expect(find.text('Linked to another phone'), findsOneWidget);
    expect(find.text('Link this phone instead'), findsOneWidget);
  });

  testWidgets('a lost phone can be unlinked from another phone without linking it',
      (tester) async {
    final link = FakePhoneLink(PhoneLinkState.otherPhone);
    await tester.pumpWidget(screenWith(_hceReady, link: link));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Unlink the other phone'));
    await tester.pumpAndSettle();
    expect(find.text('Unlink the other phone?'), findsOneWidget);
    await tester.tap(find.text('Unlink'));
    await tester.pumpAndSettle();

    expect(link.unlinkCalls, 1);
    expect(link.linkCalls, 0);
    expect(find.text('Not linked yet'), findsOneWidget);
  });

  testWidgets('status lookup failing offers Try again, which retries',
      (tester) async {
    final link = FakePhoneLink(PhoneLinkState.notLinked, failStatus: true);
    await tester.pumpWidget(screenWith(_hceReady, link: link));
    await tester.pumpAndSettle();

    expect(find.text('Couldn’t check your account'), findsOneWidget);
    link.failStatus = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(link.statusCalls, 2);
    expect(find.text('Link this phone'), findsOneWidget);
  });

  testWidgets('unlinking asks first, then shows the phone as not linked',
      (tester) async {
    final link = FakePhoneLink(PhoneLinkState.thisPhone);
    await tester.pumpWidget(screenWith(_hceReady, link: link));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Unlink this phone'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Unlink'));
    await tester.pumpAndSettle();

    expect(link.unlinkCalls, 1);
    expect(find.text('Not linked yet'), findsOneWidget);
  });

  testWidgets('a phone that can\'t tap never asks the backend about linking',
      (tester) async {
    final link = FakePhoneLink(PhoneLinkState.notLinked);
    await tester.pumpWidget(screenWith(
        const NfcCapability(
            hasHardware: true, enabled: true, hceSupported: false),
        link: link));
    await tester.pumpAndSettle();

    expect(link.statusCalls, 0);
    expect(find.text('Link this phone'), findsNothing);
  });

  testWidgets('NFC off shows the guided "Turn on NFC" fix', (tester) async {
    await tester.pumpWidget(screenWith(const NfcCapability(
      hasHardware: true,
      enabled: false,
      hceSupported: true,
    )));
    await tester.pumpAndSettle();

    expect(find.text('Turn on NFC'), findsOneWidget);
  });

  test('readiness mapping puts a missing HCE feature above the NFC toggle', () {
    // HCE definitively absent -> card required even though NFC is merely off.
    const cap =
        NfcCapability(hasHardware: true, enabled: false, hceSupported: false);
    expect(cap.readiness, NfcReadiness.cardOnly);
  });
}
