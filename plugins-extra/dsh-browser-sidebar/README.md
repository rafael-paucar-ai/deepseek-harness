# dsh-browser-sidebar

An integrated browser sidebar for the DSH web UI.

- Adds a **Browser** button to the session header that slides open a resizable
  sidebar with a URL bar and an iframe — handy for watching a dev server while
  the agent works.
- Adds an **/open-browser \<url\>** host command (also wired to the sidebar's
  external-open button) that opens the URL in your OS default browser.

## Install

From the folder containing this plugin:

```
dsh plugin --profile web add ./dsh-browser-sidebar
```

Then restart `dsh web`. Verify with `dsh --profile web --dump-config` — you
should see a layer supplied by this bundle's `cordis.patch.yml`.

Ships prebuilt `lib/` output, so no build step runs at install.

## Uninstall

```
dsh plugin --profile web remove dsh-browser-sidebar
```

## Layout

- `package.json` — declares `dsh.bundle.patch` (makes this an installable
  bundle) and `dsh.client` (registers the browser half).
- `cordis.patch.yml` — the layer a profile applies when this bundle is listed;
  its row mounts `lib/index.js` by package name.
- `lib/index.js` — host half (ES module exporting `name`, `inject`, `apply`).
- `lib/client.js` — browser half, exported as `./client`, in the
  `__ModuleLoader__` bundle format the web app loads client plugins with.
