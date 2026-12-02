// Host loader entry for the browser-only confetti plugin.
//
// The node half provides no host-side behavior: it exists so the Cordis Loader
// has a resolvable host row, which dsh-client-modules then scans (via the
// package's `dsh.client` declaration) to compose the browser bundle served at
// `/plugins/dsh-plugin-confetti/client.js`.
export function apply() {}
