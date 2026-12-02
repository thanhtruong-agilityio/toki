---
paths:
  - "scripts/**"
  - "tools/**"
  - ".claude/**"
  - "eslint.config.js"
  - "docker-compose.dev.yml"
---

# Tooling rules

Each statement is followed by its source. All of them are rules of this project.

## Development services

- `pnpm dev:up` starts Postgres, MinIO and Mailpit and waits until all three are healthy. It needs Docker and a root `.env`. The first run builds the MinIO image from source: a few minutes and about 3 GB of free Docker disk. `pnpm dev:down` stops them; their data stays in the named volumes.
  Source: `scripts/up.sh`, `scripts/down.sh`, `docker-compose.dev.yml`.
- `pnpm dev:reset` wipes all three stores; `dev:reset:db`, `dev:reset:files` and `dev:reset:mail` wipe one. Each refuses unless `NODE_ENV` is `development`. `dev:reset:db` then applies every migration, so the tables exist and hold no row.
  Source: `scripts/guard.sh` and the `scripts/reset*.sh` files.
- `bash scripts/smoke.test.sh` tests the reset scripts. Part 1 (the guard) needs no Docker; part 2 needs the services up and WIPES the development data. Run it whenever a script in `scripts/` changes.
  Source: `scripts/smoke.test.sh`.
- `pnpm env:pull` writes the root `.env` from the Doppler project `toki`, config `dev`. It writes through a temporary file, asks before it replaces a `.env` that differs, and prints variable names only, never a value. Never paste a value from the `.env` into a tool.
  Source: `scripts/env-pull.sh`.
- `pnpm start:local` checks Node 22, pnpm and Docker, pulls the `.env` when it is missing, starts the services, applies the migrations, starts the server and the web app, and stays in the foreground until Ctrl+C. It never runs a reset and never stops the services. It stops and names the process when port 3000 or 5173 is held by a process that is not its own. `pnpm start:local --lan` also starts the server on every interface for that run only (`SERVER_HOST=0.0.0.0` in the server's environment, `.env` unchanged) and prints the LAN address (`TOKI_LAN_HOST`, else `en0`, `en1` or `hostname -I`) and the Android emulator address `10.0.2.2`; no LAN address, or a `TOKI_LAN_HOST` that is not an IPv4 address of the network, exits 1; an unknown option exits 2.
  Source: `scripts/start-local.sh`, `scripts/lib.sh` (`lan_address`); `docs/specs/2026-11-30-mobile-local-server-design.md`, R1 to R7.
- `bash scripts/local-run.test.sh` tests `env:pull` and `start:local` with fake tools; it touches neither Docker, the network nor a real `.env`. Run it whenever one of those two scripts, or the helpers they use in `scripts/lib.sh`, changes.
  Source: `scripts/local-run.test.sh`.

## Lint rules

- `pnpm test:lint-rules` tests the lint rules of `tools/lint-rules/`: the name on an icon-only button, the import ban on the web implementation of `platform`, and the mobile boundaries (`mobile-boundary.test.mjs`).
  Source: root `package.json`.
- A boundary is changed in `eslint.config.js` and `tools/lint-rules/` only.
  Source: header comment of `eslint.config.js`.

## Claude hooks

- `check-branch-slug.sh` refuses `git push` and `gh pr create` from a branch with no slug (for example `feat/toki-002`). Rename the branch before its pull request is opened; a later rename closes the pull request.
  Source: `.claude/hooks/check-branch-slug.sh`.
- `block-lockfile-edit.sh` refuses an Edit or Write of `pnpm-lock.yaml` (not a change made through the shell); change the lock file through `pnpm`.
  Source: `.claude/hooks/block-lockfile-edit.sh`.
- `format-after-edit.sh` runs Prettier on a file after an edit and never fails the call.
  Source: `.claude/hooks/format-after-edit.sh`.
- `notify-on-finish.sh` shows a desktop notification when Claude finishes a turn (`osascript` on macOS, `notify-send` on Linux, nothing elsewhere). It runs in the background and always exits 0.
  Source: `.claude/hooks/notify-on-finish.sh`.
- `bash .claude/hooks/hooks.test.sh` tests the first three hooks: it feeds each one a tool call and checks the exit code. Run it whenever a hook changes.
  Source: `.claude/hooks/hooks.test.sh`.
- `check-ship-gate.py` runs the cl-dev ship gate for branches named `<type>/<ticket>-<slug>`, which the plugin hook does not recognise. Before `gh pr create`, for a ticket with a state file, it refuses unless `dev-state gate-ship <KEY>` passes. It asks instead when the only failure is a verifier FAIL with a note under `verifier.accepted`, and when it cannot answer (`dev-state` not found, or a command whose head branch or folder it cannot read). Every branch that carries the key is gated, a follow-up branch included. `git push` is not gated. It needs `python3`, and it reads the command as text: a guard, not a proof.
  Source: `.claude/hooks/check-ship-gate.py`.
- `bash .claude/hooks/check-ship-gate.test.sh` tests `check-ship-gate.py` and its entry in `.claude/settings.json`; its last cases use the installed cl-dev plugin and are skipped without it. Run it whenever that hook or the cl-dev version changes.
  Source: `.claude/hooks/check-ship-gate.test.sh`.
