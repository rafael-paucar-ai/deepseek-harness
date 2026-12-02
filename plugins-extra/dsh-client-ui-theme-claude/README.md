# dsh-client-ui-theme-claude

A Claude theme for the DSH web UI.

- Adds a **Theme** section to Settings with two cards — Deep Seek Harness and
  Claude — with color-swatch previews; selecting a card swaps the theme
  immediately.
- The Claude theme is a warm terminal charcoal with terracotta accents, mapped
  onto the harness's `--dsw-*` alias tokens (plus the three static tokens the
  shipped spinner/shimmer components hard-code).

## Install

From the folder containing this plugin:

```
dsh plugin --profile web add ./dsh-client-ui-theme-claude
```

Then restart `dsh web`. Verify with `dsh --profile web --dump-config` — you
should see a layer supplied by this bundle's `cordis.patch.yml`.

Ships prebuilt `lib/` output, so no build step runs at install.

## Uninstall

```
dsh plugin --profile web remove dsh-client-ui-theme-claude
```

## Layout

- `package.json` — declares `dsh.bundle.patch` (makes this an installable
  bundle) and `dsh.client` (registers the browser half, loaded immediately so
  the theme applies before first paint).
- `cordis.patch.yml` — the layer a profile applies when this bundle is listed.
- `lib/index.js` — host half; empty `apply`, since this is a pure client plugin.
- `lib/client.js` — browser half, exported as `./client`: registers the theme
  and the Settings section.
