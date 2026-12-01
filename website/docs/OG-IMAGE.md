# Open Graph image — `public/og.jpg`

The card shown when a MovIO link is shared (WhatsApp, X, LinkedIn, iMessage). It is referenced
from `index.html` and must stay at `public/og.jpg`.

## Specs

- **Size:** 1200 × 630 px, JPG.
- **Safe area:** nothing important within 80 px of an edge; some apps crop.
- **Brand:** follow `docs/DESIGN_SYSTEM.md` — the deep green `#0B3326` background, IBM Plex Sans
  600, the mark from `public/favicon.svg` unchanged, and the route line as the only graphic.

## Current card

- Mark + "MovIO"
- "Stop guessing when the shuttle will show up." (the website's main heading)
- "Live shuttle tracking and tap-to-board for the FUTA campus."
- "Mobility Optimization Via Intelligent Operations"

It carries no figures, arrival times or passenger counts. Keep it that way: a share card must not
show numbers the system didn't measure.

## After changing it

- Check it with <https://www.opengraph.xyz> or the Facebook Sharing Debugger. Both also force the
  platforms to fetch the new image instead of a cached one.
- The absolute URLs in `index.html` point at `https://movioapp.vercel.app`; update them only if the
  domain changes.
