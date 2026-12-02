# dsh-plugin-confetti

Shoot confetti across the whole screen whenever the **New Session** button is
clicked in the DeepSeek Harness web UI.

A dual-face `dsh.client` web plugin:

- **Node half** (`lib/index.js`) — a no-op host row so the Cordis Loader has a
  resolvable entry; it publishes no host-side behavior.
- **Browser half** (`lib/client.js`) — registers a click-through full-screen
  overlay, listens (capture phase) for clicks on the New Session button
  (matched by its `aria-label` / text, so it follows the active locale), and
  fires a falling/spinning/fading confetti burst, cleaning up after ~5s.
- **Bundle patch** (`cordis.patch.yml`) — the `dsh.bundle.patch` layer that
  inserts the plugin row into a profile's composition.

## Install

The package declares `dsh.bundle.patch`, so `dsh plugin` reconciles it into a
profile's layer list automatically. From this checkout (or any local copy):

```sh
dsh plugin --profile web add .
```

or by absolute path from anywhere:

```sh
dsh plugin --profile web add ./dsh-plugin-confetti
```

or from a git URL / the npm registry once published:

```sh
dsh plugin --profile web add dsh-plugin-confetti
dsh plugin --profile web add github:yourname/dsh-plugin-confetti
```

`dsh plugin` forwards to `pnpm` inside the profile directory (which it
initializes on first use), then writes the package into the profile's
`dsh.profile.bundles` list. **pnpm must be on your `PATH`.**

Restart the web surface for the change to take effect (client package metadata
is cached per run):

```sh
dsh web
```

## Verify it works

Open the web UI and click **New Session** in the sidebar. Confetti should rain
over the full viewport.

To remove it:

```sh
dsh plugin --profile web remove dsh-plugin-confetti
```

## Rename / scope before publishing

If you publish under your own npm scope, update the package name consistently
in three places (they must all match, because the client module graph keys
bundles by package name):

1. `package.json` → `"name"` (e.g. `@yourscope/dsh-plugin-confetti`)
2. `cordis.patch.yml` → the inserted row's `name`
3. `lib/client.js` → the `id` inside `window.__ModuleLoader__.load({ ... })`
