# dsh-shimmer-plugin

Shimmers the title text of running sessions in the DSH workspace sidebar.

A pure client (browser) plugin: the host half is an empty `apply` (so the row
composes through the host Loader), and the browser half injects one stylesheet
that sweeps a brand-colored highlight over the title of any session whose row
is currently running.

## Install

From the folder containing this plugin:

```
dsh plugin --profile web add ./dsh-shimmer-plugin
```

Then restart `dsh web`. Verify with `dsh --profile web --dump-config` — you
should see a layer supplied by this bundle's `cordis.patch.yml`.

Ships prebuilt `lib/` output, so no build step runs at install.

## Uninstall

```
dsh plugin --profile web remove dsh-shimmer-plugin
```

## What it styles

- Rows matching `div[role="treeitem"]` that contain a running status dot
  (`svg[data-state="ongoing"]`) — i.e. sessions actively running, or with
  running subagents.
- Only the title text (`span[class$="_title"]`), via `background-clip: text`,
  so the highlight is masked to the letter shapes.
- Uses `--dsw-alias-state-business-primary` for the sweep color and
  `--dsw-alias-label-primary` for the base, so it reads correctly in both
  light and dark themes.
- Honors `prefers-reduced-motion`.

## Compatibility

Targets the DOM structure emitted by `@deepseek-ai/dsh-client-ui-workspace`
(declared in `dsh.client.inject` so the client loads after it). A future
harness release that renames those rows' `data-state` or `role` hooks would
need the selector updated.

## Tuning

Edit `lib/client.js` — the `CSS` array holds the keyframes, the sweep gradient
(speed is the `2.2s` in the `animation` shorthand), and the selector. There is
no build step; the file is served directly.

## Layout

- `package.json` — declares `dsh.bundle.patch` (makes this an installable
  bundle) and `dsh.client` (registers the browser half).
- `cordis.patch.yml` — the layer a profile applies when this bundle is listed.
- `lib/index.js` — host half; empty `apply`, since this is a pure client plugin.
- `lib/client.js` — browser half, exported as `./client`.
