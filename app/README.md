# COMERIUM ACESSO - application build

This folder builds the NestJS/TypeScript API in `../api/` and packages a Windows
executable with Node.js embedded. API implementation, configuration and
dependencies remain in `api/`.

Requires Node.js 24.x and npm 11.x. The Windows screenshot helper uses the
Windows .NET Framework 4.x compiler and Windows Forms already on this machine;
it adds no npm runtime dependencies. From `app/`:

```sh
npm ci
npm run setup
npm run build
npm run test:package
npm run test:window
```

`setup` installs the API's locked dependencies. The pinned `postject` build
dependency embeds the launcher into Node's single executable application format.
The executable uses the architecture of the Node.js runtime used for the build.
Non-Windows builds produce the original API launcher `dist/main.cjs`.

## Starting the API

On Windows:

```powershell
.\Build\comerium-acesso.exe
```

Without arguments the program starts the HTTP API as before; stop it with Ctrl+C.
The executable includes Node.js and does not need Node on PATH. Keep `app/Build/`
beside `api/`: it loads `api/dist/` and the installed API production dependencies.
It supports being launched from a different working directory.

`npm start` runs `dist/main.cjs` using installed Node.js; `npm run start:dev` and
`npm test` delegate to the API. The API defaults to `http://127.0.0.1:3000` and
serves `GET /health` and `GET /health/ready`. Environment variables (`HOST`,
`PORT`, etc.) follow [the API documentation](../api/README.md).

## Saving a screenshot

```powershell
.\Build\comerium-acesso.exe --screenshot shots/now.png
# Or: npm start -- --screenshot shots/now.png
```

The screenshot option starts the real API with its normal validated configuration,
then opens a native status window. It displays responses fetched from both health
endpoints and the actual listening address. After at least 120 paint frames it
saves the window as PNG, closes the window and API, and exits with status 0.

Readiness now checks PostgreSQL: an unavailable database returns HTTP 503, which
the status window displays in red while liveness remains independent. Captures
still succeed in that state. Only in screenshot mode, if the configured HTTP
port is already occupied, the capture starts its own API on a free loopback port
and displays that actual address. Normal startup continues to require its
configured port. Database setup and migrations remain in `api/`.

The screenshot window never activates, does not appear in the taskbar, and opens
at the bottom of the Windows window order. Its timer explicitly paints while
covered or unfocused. Windows Forms `DrawToBitmap` captures the rendered window
without copying pixels from the desktop or from covering applications. Capture
currently supports Windows only; normal API startup remains cross-platform.

Relative PNG paths resolve from the caller's current directory. Missing parent
directories are created; existing PNG files are replaced. Invalid arguments
exit with status 2; startup or capture failures exit with status 1. A failed
capture also shuts down its API. The native helper in `Build/support/` must stay
with the main executable (or `dist/support/` when using `npm start`).

## Verification

Run the API checks from `app/` through the existing API's scripts:

```powershell
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:smoke
npm run test:postgresql
```

Before smoke and PostgreSQL integration tests, explicitly set `DB_NAME` to an
existing isolated database ending in `_test` (normally `comerium_acesso_test`)
and supply its connection credentials in the process environment. Neither suite
loads `.env` or creates databases. Ask the database administrator to create
`comerium_acesso_test` if it is missing. The production smoke separately checks
liveness 200, readiness 200 against real PostgreSQL, readiness 503 without a
database, and responses/logs without credentials. Integration runs ten scenarios
inside a temporary schema, then removes it and verifies its absence.

`test:package` launches the actual packaged program with an empty PATH from a
different working directory. It supplies an unavailable loopback database and
test credentials, so it needs no local PostgreSQL configuration. It verifies
liveness 200 and readiness 503; successful PostgreSQL connectivity is covered by
the API's `test:postgresql` suite. It also tests invalid environment
configuration without exposing values, PNG capture and 120 painted frames,
paths with spaces and Unicode, port release after capture, malformed CLI options,
and unwritable output handling.

`test:window` runs the packaged program with a file inside `app/shots/`, observes
the native window while it is visible, verifies its no-activation style and
placement behind other windows, checks that it never has focus, and decodes the
PNG to check dimensions and varied pixel content. It leaves `shots/now.png` for
visual inspection. There is no reference application image in the project;
visual similarity to an original therefore remains unverified.

The packaged program is published to `app/Build/`, which Craft Anything detects.
`dist/main.cjs` remains the Node.js entry point used by `npm start`.
