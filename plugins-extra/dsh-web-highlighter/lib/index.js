// Host half — pure UI plugin, so there is no host-side behavior. The empty
// apply exists so the row composes through the host Loader; the browser half
// ships via exports["./client"], discovered through the package.json
// `dsh.client` declaration.
export const name = "web-highlighter";

export function apply() {}