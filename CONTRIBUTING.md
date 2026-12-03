# Contributing

Thanks for your interest in MovIO.

## What's welcome

- **Bug reports and suggestions.** Open an [issue](https://github.com/codepraycode/movio/issues) using one of the templates.
- **Pilot and partnership enquiries.** FUTA transport stakeholders, shuttle operators and sponsors: open an issue titled *Partnership* or contact [@codepraycode](https://github.com/codepraycode).
- **Security reports.** Report these privately; see [SECURITY.md](SECURITY.md).

## Code contributions

Pull requests aren't being accepted at the moment. The source is published under an all-rights-reserved licence ([LICENSE](LICENSE)) while the project moves from proof of concept to pilot. If you'd like to help build it, open an issue and introduce yourself.

## Conventions (for reference)

If you're reading the code, these are the house rules:

- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`). Run `git config core.hooksPath .githooks` once per clone.
- **Package managers:** yarn for backend, dashboard and website; `pub` for the app; PlatformIO for firmware.
- **Backend:** feature folders (`routes → controller → service → model`), parameterized SQL only (no ORM), `{ success, message, data }` responses.
- **Checks before a change is done:** `yarn tsc --noEmit`, `yarn lint` and `yarn build` for the JavaScript apps; `flutter analyze` and `flutter test` for the app; `pio run -e <env>` for firmware. Manual test cases live in [docs/MovIO_Manual_Test_Plan.md](docs/MovIO_Manual_Test_Plan.md).
- **Honesty:** claim only what was run and observed. Anything else is "implemented, not verified".
- **Secrets** never go in the repository (`.env*`, `firmware/include/secrets.h`).
