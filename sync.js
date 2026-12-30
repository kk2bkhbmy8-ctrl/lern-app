'use strict';
/* Speicher (offline im Gerät) + Abgleich mit Supabase.
   Jeder Eintrag: { v: Wert, t: Änderungszeit in ms, d: 1 = noch nicht hochgeladen }. v = null heißt gelöscht. */
const Store = (() => {
  const P = 'tl:k:';
  const map = new Map();
  const listeners = [], external = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(P)) { try { map.set(k.slice(P.length), JSON.parse(localStorage.getItem(k))); } catch { /* defekter Eintrag */ } }
  }
  const save = (k, r) => {
    try { localStorage.setItem(P + k, JSON.stringify(r)); map.set(k, r); return true; }
    catch { alert('Der Speicher im Browser ist voll. Die letzte Änderung wurde nicht gespeichert.'); return false; }
  };
  // Änderungen aus einem zweiten Tab oder Fenster übernehmen
  addEventListener('storage', e => {
    if (!e.key || !e.key.startsWith(P)) return;
    const k = e.key.slice(P.length);
    if (e.newValue === null) map.delete(k); else { try { map.set(k, JSON.parse(e.newValue)); } catch { return; } }
    clearTimeout(external.t); external.t = setTimeout(() => external.forEach(f => f()), 100);
  });
  return {
    get(k, def = null) { const r = map.get(k); return r && r.v !== null ? r.v : def; },
    set(k, v) {
      const old = map.get(k);
      const ok = save(k, { v, t: Math.max(Date.now(), old ? old.t + 1 : 0), d: 1 });
      if (ok) listeners.forEach(f => f(k));
      return ok;
    },
    list(prefix) { return [...map].filter(([k, r]) => k.startsWith(prefix) && r.v !== null).map(([k, r]) => [k.slice(prefix.length), r.v]); },
    dirty() { return [...map].filter(([, r]) => r.d); },
    clean(k, t) { const r = map.get(k); if (r && r.t === t) save(k, { v: r.v, t: r.t }); },
    applyRemote(k, v, t) { const r = map.get(k); if (r && r.t >= t) return false; return save(k, { v, t }); },
    markAllDirty() { for (const [k, r] of map) if (!r.d) save(k, { ...r, d: 1 }); },
    wipe() { for (const k of map.keys()) localStorage.removeItem(P + k); map.clear(); },
    onChange(f) { listeners.push(f); }, onExternal(f) { external.push(f); }
  };
})();

const Local = {
  get(k) { try { return JSON.parse(localStorage.getItem('tl:' + k)); } catch { return null; } },
  set(k, v) { v === null ? localStorage.removeItem('tl:' + k) : localStorage.setItem('tl:' + k, JSON.stringify(v)); }
};

const Sync = (() => {
  let running = null, again = false, timer = null, refreshing = null;
  const st = { state: 'off', msg: '' };
  const subs = [], pulled = [];
  const status = (state, msg = '') => { st.state = state; st.msg = msg; subs.forEach(f => f(st)); };

  function checkUrl(u) {
    try {
      const x = new URL(u);
      const local = ['localhost', '127.0.0.1'].includes(x.hostname);
      return (x.protocol === 'https:' && x.hostname.endsWith('.supabase.co')) || local ? x.origin : null;
    } catch { return null; }
  }
  function cfg() {
    // config.js hat Vorrang, sonst gelten die Werte aus „Mehr“
    for (const c of [window.LERN_CONFIG, Local.get('cfg')]) {
      const url = c && checkUrl(String(c.url || '').trim());
      if (url && c.key) return { url, key: String(c.key).trim() };
    }
    return null;
  }
  const session = () => Local.get('session');

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    const c = cfg();
    if (!c) throw new Error('Supabase ist noch nicht eingerichtet.');
    const h = { apikey: c.key, ...headers };
    if (token) h.Authorization = 'Bearer ' + token;
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const r = await fetch(c.url + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const txt = await r.text();
    let data = null; try { data = txt ? JSON.parse(txt) : null; } catch { /* kein JSON */ }
    if (!r.ok) {
      const e = new Error((data && (data.msg || data.message || data.error_description)) || 'Serverfehler ' + r.status);
      e.status = r.status; throw e;
    }
    return data;
  }
  function keep(d) {
    Local.set('session', { at: d.access_token, rt: d.refresh_token, exp: Date.now() + d.expires_in * 1000, uid: d.user.id, email: d.user.email });
  }
  async function token() {
    const s = session();
    if (!s) return null;
    if (s.exp - Date.now() > 60000) return s.at;
    refreshing = refreshing || (async () => {
      try {
        keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.rt } }));
        return session().at;
      } catch (e) {
        const cur = session();
        if (cur && cur.rt !== s.rt) return cur.at; // ein anderer Tab hat schon erneuert
        if (e.status >= 400 && e.status < 500 && e.status !== 429) Local.set('session', null);
        throw e;
      } finally { refreshing = null; }
    })();
    return refreshing;
  }

  async function push(tk) {
    const rows = Store.dirty();
    for (let i = 0; i < rows.length; i += 50) {
      const part = rows.slice(i, i + 50);
      const uid = session().uid;
      await call('/rest/v1/lern_state?on_conflict=user_id,key', {
        method: 'POST', token: tk, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: part.map(([key, r]) => ({ user_id: uid, key, value: r.v, ts: r.t }))
      });
      part.forEach(([k, r]) => Store.clean(k, r.t));
    }
  }
  async function pull(tk) {
    const cur = Local.get('cursor');
    // 2 Minuten Überlappung, damit gleichzeitige Uploads nicht verloren gehen
    const from = cur ? '&srv_at=gt.' + encodeURIComponent(new Date(Date.parse(cur) - 120000).toISOString()) : '';
    let max = cur, changed = false;
    for (let off = 0; ; off += 500) {
      const rows = await call(`/rest/v1/lern_state?select=key,value,ts,srv_at${from}&order=srv_at.asc,key.asc&limit=500&offset=${off}`, { token: tk });
      for (const r of rows) {
        if (Store.applyRemote(r.key, r.value, Number(r.ts))) changed = true;
        if (!max || Date.parse(r.srv_at) > Date.parse(max)) max = r.srv_at;
      }
      if (rows.length < 500) break;
    }
    if (max) Local.set('cursor', max);
    return changed;
  }
  async function run() {
    if (!cfg()) return status('off', 'Nur auf diesem Gerät gespeichert');
    if (!session()) return status('login', 'Zum Abgleichen anmelden');
    if (!navigator.onLine) return status('offline', 'Offline. Alles ist auf diesem Gerät gespeichert und wird später abgeglichen.');
    if (st.state !== 'ok' || Store.dirty().length) status('busy', 'Gleiche ab …');
    try {
      const tk = await token();
      await push(tk);
      const changed = await pull(tk);
      status(Store.dirty().length ? 'busy' : 'ok', 'Synchronisiert um ' + new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }));
      if (changed) pulled.forEach(f => f());
    } catch (e) {
      if (!session()) status('login', 'Bitte neu anmelden');
      else if (e instanceof TypeError || e.name === 'TimeoutError' || e.name === 'AbortError') status('offline', 'Server nicht erreichbar. Alles ist auf diesem Gerät gespeichert. Bleibt das so, ist vielleicht das Supabase-Projekt pausiert.');
      else status('error', 'Abgleich fehlgeschlagen, auf diesem Gerät ist alles gespeichert. Meldung: ' + e.message);
    }
  }
  function now() {
    if (running) { again = true; return running; }
    running = run().finally(() => { running = null; if (again) { again = false; now(); } });
    return running;
  }
  Store.onChange(() => { if (st.state === 'ok') status('busy', 'Gleiche ab …'); clearTimeout(timer); timer = setTimeout(now, 1500); });
  addEventListener('online', now);
  addEventListener('offline', now);
  document.addEventListener('visibilitychange', now);
  setInterval(() => { if (!document.hidden) now(); }, 45000);

  return {
    st, now, cfg, session, checkUrl,
    onStatus(f) { subs.push(f); }, onPulled(f) { pulled.push(f); },
    async login(email, pw) {
      const d = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: pw } });
      const owner = Local.get('owner');
      if (owner && owner !== d.user.id) {
        if (!confirm('Auf diesem Gerät liegt der Lernstand eines anderen Kontos. Durch den Stand des neuen Kontos ersetzen?')) return false;
        Store.wipe();
      }
      keep(d); Local.set('owner', d.user.id); Local.set('cursor', null);
      Store.markAllDirty();
      await now(); return true;
    },
    logout() { Local.set('session', null); now(); }
  };
})();
