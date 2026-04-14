#!/usr/bin/env bash
set -euo pipefail
set -x

# Must be run from the monorepo root, not from cli-typescript/.
if [[ ! -f cli-typescript/package.json || ! -d schema/migrations ]]; then
  echo "error: run this script from the monorepo root" >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "error: working tree is not clean; commit or stash changes first" >&2
  exit 1
fi

current_branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$current_branch" != "main" ]]; then
  echo "error: must be on branch main (currently on $current_branch)" >&2
  exit 1
fi

if ! git remote get-url cli-public > /dev/null 2>&1; then
  echo "error: remote 'cli-public' is not configured" >&2
  echo "add it with: git remote add cli-public git@github.com:sampartridge26/mallard-cli.git" >&2
  exit 1
fi

git subtree split --prefix=cli-typescript -b cli-split
git push cli-public cli-split:main
git branch -D cli-split

set +x
echo ""
echo "Synced cli-typescript/ to https://github.com/sampartridge26/mallard-cli"
