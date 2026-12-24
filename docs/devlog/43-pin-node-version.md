# #43 Pin the Node version for CI and Vercel
Date: 2026-12-24
PR: #53

## What I did
Pinned Node 26 for CI and Vercel:
- `.nvmrc` (`26`) sets CI's version, and `engines.node` (`26.x`) in `package.json` sets Vercel's.
- CI installs with `npm ci --engine-strict`, and a `prebuild` script logs the Node version in every build.
- The README states the version and explains how to upgrade it, and `docs/design.md` no longer lists this as a gap.

## Why
CI used `lts/*` and `package.json` had no `engines` field, so CI and Vercel each chose their own version. A change could pass one and fail the other. The system design review (#41) found this.

## How it works
- **Why 26.** It's the active LTS, supported until April 2029. CI's `lts/*` already resolved to it, this computer runs it, and Vercel offers it. Next.js needs 20.9+ and `measure:hero` needs 22+.
- **Two files, because each platform reads a different one.** `setup-node` reads `.nvmrc` through `node-version-file`. Vercel reads `engines.node`, which overrides the project setting.
- **`26.x`, not an exact version or `>=26`.** Vercel only lets you choose the major, and `>=26` would move to a new major by itself. CI and Vercel can still differ in minor or patch version.
- **`--engine-strict` catches drift.** When the running Node doesn't match `engines`, npm only prints an `EBADENGINE` warning and carries on. With the flag, the install fails, so `.nvmrc` and `engines.node` can't disagree while CI stays green.
- **`prebuild` is the evidence.** npm runs it automatically before `npm run build`, so both logs show the version.
- **Results:** CI logged `Resolved .nvmrc as 26` and `v26.15.0`, and Vercel's preview build logged `v26.15.1`: the same major, different patch versions. The Vercel project setting was already 26.x.

## Problems I hit
- **A matching version leaves no trace on Vercel.** Its build code warns when `engines.node` and the project setting conflict, but I found no message for when they agree. That's why `prebuild` prints the version.
- **Other Node 20 leftovers.** `@types/node` is still `^20`, and CI warns that `checkout@v4` and `setup-node@v4` target the deprecated Node 20. Those are in #52.

## What I learned
- **A pin turns a surprise into a decision.** CI used `lts/*`, which would have moved
  to the next LTS major on its own one day. Pinning Node 26 means a major upgrade only
  happens when I open a PR for it.
- **CI and Vercel read the version from different places.** CI reads `.nvmrc` through
  `node-version-file`, while Vercel takes `engines.node` in `package.json`, which
  overrides the dashboard setting. Two declarations can drift apart, and npm only warns
  (`EBADENGINE`) when the running version doesn't match. Running
  `npm ci --engine-strict` in CI turns that warning into a failure.
- **Pin the major version, not the patch.** `26.x` allows patch and minor releases but
  never a new major. An exact version isn't supported by Vercel's setting, and `>=26`
  would float to the next major on its own.
- **Small version differences are expected.** Vercel built on 26.15.1 and CI on
  26.15.0. Both are Node 26, and minor and patch releases aren't meant to make breaking
  changes, though a security fix occasionally does. The pin protects against
  major-version jumps, where breaking changes are expected.
- **Prove it from the logs.** A `prebuild` script that runs `node --version` prints the
  version in every build, so the CI and Vercel logs both show what was actually used.
- **Keep the dashboard in step.** The Vercel setting was already 26.x, matching the
  pin, so removing `engines` later wouldn't silently change the version.
