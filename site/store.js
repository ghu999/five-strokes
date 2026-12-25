// Progress: kept in this browser, and synced between devices when the page runs as a Claude artifact.
//   p[word] = {s: strokes 0-5, d: due day, i: interval, n: answers, l: lapses, k: 1 if already known, u: updated}
//   g[word] = written study material for word-bank entries   c[word] = [word, pinyin, meaning, level] added from a transcript
const Store = (() => {
  const KEY = 'five-strokes', SHARDS = 16;
  const blank = () => ({ p: {}, g: {}, c: {}, log: {}, o: { fresh: 8, size: 15, u: 0 } });
  let S = blank(), db = null, uid = null, dirty = new Set(), timer = 0, busy = false, listeners = [];

  const day = (t = new Date()) => Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5);
  const shard = w => { let h = 0; for (const c of w) h = (h * 31 + c.codePointAt(0)) >>> 0; return 'p' + h % SHARDS; };
  const stamp = x => (x && x.u) || 0;

  function merge(a, b) {                       // newest edit wins, item by item; practice counts keep the larger
    if (!b) return false;
    let changed = false;
    for (const k of ['p', 'g', 'c']) for (const [w, v] of Object.entries(b[k] || {}))
      if (!a[k][w] || stamp(v) > stamp(a[k][w])) { a[k][w] = v; changed = true; }
    for (const [d, n] of Object.entries(b.log || {})) if ((a.log[d] || 0) < n) { a.log[d] = n; changed = true; }
    if (b.o && stamp(b.o) > stamp(a.o)) { a.o = { ...a.o, ...b.o }; changed = true; }
    return changed;
  }
  try { merge(S, JSON.parse(localStorage.getItem(KEY) || 'null')); } catch {}
  const local = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

  const part = id => {                         // the slice of state one cloud document holds
    if (id === 'meta') return { log: S.log, o: S.o };
    const out = { p: {}, g: {}, c: {} };
    for (const k of ['p', 'g', 'c']) for (const w in S[k]) if (shard(w) === id) out[k][w] = S[k][w];
    return out;
  };
  async function push() {
    if (!db || busy) return;
    busy = true;
    for (const id of [...dirty]) {
      dirty.delete(id);
      try {
        const ref = db.doc(`data/users/${uid}/${id}`), snap = await ref.get();
        if (snap.metadata && snap.metadata.fromCache) throw 0;      // can't see the latest copy: try later
        if (snap.exists) merge(S, JSON.parse(snap.data().json));
        await ref.set({ json: JSON.stringify(part(id)) });
      } catch { dirty.add(id); }
    }
    busy = false; local();
    if (dirty.size) { clearTimeout(timer); timer = setTimeout(push, 20000); }
  }
  async function pull() {
    if (!db) return;
    try {
      const snap = await db.collection('data/users/' + uid).get();
      let changed = false; const seen = {};
      for (const d of snap.docs) { seen[d.id] = 1; try { changed = merge(S, JSON.parse(d.data().json)) || changed; } catch {} }
      if (changed) { local(); listeners.forEach(f => f()); }
      if (!(snap.metadata && snap.metadata.fromCache)) {              // anything only this browser has goes up
        for (const k of ['p', 'g', 'c']) for (const w in S[k]) if (!seen[shard(w)]) dirty.add(shard(w));
        if (!seen.meta && Object.keys(S.log).length) dirty.add('meta');
        if (dirty.size) push();
      }
    } catch {}
  }
  (async () => {
    if (!window.claude?.use) return;
    try {
      const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
      if (!d || !u) return;
      uid = await u.id(); if (!uid) return;
      db = d; await pull();
      addEventListener('visibilitychange', () => document.visibilityState === 'visible' ? pull() : push());
    } catch {}
  })();

  function save(...words) {
    local();
    words.forEach(w => dirty.add(w === '*' ? 'meta' : shard(w)));
    clearTimeout(timer); timer = setTimeout(push, 1500);
  }
  return {
    get s() { return S; }, day, save,
    onChange: f => listeners.push(f),
    get synced() { return !!db; },
    put(w, v) { S.p[w] = { ...(S.p[w] || { s: 0, d: 0, i: 0, n: 0, l: 0 }), ...v, u: Date.now() }; save(w); },
    drop(w, old) { S.p[w] = { ...(old || { s: 0, d: 0, i: 0, n: 0, l: 0, off: 1 }), u: Date.now() }; save(w); },
    gen(w, v) { S.g[w] = { ...v, u: Date.now() }; save(w); },
    custom(w, row) { const r = { r: row, u: Date.now() }; S.c[w] = r; save(w); },
    tick() { const d = day(); S.log[d] = (S.log[d] || 0) + 1; save('*'); },
    opt(o) { S.o = { ...S.o, ...o, u: Date.now() }; save('*'); },
    dump: () => JSON.stringify(S),
    load(txt) { const b = JSON.parse(txt); if (!b || typeof b.p !== 'object') throw new Error('not a backup'); merge(S, b); save('*', ...Object.keys(S.p), ...Object.keys(S.g), ...Object.keys(S.c)); }
  };
})();
