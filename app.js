'use strict';
/* The Snack Tab — kept on this phone, encrypted with the mobile number + passcode.
   A shared tracker also syncs with the Snack Tab server so several people use the same records. */
(() => {
  const VERSION = '3.0.2';
  const VAULT_KEY = 'stocktracker.vault.v1';
  const LOCK_KEY = 'stocktracker.lockout.v1';
  const SHARED_KEY = 'snacktab.shared';     // '1' when this phone's vault is a shared tracker (readable while locked)
  const API = 'https://snack-tab-api.vercel.app/api/rpc';
  const APP_URL = 'https://sct-x.github.io/stock-tracker/';
  const ITER = 600000;
  const COLORS = ['#E2553A', '#4A3A33', '#5DBB63', '#F59A3C', '#4F93E0', '#2FBFAE', '#9B7BE0', '#F08BB0', '#F5C93C', '#B07A4F'];
  const SEED = [
    { name: 'Coke', size: '375mL', price: 200, color: '#E2553A' },
    { name: 'Coke Zero', size: '375mL', price: 200, color: '#4A3A33' },
    { name: 'Sprite', size: '375mL', price: 200, color: '#5DBB63' },
    { name: 'Fanta', size: '375mL', price: 200, color: '#F59A3C' },
    { name: 'Red Bull', size: '250mL', price: 300, color: '#4F93E0' },
    { name: 'Monster Mango Loco', size: '500mL', price: 450, color: '#2FBFAE' },
  ];
  // Access codes for setting up a new copy. Only SHA-256 hashes are kept here; value = last day of access (inclusive), or null = no end date.
  const ACCESS = {
    'cf7185ac2f312493a31943a9cfd5c6ecf4f6ea4e22990ffb8e4d33c58439a4db': '2027-01-07', // guest pass
    '567d8d488b5439c8f38ce0de95444e33b506df3f1f91264a43f7eb3149d8ec9c': null,         // owner
  };
  const TITLES = { sell: 'Sell', tabs: 'Tabs', money: 'Overview', history: 'History', change: 'Change' };

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k in el && !k.includes('-')) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
    return el;
  }
  const NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    lock: [['rect', { x: 5, y: 10.5, width: 14, height: 10, rx: 2.5 }], ['path', { d: 'M8 10.5V8a4 4 0 0 1 8 0v2.5' }]],
    gear: [['circle', { cx: 12, cy: 12, r: 3 }], ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }]],
    can: [['rect', { x: 7, y: 3, width: 10, height: 18, rx: 2.5 }], ['path', { d: 'M7 7.5h10M7 16.5h10' }]],
    people: [['circle', { cx: 9, cy: 8, r: 3.5 }], ['path', { d: 'M2.5 20a6.5 6.5 0 0 1 13 0' }], ['circle', { cx: 17.5, cy: 9, r: 2.5 }], ['path', { d: 'M16.5 14.2A5 5 0 0 1 21.5 19.5' }]],
    coins: [['circle', { cx: 9, cy: 9, r: 6 }], ['path', { d: 'M15.4 9.3A6 6 0 1 1 9.3 15.4' }]],
    wallet: [['rect', { x: 3, y: 6, width: 18, height: 14, rx: 2.5 }], ['path', { d: 'M3 10h18M7 3.5h10' }], ['circle', { cx: 16.5, cy: 15, r: 1.2 }]],
    box: [['path', { d: 'M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z' }], ['path', { d: 'M3.5 7.5 12 11.5l8.5-4M12 11.5v9' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3.2 2' }]],
    trash: [['path', { d: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13' }]],
  };
  function icon(name) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of ICONS[name]) {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      s.append(e);
    }
    return s;
  }
  const money = (c) => {
    const neg = c < 0; c = Math.abs(Math.round(c));
    const s = c % 100 === 0 ? '$' + (c / 100) : '$' + (c / 100).toFixed(2);
    return (neg ? '−' : '') + s;
  };
  const parseMoney = (s) => {
    const n = Number(String(s).replace(/[$,\s]/g, ''));
    return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n * 100) : null;
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const normNumber = (s) => {
    let d = String(s).replace(/\D/g, '');
    if (d.startsWith('61') && d.length === 11) d = '0' + d.slice(2);
    return d;
  };
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function when(t) {
    const d = new Date(t);
    const time = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
    if (t >= startOfToday()) return 'Today ' + time;
    if (t >= startOfToday() - 86400000) return 'Yesterday ' + time;
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-AU', opts) + ' ' + time;
  }

  /* ---------- crypto ---------- */
  const te = new TextEncoder(), td = new TextDecoder();
  function b64(buf) {
    const a = new Uint8Array(buf); let s = '';
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  async function deriveKey(number, pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', te.encode('stock-tracker|' + number + '|' + pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(sess, json) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sess.key, te.encode(json));
    return { app: 'stock-tracker', v: 1, salt: b64(sess.salt), iter: sess.iter, iv: b64(iv), ct: b64(ct) };
  }
  async function unseal(key, vault) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(vault.iv) }, key, unb64(vault.ct));
    return JSON.parse(td.decode(pt));
  }
  function readVault() { try { const v = JSON.parse(localStorage.getItem(VAULT_KEY)); return isVault(v) ? v : null; } catch { return null; } }
  const isVault = (v) => !!(v && v.app === 'stock-tracker' && v.salt && v.iv && v.ct && v.iter);

  /* ---------- state ---------- */
  let session = null;     // { key, salt, iter }
  let S = null;           // decrypted data, only while unlocked
  let view = 'sell';
  let chargeTo = null;
  let histLimit = 40;
  let saveChain = Promise.resolve();

  const normCode = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function checkCode(code) {
    const hash = b64hex(await crypto.subtle.digest('SHA-256', te.encode('snacktab|' + normCode(code))));
    return Object.prototype.hasOwnProperty.call(ACCESS, hash) ? { until: ACCESS[hash] } : null;
  }
  const b64hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const accessEnd = (until) => new Date(until + 'T23:59:59.999').getTime();
  const accessOver = () => !!(S && S.settings.accessUntil && Date.now() > accessEnd(S.settings.accessUntil));
  const niceDate = (until) => new Date(until + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  function freshState() {
    return { v: 1, created: Date.now(), drinks: SEED.map((d) => ({ id: uid(), ...d, archived: false })), tabs: [], log: [], settings: { autoLock: 15, lastBackup: 0 } };
  }
  function migrate(d) {
    d.drinks ||= []; d.tabs ||= []; d.log ||= []; d.settings ||= {};
    if (typeof d.settings.autoLock !== 'number') d.settings.autoLock = 15;
    d.settings.lastBackup ||= 0;
    const OLD = { '#F28B82': '#E2553A', '#5F6B7A': '#4A3A33', '#81C995': '#5DBB63', '#FCAD70': '#F59A3C', '#8AB4F8': '#4F93E0', '#6FD3C8': '#2FBFAE', '#C3A6F5': '#9B7BE0', '#F7A8C8': '#F08BB0', '#F9D46B': '#F5C93C', '#C8A27A': '#B07A4F' };
    for (const dr of d.drinks) if (OLD[dr.color]) dr.color = OLD[dr.color];
    return d;
  }
  function save(fromSync) {
    if (!S || !session) return;
    const json = JSON.stringify(S), sess = session;
    saveChain = saveChain.then(async () => {
      const vault = await seal(sess, json);
      localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
    }).catch((e) => toast('Could not save: ' + (e && e.message || e)));
    if (!fromSync) syncSoon();
  }

  /* ---------- shared tracker: server calls + sync ---------- */
  const shared = () => !!(S && S.sync && S.sync.token);
  async function api(action, body, token) {
    let res;
    try {
      res = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ ...body, action }) });
    } catch { const e = new Error('No connection. Try again when you’re online.'); e.code = 'offline'; throw e; }
    let j = {}; try { j = await res.json(); } catch { /* not JSON */ }
    if (!res.ok) { const e = new Error(j.message || 'The server didn’t answer. Try again.'); e.code = j.error || 'http'; e.until = j.until; throw e; }
    return j;
  }
  // Every product, tab and entry is one record; S.sync.base holds what the server last had for each.
  const recKey = (kind, id) => kind + ':' + id;
  function recordsOf() {
    const m = new Map();
    S.drinks.forEach((d, i) => m.set(recKey('drink', d.id), JSON.stringify({ ...d, ord: i })));
    for (const t of S.tabs) m.set(recKey('tab', t.id), JSON.stringify(t));
    for (const e of S.log) m.set(recKey('entry', e.id), JSON.stringify(e));
    return m;
  }
  function applyRemote(records) {
    const sy = S.sync; let cur = recordsOf(); let changed = false, reorder = false; const applied = [];
    const LIST = { drink: S.drinks, tab: S.tabs, entry: S.log };
    for (const r of records) {
      const k = recKey(r.kind, r.id);
      if (cur.has(k) ? cur.get(k) !== sy.base[k] : k in sy.base) continue;   // changed here too: this phone's version goes up next
      const list = LIST[r.kind]; const i = list.findIndex((x) => x.id === r.id);
      if (r.deleted) { if (i >= 0) { list.splice(i, 1); changed = true; } delete sy.base[k]; continue; }
      const data = { ...r.data, id: r.id };
      if (r.kind === 'drink') reorder = true; else delete data.ord;
      if (i >= 0) { if (JSON.stringify(list[i]) !== JSON.stringify(data)) { for (const key of Object.keys(list[i])) if (!(key in data)) delete list[i][key]; Object.assign(list[i], data); changed = true; } }
      else { list.push(data); changed = true; }
      applied.push(k);
    }
    if (reorder) {
      const idx = new Map(S.drinks.map((d, i) => [d, i]));
      S.drinks.sort((a, b) => (a.ord ?? idx.get(a)) - (b.ord ?? idx.get(b)) || idx.get(a) - idx.get(b));
    }
    if (applied.length) { cur = recordsOf(); for (const k of applied) if (cur.has(k)) sy.base[k] = cur.get(k); }
    return changed;
  }
  let syncTimer = 0, syncing = null, syncAgain = false, syncState = 'ok', pendingRender = false;
  function syncSoon(delay = 500) { if (!shared()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), delay); }
  function pendingCount() {
    if (!shared()) return 0;
    const cur = recordsOf(), base = S.sync.base; let n = 0;
    for (const [k, v] of cur) if (base[k] !== v) n++;
    for (const k in base) if (!cur.has(k)) n++;
    return n;
  }
  function syncNow() {
    if (!shared()) return Promise.resolve();
    if (syncing) { syncAgain = true; return syncing; }
    syncing = (async () => {
      const before = syncState; let changed = false;
      try {
        do {
          syncAgain = false;
          const sy = S.sync; const cur = recordsOf(); const keys = [];
          for (const [k, v] of cur) if (sy.base[k] !== v) keys.push(k);
          for (const k in sy.base) if (!cur.has(k)) keys.push(k);
          const batch = keys.slice(0, 400);
          const changes = batch.map((k) => { const [kind, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)]; return cur.has(k) ? { kind, id, data: JSON.parse(cur.get(k)) } : { kind, id, deleted: true }; });
          const r = await api('sync', { since: sy.seq || 0, changes }, sy.token);
          if (!S || S.sync !== sy) return;                       // locked or signed out meanwhile
          for (const k of batch) { if (cur.has(k)) sy.base[k] = cur.get(k); else delete sy.base[k]; }
          if (applyRemote(r.records)) changed = true;
          sy.seq = r.seq; sy.me = r.me; sy.lastSync = Date.now();
          S.settings.accessUntil = r.me.until || null;
          if (keys.length > batch.length) syncAgain = true;
          save(true);
        } while (syncAgain && S && S.sync);
        syncState = 'ok';
      } catch (e) {
        if (e.code === 'signed_out') return signedOut(e.message);
        if (e.code === 'ended' && S) { S.settings.accessUntil = e.until || S.settings.accessUntil; save(true); changed = true; }
        syncState = e.code === 'offline' ? 'offline' : 'error';
      } finally { syncing = null; }
      if (changed || before !== syncState || pendingRender) safeRender();
    })();
    return syncing;
  }
  // Re-draw after a sync without yanking a half-typed search or an open sheet.
  function safeRender() {
    if (!S) return;
    const a = document.activeElement;
    if (document.querySelector('.sheet-back') || (a && a.matches('input, select, textarea'))) { pendingRender = true; return; }
    pendingRender = false; render();
  }
  function wipeLocal() {
    localStorage.removeItem(VAULT_KEY); localStorage.removeItem(LOCK_KEY); localStorage.removeItem(SHARED_KEY);
    session = null; S = null; chargeTo = null; view = 'sell'; forgetSession();
  }
  function signedOut(msg) {
    wipeLocal(); closeAllSheets(); render(true);
    openSheet('Signed out', h('div', { class: 'stack' }, h('p', { class: 'small' }, (msg || 'You’ve been signed out of the shared tracker.') + ' Sign in again, or ask the owner for a new invite code.')));
  }
  // After signing in or joining: a fresh local copy, encrypted with this number + passcode, filled from the server.
  async function startShared(phone, pass, res) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    session = { key: await deriveKey(phone, pass, salt, ITER), salt, iter: ITER };
    S = { v: 1, created: Date.now(), drinks: [], tabs: [], log: [], settings: { autoLock: 15, lastBackup: 0, accessUntil: res.me.until || null }, sync: { token: res.token, me: res.me, seq: 0, base: {} } };
    localStorage.setItem(SHARED_KEY, '1'); localStorage.removeItem(LOCK_KEY);
    save(true); await saveChain;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    view = 'sell'; render(true); keepSession();
    await syncNow();
  }

  const drinkById = (id) => S.drinks.find((d) => d.id === id);
  const tabById = (id) => S.tabs.find((t) => t.id === id);
  const activeTabs = () => S.tabs.filter((t) => !t.archived).sort((a, b) => a.name.localeCompare(b.name));
  const activeDrinks = () => S.drinks.filter((d) => !d.archived);

  function stats() {
    const st = { sold: {}, soldAmt: {}, tabBal: {}, fund: 0, takings: 0, spent: 0, owed: 0, credit: 0, todayQty: 0, todayAmt: 0 };
    const today = startOfToday();
    const add = (o, k, n) => { o[k] = (o[k] || 0) + n; };
    for (const e of S.log) {
      switch (e.type) {
        case 'sale':
          add(st.sold, e.drinkId, e.qty); add(st.soldAmt, e.drinkId, e.amount);
          st.takings += e.amount;
          if (e.tabId) add(st.tabBal, e.tabId, -e.amount); else st.fund += e.amount;
          if (e.t >= today) { st.todayQty += e.qty; st.todayAmt += e.amount; }
          break;
        case 'pay': add(st.tabBal, e.tabId, e.amount); st.fund += e.amount; break;
        case 'charge': add(st.tabBal, e.tabId, -e.amount); break;
        case 'cashout': st.fund -= e.amount; st.spent += e.amount; break;
        case 'cashin': st.fund += e.amount; break;
      }
    }
    for (const v of Object.values(st.tabBal)) { if (v < 0) st.owed -= v; else st.credit += v; }
    return st;
  }
  function addEntry(e) { e.id = uid(); e.t = Date.now(); S.log.push(e); save(); return e; }
  function removeEntry(id) { S.log = S.log.filter((x) => x.id !== id); save(); render(); }

  /* ---------- UI primitives ---------- */
  let toastTimer = 0;
  function toast(msg, undo) {
    const root = $('#toast-root'); clearTimeout(toastTimer);
    const el = h('div', { class: 'toast', role: 'status' }, h('span', { class: 'grow' }, msg),
      undo ? h('button', { onclick: () => { root.replaceChildren(); undo(); } }, 'Undo') : null);
    root.replaceChildren(el);
    toastTimer = setTimeout(() => el.remove(), undo ? 6000 : 3000);
  }
  function openSheet(title, body, instant) {
    const back = h('div', { class: 'sheet-back' + (instant ? ' open instant' : '') });
    const close = () => { back.classList.remove('open'); setTimeout(() => back.remove(), 220); };
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    back.append(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'grab' }),
      h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'x', onclick: close, 'aria-label': 'Close' }, '✕')),
      typeof body === 'function' ? body(close) : body));
    document.body.append(back);
    requestAnimationFrame(() => requestAnimationFrame(() => back.classList.add('open')));
    return close;
  }
  function closeAllSheets() { document.querySelectorAll('.sheet-back').forEach((b) => b.remove()); }
  function ask(title, msg, okLabel = 'OK', danger = false) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v, close) => { if (done) return; done = true; close(); resolve(v); };
      openSheet(title, (close) => h('div', { class: 'stack' },
        msg ? h('p', { class: 'small' }, msg) : null,
        h('button', { class: 'btn wide ' + (danger ? 'danger' : 'primary'), onclick: () => finish(true, close) }, okLabel),
        h('button', { class: 'btn wide ghost', onclick: () => finish(false, close) }, 'Cancel')));
    });
  }
  const field = (label, input) => h('label', { class: 'field' }, h('span', null, label), input);
  const onEnter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } };

  /* ---------- render ---------- */
  function render(resetScroll) {
    const app = $('#app'); const y = window.scrollY;
    clearInterval(lockTimer);
    if (!S) { app.replaceChildren(readVault() ? unlockScreen() : setupScreen()); window.scrollTo(0, 0); return; }
    if (accessOver()) { closeAllSheets(); app.replaceChildren(endedScreen()); window.scrollTo(0, 0); return; }
    const st = stats();
    pendingRender = false;
    const waiting = shared() && syncState !== 'ok' ? pendingCount() : 0;
    const banner = waiting ? h('div', { class: 'nudge sync-note' }, h('span', { class: 'grow' }, (syncState === 'offline' ? 'Offline. ' : 'Not synced yet. ') + waiting + (waiting === 1 ? ' change' : ' changes') + ' will be sent when you’re back online.'),
      h('button', { class: 'mini', onclick: () => syncNow() }, 'Retry')) : null;
    app.replaceChildren(
      h('header', { class: 'top' }, h('div', { class: 'top-in' }, h('h1', null, TITLES[view]),
        h('div', { class: 'top-actions' },
          h('button', { class: 'icon-btn', onclick: lockNow, 'aria-label': 'Lock' }, icon('lock')),
          h('button', { class: 'icon-btn', onclick: openSettings, 'aria-label': 'Settings' }, icon('gear'))))),
      h('main', { class: 'main' }, banner, VIEWS[view](st)),
      h('nav', { class: 'tabbar' }, [['money', 'Overview', 'wallet'], ['sell', 'Sell', 'can'], ['tabs', 'Tabs', 'people'], ['change', 'Change', 'coins'], ['history', 'History', 'clock']].map(([v, label, ic]) =>
        h('button', { class: view === v ? 'on' : '', onclick: () => { view = v; histLimit = 40; render(true); } }, icon(ic), label))));
    window.scrollTo(0, resetScroll ? 0 : y);
  }

  /* ---------- Sell ---------- */
  function sellView(st) {
    const drinks = activeDrinks(); const tabs = activeTabs();
    if (chargeTo && !tabs.some((t) => t.id === chargeTo)) chargeTo = null;
    const chip = (label, id, bal) => h('button', { class: 'chip' + (chargeTo === id ? ' on' : ''), onclick: () => { chargeTo = id; render(); } }, label,
      bal ? h('small', { class: bal < 0 ? 'owe' : 'cred' }, bal < 0 ? 'owes ' + money(-bal) : money(bal) + ' credit') : null);
    const target = chargeTo && tabById(chargeTo);
    return [
      h('section', { class: 'today' },
        h('div', null, h('span', { class: 'k' }, 'Sold today'), h('b', null, String(st.todayQty))),
        h('div', null, h('span', { class: 'k' }, 'Sales today'), h('b', null, money(st.todayAmt))),
        h('div', null, h('span', { class: 'k' }, 'Kitty'), h('b', null, money(st.fund)))),
      h('div', { class: 'label' }, 'Who’s paying?'),
      h('div', { class: 'chips' }, chip('Paid now', null), tabs.map((t) => chip(t.name, t.id, st.tabBal[t.id] || 0)),
        h('button', { class: 'chip add', onclick: () => newTab((id) => { chargeTo = id; render(); }) }, '+ Tab')),
      target ? h('div', { class: 'charge-note' }, 'Next product goes on ' + target.name + '’s tab') : null,
      h('div', { class: 'grid' }, drinks.map((d) => drinkCard(d, st)),
        h('button', { class: 'drink add-drink', onclick: () => editDrink(null) }, h('span', { class: 'plus' }, '+'), h('span', { class: 'dname' }, 'Add a product'))),
      h('p', { class: 'hint' }, 'Tap a product once for each one sold.'),
    ];
  }
  function drinkCard(d, st) {
    const sold = st.sold[d.id] || 0;
    return h('button', { class: 'drink', style: { '--c': d.color }, 'data-id': d.id, onclick: () => sell(d) },
      h('span', { class: 'dname' }, d.name), h('span', { class: 'dsize' }, d.size || ''),
      h('span', { class: 'dprice' }, money(d.price)),
      h('span', { class: 'dmeta' }, sold + ' sold'));
  }
  function sell(d) {
    const tab = chargeTo && tabById(chargeTo);
    const e = addEntry({ type: 'sale', drinkId: d.id, name: d.name, qty: 1, amount: d.price, tabId: tab ? tab.id : null, tabName: tab ? tab.name : null });
    chargeTo = null;
    render();
    const card = document.querySelector('.drink[data-id="' + d.id + '"]');
    if (card) { card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); }
    toast(d.name + ' · ' + money(d.price) + (tab ? ' → ' + tab.name + '’s tab' : ' · paid'), () => removeEntry(e.id));
  }

  /* ---------- Tabs ---------- */
  function balPill(bal) {
    if (bal < 0) return h('span', { class: 'pill owe' }, 'Owes ' + money(-bal));
    if (bal > 0) return h('span', { class: 'pill cred' }, money(bal) + ' credit');
    return h('span', { class: 'pill even' }, 'All square');
  }
  function tabsView(st) {
    const tabs = activeTabs();
    return [
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Owed to you'), h('b', { class: st.owed ? 'owe' : '' }, money(st.owed))),
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Paid ahead (credit)'), h('b', { class: st.credit ? 'cred' : '' }, money(st.credit)))),
      h('button', { class: 'btn primary wide', onclick: () => newTab() }, '+ New tab'),
      h('div', { class: 'label' }, 'People'),
      tabs.length ? h('div', { class: 'list' }, tabs.map((t) => {
        const bal = st.tabBal[t.id] || 0;
        return h('button', { class: 'li', onclick: () => openTab(t) }, h('span', { class: 'grow' }, h('span', { class: 't' }, t.name)), balPill(bal));
      })) : h('p', { class: 'empty' }, 'No tabs yet. Add a name for anyone who pays later, or pays ahead for something tomorrow.'),
      h('p', { class: 'hint' }, 'To charge on someone’s tab, tap their name above and pick the product purchased, or on the Sell Page, pick their name before tapping the product.'),
    ];
  }
  function newTab(cb) {
    const input = h('input', { class: 'input', placeholder: 'Name', autocomplete: 'off', autocapitalize: 'words', maxLength: 40 });
    const err = h('p', { class: 'err' });
    openSheet('New tab', (close) => {
      const go = () => {
        const name = input.value.trim().replace(/\s+/g, ' ');
        if (!name) { err.textContent = 'Type a name.'; return; }
        let t = S.tabs.find((x) => !x.archived && x.name.toLowerCase() === name.toLowerCase());
        if (!t) { t = { id: uid(), name, archived: false, created: Date.now() }; S.tabs.push(t); save(); }
        close(); if (cb) cb(t.id); else render();
        toast('Tab ready for ' + t.name);
      };
      input.addEventListener('keydown', onEnter(go));
      setTimeout(() => input.focus(), 250);
      return h('div', { class: 'stack' }, field('Who is it?', input), err, h('button', { class: 'btn primary wide', onclick: go }, 'Add tab'));
    });
  }
  function openTab(t, instant) {
    const bal = stats().tabBal[t.id] || 0;
    const custom = h('input', { class: 'input', inputMode: 'decimal', placeholder: 'Other $', autocomplete: 'off' });
    const chargeIn = h('input', { class: 'input', inputMode: 'decimal', placeholder: 'Other $', autocomplete: 'off' });
    const err = h('p', { class: 'err' });
    const entries = S.log.filter((e) => e.tabId === t.id).slice(-25).reverse();
    openSheet(t.name, (close) => {
      const pay = (cents) => {
        if (!cents) { err.textContent = 'Enter an amount.'; return; }
        const e = addEntry({ type: 'pay', tabId: t.id, tabName: t.name, amount: cents });
        close(); render();
        toast(t.name + ' paid ' + money(cents), () => removeEntry(e.id));
      };
      custom.addEventListener('keydown', onEnter(() => pay(parseMoney(custom.value))));
      return h('div', null,
        h('div', { class: 'balance-big' }, h('span', { class: 'k' }, bal < 0 ? 'Owes you' : bal > 0 ? 'Credit (paid ahead)' : 'Balance'),
          h('b', { class: bal < 0 ? 'owe' : bal > 0 ? 'cred' : '' }, money(Math.abs(bal))),
          h('span', { class: 'small' }, bal > 0 ? 'Their next purchases come off this credit.' : bal < 0 ? 'Record a payment when they pay you.' : 'Nothing owing.')),
        h('div', { class: 'label' }, 'Put a product on their tab (pay later)'),
        h('div', { class: 'stack' },
          h('div', { class: 'tab-drinks' }, activeDrinks().map((d) => h('button', { class: 'tab-drink', style: { '--c': d.color }, onclick: () => {
            const e = addEntry({ type: 'sale', drinkId: d.id, name: d.name, qty: 1, amount: d.price, tabId: t.id, tabName: t.name });
            closeAllSheets(); render(); openTab(t, true);
            toast(d.name + ' · ' + money(d.price) + ' → ' + t.name + '’s tab', () => { removeEntry(e.id); if (document.querySelector('.sheet-back')) { closeAllSheets(); openTab(t, true); } });
          } }, h('span', { class: 'dot' }), d.name, h('b', null, money(d.price))))),
          h('div', { class: 'row2' }, chargeIn, h('button', { class: 'btn', onclick: () => {
            const c = parseMoney(chargeIn.value);
            if (!c) { err.textContent = 'Enter an amount to charge.'; return; }
            const e = addEntry({ type: 'charge', tabId: t.id, tabName: t.name, amount: c });
            close(); render();
            toast(money(c) + ' charged to ' + t.name + '’s tab', () => removeEntry(e.id));
          } }, 'Charge amount'))),
        h('div', { class: 'label' }, 'Record a payment'),
        h('div', { class: 'stack' },
          bal < 0 ? h('button', { class: 'btn primary wide', onclick: () => pay(-bal) }, 'Paid it all off · ' + money(-bal)) : null,
          h('div', { class: 'row4' }, [200, 500, 1000, 2000].map((c) => h('button', { class: 'btn', onclick: () => pay(c) }, money(c)))),
          h('div', { class: 'row2' }, custom, h('button', { class: 'btn primary', onclick: () => pay(parseMoney(custom.value)) }, 'Add payment')),
          err),
        h('div', { class: 'label' }, 'Recent'),
        entries.length ? h('div', { class: 'list' }, entries.map((e) => historyRow(e, () => { close(); }))) : h('p', { class: 'empty' }, 'Nothing yet.'),
        h('div', { class: 'sep' }),
        h('div', { class: 'row2' },
          h('button', { class: 'btn', onclick: () => { close(); renameTab(t); } }, 'Rename'),
          h('button', { class: 'btn danger', onclick: async () => {
            if (bal !== 0) { err.textContent = 'Settle the balance to zero before removing this tab.'; return; }
            close();
            if (await ask('Remove ' + t.name + '?', 'Their history stays in History.', 'Remove tab', true)) { t.archived = true; save(); render(); }
          } }, 'Remove tab')));
    }, instant);
  }
  function renameTab(t) {
    const input = h('input', { class: 'input', value: t.name, autocomplete: 'off', autocapitalize: 'words', maxLength: 40 });
    openSheet('Rename tab', (close) => {
      const go = () => { const n = input.value.trim(); if (!n) return; t.name = n; save(); close(); render(); };
      input.addEventListener('keydown', onEnter(go));
      return h('div', { class: 'stack' }, field('Name', input), h('button', { class: 'btn primary wide', onclick: go }, 'Save'));
    });
  }

  /* ---------- Money ---------- */
  function describe(e) {
    const d = drinkById(e.drinkId); const dn = d ? d.name : (e.name || 'Product');
    const t = tabById(e.tabId); const tn = t ? t.name : (e.tabName || 'Tab');
    switch (e.type) {
      case 'sale': return { title: dn + (e.qty > 1 ? ' ×' + e.qty : ''), sub: e.tabId ? 'On ' + tn + '’s tab' : 'Sold · paid', amt: e.tabId ? money(e.amount) : '+' + money(e.amount), cls: e.tabId ? 'dim' : 'pos' };
      case 'pay': return { title: tn + ' paid', sub: 'Tab payment', amt: '+' + money(e.amount), cls: 'pos' };
      case 'iou': return { title: e.dir === 'owe' ? 'You owe the kitty' : 'Kitty owes you', sub: e.note || 'Change', amt: (e.dir === 'owe' ? '+' : '−') + money(e.amount), cls: 'dim' };
      case 'settle': return { title: 'Settled up with the kitty', sub: e.amount > 0 ? 'Put ' + money(e.amount) + ' in' : 'Took ' + money(-e.amount) + ' out', amt: '', cls: 'dim' };
      case 'charge': return { title: 'Charged to ' + tn, sub: e.note || 'Added to tab · pay later', amt: money(e.amount), cls: 'dim' };
      case 'cashout': return { title: 'Cash out', sub: e.note || 'Spent from the kitty', amt: '−' + money(e.amount), cls: 'neg' };
      case 'cashin': return { title: 'Money added', sub: e.note || 'Added to the kitty', amt: '+' + money(e.amount), cls: 'pos' };
      case 'restock': return { title: 'Restocked ' + dn, sub: '+' + e.qty + ' added', amt: '', cls: 'dim' };
      case 'adjust': return { title: 'Stock count · ' + dn, sub: 'Set to ' + e.to + ' (' + (e.qty >= 0 ? '+' : '') + e.qty + ')', amt: '', cls: 'dim' };
      default: return { title: e.type, sub: '', amt: '', cls: 'dim' };
    }
  }
  function historyRow(e, before, timeOnly) {
    const x = describe(e);
    const stamp = timeOnly ? timeOf(e.t) : when(e.t);
    return h('div', { class: 'li' },
      h('button', { class: 'grow', onclick: () => { if (before) before(); openEntry(e); } },
        h('span', { class: 't' }, x.title), h('span', { class: 's' }, x.sub + ' · ' + stamp)),
      x.amt ? h('span', { class: 'amt ' + x.cls }, x.amt) : null,
      h('button', { class: 'del', 'aria-label': 'Delete entry', onclick: async () => {
        if (before) before();
        if (await ask('Delete this entry?', x.title + ' — ' + when(e.t) + '. Totals will update.', 'Delete', true)) { removeEntry(e.id); toast('Entry deleted'); }
      } }, icon('trash')));
  }
  /* ---------- Change: money between her and the cash box (never touches the kitty total) ---------- */
  const changeBal = () => S.log.reduce((n, e) => e.type === 'iou' ? n + (e.dir === 'owe' ? e.amount : -e.amount) : e.type === 'settle' ? n - e.amount : n, 0);
  function changeView() {
    const bal = changeBal();
    const entries = sortedLog().filter((e) => e.type === 'iou' || e.type === 'settle');
    return [
      h('section', { class: 'change-big ' + (bal > 0 ? 'owe' : bal < 0 ? 'owed' : '') },
        h('span', { class: 'k' }, bal > 0 ? 'You owe the kitty' : bal < 0 ? 'The kitty owes you' : 'You and the kitty are'),
        h('strong', null, bal ? money(Math.abs(bal)) : 'All square'),
        bal ? h('span', { class: 'todo' }, bal > 0 ? 'Put ' + money(bal) + ' into the kitty' : 'Take ' + money(-bal) + ' out of the kitty') : null),
      h('div', { class: 'row2', style: { 'margin-top': '14px' } },
        h('button', { class: 'btn', onclick: () => iouSheet('owe') }, 'I owe kitty'),
        h('button', { class: 'btn', onclick: () => iouSheet('owed') }, 'Kitty owes me')),
      bal ? h('button', { class: 'btn primary wide', style: { 'margin-top': '12px' }, onclick: () => {
        const e = addEntry({ type: 'settle', amount: bal }); render();
        toast('Settled up · ' + money(Math.abs(bal)), () => removeEntry(e.id));
      } }, 'Settled up · ' + money(Math.abs(bal))) : null,
      h('div', { class: 'label' }, 'Recent'),
      entries.length ? h('div', { class: 'list' }, entries.slice(0, 30).map((e) => historyRow(e))) : h('p', { class: 'empty' }, 'Nothing yet.'),
      h('p', { class: 'hint' }, 'Only tracks money between you and the cash box, like a PayID paid to you or shopping you paid for yourself. Kitty totals don’t change.'),
    ];
  }
  function iouSheet(dir) {
    const amt = h('input', { class: 'input', inputMode: 'decimal', placeholder: '0.00', autocomplete: 'off' });
    const note = h('input', { class: 'input', placeholder: dir === 'owe' ? 'Sam paid me by PayID' : 'Costco run', autocomplete: 'off', maxLength: 80 });
    const err = h('p', { class: 'err' });
    const quick = [...new Set([...activeDrinks().map((d) => d.price), 500, 1000, 2000])].sort((a, b) => a - b).slice(0, 8);
    openSheet(dir === 'owe' ? 'I owe the kitty' : 'The kitty owes me', (close) => {
      const go = () => {
        const c = parseMoney(amt.value);
        if (!c) { err.textContent = 'Enter an amount.'; return; }
        const e = addEntry({ type: 'iou', dir, amount: c, note: note.value.trim() || null });
        close(); render();
        toast((dir === 'owe' ? 'You owe the kitty ' : 'Kitty owes you ') + money(c), () => removeEntry(e.id));
      };
      amt.addEventListener('keydown', onEnter(go)); note.addEventListener('keydown', onEnter(go));
      return h('div', { class: 'stack' },
        h('p', { class: 'small' }, dir === 'owe' ? 'Money you’re holding that belongs in the kitty, e.g. someone paid you by PayID or you had no change.' : 'Money you paid from your own pocket that the kitty should pay back.'),
        h('div', { class: 'row4' }, quick.map((c) => h('button', { class: 'btn', onclick: () => { amt.value = (c / 100).toFixed(2); } }, money(c)))),
        field('Amount ($)', amt), field('What for? (optional)', note), err,
        h('button', { class: 'btn primary wide', onclick: go }, 'Save'));
    });
  }
  function moneyView(st) {
    const sold = S.drinks.filter((d) => st.sold[d.id]);
    const hist = sortedLog();
    const stale = backupDue();
    return [
      h('section', { class: 'kitty' }, h('span', null, 'In the kitty'), h('strong', null, money(st.fund)),
        h('small', null, 'Cash + PayID received, minus money spent')),
      stale ? h('div', { class: 'nudge' }, h('span', { class: 'grow' }, 'It’s been a while since your last backup.'),
        h('button', { class: 'mini', onclick: exportBackup }, 'Back up')) : null,
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Total sales'), h('b', null, money(st.takings))),
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Spent'), h('b', null, money(st.spent))),
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Owed to you'), h('b', { class: st.owed ? 'owe' : '' }, money(st.owed))),
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Credit held'), h('b', { class: st.credit ? 'cred' : '' }, money(st.credit)))),
      h('div', { class: 'row2' },
        h('button', { class: 'btn primary', onclick: () => cashSheet('cashout') }, 'Cash out'),
        h('button', { class: 'btn', onclick: () => cashSheet('cashin') }, 'Add money')),
      h('h3', { class: 'section' }, 'Sold by product'),
      sold.length ? h('div', { class: 'list' }, sold.map((d) => h('div', { class: 'li' }, h('span', { class: 'dot', style: { '--c': d.color } }),
        h('span', { class: 'grow' }, h('span', { class: 't' }, d.name + (d.archived ? ' (hidden)' : '')), h('span', { class: 's' }, st.sold[d.id] + ' sold')),
        h('span', { class: 'amt' }, money(st.soldAmt[d.id] || 0))))) : h('p', { class: 'empty' }, 'No sales yet.'),
      h('h3', { class: 'section' }, 'Recent'),
      hist.length ? h('div', { class: 'list' }, hist.slice(0, 6).map((e) => historyRow(e))) : h('p', { class: 'empty' }, 'Nothing recorded yet.'),
      hist.length ? h('button', { class: 'btn ghost wide', onclick: () => { view = 'history'; render(true); } }, 'Search full history →') : null,
    ];
  }

  /* ---------- History (searchable, by date) ---------- */
  const sortedLog = () => S.log.filter((e) => e.type !== 'restock' && e.type !== 'adjust').sort((a, b) => b.t - a.t);
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  const timeOf = (t) => new Date(t).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  function dayLabel(t) {
    if (t >= startOfToday()) return 'Today';
    if (t >= startOfToday() - 86400000) return 'Yesterday';
    return new Date(t).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  const TYPE_FILTERS = [['all', 'All'], ['sale', 'Sales'], ['pay', 'Tabs'], ['cash', 'Cash in/out'], ['change', 'Change']];
  const RANGES = [['all', 'All time'], ['today', 'Today'], ['week', 'Last 7 days'], ['month', 'This month'], ['custom', 'Pick dates']];
  const HQ = { text: '', type: 'all', range: 'all', from: '', to: '' };
  function searchText(e) {
    const x = describe(e); const d = new Date(e.t);
    return [x.title, x.sub, e.note, e.name, e.tabName, x.amt, e.amount != null ? money(e.amount) : '',
      d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      d.toLocaleDateString('en-AU'), dayLabel(e.t)].filter(Boolean).join(' ').toLowerCase();
  }
  function filteredLog() {
    let lo = -Infinity, hi = Infinity;
    const now = new Date();
    if (HQ.range === 'today') lo = startOfToday();
    else if (HQ.range === 'week') lo = startOfToday() - 6 * 86400000;
    else if (HQ.range === 'month') lo = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    else if (HQ.range === 'custom') {
      if (HQ.from) lo = new Date(HQ.from + 'T00:00:00').getTime();
      if (HQ.to) hi = new Date(HQ.to + 'T00:00:00').getTime() + 86400000 - 1;
    }
    const words = HQ.text.toLowerCase().split(/\s+/).filter(Boolean);
    return sortedLog().filter((e) => {
      if (e.t < lo || e.t > hi) return false;
      if (HQ.type === 'sale' && e.type !== 'sale') return false;
      if (HQ.type === 'pay' && e.type !== 'pay' && e.type !== 'charge' && !(e.type === 'sale' && e.tabId)) return false;
      if (HQ.type === 'cash' && e.type !== 'cashout' && e.type !== 'cashin') return false;
      if (HQ.type === 'change' && e.type !== 'iou' && e.type !== 'settle') return false;
      if (words.length) { const s = searchText(e); if (!words.every((w) => s.includes(w))) return false; }
      return true;
    });
  }
  function historyView() {
    const results = h('div');
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Search: name, product, note, date…', value: HQ.text, autocomplete: 'off', enterKeyHint: 'search' });
    search.addEventListener('input', () => { HQ.text = search.value; histLimit = 40; fillResults(results); });
    const chipRow = (opts, key) => h('div', { class: 'chips' }, opts.map(([v, l]) =>
      h('button', { class: 'chip' + (HQ[key] === v ? ' on' : ''), onclick: () => { HQ[key] = v; histLimit = 40; render(); } }, l)));
    const dateIn = (key) => {
      const i = h('input', { class: 'input', type: 'date', value: HQ[key] });
      i.addEventListener('change', () => { HQ[key] = i.value; fillResults(results); });
      return i;
    };
    fillResults(results);
    return [
      search,
      h('div', { class: 'label' }, 'When'), chipRow(RANGES, 'range'),
      HQ.range === 'custom' ? h('div', { class: 'row2 dates' }, field('From', dateIn('from')), field('To', dateIn('to'))) : null,
      h('div', { class: 'label' }, 'Type'), chipRow(TYPE_FILTERS, 'type'),
      results,
    ];
  }
  function fillResults(box) {
    const list = filteredLog();
    let sales = 0, sold = 0, moneyIn = 0, moneyOut = 0;
    for (const e of list) {
      if (e.type === 'sale') { sales += e.amount; sold += e.qty; if (!e.tabId) moneyIn += e.amount; }
      else if (e.type === 'pay' || e.type === 'cashin') moneyIn += e.amount;
      else if (e.type === 'cashout') moneyOut += e.amount;
    }
    const kids = [
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('span', { class: 'k' }, list.length + (list.length === 1 ? ' entry · ' : ' entries · ') + sold + (sold === 1 ? ' product sold' : ' products sold')), h('b', null, money(sales) + ' sales')),
        h('div', { class: 'stat' }, h('span', { class: 'k' }, 'Money in / out'), h('b', null, h('span', { class: 'in' }, '+' + money(moneyIn)), ' ', h('span', { class: 'out' }, '−' + money(moneyOut))))),
    ];
    if (!list.length) kids.push(h('p', { class: 'empty' }, S.log.length ? 'Nothing matches. Try another search or date range.' : 'Nothing recorded yet.'));
    let curKey = null, group = null;
    for (const e of list.slice(0, histLimit)) {
      const k = dayKey(e.t);
      if (k !== curKey) {
        curKey = k;
        const day = list.filter((x) => dayKey(x.t) === k);
        const dSold = day.reduce((n, x) => n + (x.type === 'sale' ? x.qty : 0), 0);
        const dSales = day.reduce((n, x) => n + (x.type === 'sale' ? x.amount : 0), 0);
        kids.push(h('div', { class: 'day-head' }, h('span', null, dayLabel(e.t)), h('span', null, dSold ? dSold + ' sold · ' + money(dSales) : '')));
        group = h('div', { class: 'list' }); kids.push(group);
      }
      group.append(historyRow(e, null, true));
    }
    if (list.length > histLimit) kids.push(h('button', { class: 'btn ghost wide', onclick: () => { histLimit += 60; fillResults(box); } }, 'Show more'));
    if (list.length) kids.push(h('button', { class: 'btn wide csv', onclick: () => exportCSV(list) }, 'Export ' + (list.length === 1 ? 'this entry' : 'these ' + list.length + ' entries') + ' (CSV)'));
    box.replaceChildren(...kids);
  }
  function toLocalInput(t) { const d = new Date(t); return dayKey(t) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function openEntry(e) {
    const x = describe(e);
    const dt = h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(e.t), max: toLocalInput(Date.now()) });
    const hasNote = ['cashout', 'cashin', 'pay', 'charge', 'iou'].includes(e.type);
    const hasAmt = ['cashout', 'cashin', 'pay', 'charge', 'iou'].includes(e.type);
    const note = h('input', { class: 'input', value: e.note || '', placeholder: 'Optional', autocomplete: 'off', maxLength: 80 });
    const amt = h('input', { class: 'input', inputMode: 'decimal', value: e.amount != null ? (e.amount / 100).toFixed(2) : '', autocomplete: 'off' });
    const err = h('p', { class: 'err' });
    // Sales: which drink, and who paid (paid now or a tab)
    const isSale = e.type === 'sale';
    let pickDrink = e.drinkId, pickTab = e.tabId || null;
    const drinkBox = h('div', { class: 'tab-drinks' }), payBox = h('div', { class: 'chips wrap' }), priceNote = h('p', { class: 'small' });
    const newAmount = () => pickDrink === e.drinkId ? e.amount : ((drinkById(pickDrink) || {}).price || e.amount) * (e.qty || 1);
    const drawSale = () => {
      const drinks = S.drinks.filter((d) => !d.archived || d.id === e.drinkId);
      drinkBox.replaceChildren(...drinks.map((d) => h('button', { class: 'tab-drink' + (d.id === pickDrink ? ' on' : ''), style: { '--c': d.color },
        onclick: () => { pickDrink = d.id; drawSale(); } }, h('span', { class: 'dot' }), d.name, h('b', null, money(d.price)))));
      const tabs = S.tabs.filter((t) => !t.archived || t.id === e.tabId).sort((a, b) => a.name.localeCompare(b.name));
      payBox.replaceChildren(h('button', { class: 'chip' + (!pickTab ? ' on' : ''), onclick: () => { pickTab = null; drawSale(); } }, 'Paid now'),
        ...tabs.map((t) => h('button', { class: 'chip' + (pickTab === t.id ? ' on' : ''), onclick: () => { pickTab = t.id; drawSale(); } }, t.name + '’s tab')));
      priceNote.textContent = pickDrink === e.drinkId ? 'Sold for ' + money(e.amount) + '.' : 'Will be ' + money(newAmount()) + ' (current price of ' + (drinkById(pickDrink) || {}).name + ').';
    };
    if (isSale) drawSale();
    openSheet(x.title, (close) => h('div', { class: 'stack' },
      h('div', { class: 'balance-big' }, h('span', { class: 'k' }, x.sub), x.amt ? h('b', { class: x.cls === 'pos' ? 'cred' : x.cls === 'neg' ? 'owe' : '' }, x.amt) : null,
        h('span', { class: 'small' }, new Date(e.t).toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }))),
      isSale ? [h('div', { class: 'field' }, h('span', null, 'Product'), drinkBox), priceNote, h('div', { class: 'field' }, h('span', null, 'Who paid'), payBox)] : null,
      hasAmt ? field('Amount ($)', amt) : null,
      field('Date and time', dt),
      hasNote ? field('Note', note) : null,
      err,
      h('button', { class: 'btn primary wide', onclick: () => {
        const t = new Date(dt.value).getTime();
        if (!Number.isFinite(t)) { err.textContent = 'Pick a date and time.'; return; }
        if (t > Date.now() + 60000) { err.textContent = 'That’s in the future.'; return; }
        let c = null;
        if (hasAmt) { c = parseMoney(amt.value); if (!c) { err.textContent = 'Enter an amount.'; return; } }
        e.t = t;
        if (hasNote) e.note = note.value.trim() || null;
        if (hasAmt) e.amount = c;
        if (isSale) {
          const d = drinkById(pickDrink); const tb = pickTab && tabById(pickTab);
          e.amount = newAmount(); e.drinkId = pickDrink; e.name = d ? d.name : e.name;
          e.tabId = tb ? tb.id : null; e.tabName = tb ? tb.name : null;
        }
        save(); close(); render(); toast('Entry updated');
      } }, 'Save changes'),
      h('button', { class: 'btn danger wide', onclick: async () => {
        close();
        if (await ask('Delete this entry?', x.title + ' — ' + when(e.t) + '. Totals will update.', 'Delete', true)) { removeEntry(e.id); toast('Entry deleted'); }
      } }, 'Delete entry'),
      h('p', { class: 'small' }, isSale ? 'Fix a sale without losing its date: pick the right product or who paid, and it stays on the day it happened.' : 'Change the date if you’re recording something that happened earlier, e.g. a payment from yesterday.')));
  }

  async function exportCSV(list) {
    const q = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const TYPE = { sale: 'Sale', pay: 'Tab payment', charge: 'Tab charge', iou: 'Change', settle: 'Settled with kitty', cashout: 'Cash out', cashin: 'Money added', restock: 'Restock', adjust: 'Stock count' };
    const rows = [['Date', 'Time', 'Type', 'Item', 'Tab', 'Qty', 'Amount', 'Note']];
    for (const e of list.slice().sort((a, b) => a.t - b.t)) {
      const d = drinkById(e.drinkId); const t = tabById(e.tabId);
      const amt = e.amount == null ? '' : ((e.type === 'cashout' ? -e.amount : e.amount) / 100).toFixed(2);
      rows.push([dayKey(e.t), timeOf(e.t), TYPE[e.type] || e.type, d ? d.name : (e.name || ''), e.tabId ? (t ? t.name : e.tabName) : '', e.qty == null ? '' : e.qty, amt, e.note || '']);
    }
    const text = rows.map((r) => r.map(q).join(',')).join('\n');
    const file = new File([text], 'stock-tracker-history-' + dayKey(Date.now()) + '.csv', { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'The Snack Tab history' }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function cashSheet(type) {
    const out = type === 'cashout';
    const amt = h('input', { class: 'input', inputMode: 'decimal', placeholder: '0.00', autocomplete: 'off' });
    const note = h('input', { class: 'input', placeholder: out ? 'e.g. Costco restock, BBQ snags' : 'e.g. donation, starting float', autocomplete: 'off', maxLength: 80 });
    const err = h('p', { class: 'err' });
    openSheet(out ? 'Cash out' : 'Add money', (close) => {
      const go = () => {
        const c = parseMoney(amt.value);
        if (!c) { err.textContent = 'Enter an amount.'; return; }
        const e = addEntry({ type, amount: c, note: note.value.trim() || null });
        close(); render();
        toast((out ? 'Cashed out ' : 'Added ') + money(c), () => removeEntry(e.id));
      };
      amt.addEventListener('keydown', onEnter(go)); note.addEventListener('keydown', onEnter(go));
      setTimeout(() => amt.focus(), 250);
      return h('div', { class: 'stack' },
        h('p', { class: 'small' }, out ? 'Money you took out of the kitty to spend (restocks, BBQs, events). The kitty total goes down.' : 'Extra money put into the kitty that isn’t a sale or tab payment.'),
        field('Amount ($)', amt), field('What for? (optional)', note), err,
        h('button', { class: 'btn primary wide', onclick: go }, out ? 'Cash out' : 'Add money'));
    });
  }

  /* ---------- Drinks ---------- */
  function manageDrinks() {
    const st = stats();
    const active = activeDrinks(); const hidden = S.drinks.filter((d) => d.archived);
    openSheet('Edit stock', (close) => h('div', { class: 'stack' },
      h('button', { class: 'btn primary wide', onclick: () => { close(); editDrink(null); } }, '+ Add a product'),
      active.length ? h('div', { class: 'list' }, active.map((d) => h('button', { class: 'li', onclick: () => { close(); editDrink(d); } },
        h('span', { class: 'dot', style: { '--c': d.color } }),
        h('span', { class: 'grow' }, h('span', { class: 't' }, d.name), h('span', { class: 's' }, [d.size, money(d.price), (st.sold[d.id] || 0) + ' sold'].filter(Boolean).join(' · '))),
        h('span', { class: 'mini' }, 'Edit')))) : h('p', { class: 'empty' }, 'No products on the sell page.'),
      hidden.length ? [h('div', { class: 'label' }, 'Hidden'), h('div', { class: 'list' }, hidden.map((d) => h('div', { class: 'li' }, h('span', { class: 'dot', style: { '--c': d.color } }),
        h('span', { class: 'grow' }, h('span', { class: 't' }, d.name), h('span', { class: 's' }, (st.sold[d.id] || 0) + ' sold')),
        h('button', { class: 'mini', onclick: () => { d.archived = false; save(); close(); render(); toast(d.name + ' is back on the sell page'); } }, 'Show'))))] : null,
      h('p', { class: 'small' }, 'Tap a product to change its name, size, price or colour, reorder it, or hide it.')));
  }
  function editDrink(d) {
    const isNew = !d;
    let color = d ? d.color : COLORS[S.drinks.length % COLORS.length];
    const name = h('input', { class: 'input', value: d ? d.name : '', placeholder: 'e.g. Pepsi Max', autocomplete: 'off', autocapitalize: 'words', maxLength: 40 });
    const size = h('input', { class: 'input', value: d ? d.size : '', placeholder: 'e.g. 375mL', autocomplete: 'off', maxLength: 16 });
    const price = h('input', { class: 'input', inputMode: 'decimal', value: d ? (d.price / 100).toFixed(2) : '', placeholder: '2.00', autocomplete: 'off' });
    const err = h('p', { class: 'err' });
    const sw = h('div', { class: 'swatches' });
    const drawSw = () => sw.replaceChildren(...COLORS.map((c) => h('button', { class: 'sw' + (c === color ? ' on' : ''), style: { '--c': c }, 'aria-label': 'Colour', onclick: () => { color = c; drawSw(); } })));
    drawSw();
    openSheet(isNew ? 'New product' : 'Edit product', (close) => {
      const go = () => {
        const n = name.value.trim(); const p = parseMoney(price.value);
        if (!n) { err.textContent = 'Give it a name.'; return; }
        if (!p) { err.textContent = 'Enter a price, e.g. 2 or 4.50'; return; }
        if (isNew) {
          const nd = { id: uid(), name: n, size: size.value.trim(), price: p, color, archived: false };
          S.drinks.push(nd);
          toast(n + ' added to the sell page');
        } else { Object.assign(d, { name: n, size: size.value.trim(), price: p, color }); toast('Saved'); }
        save(); close(); render();
      };
      const move = (dir) => {
        const i = S.drinks.indexOf(d); const j = i + dir;
        if (j < 0 || j >= S.drinks.length) return;
        [S.drinks[i], S.drinks[j]] = [S.drinks[j], S.drinks[i]]; save(); render(); toast(dir < 0 ? 'Moved up' : 'Moved down');
      };
      return h('div', { class: 'stack' },
        field('Name', name), h('div', { class: 'row2' }, field('Size', size), field('Price ($)', price)),
        h('div', { class: 'field' }, h('span', null, 'Colour'), sw), err,
        h('button', { class: 'btn primary wide', onclick: go }, isNew ? 'Add product' : 'Save'),
        isNew ? null : [
          h('div', { class: 'row2' }, h('button', { class: 'btn', onclick: () => move(-1) }, '↑ Move up'), h('button', { class: 'btn', onclick: () => move(1) }, '↓ Move down')),
          h('button', { class: 'btn danger wide', onclick: () => { d.archived = true; save(); close(); render(); toast(d.name + ' hidden — bring it back in Settings → Edit stock'); } }, 'Hide from sell page')],
        h('p', { class: 'small' }, 'Changing the price only affects new sales. Past sales keep the price they were sold at.'));
    });
  }
  const VIEWS = { sell: sellView, tabs: tabsView, money: moneyView, history: historyView, change: changeView };

  /* ---------- Settings ---------- */
  function openSettings() {
    const sel = h('select', { class: 'input', onchange: () => { S.settings.autoLock = Number(sel.value); save(); keepSession(); toast('Auto-lock updated'); } },
      [[0, 'As soon as I leave the app'], [1, 'After 1 minute away'], [5, 'After 5 minutes away'], [15, 'After 15 minutes away'], [60, 'After 1 hour away'], [1440, 'After 24 hours away']].map(([v, l]) =>
        h('option', { value: String(v), selected: S.settings.autoLock === v }, l)));
    const last = S.settings.lastBackup ? when(S.settings.lastBackup) : 'never';
    if (shared()) {
      const me = S.sync.me; const waiting = pendingCount();
      const status = h('p', { class: 'small' });
      const drawStatus = () => { status.textContent = (S && S.sync ? (S.sync.lastSync ? 'Last synced ' + when(S.sync.lastSync).toLowerCase() + '.' : 'Not synced yet.') : '') + (waiting ? ' ' + waiting + ' change(s) waiting to send.' : ''); };
      drawStatus();
      openSheet('Settings', (close) => h('div', { class: 'stack' },
        h('div', { class: 'who' }, h('b', null, me.tracker.name), h('span', { class: 'small' }, 'Shared tracker · signed in as ' + me.name + (me.role === 'owner' ? ' (owner)' : ''))),
        me.role === 'owner' ? h('button', { class: 'btn primary wide', onclick: () => { close(); peopleSheet(); } }, 'People who can use it') : null,
        field('Lock the app', sel),
        h('button', { class: 'btn wide', onclick: () => { close(); manageDrinks(); } }, 'Edit stock'),
        h('button', { class: 'btn wide', onclick: () => { close(); sharedPasscode(); } }, 'Change passcode'),
        h('div', { class: 'sep' }),
        h('button', { class: 'btn wide', onclick: async () => { await syncNow(); drawStatus(); toast(syncState === 'ok' ? 'Up to date' : 'Couldn’t reach the server'); } }, 'Sync now'),
        status,
        h('button', { class: 'btn wide', onclick: exportBackup }, 'Save a copy (backup file)'),
        h('div', { class: 'sep' }),
        h('button', { class: 'btn wide', onclick: () => { close(); lockNow(); } }, 'Lock now'),
        h('button', { class: 'btn danger wide', onclick: () => { close(); signOutSheet(); } }, 'Sign out of this phone'),
        S.settings.accessUntil ? h('p', { class: 'small' }, 'Access until ' + niceDate(S.settings.accessUntil) + '.') : null,
        h('p', { class: 'small' }, 'The Snack Tab v' + VERSION + '. Records are kept in the shared tracker (stored in Sydney) and on this phone, encrypted with your number + passcode.')));
      return;
    }
    openSheet('Settings', (close) => h('div', { class: 'stack' },
      field('Lock the app', sel),
      h('button', { class: 'btn wide', onclick: () => { close(); manageDrinks(); } }, 'Edit stock'),
      h('button', { class: 'btn wide', onclick: () => { close(); changeCreds(); } }, 'Change number or passcode'),
      h('div', { class: 'sep' }),
      h('button', { class: 'btn primary wide', onclick: () => { close(); shareSheet(); } }, 'Share with other people'),
      h('p', { class: 'small' }, 'Puts these records in a shared tracker so the people you invite can sell and see the same totals on their phones.'),
      h('button', { class: 'btn wide', onclick: () => { close(); joinSheet(true); } }, 'Join someone’s shared tracker'),
      h('div', { class: 'sep' }),
      h('button', { class: 'btn primary wide', onclick: exportBackup }, 'Back up now'),
      h('p', { class: 'small' }, 'Last backup: ' + last + '. Save it to Files or iCloud Drive. If you delete the app from your Home Screen, a backup is the only way to get your data back. The backup is encrypted with your number + passcode.'),
      h('button', { class: 'btn wide', onclick: () => { close(); pickBackup(false); } }, 'Restore from a backup'),
      h('div', { class: 'sep' }),
      h('button', { class: 'btn wide', onclick: () => { close(); lockNow(); } }, 'Lock now'),
      h('button', { class: 'btn danger wide', onclick: () => { close(); eraseSheet(); } }, 'Erase everything'),
      S.settings.accessUntil ? h('p', { class: 'small' }, 'Access until ' + niceDate(S.settings.accessUntil) + '.') : null,
      h('p', { class: 'small' }, 'The Snack Tab v' + VERSION + '. Your data is stored only on this phone, encrypted. Nothing is sent anywhere.')));
  }

  /* ---------- shared tracker: share, join, sign in, people ---------- */
  function busyBtn(label, run) {
    const btn = h('button', { class: 'btn primary wide' }, label);
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true; btn.textContent = 'Working…';
      try { await run(); } finally { btn.disabled = false; btn.textContent = label; }
    });
    return btn;
  }
  const telInput = (ph) => h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputMode: 'tel', placeholder: ph || 'Mobile number' });
  const passInput = (ph) => h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: ph || 'Passcode' });
  // Local tracker → shared tracker (owner). Uses the same number + passcode as now.
  function shareSheet() {
    const code = h('input', { class: 'input', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'OWNER-…' });
    const tname = h('input', { class: 'input', value: 'The Snack Tab', autocomplete: 'off', maxLength: 40 });
    const name = h('input', { class: 'input', placeholder: 'e.g. Bella', autocomplete: 'off', autocapitalize: 'words', maxLength: 40 });
    const num = telInput(), pass = passInput();
    const err = h('p', { class: 'err' });
    openSheet('Share with other people', (close) => h('div', { class: 'stack' },
      h('p', { class: 'small' }, 'Everything in the app now is uploaded to a new shared tracker, and you become its owner. Then add people in Settings → People. They’ll see and change the same records.'),
      field('Owner code', code), field('Tracker name', tname), field('Your name', name),
      h('p', { class: 'small' }, 'Confirm your current mobile number and passcode. You’ll keep using them to sign in.'),
      field('Mobile number', num), field('Passcode', pass), err,
      busyBtn('Share my tracker', async () => {
        err.textContent = '';
        const n = normNumber(num.value);
        if (!name.value.trim()) { err.textContent = 'Enter your name.'; return; }
        try { await unseal(await deriveKey(n, pass.value, session.salt, session.iter), readVault()); } catch { err.textContent = 'That mobile number + passcode didn’t match.'; return; }
        let res; try { res = await api('create', { ownerCode: code.value, trackerName: tname.value, name: name.value, phone: n, passcode: pass.value }); } catch (e) { err.textContent = e.message; return; }
        S.sync = { token: res.token, me: res.me, seq: 0, base: {} };
        localStorage.setItem(SHARED_KEY, '1');
        save(true); await saveChain;
        close(); toast('Uploading your records…');
        await syncNow();
        render(true);
        toast(syncState === 'ok' ? 'Shared! Add people in Settings → People.' : 'Shared. Some records are still uploading.');
      })));
  }
  // Join with an invite code (new phone, or replacing this phone's own records).
  function joinSheet(replacing) {
    const num = telInput(), code = h('input', { class: 'input', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCD-EFGH' });
    const pass = passInput('At least 6 digits'), pass2 = passInput('Type it again');
    const err = h('p', { class: 'err' });
    openSheet('Join a shared tracker', (close) => h('div', { class: 'stack' },
      h('p', { class: 'small' }, 'Use the mobile number the owner added you with and the invite code they gave you. Then create your passcode.' + (replacing ? ' This replaces the records on this phone, so back them up first if you need them.' : '')),
      field('Mobile number', num), field('Invite code', code), field('Create a passcode', pass), field('Confirm passcode', pass2), err,
      busyBtn('Join', async () => {
        err.textContent = '';
        const n = normNumber(num.value);
        if (n.length < 8) { err.textContent = 'Enter your mobile number.'; return; }
        if (pass.value.length < 6) { err.textContent = 'Passcode needs at least 6 digits.'; return; }
        if (pass.value !== pass2.value) { err.textContent = 'Passcodes don’t match.'; return; }
        if (replacing && !(await ask('Replace this phone’s records?', 'The records on this phone are swapped for the shared tracker’s.', 'Replace', true))) return;
        let res; try { res = await api('join', { phone: n, invite: code.value, passcode: pass.value }); } catch (e) { err.textContent = e.message; return; }
        closeAllSheets(); wipeLocal();
        await startShared(n, pass.value, res);
        toast('Welcome, ' + res.me.name + '!');
      })));
  }
  function signInSheet() {
    const num = telInput(), pass = passInput();
    const err = h('p', { class: 'err' });
    openSheet('Sign in to a shared tracker', (close) => {
      const btn = busyBtn('Sign in', async () => {
        err.textContent = '';
        const n = normNumber(num.value);
        if (n.length < 8 || !pass.value) { err.textContent = 'Enter your mobile number and passcode.'; return; }
        let res; try { res = await api('login', { phone: n, passcode: pass.value }); } catch (e) { err.textContent = e.message; return; }
        close(); wipeLocal();
        await startShared(n, pass.value, res);
        toast('Signed in');
      });
      pass.addEventListener('keydown', onEnter(() => btn.click()));
      return h('div', { class: 'stack' }, h('p', { class: 'small' }, 'For people already in a shared tracker, e.g. on a new phone.'), field('Mobile number', num), field('Passcode', pass), err, btn,
        h('p', { class: 'small' }, 'Forgot your passcode? Ask the owner for a new invite code and use Join instead.'));
    });
  }
  function sharedPasscode() {
    const cur = passInput('Current passcode'), np = passInput('At least 6 digits'), np2 = passInput('Type it again');
    const err = h('p', { class: 'err' });
    openSheet('Change passcode', (close) => h('div', { class: 'stack' },
      field('Current passcode', cur), field('New passcode', np), field('Confirm new passcode', np2), err,
      busyBtn('Save', async () => {
        err.textContent = '';
        if (np.value.length < 6) { err.textContent = 'New passcode needs at least 6 digits.'; return; }
        if (np.value !== np2.value) { err.textContent = 'New passcodes don’t match.'; return; }
        try { await api('passcode', { old: cur.value, new: np.value }, S.sync.token); } catch (e) { err.textContent = e.message; return; }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        session = { key: await deriveKey(normNumber(S.sync.me.phone), np.value, salt, ITER), salt, iter: ITER };
        save(true); await saveChain; keepSession(); close(); toast('Passcode updated. Your other phones are signed out.');
      })));
  }
  function signOutSheet() {
    const waiting = pendingCount();
    openSheet('Sign out of this phone?', (close) => h('div', { class: 'stack' },
      h('p', { class: 'small' }, 'The shared records stay on the server for everyone else. This phone’s copy is removed; sign in again any time.'),
      waiting ? h('p', { class: 'err' }, waiting + (waiting === 1 ? ' change hasn’t' : ' changes haven’t') + ' reached the server yet and will be lost. Sync first if you can.') : null,
      busyBtn('Sign out', async () => {
        const token = S && S.sync && S.sync.token;
        try { if (token) await api('logout', {}, token); } catch { /* offline: the server session just expires unused */ }
        close(); wipeLocal(); render(true); toast('Signed out');
      }),
      h('button', { class: 'btn wide ghost', onclick: close }, 'Cancel')));
  }
  const fmtPhone = (p) => String(p).replace(/^(\d{4})(\d{3})(\d+)$/, '$1 $2 $3');
  function inviteText(name, phone, code) {
    return 'Hi ' + name + ', you can now use The Snack Tab.\n\n1. Open ' + APP_URL + ' in Safari on your iPhone.\n2. Tap Share → Add to Home Screen, then open it from your Home Screen.\n3. Tap “Join with an invite code”.\n   Mobile: ' + fmtPhone(phone) + '\n   Invite code: ' + code + '\n\nThe code works once and lasts 30 days.';
  }
  function showInvite(name, phone, code) {
    const text = inviteText(name, phone, code);
    const msg = h('textarea', { class: 'input invite-text', readOnly: true, rows: 9 }, text);
    const copy = async () => {
      try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a text to ' + name + '.'); return; } catch { /* fall back to selecting it */ }
      msg.focus(); msg.select(); msg.setSelectionRange(0, text.length);
      toast('Tap Copy on the highlighted message, or take a screenshot.');
    };
    openSheet('Invite code for ' + name, (close) => h('div', { class: 'stack' },
      h('div', { class: 'invite-code' }, code),
      h('p', { class: 'small' }, name + ' joins with their mobile number (' + fmtPhone(phone) + ') and this code, then makes their own passcode. It works once and lasts 30 days. If the buttons don’t work, take a screenshot of this screen and send that.'),
      navigator.share ? h('button', { class: 'btn primary wide', onclick: async () => {
        try { await navigator.share({ text }); } catch (e) { if (!e || e.name !== 'AbortError') copy(); }
      } }, 'Send to ' + name + '…') : null,
      h('button', { class: 'btn wide' + (navigator.share ? '' : ' primary'), onclick: copy }, 'Copy message'),
      msg,
      h('button', { class: 'btn wide ghost', onclick: close }, 'Done')));
  }
  async function peopleSheet() {
    const box = h('div', { class: 'stack' }, h('p', { class: 'small' }, 'Loading…'));
    const close = openSheet('People who can use it', box);
    let list; try { list = (await api('members', {}, S.sync.token)).members; } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
    const status = (m) => m.role === 'owner' ? 'Owner' : [!m.joined ? 'Invited, hasn’t joined' : 'Joined', m.until ? 'until ' + niceDate(m.until) : 'no end date'].join(' · ');
    box.replaceChildren(
      h('button', { class: 'btn primary wide', onclick: () => { close(); addPersonSheet(); } }, '+ Add a person'),
      h('div', { class: 'list' }, list.map((m) => h('button', { class: 'li', onclick: () => { if (m.role !== 'owner') { close(); personSheet(m); } } },
        h('span', { class: 'grow' }, h('span', { class: 't' }, m.name), h('span', { class: 's' }, fmtPhone(m.phone) + ' · ' + status(m))),
        m.role === 'owner' ? null : h('span', { class: 'mini' }, 'Edit')))),
      h('p', { class: 'small' }, 'People you add can sell, record payments and see every record. Only you can add or remove people. Access stops at the end of their end date (Sydney time), even if their phone’s date is changed.'));
  }
  function personForm(m, onSave) {
    const name = h('input', { class: 'input', value: m ? m.name : '', placeholder: 'e.g. Casey', autocomplete: 'off', autocapitalize: 'words', maxLength: 40 });
    const num = telInput('e.g. 0412 345 678'); if (m) { num.value = fmtPhone(m.phone); num.disabled = true; }
    const until = h('input', { class: 'input', type: 'date', value: m && m.until ? String(m.until).slice(0, 10) : '' });
    const err = h('p', { class: 'err' });
    return { nodes: [field('Name', name), field('Mobile number', num), field('Access until (leave empty for no end)', until), err],
      run: async () => {
        err.textContent = '';
        if (!name.value.trim()) { err.textContent = 'Enter their name.'; return; }
        if (!m && normNumber(num.value).length < 8) { err.textContent = 'Enter their mobile number.'; return; }
        try { await onSave({ name: name.value, phone: normNumber(num.value), until: until.value || null }); } catch (e) { err.textContent = e.message; }
      } };
  }
  function addPersonSheet() {
    const f = personForm(null, async (v) => {
      const r = await api('addMember', v, S.sync.token);
      closeAllSheets(); showInvite(v.name.trim(), v.phone, r.invite);
    });
    openSheet('Add a person', h('div', { class: 'stack' }, ...f.nodes, busyBtn('Add and get invite code', f.run)));
  }
  function personSheet(m) {
    const f = personForm(m, async (v) => { await api('updateMember', { id: m.id, name: v.name, until: v.until }, S.sync.token); closeAllSheets(); toast('Saved'); peopleSheet(); });
    openSheet(m.name, (close) => h('div', { class: 'stack' }, ...f.nodes, busyBtn('Save', f.run),
      h('button', { class: 'btn wide', onclick: async () => {
        try { const r = await api('invite', { id: m.id }, S.sync.token); close(); showInvite(m.name, m.phone, r.invite); } catch (e) { toast(e.message); }
      } }, m.joined ? 'New invite code (new phone or forgot passcode)' : 'New invite code'),
      h('button', { class: 'btn danger wide', onclick: async () => {
        close();
        if (!(await ask('Remove ' + m.name + '?', 'They’re signed out straight away and can’t see the tracker any more. Their past sales stay in History.', 'Remove', true))) return;
        try { await api('removeMember', { id: m.id }, S.sync.token); toast(m.name + ' removed'); peopleSheet(); } catch (e) { toast(e.message); }
      } }, 'Remove ' + m.name)));
  }
  const FORTNIGHT = 14 * 86400000;
  const backupDue = () => !shared() && S.log.length > 0 && Date.now() - Math.max(S.settings.lastBackup || 0, S.created || 0) > FORTNIGHT;
  function backupReminder() {
    // Shown at most once every 2 weeks, whatever she taps.
    if (!S || !backupDue() || Date.now() - (S.settings.lastReminder || 0) < FORTNIGHT) return;
    S.settings.lastReminder = Date.now(); save();
    const last = S.settings.lastBackup;
    const days = Math.floor((Date.now() - (last || S.created || 0)) / 86400000);
    openSheet('Time to back up', (close) => h('div', { class: 'stack' },
      h('p', { class: 'small' }, (last ? 'Your last backup was ' + days + ' days ago.' : 'You haven’t made a backup yet.') + ' Your records only live on this phone, so save a copy to Files or iCloud Drive in case the app is ever deleted.'),
      h('button', { class: 'btn primary wide', onclick: async () => { close(); await exportBackup(); } }, 'Back up now'),
      h('button', { class: 'btn ghost wide', onclick: close }, 'Not now')));
  }
  async function exportBackup() {
    await saveChain;
    // A shared tracker's copy leaves out the sign-in, so the file restores as a phone-only tracker.
    const text = shared() ? JSON.stringify(await seal(session, JSON.stringify({ ...S, sync: undefined }))) : localStorage.getItem(VAULT_KEY);
    if (!text) return;
    const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
    const name = 'snack-tab-backup-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
    const file = new File([text], name, { type: 'application/json' });
    const mark = () => { if (S) { S.settings.lastBackup = Date.now(); save(); render(); } };
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'The Snack Tab backup' }); mark(); toast('Backup saved'); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    mark(); toast('Backup downloaded');
  }
  function pickBackup(atSetup) {
    const inp = h('input', { type: 'file', accept: '.json,application/json' });
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      let vault; try { vault = JSON.parse(await f.text()); } catch { vault = null; }
      if (!isVault(vault)) { toast('That file isn’t a Snack Tab backup.'); return; }
      credsSheet('Unlock backup', 'Enter the mobile number and passcode that were in use when this backup was made.', 'Unlock backup', async (num, pass) => {
        const key = await deriveKey(num, pass, unb64(vault.salt), vault.iter);
        let data; try { data = await unseal(key, vault); } catch { return 'That number + passcode doesn’t open this backup.'; }
        if (atSetup) {
          localStorage.setItem(VAULT_KEY, JSON.stringify(vault)); localStorage.removeItem(SHARED_KEY);
          session = { key, salt: unb64(vault.salt), iter: vault.iter }; S = migrate(data); view = 'sell'; render(true); keepSession();
          toast('Backup restored');
          return null;
        }
        if (!(await ask('Replace current data?', 'Everything in the app now will be replaced with this backup (' + data.log.length + ' entries). Your current number + passcode stay the same.', 'Replace', true))) return null;
        S = migrate(data); save(); render(true); toast('Backup restored');
        return null;
      });
    });
    inp.click();
  }
  function credsSheet(title, msg, okLabel, onSubmit) {
    const num = h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputMode: 'tel', placeholder: 'Mobile number' });
    const pass = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'Passcode' });
    const err = h('p', { class: 'err' });
    openSheet(title, (close) => {
      const btn = h('button', { class: 'btn primary wide' }, okLabel);
      const go = async () => {
        err.textContent = ''; btn.disabled = true; btn.textContent = 'Checking…';
        const res = await onSubmit(normNumber(num.value), pass.value);
        btn.disabled = false; btn.textContent = okLabel;
        if (res) err.textContent = res; else close();
      };
      btn.addEventListener('click', go); pass.addEventListener('keydown', onEnter(go));
      return h('div', { class: 'stack' }, h('p', { class: 'small' }, msg), field('Mobile number', num), field('Passcode', pass), err, btn);
    });
  }
  function changeCreds() {
    const cnum = h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputMode: 'tel', placeholder: 'Current mobile number' });
    const cpass = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'Current passcode' });
    const nnum = h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputMode: 'tel', placeholder: 'New (or same) mobile number' });
    const npass = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'At least 6 digits' });
    const npass2 = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'Type it again' });
    const err = h('p', { class: 'err' });
    openSheet('Change number or passcode', (close) => {
      const btn = h('button', { class: 'btn primary wide' }, 'Save');
      btn.addEventListener('click', async () => {
        err.textContent = '';
        const n2 = normNumber(nnum.value);
        if (n2.length < 8) { err.textContent = 'Enter the new mobile number.'; return; }
        if (npass.value.length < 6) { err.textContent = 'New passcode needs at least 6 digits.'; return; }
        if (npass.value !== npass2.value) { err.textContent = 'New passcodes don’t match.'; return; }
        btn.disabled = true; btn.textContent = 'Checking…';
        await saveChain;
        const vault = readVault();
        try { await unseal(await deriveKey(normNumber(cnum.value), cpass.value, unb64(vault.salt), vault.iter), vault); }
        catch { btn.disabled = false; btn.textContent = 'Save'; err.textContent = 'Current number or passcode is wrong.'; return; }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        session = { key: await deriveKey(n2, npass.value, salt, ITER), salt, iter: ITER };
        save(); await saveChain; keepSession(); close(); toast('Number + passcode updated. Make a fresh backup.');
      });
      return h('div', { class: 'stack' }, field('Current mobile number', cnum), field('Current passcode', cpass), h('div', { class: 'sep' }),
        field('New mobile number', nnum), field('New passcode', npass), field('Confirm new passcode', npass2), err, btn);
    });
  }
  function eraseSheet() {
    const inp = h('input', { class: 'input', placeholder: 'Type ERASE', autocomplete: 'off', autocapitalize: 'characters' });
    const err = h('p', { class: 'err' });
    openSheet('Erase everything?', (close) => h('div', { class: 'stack' },
      h('p', { class: 'small' }, 'This deletes all products, tabs, sales and money records from this phone. It can’t be undone unless you have a backup file.'),
      inp, err,
      h('button', { class: 'btn danger wide', onclick: () => {
        if (inp.value.trim().toUpperCase() !== 'ERASE') { err.textContent = 'Type ERASE to confirm.'; return; }
        localStorage.removeItem(VAULT_KEY); localStorage.removeItem(LOCK_KEY);
        session = null; S = null; forgetSession(); close(); render(true); toast('Erased');
      } }, 'Erase everything')));
  }

  /* ---------- Lock, unlock, setup ---------- */
  let lockTimer = 0;
  function getLockout() { try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || { fails: 0, until: 0 }; } catch { return { fails: 0, until: 0 }; } }
  /* Remembered unlock: the (non-extractable) key is kept on the phone so the app stays unlocked
     for the chosen auto-lock time even if iOS closes it in the background. */
  function idb(mode, fn) {
    return new Promise((resolve) => {
      let req; try { req = indexedDB.open('stocktracker', 1); } catch { resolve(null); return; }
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction('kv', mode); const r = fn(tx.objectStore('kv'));
          tx.oncomplete = () => { req.result.close(); resolve(r ? r.result : null); };
          tx.onerror = tx.onabort = () => { req.result.close(); resolve(null); };
        } catch { resolve(null); }
      };
    });
  }
  function keepSession() {
    if (!S || !session || !(S.settings.autoLock > 0)) return forgetSession();
    return idb('readwrite', (st) => st.put({ key: session.key, salt: session.salt, iter: session.iter, autoLock: S.settings.autoLock, lastSeen: Date.now() }, 'session'));
  }
  function forgetSession() { return idb('readwrite', (st) => st.delete('session')); }
  async function resumeSession() {
    const rec = await idb('readonly', (st) => st.get('session'));
    const vault = readVault();
    if (!rec || !vault) return;
    try {
      if (!(Date.now() - rec.lastSeen < rec.autoLock * 60000)) throw new Error('expired');
      const data = await unseal(rec.key, vault);
      session = { key: rec.key, salt: rec.salt, iter: rec.iter }; S = migrate(data);
      if (S.settings.autoLock !== rec.autoLock) throw new Error('changed');
    } catch { session = null; S = null; await forgetSession(); }
  }
  function lockNow() {
    if (shared()) syncNow();   // sends what's waiting; the request is built before S is cleared
    forgetSession();
    session = null; S = null; chargeTo = null; view = 'sell';
    closeAllSheets(); $('#toast-root').replaceChildren(); render(true);
  }
  function hero(sub) {
    return h('div', { class: 'lock-hero' }, h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'The Snack Tab'), h('p', null, sub));
  }
  function unlockScreen() {
    const num = h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputMode: 'tel', placeholder: 'Mobile number', 'aria-label': 'Mobile number' });
    const pass = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'Passcode', 'aria-label': 'Passcode' });
    const err = h('p', { class: 'err' });
    const btn = h('button', { class: 'btn primary wide' }, 'Unlock');
    const tick = () => {
      const lk = getLockout(); const wait = Math.ceil((lk.until - Date.now()) / 1000);
      if (wait > 0) { btn.disabled = true; err.textContent = 'Too many wrong tries. Try again in ' + (wait >= 60 ? Math.ceil(wait / 60) + ' min' : wait + 's') + '.'; }
      else if (btn.textContent === 'Unlock') { btn.disabled = false; if (err.textContent.startsWith('Too many')) err.textContent = ''; }
    };
    const go = async () => {
      if (btn.disabled) return;
      const n = normNumber(num.value);
      if (n.length < 8 || !pass.value) { err.textContent = 'Enter your mobile number and passcode.'; return; }
      btn.disabled = true; btn.textContent = 'Unlocking…'; err.textContent = '';
      const vault = readVault(); const salt = unb64(vault.salt);
      try {
        const key = await deriveKey(n, pass.value, salt, vault.iter);
        const data = await unseal(key, vault);
        localStorage.removeItem(LOCK_KEY);
        session = { key, salt, iter: vault.iter }; S = migrate(data); view = 'sell';
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        render(true); keepSession();
        backupReminder(); syncNow();
      } catch {
        const lk = getLockout(); lk.fails += 1;
        if (lk.fails >= 5) lk.until = Date.now() + Math.min(3600000, 30000 * 2 ** (lk.fails - 5));
        localStorage.setItem(LOCK_KEY, JSON.stringify(lk));
        btn.textContent = 'Unlock'; btn.disabled = false; pass.value = '';
        err.textContent = 'That mobile number + passcode didn’t match.'; tick();
      }
    };
    btn.addEventListener('click', go); pass.addEventListener('keydown', onEnter(go)); num.addEventListener('keydown', onEnter(() => pass.focus()));
    tick(); lockTimer = setInterval(tick, 1000);
    return h('div', { class: 'lock' }, hero('Locked'),
      h('div', { class: 'lock-body' },
        h('div', { class: 'lock-card' }, field('Mobile number', num), field('Passcode', pass), err, btn),
        h('div', { class: 'lock-links' },
          localStorage.getItem(SHARED_KEY)
            ? h('button', { class: 'btn ghost', onclick: () => ask('Forgot your passcode?', 'Ask the owner for a new invite code. Then remove this phone’s copy and join again with the code. The shared records are safe on the server.', 'Remove this phone’s copy', true).then((ok) => { if (ok) { wipeLocal(); render(true); joinSheet(false); } }) }, 'Forgot passcode?')
            : h('button', { class: 'btn ghost', onclick: () => ask('Forgot your passcode?', 'There’s no way to recover it — the data is encrypted with it. You can erase the app and restore from a backup file if you have one.', 'Erase and start again', true).then((ok) => { if (ok) eraseSheet(); }) }, 'Forgot passcode?'))));
  }
  function endedScreen() {
    return h('div', { class: 'lock' }, hero('Access ended'),
      h('div', { class: 'lock-body' },
        h('div', { class: 'lock-card' },
          h('p', null, 'Your access to The Snack Tab ended on ' + niceDate(S.settings.accessUntil) + '.'),
          shared() ? h('p', { class: 'small' }, 'Ask the owner if you need more time.') : h('p', { class: 'small' }, 'You can still save a backup of your records before you go.'),
          shared() ? h('button', { class: 'btn primary wide', onclick: () => { wipeLocal(); render(true); } }, 'Sign out of this phone')
            : h('button', { class: 'btn primary wide', onclick: exportBackup }, 'Back up my records'),
          h('button', { class: 'btn wide', onclick: lockNow }, 'Lock'))));
  }
  function setupScreen() {
    const num = h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputMode: 'tel', placeholder: 'e.g. 0412 345 678' });
    const pass = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'At least 6 digits' });
    const pass2 = h('input', { class: 'input', type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'Type it again' });
    const code = h('input', { class: 'input', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'SNACK-XXXXXX' });
    const err = h('p', { class: 'err' });
    const btn = h('button', { class: 'btn primary wide' }, 'Create my tracker');
    const go = async () => {
      const access = code.value.trim() ? await checkCode(code.value) : null;
      if (!access) { err.textContent = code.value.trim() ? 'That access code isn’t valid.' : 'Enter the access code you were given.'; return; }
      if (access.until && Date.now() > accessEnd(access.until)) { err.textContent = 'That access code ended on ' + niceDate(access.until) + '.'; return; }
      const n = normNumber(num.value);
      if (n.length < 8) { err.textContent = 'Enter your mobile number.'; return; }
      if (pass.value.length < 6) { err.textContent = 'Passcode needs at least 6 digits.'; return; }
      if (pass.value !== pass2.value) { err.textContent = 'Passcodes don’t match.'; return; }
      btn.disabled = true; btn.textContent = 'Setting up…';
      const salt = crypto.getRandomValues(new Uint8Array(16));
      session = { key: await deriveKey(n, pass.value, salt, ITER), salt, iter: ITER };
      S = freshState(); S.settings.accessUntil = access.until || null; save(); await saveChain;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      view = 'sell'; render(true); keepSession();
      toast(access.until ? 'All set! Access until ' + niceDate(access.until) + '.' : 'All set! Tap a product each time one sells.');
    };
    btn.addEventListener('click', go); pass2.addEventListener('keydown', onEnter(go));
    return h('div', { class: 'lock' }, hero('Track products sold, tabs and the kitty.'),
      h('div', { class: 'lock-body' },
        h('div', { class: 'lock-card' },
          h('p', { class: 'small' }, 'Set up your lock. You’ll need both your mobile number and passcode to open the app. Everything stays on this phone, encrypted.'),
          field('Access code', code), field('Mobile number', num), field('Create a passcode', pass), field('Confirm passcode', pass2), err, btn),
        h('div', { class: 'lock-card' },
          h('p', { class: 'small' }, 'Someone added you to their shared tracker?'),
          h('button', { class: 'btn primary wide', onclick: () => joinSheet(false) }, 'Join with an invite code'),
          h('button', { class: 'btn wide', onclick: signInSheet }, 'Sign in to a shared tracker')),
        h('div', { class: 'lock-links' }, h('button', { class: 'btn ghost', onclick: () => pickBackup(true) }, 'Restore from a backup file'))));
  }

  /* ---------- auto-lock + updates ---------- */
  let hiddenAt = 0, pendingReload = false, reg = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      if (S && S.settings.autoLock > 0) keepSession();
      if (S && S.settings.autoLock === 0) lockNow();
      if (pendingReload) { saveChain.then(() => location.reload()); }
    } else {
      if (S && hiddenAt && Date.now() - hiddenAt >= S.settings.autoLock * 60000) lockNow();
      else if (S) { keepSession(); syncNow(); }
      if (reg) reg.update().catch(() => {});
    }
  });
  // Pull other people's changes every 10 s while the app is open and unlocked.
  setInterval(() => { if (shared() && !document.hidden) { syncNow(); if (pendingRender) safeRender(); } }, 10000);
  window.addEventListener('online', () => syncNow());
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((r) => { reg = r; }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      const typing = [...document.querySelectorAll('input')].some((i) => i.value);
      if (S || typing || document.querySelector('.sheet-back')) pendingReload = true; else location.reload();
    });
  }

  resumeSession().catch(() => {}).then(() => { render(true); if (S) { keepSession(); backupReminder(); syncNow(); } });
})();
