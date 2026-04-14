# Publishing `@trymallard/cli`

How to publish a new version of the CLI to npm. Read this top-to-bottom before your first publish.

## Prerequisites

- An npm account with 2FA enabled.
- Membership in the `@trymallard` npm organization with publish rights.
- On branch `main` with a clean working tree (`git status` is empty).
- `@trymallard/sdk` at the version the CLI's `dependencies` block requires has already been published to npm — see "Release ordering" below.
- CLI tests and build pass locally: `cd cli-typescript && npm test && npm run build`.

## Release ordering

**Publish the SDK first, then the CLI.** The CLI declares a runtime dependency on `@trymallard/sdk` (currently `^0.2.0`). If you publish the CLI before the SDK's matching version is on npm, the first user to install it will see `npm ERR! No matching version found for @trymallard/sdk@^0.2.0`.

The correct sequence for a coordinated release:

1. From `sdk-typescript/`: `npm version ...`, `npm run build`, `npm publish`. See `sdk-typescript/PUBLISHING.md`.
2. Confirm the new SDK version is visible: `npm view @trymallard/sdk version`.
3. From `cli-typescript/`: `npm version ...`, `npm run build`, `npm publish` (this file).
4. Run both sync scripts from the monorepo root.

## Pre-publish checklist

Run from inside `cli-typescript/`:

1. `npm test` — CLI test suite passes.
2. `npm run typecheck` — no TypeScript errors.
3. `npm run build` — produces a fresh `dist/` with the shebang at the top of `dist/cli.js`.
4. `head -1 dist/cli.js` should print `#!/usr/bin/env node` exactly.
5. `npm pack --dry-run` — visually inspect the file list. It should be exactly: `dist/cli.js`, `dist/cli.d.ts`, `LICENSE`, `README.md`, `package.json`. Nothing from `src/`, no tests, no `tsconfig`.

## Publish sequence — patch release

A patch release is for bug fixes that do not change the public CLI surface (commands, flags, exit codes, config file schema).

```bash
cd cli-typescript
npm version patch   # bumps 0.1.0 -> 0.1.1, creates a git tag
npm run build       # produces the dist/ that will be packed
npm publish         # publishes the tarball to npm
```

`npm version patch` writes the new version into `package.json` and creates a git commit and tag. `npm publish` uses `publishConfig.access: public`, so no `--access public` flag is needed.

## Publish sequence — minor or major

Same shape as patch, different argument to `npm version`:

```bash
npm version minor   # 0.1.1 -> 0.2.0   (new subcommand, new optional flag, non-breaking addition)
npm version major   # 0.2.0 -> 1.0.0   (breaking change — renamed command, changed flag behaviour, changed exit code semantics, changed config file schema)
```

Use **minor** when you add something that old users can ignore. Use **major** when old users' scripts or muscle memory will break until they adjust.

## Sync to the public repo

After publishing, push the updated CLI source to the public GitHub mirror at `https://github.com/sampartridge26/mallard-cli`. From the monorepo root:

```bash
./cli-typescript/scripts/sync-public-repo.sh
```

This is a separate step from `npm publish`. It can run before or after the publish; what matters is that the code on npm and the code on GitHub match. The script will refuse to run if the `cli-public` git remote is not configured — add it with `git remote add cli-public git@github.com:sampartridge26/mallard-cli.git` if so.

## Post-publish verification

1. `npm view @trymallard/cli` — confirm the new version number appears as `latest`.
2. Install it in a scratch directory and run the binary:

   ```bash
   mkdir /tmp/mallard-cli-smoke && cd /tmp/mallard-cli-smoke
   npm init -y
   npm install -g @trymallard/cli
   mallard --version
   mallard --help
   ```

3. Run `mallard init --no-verify` in a throwaway shell with `MALLARD_CONFIG_PATH_OVERRIDE=/tmp/mallard-smoke-config.json` so you don't clobber your real config. Confirm a token file is produced.

## Version discipline

Semver, applied to the CLI specifically:

- **Patch** (0.1.0 → 0.1.1): bug fix, no change to commands, flags, exit codes, or config file schema. Example: fixing a race in the atomic-write path of the token store.
- **Minor** (0.1.1 → 0.2.0): additive only. Example: adding a new subcommand, adding an optional flag, printing an additional line in the success message. Existing scripts keep working.
- **Major** (0.2.0 → 1.0.0): breaking. Example: renaming `init` to `setup`, changing exit code semantics, changing where the config file is written or what fields it requires.

When in doubt, prefer major. It is cheaper to bump a version than to quietly break someone's CI script.

## Rollback

`npm unpublish @trymallard/cli@<version>` works within **72 hours** of the publish. After that window, npm refuses unpublish for everyone's protection.

If the 72-hour window has passed, you cannot unpublish. Instead:

1. Publish a new patch version with the fix.
2. Deprecate the bad version: `npm deprecate @trymallard/cli@<bad-version> "use <good-version> or later"`.

This keeps `npm install -g @trymallard/cli` working for existing users but warns anyone who pins the bad version.
