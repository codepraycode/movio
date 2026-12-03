# MovIO design system

One system for the website, the admin dashboard and the student app. It replaces the colour and
type sections of `internal/admin_design_brief.md`; the screen-by-screen guidance there still applies.

**Direction:** Material 3 structure with a transport-technology character. Calm surfaces, one
green, real data set in monospace, and motion only where something is actually live.

## 1. Brand

| Item | Rule |
| --- | --- |
| Name | **MovIO** (capital I and O). "IO" takes the primary colour in the wordmark |
| Long form | Mobility Optimization Via Intelligent Operations |
| Reader | **TapTrace**, always |
| Mark | The geometric "M" with a GPS node, drawn from the vector (`favicon.svg`, `LogoMark`, `MovioMark`). Never a redrawn or raster variant |
| Gradient | `#22C55E → #0F7A52`, **inside the mark only** |
| Graphic motif | The **route line**: a line with stops. Used sparingly (sign-in, hero, empty states) |

## 2. Colour roles

Screens use roles, never raw hex. Light theme only: these are used outdoors and in bright offices.

| Role | Hex | Use |
| --- | --- | --- |
| primary | `#0F7A52` | Main actions, active state, links |
| on-primary | `#FFFFFF` | Text on primary |
| primary-container | `#CFEBDD` | Selected filters, tonal emphasis |
| on-primary-container | `#05351F` | Text on it |
| secondary-container | `#DDE9E2` | Active navigation, tonal buttons |
| surface | `#F6F8F7` | Page background |
| surface-lowest | `#FFFFFF` | Cards, tables, dialogs |
| surface-low / container / high | `#F0F4F2` / `#E9EFEC` / `#E1E8E4` | Rails, hover, tracks |
| on-surface | `#141C18` | Text |
| on-surface-variant | `#4B5951` | Secondary text |
| outline | `#6F7D76` | Field borders |
| outline-variant | `#D7DFDA` | Card borders, dividers |
| error (+ container) | `#B3261E` / `#FBE3E1` | Failures, deactivation, alerts |
| warning (+ container) | `#A15C06` / `#FCEBCB` | Needs attention |
| deep | `#0B3326` | Dark brand panels (sign-in, wallet card, footer) |

## 3. State language (the same on all three)

**Colour says how fresh the position is. The icon says what kind of vehicle it is.**

| State | Age of last position | Marker | Colour |
| --- | --- | --- | --- |
| Live | up to 10 s | filled, pulsing ring | `#0F7A52` |
| Delayed | up to 30 s | white, solid amber border | `#D97706` |
| Offline | older, or none yet | white, dashed grey border | `#7C8A83` |

10 s is the report's "position visible within 10 s" requirement; the reader sends every 5 s.
State is never shown by colour alone: markers differ in fill and border, chips carry an icon and a
word. Vehicle icons: bus, cab, keke.

**Campus fence.** Every map is held to the campus: SW 7.28887, 5.10894; NE 7.31914, 5.15525
(`maxBoundsViscosity` 1, minimum zoom = the whole fence fills the screen, maximum 19). It is written in
three places; change them together: `dashboard/src/components/map/campus.ts`, website `LiveMap.tsx`,
`mobile/lib/features/tracking/screens/live_map_screen.dart`.

**You are here.** The visitor's own position is the one blue on any map (`#2563EB`, a white-ringed dot
with a faint accuracy circle), so it never reads as a vehicle. It is drawn only inside the fence; outside
it the map says "You're off campus" and how far away the visitor is. Location is only asked for when the
visitor taps the locate button (or already allowed it before). If they refuse, a notice says why MovIO
wants it and how to turn it on.


`dashboard/src/lib/freshness.ts`, `website/src/lib/freshness.ts`,
`mobile/lib/features/tracking/data/freshness.dart`.

## 4. Type

IBM Plex Sans for interface text. IBM Plex Mono for **machine data only**: plate numbers, unit
codes, coordinates, card UIDs, trip IDs, clock times. Both self-hosted.

| Style | Size / weight |
| --- | --- |
| Display (website hero) | 40–52 / 600 |
| Page title | 22–24 / 600 |
| Section title | 16 / 600 |
| Body | 14 (web admin), 16 (website, app) / 400 |
| Label | 12–13 / 500, sentence case |

## 5. Shape and elevation

- Buttons and chips: fully rounded (Material 3). Fields: 8. Cards: 12–16. Dialogs: 28.
- Cards are flat with a 1 px outline. Shadow only on things that float: dialogs, menus,
  snackbars, panels over a map.

## 6. Motion

150–250 ms for state changes. The only looping animation is the live pulse. Respect
`prefers-reduced-motion`.

## 7. Writing

Plain and specific. Buttons name the action ("Deactivate vehicle", "Mark resolved"). Empty states
say what will appear and when. Never show invented numbers; label illustrations as illustrations.

## 8. Avoid

Glow blobs, glass blur, gradient cards or gradient text, floating hover lifts, decorative pill
badges above headings, emoji in interface text, and more than one primary button per view.
