# Security policy

## Supported versions

Security fixes are applied to the latest version on the `main` branch.

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Use GitHub's
private vulnerability reporting feature on the repository's **Security** tab.
Include reproduction steps, the affected browser or environment, and the
potential impact. You can expect an acknowledgement within seven days.

## Security model

Astro Dodger is a client-only game. It has no accounts, backend, analytics,
external API calls, or server-side data store. The only persisted value is the
best score, stored in the player's browser under the `astro-high` localStorage
key. Never add credentials to client-side code or to `VITE_*` environment
variables: values bundled by Vite are public to every visitor.

