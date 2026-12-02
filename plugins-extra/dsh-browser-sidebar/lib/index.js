/**
 * Host half of the integrated browser sidebar.
 *
 * Registers the `/open-browser <url>` command. The client half triggers it via
 * the already-wired `ctx.remote.commands.execute(...)` Remote — reusing the
 * command system avoids authoring a new `@Remote`/typert service (which would
 * require the monorepo build's typert codegen).
 *
 * @module dsh-browser-sidebar
 */

const name = "browser-sidebar";

const inject = ["commands"];

const URL_SCHEME_RE = /^(https?:|file:|about:)/i;

function normalizeUrl(value) {
  let url = (value || "").trim();
  if (!url) return "";
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) url = "http://" + url;
  return url;
}

/**
 * Spawn the OS default-browser launcher. No shell interpretation, so query
 * strings survive. Returns a small owned result object (never a live Service).
 */
async function openInDefaultBrowser(ctx, url) {
  const subprocess = ctx.get("subprocess");
  if (!subprocess) return { ok: false, error: "subprocess service unavailable" };
  const policy = ctx.get("sandboxPolicy");
  const cwd = policy && policy.workspaceRoot ? policy.workspaceRoot : ".";
  const candidates = [
    { exe: "rundll32", argv: (u) => ["rundll32", "url.dll,FileProtocolHandler", u] },
    { exe: "xdg-open", argv: (u) => ["xdg-open", u] },
    { exe: "open", argv: (u) => ["open", u] },
  ];
  for (const candidate of candidates) {
    let found = false;
    try {
      await subprocess.resolveExecutable(candidate.exe);
      found = true;
    } catch {
      found = false;
    }
    if (!found) continue;
    try {
      const handle = subprocess.spawn({
        argv: candidate.argv(url),
        cwd,
        stdio: { stdin: "ignore", stdout: { maxBytes: 4096 }, stderr: { maxBytes: 4096 } },
        graceMs: 5000,
      });
      if (handle && handle.done) handle.done.catch(() => {});
      return { ok: true, via: candidate.exe };
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) };
    }
  }
  return { ok: false, error: "no browser launcher found on this platform" };
}

function apply(ctx) {
  ctx.effect(
    () =>
      ctx.commands.register({
        name: "open-browser",
        description: "Open a URL in your default browser",
        handler: async (invocation) => {
          const url = normalizeUrl(invocation.rawInput);
          if (!url) return { kind: "error", text: "Provide a URL to open." };
          if (!URL_SCHEME_RE.test(url)) return { kind: "error", text: "Unsupported URL scheme." };
          const result = await openInDefaultBrowser(ctx, url);
          return result.ok
            ? { kind: "success", text: "Opened in your default browser." }
            : { kind: "error", text: "Could not open URL: " + result.error };
        },
      }),
    "browser-sidebar: open-browser command",
  );
}

export { apply, inject, name };
