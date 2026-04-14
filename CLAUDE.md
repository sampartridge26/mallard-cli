# CLAUDE.md — cli-typescript/

You are working in `@trymallard/cli`, the command-line companion to `@trymallard/sdk`. It exists for one reason: so a developer can run `mallard init` once per machine and then use the SDK without ever passing a token in code.

## What the CLI is and isn't

- It **is** a consumer of `@trymallard/sdk`, not a sibling of it. The CLI depends on the SDK the same way any other npm-installed project would.
- It **is** published to npm as `@trymallard/cli` and mirrored to the public `mallard-cli` GitHub repo via `scripts/sync-public-repo.sh`.
- It **is not** a replacement for the SDK. The SDK is self-contained; the CLI's only job is to write the token file that the SDK reads on subsequent runs.
- It **is not** a control plane, a wallet, or a policy engine. It touches one file on disk and, optionally, one API endpoint.

## Hard rules

1. **Three runtime dependencies, total.** `@trymallard/sdk`, `@inquirer/prompts`, and `env-paths`. Anything else needs explicit human approval. Argument parsing uses `node:util.parseArgs`, not `commander` / `yargs`. Colour uses raw ANSI, not `chalk`. Environment loading is the OS, not `dotenv`.

2. **Never prompt in a non-TTY environment.** Check `process.stdin.isTTY` before any interactive prompt. If stdin isn't a TTY, print the "interactive terminal required" error and exit with code 2. The "hangs in CI" failure mode is unacceptable.

3. **Never write to a project directory.** The CLI writes exactly one place: the platform-correct config path from `env-paths` (i.e. `~/.config/mallard/config.json` on Unix, `%APPDATA%\mallard\config.json` on Windows). It does not write to `.env`, `./mallard.json`, or anywhere inside the current working directory.

4. **File permissions are 0o600 on the config file and 0o700 on the config directory.** Always, on every write. On Windows `chmod` is a no-op, which is fine — the permission check on read is Unix-only.

5. **Writes are atomic.** Write to a temp file in the same directory, then `fs.renameSync`. Never open the real config file for writing directly. A killed process must never leave a half-written config file on disk.

6. **Never leak token contents in error messages.** Error messages reference the config path, the mode bits, or the malformed field — never the token value itself.

7. **Exit codes are meaningful.** 0 success, 1 unexpected failure, 2 user error (bad args / invalid token / non-TTY), 3 config error (file I/O, permissions), 4 network error (verify failed for non-auth reasons). Defined once in `src/lib/exit-codes.ts`.

8. **The CLI and SDK agree on the token format and the config file format.** If either changes, both change. The duplication in `src/config/token-format.ts` is deliberate; see the comment at the top of that file.

## Things that need a human conversation

- Adding a new subcommand (beyond `init`)
- Adding a runtime dependency
- Changing the config file schema (new fields, field renames, version bumps)
- Changing where the config file lives
- Changing the token verification endpoint

## Things you can do without asking

- Improving error messages
- Adding tests
- Improving type narrowness
- Refactoring within a single file, provided the public CLI surface (commands, flags, exit codes) is unchanged

## Testing discipline

- Never touch the real config path in tests. Use `fs.mkdtemp` for a temp directory per test, and pass it explicitly to the token store helpers.
- The verification call during `init` writes a real event to production in non-test runs. Tests must mock the SDK so they never touch the API.
- Inquirer prompts are mocked in unit tests; the real prompts are exercised only during manual verification.

## When in doubt

The CLI has exactly one job: drop a token file so the SDK can find it on the next run. Everything else — the prompting, the verification, the help text — exists in service of that one job. If a change would make the CLI marginally more clever at the cost of being slightly harder to audit or reason about, do not make the change.
