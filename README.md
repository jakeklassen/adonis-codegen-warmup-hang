# `node ace codegen` never exits when a provider holds a refed handle

> **Fixed for transmit in [`@adonisjs/transmit@3.0.2`](https://github.com/adonisjs/transmit/commit/206154d)**
> — the provider now forces `pingInterval: false` when `app.getMode() === 'warmup'`, so the interval
> is never created and there is nothing left to tear down. Reported as
> [adonisjs/core#5143](https://github.com/adonisjs/core/issues/5143).
>
> **This repo stays pinned to 3.0.1 so it still reproduces.** Upgrading it to 3.0.2 makes
> `node ace codegen` exit in about a second with the same `pingInterval: '30s'` config.
>
> The wider behaviour is unchanged: warmup still skips provider `shutdown` hooks, so any *other*
> service resolved during warmup that holds a refed handle would keep the process alive the same way.

Minimal reproduction: `node ace codegen` (added in `@adonisjs/core@7.5.0`) generates its files
correctly, prints `Codegen files generated`, and then **never exits**. The process has to be killed.

The cause is not the package that happens to hold the handle. Codegen runs the app in `warmup` mode,
which runs provider `start` hooks and preload files but **never runs `shutdown` hooks** — so anything
a provider opened stays open. `@adonisjs/transmit` with pings enabled is simply the cheapest way to
demonstrate it, because its keep-alive interval is refed and is cleared in `shutdown()`.

## Environment

| | |
| --- | --- |
| scaffold | `create-adonisjs` 3.4.0 |
| `@adonisjs/core` | 7.5.0 |
| `@adonisjs/assembler` | 8.5.0 |
| `@adonisjs/transmit` | 3.0.1 (`@boringnode/transmit` 0.4.0) |
| Node | 26.6.0 |
| pnpm | 11.22.0 |

## How this repo was made

Everything below is documented, first-party usage. No hand-editing beyond the two values the bug
depends on.

```bash
npm init adonisjs@latest adonis-codegen-demo   # create-adonisjs 3.4.0
cd adonis-codegen-demo

node ace add @adonisjs/transmit                # installs + writes config/transmit.ts + adonisrc entry
```

Then two changes, both straight from the
[Server-Sent Events guide](https://docs.adonisjs.com/guides/digging-deeper/server-sent-events):

1. **Enable pings** in `config/transmit.ts`. `node ace add` scaffolds `pingInterval: false`, which is
   why a stock install does not reproduce:

   ```ts
   export default defineConfig({
     pingInterval: '30s',
     transport: null,
   })
   ```

2. **Add the documented preload** that registers channel authorization. The guide says: *"Create a
   `start/transmit.ts` preload file to define your authorization rules."*

   ```ts
   // start/transmit.ts
   import transmit from '@adonisjs/transmit/services/main'

   transmit.authorize('demo/:id', () => true)
   ```

   ...and register it in `adonisrc.ts` under `preloads`.

## Reproduce

```bash
node ace codegen
```

It prints `[ success ] Codegen files generated` and then hangs indefinitely.

Measure it without a pipeline, or the exit code is not the command's:

```bash
timeout -s KILL 30 node ace codegen > /tmp/codegen.log 2>&1; echo "exit=$?"
# exit=137   (killed; 0 would mean it exited on its own)
```

> Piping into `head`/`tail` replaces `$?` with the *pager's* status, so it reads `exit=0` even when
> the command was killed. That mistake hid this bug from us for a while.

## Evidence: `shutdown` never runs in warmup

This repo includes two things that exist only to make the lifecycle observable:

- `providers/lifecycle_probe_provider.ts` — logs `start`, `ready` and `shutdown`
- `commands/noop.ts` (`demo:noop`) — a `startApp: true` command, i.e. the ready-mode control

Same app, same config, same preload. The only difference is the lifecycle path:

```
$ node ace demo:noop                      # ready mode → exit 0 in 2s
[probe] start   (mode=run)
[probe] ready
[ info ] noop ran
[probe] shutdown                          ← teardown runs, interval cleared

$ node ace codegen                        # warmup mode → hangs, killed at 30s
[probe] start   (mode=warmup)
[ success ] Codegen files generated
                                          ← no shutdown, ever
```

The missing teardown is **unconditional**, not a side effect of the hang. Set
`pingInterval: false` and codegen exits in 1s — but the probe still shows only `start`, never
`shutdown`. A refed handle is just what makes the omission visible.

## What this is not

Ruled out by bisection in this repo:

- **Not transmit's fault.** It refs its interval deliberately (an SSE server *should* stay alive) and
  clears it correctly in `shutdown()`. It never gets the chance.
- **Not the preload being wrong.** Preloads are *supposed* to run during warmup — that is how routes
  get registered, and routes are what `routes.d.ts` is generated from. A warmup that skipped them
  would emit empty route types.
- **Not fixable by moving `transmit.authorize()` into a provider's `ready()`.** The guide prescribes
  the preload, and `ready` runs later in the boot sequence than a preload does — moving an
  authorization rule there changes when the channel becomes secured.
- **Not specific to transmit.** Any provider holding a refed handle during `start` will do it.

## Where the fix belongs

The `codegen` command warms the app up, generates, and returns without tearing it down. Terminating
the application after generation — so `shutdown` hooks run — would fix the whole class rather than
requiring every package to special-case `warmup`.

Related: [core#5100](https://github.com/adonisjs/core/issues/5100) (request for the command),
[core#5136](https://github.com/adonisjs/core/pull/5136) (implementation),
[the announcement post](https://adonisjs.com/blog/codegen-and-application-warmup).

## Repo state

Left in the failing state (`pingInterval: '30s'`), so a fresh clone reproduces with
`pnpm install && node ace codegen`. `@tuyau/core` comes from the starter kit and is incidental — it
adds a codegen hook of its own but plays no part in this.

One tidy-up unrelated to the bug: the starter kit writes its pnpm override into the `pnpm` field of
`package.json`, which pnpm 11 no longer reads and warns about on every install. It has been moved to
`pnpm-workspace.yaml` and expressed through a catalog, so `pnpm install` is silent and the noise does
not distract from the reproduction.
