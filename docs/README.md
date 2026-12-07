# MovIO documentation

Start with the [project README](../README.md) for the overview.

## Understand the system

| Document | What's in it |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, a tap end to end, unit registration, MQTT contract, data model, security model, key decisions |
| [TAPPING.md](TAPPING.md) | Everything that can happen when something touches a reader: cards, linked phones, unknown items; one boarding per account per trip; push notifications of each tap's result; linking a phone (HCE) |
| [HARDWARE.md](HARDWARE.md) | TapTrace reader: parts, pin map, power, lights and sounds, firmware stages, measured results, problems solved |
| [API.md](API.md) | REST endpoints and Socket.io events |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | The visual language shared by the dashboard, website and app |

## Run and operate it

| Document | What's in it |
| --- | --- |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Render, Vercel and Supabase setup, environment variables, migrations, rollback, troubleshooting |
| [MovIO_Manual_Test_Plan.md](MovIO_Manual_Test_Plan.md) | Manual test cases, mapped to the requirements |
| [../website/docs/](../website/docs/) | Website-specific notes: Supabase tables for the survey and waitlist, Vercel, the share image |

Per-app setup lives next to the code: [backend](../backend/README.md) · [dashboard](../dashboard/README.md) · [website](../website/README.md) · [mobile](../mobile/README.md) · [firmware](../firmware/README.md).

## Policies

| Document | What's in it |
| --- | --- |
| [legal/PRIVACY_POLICY.md](legal/PRIVACY_POLICY.md) | Privacy policy for the app and services |
| [legal/TERMS_OF_SERVICE.md](legal/TERMS_OF_SERVICE.md) | Terms of service |
| [../SECURITY.md](../SECURITY.md) | Reporting a vulnerability; known limitations |

## Write-ups

| Document | What's in it |
| --- | --- |
| [writeups/topup-identifier-collision.md](writeups/topup-identifier-collision.md) | How an ambiguous account lookup could have sent a top-up to the wrong person, and the fix |

## Research data

| Document | What's in it |
| --- | --- |
| [research/survey/](research/survey/README.md) | Raw responses to the June 2026 student transport survey (104, anonymous), with a column guide and headline figures |

## Engineering notes

[internal/](internal/README.md) holds working notes kept for the record: the original project brief, the dashboard design brief, the July 2026 development log, mobile release notes and implementation plans. They show how the project got here. Where they disagree with the documents above, the documents above are current.
