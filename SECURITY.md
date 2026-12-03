# Security policy

MovIO handles accounts, prepaid credit and payments, so security reports are taken seriously.

## Reporting a vulnerability

**Please don't open a public issue for a security problem.**

Report it privately through GitHub: **Security → Report a vulnerability** on this repository ([private vulnerability reporting](https://github.com/codepraycode/movio/security/advisories/new)). Include:

- what is affected (backend endpoint, dashboard, website, app, TapTrace firmware or the MQTT link);
- steps to reproduce, or a proof of concept;
- the impact you expect.

You should get an acknowledgement within **7 days**. Once a fix is ready, you'll be told before the issue is made public, and credited if you wish.

## Scope

In scope: the code in this repository and the deployed MovIO services it runs.

Out of scope: third-party services the project uses (Supabase, Render, Vercel, flespi, Paystack). Report those to the provider. Also out of scope: denial-of-service and load tests against the deployed services, and social engineering.

Please don't access other people's accounts or data, and don't make real payments to test the top-up flow. Paystack runs in **test mode**.

## Known limitations

The project is a proof of concept. Some limitations are known and documented rather than hidden. Reports about them are still welcome, especially with a practical fix:

- **Card UIDs are not a secure credential.** A MIFARE UID can be copied. A linked phone's token is also fixed, so it is no stronger (it is only given out while the phone is unlocked). Card authentication with keys, and challenge–response for phones, are on the roadmap. See [docs/TAPPING.md](docs/TAPPING.md#security-and-limits).
- **The reader's MQTT link doesn't use TLS yet.** The SIM7070G TLS test is pending, so the unit's broker token crosses the mobile network unencrypted. The backend always connects to the broker over TLS.
- **Socket.io connections are not authenticated for public events.** Public events carry no personal data. Private events (card linking, unit health, remote checks) need an admin token that is checked against the database.
- **Student status is not verified.** Matric numbers are self-declared.
- **There is no password reset yet.**

The full list of limitations is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#security-model).
