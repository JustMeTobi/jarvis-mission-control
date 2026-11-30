/* JARVIS data store: offline-first.
 * Every change is saved on the phone right away and queued; the queue is pushed to
 * Supabase when online. Changes from other devices are pulled on open, on focus and
 * every 2 minutes. Single user, so the last write wins.
 */
'use strict';

const Store = (() => {
  const TABLES = ['projects', 'milestones', 'tasks', 'ideas'];
  const K_DATA = 'jarvis.data.v1', K_QUEUE = 'jarvis.queue.v1', K_CURSOR = 'jarvis.cursor.v1', K_MODE = 'jarvis.mode';
  const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';

  const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
  const empty = () => Object.fromEntries(TABLES.map((t) => [t, {}]));

  let data = Object.assign(empty(), read(K_DATA, {}));
  let queue = read(K_QUEUE, []);      // [{ t, id }] rows waiting to be pushed
  let cursor = read(K_CURSOR, {});    // table -> latest server updated_at pulled
  let client = null, user = null, status = 'local', lastError = '', busy = false, again = false, timer = null;
  const subs = [], hooks = [];

  const now = () => new Date().toISOString();
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const persist = () => { write(K_DATA, data); write(K_QUEUE, queue); write(K_CURSOR, cursor); };
  const emit = () => subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  const setStatus = (s, err) => { status = s; lastError = err || ''; emit(); };

  /* ---------- local data ---------- */
  function list(t, filter) { return Object.values(data[t]).filter((r) => !r.deleted_at && (!filter || filter(r))); }
  function get(t, id) { const r = data[t][id]; return r && !r.deleted_at ? r : null; }
  function put(t, row) {
    const r = { ...(data[t][row.id] || {}), ...row, updated_at: now() };
    data[t][r.id] = r;
    if (!queue.some((q) => q.t === t && q.id === r.id)) queue.push({ t, id: r.id });
    persist(); emit(); schedulePush();
    return r;
  }
  function create(t, fields) { return put(t, { id: uuid(), created_at: now(), deleted_at: null, ...fields }); }
  function update(t, id, fields) { return data[t][id] ? put(t, { ...fields, id }) : null; }
  function remove(t, id) { return update(t, id, { deleted_at: now() }); }

  /* ---------- cloud ---------- */
  const cfg = () => window.JARVIS_CLOUD || {};
  function loadLib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = LIB; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('Could not load the sync library. Are you offline?'));
      document.head.appendChild(s);
    });
  }
  async function getClient() {
    if (client) return client;
    await loadLib();
    client = window.supabase.createClient(cfg().url, cfg().anonKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'jarvis.auth' } });
    return client;
  }

  async function init() {
    if (read(K_MODE, '') !== 'cloud') { setStatus('local'); return; }
    try {
      const c = await getClient();
      const { data: s } = await c.auth.getSession();
      user = s && s.session ? s.session.user : null;
      if (!user) { setStatus('signed-out'); return; }
      await sync();
    } catch (e) { setStatus('error', e.message || String(e)); }
  }
  async function signIn(email, password) {
    const c = await getClient();
    const { data: d, error } = await c.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    // A different account than last time: don't mix its data with what is on this phone.
    const last = read('jarvis.lastUser', null);
    if (last && last !== d.user.id) { data = empty(); queue = []; cursor = {}; persist(); }
    user = d.user; write('jarvis.lastUser', user.id); write(K_MODE, 'cloud');
    await sync();
  }
  async function signOut() {
    try { if (client) await client.auth.signOut(); } catch { /* ignore */ }
    user = null; write(K_MODE, 'local');
    setStatus('signed-out');
  }
  function useLocal() { write(K_MODE, 'local'); setStatus('local'); }

  function schedulePush() { if (user) { clearTimeout(timer); timer = setTimeout(sync, 1200); } }
  async function sync() {
    if (!user) return;
    if (busy) { again = true; return; }
    busy = true; setStatus('syncing');
    try {
      const c = await getClient();
      await push(c);
      await pull(c);
      for (const f of hooks) await f(c, user);   // e.g. the QuestFit link
      setStatus('synced');
    } catch (e) {
      setStatus(navigator.onLine === false ? 'offline' : 'error', e.message || String(e));
    } finally {
      busy = false;
      if (again) { again = false; setTimeout(sync, 300); }
    }
  }
  async function push(c) {
    // TABLES order puts parents first, so foreign keys exist (projects, milestones, tasks).
    for (const t of TABLES) {
      const ids = queue.filter((q) => q.t === t && data[t][q.id]).map((q) => q.id);
      if (!ids.length) continue;
      const sent = {};
      const rows = ids.map((id) => { const { updated_at, ...rest } = data[t][id]; sent[id] = updated_at; return { ...rest, user_id: user.id }; });
      const { error } = await c.from(t).upsert(rows);
      if (error) throw new Error(t + ': ' + error.message);
      // Keep rows that were edited again while this push was in flight.
      queue = queue.filter((q) => !(q.t === t && sent[q.id] && data[t][q.id].updated_at === sent[q.id]));
      persist();
    }
  }
  async function pull(c) {
    let changed = false;
    for (const t of TABLES) {
      let q = c.from(t).select('*').order('updated_at', { ascending: true }).limit(1000);
      if (cursor[t]) q = q.gte('updated_at', cursor[t]);
      const { data: rows, error } = await q;
      if (error) throw new Error(t + ': ' + error.message);
      for (const r of rows || []) {
        if (queue.some((x) => x.t === t && x.id === r.id)) continue;   // local edit not pushed yet wins
        const local = data[t][r.id];
        if (!local || local.updated_at !== r.updated_at) { data[t][r.id] = r; changed = true; }
        if (!cursor[t] || r.updated_at > cursor[t]) cursor[t] = r.updated_at;
      }
    }
    persist();
    if (changed) emit();
  }

  window.addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 120000);

  return {
    list, get, create, update, remove, init, signIn, signOut, useLocal, sync,
    onChange: (f) => subs.push(f),
    afterSync: (f) => hooks.push(f),
    info: () => ({ status, error: lastError, email: user && user.email, pending: queue.length, mode: read(K_MODE, '') }),
  };
})();
