# @trymallard/cli

The command-line companion to [`@trymallard/sdk`](https://www.npmjs.com/package/@trymallard/sdk). Run `mallard init` once to store a Mallard token in your home directory; the SDK then picks it up automatically on every subsequent `import`, with no token-passing in code.

## Installation

```bash
npm install -g @trymallard/cli
```

Or run directly with `npx`:

```bash
npx @trymallard/cli init
```

## Usage

```bash
mallard init
```

You'll be asked whether you already have a Mallard token, or whether to generate a fresh anonymous one. The token is saved to:

- `~/Library/Preferences/mallard/config.json` on macOS
- `~/.config/mallard/config.json` on Linux (or `$XDG_CONFIG_HOME/mallard/config.json` if set)
- `%APPDATA%\mallard\config.json` on Windows

The file is written with `0600` permissions on Unix so only your user account can read it.

## Flags

- `--no-verify` — skip the round-trip to the production API during init. Useful for offline or CI setups.
- `--force` — overwrite an existing config without prompting.
- `--help` — print the usage message.
- `--version` — print the CLI version.

## Precedence in the SDK

The SDK resolves a token by checking, in order:

1. The `token` option passed to `new Mallard({ token: ... })`
2. The `MALLARD_TOKEN` environment variable
3. The config file written by this CLI

The first match wins. Project-scoped overrides via env vars always beat the machine-wide config file.

## Links

- Homepage: https://trymallard.com
- Issues: https://github.com/sampartridge26/mallard-cli/issues
- License: MIT

MIT © 2026 Samuel Partridge
