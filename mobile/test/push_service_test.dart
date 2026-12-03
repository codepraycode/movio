import 'package:flutter_test/flutter_test.dart';
import 'package:movio_mobile/features/notifications/push_service.dart';

void main() {
  test('a boarding push is read from FCM data (all strings)', () {
    final push = parseBoardingPush(
      {'type': 'boarding', 'result': 'tap_in', 'trip_id': 't1', 'balance': '4'},
      'Boarded · FUTA-001',
      '1 credit used with your card. 4 credits left.',
    )!;
    expect(push.charged, isTrue);
    expect(push.refused, isFalse);
    expect(push.balance, 4);
    expect(push.title, 'Boarded · FUTA-001');
  });

  test('already boarded is neither charged nor refused', () {
    final push = parseBoardingPush(
      {'type': 'boarding', 'result': 'already_boarded', 'balance': '2'},
      't',
      'b',
    )!;
    expect(push.charged, isFalse);
    expect(push.refused, isFalse);
  });

  test('no credits is refused; an empty balance stays unknown', () {
    final push = parseBoardingPush(
      {'type': 'boarding', 'result': 'insufficient_credits', 'balance': ''},
      null,
      null,
    )!;
    expect(push.refused, isTrue);
    expect(push.balance, isNull);
    expect(push.title, 'MovIO');
  });

  test('other messages are ignored', () {
    expect(parseBoardingPush({'type': 'news'}, 't', 'b'), isNull);
    expect(parseBoardingPush({}, 't', 'b'), isNull);
  });
}
