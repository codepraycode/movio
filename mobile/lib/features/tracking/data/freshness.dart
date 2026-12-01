/// How old a vehicle's last position is - the one "state language" shared with
/// the website and the admin dashboard (docs/DESIGN_SYSTEM.md §3).
enum Freshness {
  live('Live'),
  delayed('Delayed'),
  offline('Offline');

  const Freshness(this.label);

  final String label;
}

/// The reader sends a position every 5 s and the report requires it to be
/// visible within 10 s, so anything up to 10 s old counts as live.
const Duration liveWithin = Duration(seconds: 10);
const Duration delayedWithin = Duration(seconds: 30);

Freshness freshnessOf(DateTime? lastFix, DateTime now) {
  if (lastFix == null) return Freshness.offline;
  final age = now.difference(lastFix);
  if (age <= liveWithin) return Freshness.live;
  if (age <= delayedWithin) return Freshness.delayed;
  return Freshness.offline;
}
