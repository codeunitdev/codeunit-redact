/**
 * CodeUnit Redact v3 — Pattern test sandbox worker
 * ------------------------------------------------------------------
 * A static ReDoS linter (see redactor.js) catches the vast majority of
 * dangerous patterns before they're ever run. But it's a heuristic, not a
 * proof, and JS gives no way to abort a regex mid-.exec() on the thread
 * that's running it. This worker is the real, structural backstop: it runs
 * entirely on its own thread, so if a pattern the linter missed still
 * hangs, the caller can call worker.terminate() and the browser actually
 * kills that thread — no partial state, no lingering CPU spin in the
 * popup/options page itself.
 *
 * This file does nothing except run a regex against text and report matches
 * or an error back. No network access, no storage access, no messaging to
 * anything else — kept minimal on purpose since it's the one place in the
 * extension intentionally running less-trusted, user-authored input.
 */
self.onmessage = function (e) {
  const { source, flags, text } = e.data || {};
  try {
    const cleanFlags = (flags || 'gi').replace(/[^gimsuy]/g, '');
    const re = new RegExp(source, cleanFlags.includes('g') ? cleanFlags : cleanFlags + 'g');
    const matches = [];
    let m;
    let count = 0;
    while ((m = re.exec(text)) !== null && count < 200) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      matches.push({ text: m[0], index: m.index });
      count++;
    }
    self.postMessage({ ok: true, matches });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });
  }
};
