# AGENTS.md

The canonical project guide for this repository is **`CLAUDE.md`** in the repo root. Read it in full before making any change. It contains the project context, architecture, hardware as built, conventions, roadmap and open items, and its rules apply to every tool and agent, not only Claude Code.

The most important rules, repeated here for tools that only read this file:

1. **No AI attribution anywhere.** No `Co-Authored-By`, "Generated with …" or session trailers in commits, PRs or files. Commits use the engineer's own git identity only. Never bypass the `.githooks/commit-msg` hook.
2. **Don't commit or push unless asked.** Never commit secrets (`.env*`, `firmware/include/secrets.h`, keys, broker credentials).
3. **Only claim what was actually run and observed.** Otherwise say "implemented, not verified".
4. **Ground decisions in FUTA/Nigeria reality.** Don't invent prices, dates, fares or free-tier terms; ask instead.

The July 2026 per-feature development log is archived at `docs/internal/DEVELOPMENT_LOG_2026-07.md`.
