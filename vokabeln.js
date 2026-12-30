'use strict';
/* Vokabeltrainer: eine Wortliste, viele Abfragearten. Der Lernstand ist derselbe wie bei den Karteikarten. */
const VOK_MODES = [
  ['wahl', 'Auswählen', 'Vier Antworten, eine stimmt'],
  ['schreiben', 'Schreiben', 'Englisches Wort selbst tippen'],
  ['hoeren', 'Hören', 'Wort hören und schreiben'],
  ['satz', 'Satz ergänzen', 'Passendes Wort im Beispielsatz'],
  ['bauen', 'Bausteine', 'Aus Buchstaben oder Wörtern bauen'],
  ['paare', 'Paare finden', 'Deutsch und Englisch verbinden'],
  ['test', 'Vokabeltest', '20 Wörter, Ergebnis am Ende']
];
const VERBS = 'Unregelmäßige Verben';
const canHear = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const vokAll = () => [
  ...items(modulesOf('englisch'), 'cards'),
  ...Store.list('voc:').map(([id, w]) => ({ id, m: 'eigene', group: 'Eigene Wörter', front: w.de, back: w.en }))
].map(x => ({ ...x, group: x.group || 'Technik: Grundwortschatz' }));
const vid = x => x.m + ':' + x.id;
const isVerb = x => x.group === VERBS;
const vkey = t => t.toLowerCase().replace(/[’‘`´]/g, "'").replace(/\(.*?\)/g, ' ').replace(/\b(sth|sb|something|somebody|someone)\b('s)?/g, ' ').replace(/[-/.,;:!?]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(to|a|an|the) /, '');
const vwords = x => x.back.replace(/\(.*?\)/g, '').trim().split(/\s+/);
const isPhrase = x => !isVerb(x) && /[.?!]$/.test(x.back);
const vletters = x => x.back.replace(/^to /, '').replace(/\s*\b(sth|sb)\b/g, '').trim();
const canBuild = x => !isVerb(x) && (isPhrase(x) || (n => n >= 3 && n <= 16)(vletters(x).replace(/[^\p{L}\p{N}]/gu, '').length));
const vanswers = x => [x.back, ...(x.accept || [])].map(vkey);
const gaps = x => [...(x.ex || '').matchAll(/\{\{(.+?)\}\}/g)].map(m => m[1]).join(' … ').toLowerCase();

function editDist(a, b) { // Zahl der Tippfehler, vertauschte Nachbarn zählen als einer
  const d = [...Array(a.length + 1)].map((_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// 'ok', 'near' (kleiner Tippfehler) oder 'no'
function vcheck(x, text) {
  const t = vkey(text); if (!t) return 'no';
  const flat = s => s.replace(/ /g, ''), all = vanswers(x);
  if (all.some(a => flat(a) === flat(t))) return 'ok';
  return !isVerb(x) && all.some(a => a.length >= 4 && editDist(a, t) <= (a.length >= 10 ? 2 : 1)) ? 'near' : 'no';
}
function say(t, slow) {
  if (!canHear) return;
  const s = t.replace(/\(.*?\)/g, '').replace(/\bsth\b/g, 'something').replace(/\bsb\b/g, 'somebody').replace(/\//g, ' or ');
  const u = new SpeechSynthesisUtterance(s), v = speechSynthesis.getVoices();
  u.lang = 'en-GB'; u.rate = slow ? .6 : .9;
  u.voice = v.find(x => /^en[-_]GB/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
const ear = t => canHear ? `<button type="button" class="btn small ear" data-act="vsay" data-t="${esc(t)}" aria-label="${esc(t)} anhören"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/></svg></button>` : '';

/* ---------- Lernstand ---------- */
const VCAP = { paare: 2, wahl: 3, satz: 3, bauen: 4, hoeren: 5, schreiben: 6 };
function vrec(x, ok, type) {
  const p = prog('cards', x) || { box: 0 }, f = p.f || today();
  if (!ok) return Store.set(pkey('cards', x), { f, box: 0, due: today() });
  if (p.due && p.due > today()) return; // Zusatzrunden verschieben den Plan nicht
  const box = Math.max(p.box, Math.min(isPhrase(x) ? 6 : VCAP[type], p.box + 1));
  Store.set(pkey('cards', x), { f, box, due: addDays(today(), BOX_DAYS[box]) });
}
// neue Wörter pro Tag, damit 3 Wochen vor der Prüfung alle einmal dran waren
const vokPace = all => Math.max(5, Math.min(20, Math.ceil(newCards(all).length / Math.max(1, diff(today(), settings().final) - 21))));
function vokDaily() {
  const all = vokAll(), n = {}, order = new Map(all.map(x => [vid(x), n[x.group] = (n[x.group] || 0) + 1]));
  const started = all.filter(x => (prog('cards', x) || {}).f === today()).length;
  const fresh = newCards(all).sort((a, b) => order.get(vid(a)) - order.get(vid(b))).slice(0, Math.max(0, vokPace(all) - started)); // reihum aus allen Lektionen
  return { all, due: dueCards(all).sort((a, b) => prog('cards', a).due.localeCompare(prog('cards', b).due)).slice(0, 25), fresh };
}
const vokGroups = all => [...new Set(all.map(x => x.group))];
function vokSet() {
  const all = vokAll(), s = Local.get('vokset') || 'alle';
  if (s === 'schwer') { const l = all.filter(x => isWeak('cards', x)); return l.length ? { name: s, l } : { name: 'alle', l: all }; }
  const l = all.filter(x => x.group === s); return l.length ? { name: s, l } : { name: 'alle', l: all };
}

/* ---------- Übungen zusammenstellen ---------- */
function vokStart(mode) {
  const base = { mode, seen: new Set(), good: 0, n: 0, miss: new Map() };
  if (mode === 'mix') { const d = vokDaily(); return { ...base, q: [...shuffle(d.due), ...d.fresh] }; }
  const set = vokSet(), fits = { satz: x => x.ex, bauen: canBuild, paare: x => !isPhrase(x), test: x => !isPhrase(x), schreiben: x => !isPhrase(x), hoeren: x => !isVerb(x) }[mode] || (() => true);
  let l = set.l.filter(fits);
  if (mode === 'test' && set.name === 'alle') { const k = l.filter(x => prog('cards', x)); if (k.length >= 10) l = k; }
  const rank = x => { const p = prog('cards', x); return !p ? 2 : p.due <= today() ? 0 : 1; };
  l = mode === 'test' ? shuffle(l) : shuffle(l).sort((a, b) => rank(a) - rank(b));
  return { ...base, q: l.slice(0, mode === 'test' ? 20 : 15), answers: [] };
}
function vokType(x) {
  if (ui.mode !== 'mix') return ui.mode;
  const p = prog('cards', x), b = p ? p.box : 0;
  if (!p && !ui.seen.has(vid(x))) return 'neu';
  if (b === 0) return 'wahl';
  if (isPhrase(x)) return 'bauen';
  if (b === 1) return x.ex ? 'satz' : canBuild(x) ? 'bauen' : 'wahl';
  return b === 2 && canHear && !isVerb(x) ? 'hoeren' : 'schreiben';
}
function vokOthers(x, val, need) {
  const own = new Set(vanswers(x)), used = new Set([val(x).toLowerCase()]), kind = y => /^to /.test(y.back) === /^to /.test(x.back) && isPhrase(y) === isPhrase(x);
  const ok = shuffle(vokAll()).filter(y => !vanswers(y).some(a => own.has(a)) && y.front !== x.front && (!need || need(y)));
  const rate = y => (y.group === x.group ? 0 : 2) + (kind(y) ? 0 : 1) + (isVerb(x) !== isVerb(y) || isPhrase(x) !== isPhrase(y) ? 9 : 0);
  const out = [];
  for (const y of ok.sort((a, b) => rate(a) - rate(b))) { const k = val(y).toLowerCase(); if (!used.has(k)) { used.add(k); out.push(val(y)); if (out.length === 3) break; } }
  return out;
}
function vokEx() {
  const x = ui.q[0], e = { x, type: vokType(x), no: ++ui.n };
  if (e.type === 'wahl') { e.rev = !isVerb(x) && Math.random() < .5; const v = y => e.rev ? y.front : y.back; e.opts = shuffle([v(x), ...vokOthers(x, v)]); e.right = v(x); }
  if (e.type === 'satz') { e.right = gaps(x); e.opts = shuffle([e.right, ...vokOthers(x, gaps, y => y.ex)]); }
  if (e.type === 'bauen') {
    e.phrase = isPhrase(x); e.sol = e.phrase ? vwords(x) : [...vletters(x)];
    const parts = e.phrase ? e.sol : e.sol.filter(c => /[\p{L}\p{N}]/u.test(c)); let k = 0;
    do e.parts = shuffle(parts); while (++k < 9 && e.parts.join() === parts.join()); // nicht schon fertig sortiert zeigen
    e.want = parts; e.pick = [];
  }
  return e;
}

/* ---------- Ansicht ---------- */
function vVok(mode) {
  if (mode === 'liste') return vokList();
  if (mode !== 'mix' && !VOK_MODES.some(m => m[0] === mode)) return vokHome();
  if (ui.mode !== mode) ui = { ...vokStart(mode) };
  const h = head(mode === 'mix' ? 'Tägliche Runde' : VOK_MODES.find(m => m[0] === mode)[1], mode === 'mix' || vokSet().name === 'alle' ? '' : esc(vokSet().name === 'schwer' ? 'Schwere Wörter' : vokSet().name), '#/vok');
  if (mode === 'hoeren' && !canHear) return h + empty('Dieser Browser kann keine Wörter vorlesen. Nimm bitte Safari, Chrome oder Edge.');
  if (mode === 'paare') return h + vokPairs();
  if (!ui.q.length) return h + (ui.n ? vokEnd() : empty(mode === 'mix' ? `Für heute bist du fertig. Morgen geht es weiter. <a href="#/vok">Freiwillig weiterüben</a>` : `In diesem Wortschatz gibt es dafür keine passenden Wörter. <a href="#/vok">Anderen Wortschatz wählen</a>`));
  ui.ex = ui.ex || vokEx();
  return h + vokCard(ui.ex);
}
function vokHome() {
  const { all, due, fresh } = vokDaily(), known = all.filter(x => credit('cards', x) === 1).length, hard = all.filter(x => isWeak('cards', x)).length;
  const set = vokSet(), left = newCards(all).length, days = diff(today(), settings().final);
  return head('Vokabeltrainer', `${known} von ${all.length} Wörtern sitzen`, '#/fach/englisch') + bar(Math.round(100 * known / Math.max(1, all.length)), 'Vokabeln') + `
  <section class="panel"><h2>Tägliche Runde</h2><p>${due.length + fresh.length ? `Heute: ${due.length} zum Wiederholen, ${fresh.length} neu. Die Abfragen werden schwerer, je besser du ein Wort kannst.` : 'Für heute bist du fertig.'}</p>
  ${due.length + fresh.length ? `<a class="btn main" href="#/vok/mix">Runde starten</a>` : ''}
  ${left && days > 0 ? `<p class="muted">Noch ${left} neue Wörter. ${vokPace(all)} am Tag reichen bis zur Prüfung (eingetragen: ${fmtDate(settings().final, { day: 'numeric', month: 'long', year: 'numeric' })}).</p>` : ''}</section>
  <h2 class="area">Gezielt üben</h2>
  <label class="col">Wortschatz<select data-in="vokset"><option value="alle">Alle Wörter (${all.length})</option>${hard ? `<option value="schwer" ${set.name === 'schwer' ? 'selected' : ''}>Schwere Wörter (${hard})</option>` : ''}${vokGroups(all).map(g => `<option value="${esc(g)}" ${set.name === g ? 'selected' : ''}>${esc(g)} (${all.filter(x => x.group === g).length})</option>`).join('')}</select></label>
  <div class="tiles">${VOK_MODES.map(([k, n, t]) => `<a href="#/vok/${k}"><b>${n}</b><small>${t}</small></a>`).join('')}<a href="#/s/f:englisch/cards"><b>Karteikarten</b><small>Umdrehen und selbst bewerten</small></a><a href="#/vok/liste"><b>Wortliste</b><small>Alle Wörter nachschlagen</small></a></div>
  <section class="panel"><h2>Eigenes Wort hinzufügen</h2><form data-form="voc" class="row"><input name="de" aria-label="Deutsch" placeholder="Deutsch" maxlength="80" required autocomplete="off"><input name="en" lang="en" aria-label="Englisch" placeholder="Englisch" maxlength="80" required autocomplete="off" autocapitalize="off"><button class="btn">Hinzufügen</button></form></section>`;
}
const vstat = x => { const p = prog('cards', x); return !p ? 'neu' : p.box >= 3 ? 'sitzt' : p.box ? 'in Arbeit' : 'schwer'; };
function vokList() {
  const all = vokAll();
  return head('Wortliste', `${all.length} Wörter`, '#/vok') + vokGroups(all).map(g => { const l = all.filter(x => x.group === g); return `<details class="panel"><summary>${esc(g)} (${l.length})</summary><ul class="words">${l.map(x => `<li>${ear(x.back)}<span><b lang="en">${esc(x.back)}</b><br>${esc(x.front)}</span><small class="st" data-s="${vstat(x)}">${vstat(x)}</small>${x.m === 'eigene' ? btn('vdel', '×', 'ghost small', { id: x.id }).replace('<button', '<button aria-label="Wort löschen"') : ''}</li>`).join('')}</ul></details>`; }).join('');
}
const exText = x => x.ex ? `<br><span lang="en">${fmt(x.ex.replace(/\{\{(.+?)\}\}/g, '**$1**'))}</span>` : '';
function vokCard(e) {
  const { x, type, res } = e, top = `<p class="muted">${ui.mode === 'test' ? `Wort ${ui.answers.length + 1} von ${ui.answers.length + ui.q.length}` : `Noch ${ui.q.length}`}</p>`;
  if (type === 'neu') return `<section class="panel center">${top}<p class="muted">Neues Wort</p><p class="vq">${fmt(x.front)}</p><p class="vq" lang="en"><b>${fmt(x.back)}</b></p><p>${ear(x.back)}</p>${x.ex ? `<p>${exText(x).slice(4)}</p>` : ''}${btn('vseen', 'Gemerkt, weiter', 'main')}</section>`;
  const known = { wahl: 1, satz: 1 }[type];
  const input = (ph) => `<form data-form="vtype" data-id="${e.no}" class="row"><input name="a" lang="en" aria-label="Englisch" placeholder="${ph}" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" ${res ? `disabled value="${esc(e.text || '')}"` : ''}>${res ? '' : '<button class="btn main">Prüfen</button>'}</form>${e.near && !res ? '<p class="fb mid" role="status">Fast richtig. Prüfe die Schreibweise und versuche es noch einmal.</p>' : ''}`;
  let q = '';
  if (type === 'wahl') q = `<p class="vq" ${e.rev ? 'lang="en"' : ''}>${fmt(e.rev ? x.back : x.front)} ${e.rev ? ear(x.back) : ''}</p>`;
  if (type === 'satz') q = `<p class="muted">Gesucht: ${fmt(x.front)}</p><p class="vq" lang="en">${fmt(x.ex.replace(/\{\{.+?\}\}/g, '_____'))}</p>`;
  if (known) q += `<div class="opts" ${e.rev ? '' : 'lang="en"'}>${e.opts.map((o, i) => `<button type="button" data-act="vopt" data-i="${i}" ${res ? 'disabled' : ''} class="${res ? (o === e.right ? 'ok' : i === e.sel ? 'no' : '') : ''}">${fmt(o)}</button>`).join('')}</div>`;
  if (type === 'schreiben' || type === 'test') q = `<p class="vq">${fmt(x.front)}</p><p class="muted">${isVerb(x) ? 'Alle drei Formen, zum Beispiel: go went gone' : 'Auf Englisch'}</p>` + input(isVerb(x) ? 'drei Formen' : 'Englisch');
  if (type === 'hoeren') q = `<div class="two">${btn('vsay', 'Anhören', 'main', { t: x.back })}${btn('vsay', 'Langsam', '', { t: x.back, slow: 1 })}</div>` + (isPhrase(x) ? '' : '<p class="muted">Schreibe, was du hörst.</p>') + input('Englisch');
  if (type === 'bauen') {
    let k = 0;
    const put = e.pick.map(i => e.parts[i]);
    const line = e.phrase ? put.map(esc).join(' ') || '…' : e.sol.map(c => /[\p{L}\p{N}]/u.test(c) ? `<i>${esc(put[k++] || '')}</i>` : `<i class="gapless">${c === ' ' ? '' : esc(c)}</i>`).join('');
    q = `<p class="vq">${fmt(x.front)}</p><p class="${e.phrase ? 'built' : 'slots'}" lang="en" aria-live="polite">${line}</p>${res ? '' : `<div class="bits" lang="en">${e.parts.map((c, i) => `<button type="button" class="btn" data-act="vbit" data-i="${i}" ${e.pick.includes(i) ? 'disabled' : ''}>${esc(c)}</button>`).join('')}</div>${btn('vback', 'Letzten zurück', 'ghost')}`}`;
  }
  const fb = res ? `<div class="fb ${res === 'ok' ? 'ok' : 'no'}" role="status"><b>${res === 'ok' ? 'Richtig.' : 'Falsch.'}</b> ${fmt(x.front)} = <b lang="en">${fmt(x.back)}</b>${x.accept ? ` <span lang="en">(auch: ${x.accept.map(esc).join(', ')})</span>` : ''}${exText(x)}</div><div class="row">${btn('vnext', 'Weiter', 'main')}${ear(x.back)}</div>` : `<p>${btn('vskip', 'Weiß ich nicht', 'ghost')}</p>`;
  return `<section class="panel">${top}${q}${fb}</section>`;
}
const againBtn = () => `<div class="row mid">${btn('vagain', 'Noch eine Runde', 'main')}<a class="btn" href="#/vok">Andere Übung</a></div>`;
const missList = l => `<ul class="words">${l.map(([x, t]) => `<li>${ear(x.back)}<span><b lang="en">${esc(x.back)}</b><br>${esc(x.front)}${t !== undefined ? `<br><small>Deine Antwort: ${esc(t || 'leer')}</small>` : ''}</span></li>`).join('')}</ul>`;
function vokEnd() {
  if (ui.mode === 'test') {
    const n = ui.answers.length, pts = ui.answers.reduce((a, r) => a + ({ ok: 1, near: .5 }[r.r] || 0), 0), bad = ui.answers.filter(r => r.r !== 'ok');
    return `<section class="panel center"><h2>${String(pts).replace('.', ',')} von ${n} Punkten (${Math.round(100 * pts / n)} %)</h2><p class="muted">Kleine Tippfehler geben einen halben Punkt.</p>${againBtn()}</section>${bad.length ? `<section class="panel"><h2>Noch einmal ansehen</h2>${missList(bad.map(r => [r.x, r.t]))}</section>` : ''}`;
  }
  const bad = [...ui.miss.values()];
  return `<section class="panel center"><h2>Runde geschafft</h2><p>${ui.good} ${ui.good === 1 ? 'Wort' : 'Wörter'} auf Anhieb richtig${bad.length ? `, ${bad.length} noch schwierig` : ''}.</p>${againBtn()}</section>${bad.length ? `<section class="panel"><h2>Noch einmal ansehen</h2>${missList(bad.map(x => [x]))}</section>` : ''}`;
}
function vokPairs() {
  if (!ui.pr) {
    const l = [], de = new Set(), en = new Set();
    for (const x of ui.q) if (l.length < 5 && !de.has(x.front) && !en.has(vkey(x.back))) { l.push(x); de.add(x.front); en.add(vkey(x.back)); }
    ui.q = ui.q.filter(x => !l.includes(x));
    if (l.length < 2) return ui.n ? vokEnd() : empty('In diesem Wortschatz gibt es zu wenige Wörter. <a href="#/vok">Anderen Wortschatz wählen</a>');
    ui.n++; ui.pr = { l, L: shuffle(l.map((_, i) => i)), R: shuffle(l.map((_, i) => i)), sel: null, done: [], bad: [], red: [] };
  }
  const p = ui.pr, cell = (s, i) => `<button type="button" data-act="vpair" data-s="${s}" data-i="${i}" ${p.done.includes(i) ? 'disabled' : ''} aria-pressed="${!!p.sel && p.sel[0] === s && p.sel[1] === i}" class="${p.done.includes(i) ? 'ok' : p.red.includes(s + i) ? 'no' : p.sel && p.sel[0] === s && p.sel[1] === i ? 'sel' : ''}" ${s === 'R' ? 'lang="en"' : ''}>${fmt(s === 'L' ? p.l[i].front : p.l[i].back)}</button>`;
  return `<section class="panel"><p class="muted">Tippe links ein Wort an und dann rechts die Übersetzung.</p><div class="pairs opts">${p.L.map((a, k) => cell('L', a) + cell('R', p.R[k])).join('')}</div>${p.done.length === p.l.length ? btn('vpairs', 'Weiter', 'main') : ''}</section>`;
}

/* ---------- Steuerung ---------- */
function vokResult(ok) {
  const e = ui.ex, x = e.x, k = vid(x); e.res = ok ? 'ok' : 'no';
  vrec(x, ok, e.type);
  if (ok) { if (!ui.miss.has(k)) ui.good++; } else ui.miss.set(k, x);
  render();
}
function vokTest(text) {
  const x = ui.q.shift(), r = vcheck(x, text);
  ui.answers.push({ x, t: text.trim(), r }); if (r !== 'near') vrec(x, r === 'ok', 'schreiben');
  ui.ex = null; render(false);
}
const VOK_ACT = {
  vsay(d) { say(d.t, d.slow); },
  vseen() { const x = ui.q.shift(); ui.seen.add(vid(x)); ui.q.splice(Math.min(2, ui.q.length), 0, x); ui.ex = null; render(false); },
  vopt(d) { ui.ex.sel = +d.i; vokResult(ui.ex.opts[ui.ex.sel] === ui.ex.right); },
  vbit(d) {
    const e = ui.ex; e.pick.push(+d.i);
    if (e.pick.length < e.parts.length) return render();
    vokResult(e.pick.map(i => e.parts[i]).join('|').toLowerCase() === e.want.join('|').toLowerCase());
  },
  vback() { ui.ex.pick.pop(); render(); },
  vskip() { if (ui.mode === 'test') vokTest(''); else vokResult(false); },
  vnext() {
    const x = ui.q.shift(); if (ui.ex.res === 'no') ui.q.splice(Math.min(3, ui.q.length), 0, x); // falsche Wörter kommen gleich noch einmal
    ui.ex = null; render(false);
  },
  vagain() { const m = ui.mode; ui = {}; if (m === 'mix' && !(d => d.due.length + d.fresh.length)(vokDaily())) location.hash = '#/vok'; else render(false); },
  vpair(d) {
    const p = ui.pr, i = +d.i; p.red = [];
    if (!p.sel || p.sel[0] === d.s) { p.sel = [d.s, i]; return render(); }
    const j = p.sel[1];
    if (i === j) { const x = p.l[i], ok = !p.bad.includes(i); p.done.push(i); vrec(x, ok, 'paare'); if (ok) ui.good++; else ui.miss.set(vid(x), x); }
    else { p.bad.push(i, j); p.red = [d.s + i, p.sel[0] + j]; }
    p.sel = null; render();
  },
  vpairs() { ui.pr = null; render(false); },
  vdel(d) { if (confirm('Dieses Wort löschen?')) { Store.set('voc:' + d.id, null); Store.set('p:eigene:cards:' + d.id, null); render(); } }
};
const VOK_FORM = {
  vtype(f) {
    const e = ui.ex, t = f.a.value; if (!t.trim()) return toast('Schreibe zuerst eine Antwort');
    if (ui.mode === 'test') return vokTest(t);
    const r = vcheck(e.x, t); e.text = t;
    if (r === 'near' && !e.near) { e.near = true; sent = null; return render(); } // Eingabe bleibt zum Verbessern stehen
    vokResult(r === 'ok');
  },
  voc(f) {
    const de = f.de.value.trim(), en = f.en.value.trim(); if (!de || !en) return toast('Bitte beide Felder ausfüllen');
    if (vokAll().some(x => vkey(x.back) === vkey(en) && x.front.toLowerCase() === de.toLowerCase())) return toast('Das Wort gibt es schon');
    Store.set('voc:' + uid(), { de, en }); render(); toast('Wort gespeichert');
  }
};
// Nach dem Zeichnen: Eingabefeld oder „Weiter“ fokussieren, beim Hören gleich abspielen
function vokAfter() {
  const e = ui.ex, i = main.querySelector('[data-form=vtype] input:not(:disabled)'), n = main.querySelector('[data-act=vnext]');
  if (i) i.focus({ preventScroll: true }); else if (n) n.focus({ preventScroll: true });
  if (e && !e.res && !e.said && (e.type === 'hoeren' || e.type === 'neu')) { e.said = true; say(e.x.back); }
}
