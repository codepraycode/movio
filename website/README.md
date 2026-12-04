# MovIO website

The public face of **MovIO**, smart campus transport for the Federal University of Technology, Akure (FUTA). Live at **[movioapp.vercel.app](https://movioapp.vercel.app)**.

| Page | Purpose |
| --- | --- |
| `/` | Landing page: the problem, what MovIO does, honest *Live* / *Coming* badges, SDG alignment |
| `/live` | Public live map of shuttles on a trip (no driver names) |
| `/about` | About the project: origin, supervisor (Dr. Ibraheem Temitope Jimoh), research method, what was built, measured results, SDGs, how to cite |
| `/download` | Android app download (the latest GitHub Release) with install steps; shows "coming soon" until a release exists |
| `/topup` | Transit Credit top-up with Paystack, by username, matric number or email; no login needed |
| `/complaint`, `/delete-account` | Guest complaints and account-deletion requests |
| `/survey` | Closed: thanks respondents and shows the key results (104 responses, June 2026). Old links still land here |
| `/privacy`, `/terms` | Legal pages |

The live map, top-up and complaints use the [MovIO backend](../backend/README.md). The survey and waitlist write directly to Supabase, gated by row-level security.

---

## Tech stack

| Layer       | Choice                                  |
| ----------- | --------------------------------------- |
| Framework   | React 19 + Vite (Rolldown, React Compiler) |
| Language    | TypeScript                              |
| Styling     | Tailwind CSS v4, IBM Plex (self-hosted) |
| Routing     | React Router 7                          |
| Maps        | Leaflet / OpenStreetMap                 |
| Data        | MovIO backend (REST + Socket.io); Supabase for survey and waitlist |
| Hosting     | Vercel                                  |
| Payments    | Paystack (`@paystack/inline-js`) — Transit Credit top-up |
| Tooling     | ESLint + Prettier, yarn                 |

UI components in `src/components/ui/` are hand-rolled with Tailwind to keep dependencies small. The look follows [docs/DESIGN_SYSTEM.md](../docs/DESIGN_SYSTEM.md).

---

## Project structure

```
website/
├── public/
│   └── favicon.svg
├── src/
│   ├── lib/
│   │   ├── supabase.ts        # Supabase client + helpers
│   │   ├── survey.ts          # Declarative 18-question survey definition + types
│   │   ├── track-api.ts       # Live-map reads from the MovIO backend (not Supabase)
│   │   ├── backend.ts         # Shared POST helper + envelope handling for backend calls
│   │   ├── wallet-api.ts      # Paystack top-up initiate/verify (no login)
│   │   ├── complaints-api.ts  # Guest complaint / account-deletion submit (no login)
│   │   └── utils.ts           # cn() class-name helper
│   ├── components/
│   │   ├── ui/                # Button, Card, Input, Label, Textarea, OptionGroup
│   │   │                      #   (radio/checkbox), ScaleSelect, ModeRatingGrid,
│   │   │                      #   Progress, toast
│   │   ├── Navbar.tsx
│   │   ├── Footer.tsx
│   │   ├── PageShell.tsx      # Shared header/footer shell for the interactive pages
│   │   ├── LegalLayout.tsx    # Shared shell for Privacy / Terms
│   │   ├── ProgressBar.tsx    # Per-section "Question x of N" indicator
│   │   ├── SurveyHost.tsx     # Founder avatar + speech bubble (the "host")
│   │   ├── SurveyQuestion.tsx # Renders one question from the config + reactions
│   │   ├── Confetti.tsx       # Lightweight celebration on the thank-you screen
│   │   └── WaitlistForm.tsx   # Reused on landing + survey exit/thank-you
│   ├── pages/
│   │   ├── Landing.tsx        # Route: /       (hero, features, SDG, app pre-launch)
│   │   ├── Survey.tsx         # Route: /survey
│   │   ├── LiveMap.tsx        # Route: /live   (real backend GPS, no auth)
│   │   ├── TopUp.tsx          # Route: /topup  (Paystack Transit Credit top-up)
│   │   ├── Complaint.tsx      # Route: /complaint      (guest problem report)
│   │   ├── DeleteAccount.tsx  # Route: /delete-account (Play Store deletion path)
│   │   ├── Privacy.tsx        # Route: /privacy
│   │   └── Terms.tsx          # Route: /terms
│   ├── App.tsx                # Router + ToastProvider
│   ├── main.tsx               # Entry point
│   └── index.css              # Tailwind + brand theme
├── supabase/
│   └── schema.sql             # Tables + RLS policies (run in Supabase SQL editor)
├── docs/
│   ├── SUPABASE.md            # Database setup
│   └── DEPLOYMENT.md          # Vercel deployment
├── .env.example               # Copy to .env.local and fill in
├── vercel.json                # SPA rewrites for client-side routing
└── ...config (vite, tsconfig, eslint, prettier, editorconfig)
```

---

## Getting started

Prerequisites: **Node 20+** and **yarn** (standardised across the monorepo — backend/dashboard also use yarn).

```bash
# 1. Install dependencies
yarn install

# 2. Configure environment
cp .env.example .env.local
#   then edit .env.local with your Supabase URL + anon key
#   (Supabase dashboard → Settings → API)

# 3. Set up the database
#   Run supabase/schema.sql in the Supabase SQL editor (see docs/SUPABASE.md)

# 4. Start the dev server
yarn dev
```

The app runs at <http://localhost:5173>.

### Scripts

| Command         | What it does                                   |
| --------------- | ---------------------------------------------- |
| `yarn dev`      | Start the Vite dev server                      |
| `yarn build`    | Type-check (`tsc -b`) and build for production |
| `yarn preview`  | Preview the production build locally           |
| `yarn lint`     | Run ESLint                                      |
| `yarn format`   | Format the codebase with Prettier              |

---

## Environment variables

Defined in `.env.local` (never committed — it's gitignored):

```
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key

# Live map + top-up + guest complaints read/write the MovIO backend (not Supabase)
VITE_API_BASE_URL=http://localhost:4000            # Render backend URL in prod
# VITE_SOCKET_URL=http://localhost:4000            # defaults to VITE_API_BASE_URL

# Paystack PUBLIC key for the Transit Credit top-up page (pk_test_… in dev).
# The SECRET key stays in the backend only, never here.
VITE_PAYSTACK_PUBLIC_KEY=pk_test_xxxxxxxxxxxxxxxxxxxx
```

These variables must be added in **Vercel → Project Settings →
Environment Variables** before deploying. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
Full descriptions of each are in [`.env.example`](.env.example).

---

## Code style & editor setup

- **Prettier** owns formatting. Config in `.prettierrc.json`:
  **4-space indent**, single quotes, no semicolons, trailing commas, 100-char
  width, with `prettier-plugin-tailwindcss` to auto-sort Tailwind classes.
- **ESLint** (flat config in `eslint.config.js`) handles code quality and defers
  all formatting to Prettier via `eslint-config-prettier`.
- **`.editorconfig`** enforces 4-space indent / LF endings across editors.
- **VS Code** (`.vscode/settings.json`) is set to **format on save** (and
  auto-save on focus change) using Prettier, plus ESLint auto-fix on save.
  Recommended extensions are in `.vscode/extensions.json` — accept the prompt to
  install Prettier, ESLint, and the Tailwind IntelliSense extensions.

---

## The survey (closed)

The 18-question needs-assessment survey ran in June 2026 (104 responses) and is now closed. `/survey` shows a thank-you page with the key results; the questionnaire and its components were removed from the site (they remain in git history). The data stays in Supabase (`survey_responses`, `waitlist`) and is still exported from `/admin` (`src/lib/survey.ts` holds the question definitions the export uses). Schema and how the data maps into the report: [`docs/SUPABASE.md`](docs/SUPABASE.md).

---

## Deployment

Push to GitHub and import the repo into Vercel — it auto-detects Vite. Add the
two environment variables, deploy, and share the URL. Full steps in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
