'use strict';
const $ = s => document.querySelector(s);
const main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const code = c => c ? `<pre tabindex="0"><code>${esc(c)}</code></pre>` : '';
const btn = (act, label, cls = '', data = {}) => `<button type="button" class="btn ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${label}</button>`;
let ui = {};          // Zustand der aktuellen Übung (nicht gespeichert)
let selDay = today();
let tick = null;

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }

/* ---------- Lernstand ---------- */
const NAMES = { topics: 'Themenliste', summary: 'Spickzettel', cards: 'Karteikarten', mc: 'Fragen', tasks: 'Aufgaben', cloze: 'Lückentexte', reading: 'Lesen', emails: 'E-Mail-Trainer', exam: 'Probeklausur', weak: 'Meine Schwächen' };
const pkey = (sec, x) => `p:${x.m}:${sec}:${x.id}`;
const prog = (sec, x) => Store.get(pkey(sec, x));
function scopeOf(s) {
  const [t, id] = [s.slice(0, 1), s.slice(2)];
  const mods = t === 'm' ? modules().filter(m => m.id === id) : modulesOf(id);
  const sub = t === 'm' ? (mods[0] ? mods[0].subject : '') : id;
  return { mods, title: t === 'm' ? (mods[0] ? mods[0].title : 'Modul nicht gefunden') : subject(id).name, back: t === 'm' ? '#/modul/' + id : '#/fach/' + sub };
}
const items = (mods, sec) => mods.flatMap(m => sec === 'reading-q'
  ? (m.reading || []).flatMap(r => r.questions.map(q => ({ ...q, m: m.id })))
  : (m[sec] || []).map(x => ({ ...x, m: m.id })));
function credit(sec, x) {
  const p = sec === 'emails' ? Store.get(`mail:${x.m}:${x.id}`) : prog(sec, x);
  if (!p) return 0;
  if (sec === 'emails') return p.done ? 1 : 0;
  if (sec === 'cards') return Math.min(1, p.box / 3);
  if (sec === 'tasks') return { ok: 1, half: .5 }[p.r] || 0;
  return p.r === 'ok' ? 1 : 0;
}
const isWeak = (sec, x) => { const p = prog(sec, x); return !!p && (sec === 'cards' ? p.box === 0 : p.r === 'no' || p.r === 'half'); };
const SCORED = ['topics', 'cards', 'mc', 'tasks', 'cloze', 'reading-q', 'emails'];
function score(mods) {
  let s = 0, n = 0;
  for (const sec of SCORED) for (const x of items(mods, sec)) { n++; s += credit(sec, x); }
  return n ? Math.round(100 * s / n) : 0;
}
const mark = (sec, x, r) => { const p = prog(sec, x) || { n: 0 }; Store.set(pkey(sec, x), { r, n: p.n + 1 }); };
const BOX_DAYS = [0, 1, 2, 4, 8, 16, 30];
const dueCards = list => list.filter(x => { const p = prog('cards', x); return p && p.due <= today(); });
const newCards = list => list.filter(x => !prog('cards', x));

const bar = (v, label) => `<div class="bar" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(label)}"><i style="width:${v}%"></i></div>`;
const head = (title, sub = '', back = '') => `<header class="head">${back ? `<a class="back" href="${back}">‹ Zurück</a>` : ''}<h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</header>`;

/* ---------- Heute ---------- */
const taskRow = t => {
  const d = !!Store.get(t.key);
  const inner = `<span class="t">${fmt(t.title)}</span><span class="s">${[t.sub && esc(t.sub), t.min && t.min + ' Min.'].filter(Boolean).join(' · ')}</span>`;
  return `<li class="task ${d ? 'done' : ''}"><button type="button" class="check" role="checkbox" aria-checked="${d}" aria-label="${esc(t.title)} erledigt" data-act="done" data-key="${esc(t.key)}"></button>
    ${t.href ? `<a href="${t.href}">${inner}</a>` : `<div>${inner}</div>`}${t.own ? btn('deltodo', '×', 'ghost small', { id: t.own }).replace('<button', '<button aria-label="Aufgabe löschen"') : ''}</li>`;
};
function vHome() {
  const s = settings(), t0 = today(), p = planFor(selDay), next = nextExam(t0);
  const mode = [['projekt', 'Projektphase'], ['sprint', 'Klausur-Sprint'], ['endspurt', 'Prüfungs-Endspurt']];
  const mon = monday(selDay);
  const days = [...Array(7)].map((_, i) => addDays(mon, i));
  const back = sprintBacklog(selDay);
  const sum = p.tasks.reduce((a, t) => a + (t.min || 0), 0);
  const left = next ? diff(t0, next.date) : null;
  const inDays = n => n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`;
  const active = subjects().filter(x => modulesOf(x.id).length);
  return `${head(selDay === t0 ? 'Heute' : fmtDate(selDay, { weekday: 'long' }), fmtDate(selDay, { day: 'numeric', month: 'long', year: 'numeric' }))}
  <div class="seg" role="group" aria-label="Lernmodus">${mode.map(([k, n]) => `<button type="button" data-act="mode" data-v="${k}" aria-pressed="${s.mode === k}">${n}</button>`).join('')}</div>
  ${(next && left <= 7 ? sprintExams(t0) : next ? [next] : []).map(e => { const l = diff(t0, e.date); return `<a class="exam ${l <= 7 ? 'hot' : ''}" href="#/mehr"><b>${l}</b><span>${l === 1 ? 'Tag' : 'Tage'} bis ${esc(e.title)}<small>${fmtDate(e.date)}</small></span></a>`; }).join('')}
  ${!next && s.mode === 'sprint' ? `<div class="note">Keine Klausur steht an. ${btn('mode', 'Zur Projektphase', 'small', { v: 'projekt' })}</div>` : ''}
  ${next && left <= 7 && s.mode !== 'sprint' ? `<div class="note">Die Klausur ist ${inDays(left)}. ${btn('mode', 'Sprint einschalten', 'small', { v: 'sprint' })}</div>` : ''}
  <div class="weekbar">${btn('day', '‹', 'ghost', { v: addDays(selDay, -7) }).replace('<button', '<button aria-label="Vorige Woche"')}<span>${fmtDate(mon, { day: 'numeric', month: 'short' })} bis ${fmtDate(days[6], { day: 'numeric', month: 'short' })}</span>${selDay !== t0 ? btn('day', 'Heute', 'small', { v: t0 }) : ''}${btn('day', '›', 'ghost', { v: addDays(selDay, 7) }).replace('<button', '<button aria-label="Nächste Woche"')}</div>
  <nav class="week" aria-label="Woche">${days.map(d => { const q = planFor(d).tasks, n = q.filter(t => Store.get(t.key)).length; return `<button type="button" data-act="day" data-v="${d}" class="${d === t0 ? 'now' : ''} ${q.length && n === q.length ? 'full' : ''}" aria-pressed="${d === selDay}" aria-label="${fmtDate(d)}, ${n} von ${q.length} erledigt"><small>${fmtDate(d, { weekday: 'short' })}</small><b>${day(d).getDate()}</b></button>`; }).join('')}</nav>
  <section class="panel"><h2>${esc(p.title)}</h2>${sum ? `<p class="muted">${sum} Minuten${s.mode === 'projekt' && ![0, 6].includes(day(selDay).getDay()) ? `, ab ${esc(s.time)} Uhr` : ''}</p>` : ''}
  ${p.note ? `<p>${esc(p.note)}</p>` : ''}<ul class="tasks">${p.tasks.map(taskRow).join('')}</ul>
  <form data-form="todo" class="row"><input name="t" aria-label="Eigene Aufgabe" placeholder="Eigene Aufgabe hinzufügen" maxlength="200" required><button class="btn">Hinzufügen</button></form></section>
  ${back.length ? `<section class="panel"><h2>Noch offen aus den Tagen davor</h2><ul class="tasks">${back.map(taskRow).join('')}</ul></section>` : ''}
  <section class="panel"><h2>Fortschritt</h2>${active.map(x => { const v = score(modulesOf(x.id)); return `<a class="prog" href="#/fach/${x.id}"><span>${esc(x.name)}</span><b>${v} %</b>${bar(v, x.name)}</a>`; }).join('')}
  <p class="muted">Weitere Fächer erscheinen hier, sobald du ein Modul importierst.</p></section>`;
}

/* ---------- Fächer ---------- */
function vSubjects() {
  const groups = {};
  subjects().forEach(s => (groups[s.area] = groups[s.area] || []).push(s));
  return head('Fächer') + Object.entries(groups).map(([a, l]) => `<section><h2 class="area">${esc(a)}</h2><div class="grid">${l.map(s => {
    const m = modulesOf(s.id), v = score(m);
    return `<a class="card" href="#/fach/${s.id}"><h3>${esc(s.name)}</h3><p>${esc(s.info || '')}</p>${m.length ? `${bar(v, s.name)}<small>${v} % · ${m.length} ${m.length === 1 ? 'Modul' : 'Module'}</small>` : '<small>Noch kein Modul</small>'}</a>`;
  }).join('')}</div></section>`).join('') +
    `<section class="panel"><h2>Neues Fach</h2><form data-form="subject" class="row"><input name="n" aria-label="Name des Fachs" placeholder="z. B. Steuerungstechnik" maxlength="60" required><button class="btn">Anlegen</button></form></section>`;
}
const counts = (mods, sec) => {
  const l = items(mods, sec);
  if (sec === 'cards') { const d = dueCards(l).length; return `${l.length} Karten${d ? `, ${d} fällig` : ''}`; }
  if (sec === 'summary') return `${l.length} Abschnitte`;
  if (sec === 'reading') { const q = items(mods, 'reading-q'); return `${q.filter(x => credit('reading-q', x)).length} von ${q.length} Fragen richtig`; }
  return `${l.filter(x => credit(sec, x) === 1).length} von ${l.length} geschafft`;
};
function sectionTiles(scope, mods) {
  const secs = ['emails', 'summary', 'topics', 'cards', 'mc', 'tasks', 'cloze', 'reading'].filter(s => items(mods, s).length);
  const weak = weakList(mods).reduce((a, [, l]) => a + l.length, 0);
  const ex = scope[0] === 'm' && mods[0] && mods[0].exam;
  return `<div class="tiles">${secs.map(s => `<a href="${link(scope, s)}"><b>${NAMES[s]}</b><small>${counts(mods, s)}</small></a>`).join('')}
  ${ex ? `<a href="${link(scope, 'exam')}"><b>Probeklausur</b><small>${ex.minutes} Minuten</small></a>` : ''}
  <a href="${link(scope, 'weak')}"><b>Meine Schwächen</b><small>${weak ? weak + ' zum Wiederholen' : 'Noch nichts markiert'}</small></a></div>`;
}
function vSubject(id) {
  const s = subject(id), m = modulesOf(id), v = score(m);
  const voc = id === 'englisch' ? (d => `<section class="panel"><h2>Vokabeltrainer</h2><p>${d.all.length} Wörter. Heute ${d.due.length} zum Wiederholen und ${d.fresh.length} neu.</p><a class="btn main" href="#/vok">Vokabeln üben</a></section>`)(vokDaily()) : '';
  return head(s.name, esc(s.info || ''), '#/faecher') + voc + (m.length
    ? `<div class="prog"><span>Fortschritt</span><b>${v} %</b>${bar(v, s.name)}</div>${sectionTiles('f:' + id, m)}<h2 class="area">Module</h2><div class="grid">${m.map(x => { const w = score([x]); return `<a class="card" href="#/modul/${x.id}"><h3>${esc(x.title)}</h3><p>${esc(x.description || '')}</p>${bar(w, x.title)}<small>${w} %</small></a>`; }).join('')}</div>`
    : `<section class="panel"><p>Für dieses Fach gibt es noch kein Modul. Sobald du eines importierst, erscheinen hier Themenliste, Spickzettel, Fragen, Karten und Aufgaben.</p><a class="btn main" href="#/import">Modul importieren</a></section>`);
}
function vModule(id) {
  const m = modules().find(x => x.id === id);
  if (!m) return head('Modul nicht gefunden', '', '#/faecher');
  const built = !Store.get('mod:' + id);
  return head(m.title, esc(m.description || ''), '#/fach/' + m.subject) + sectionTiles('m:' + id, [m]) +
    (m.plan ? `<section class="panel"><h2>7-Tage-Plan</h2>${m.plan.slice().sort((a, b) => a.day - b.day).map(p => `<details><summary><b>Tag ${p.day}</b> ${esc(p.title)}</summary><ul>${p.items.map(i => `<li>${i.section ? `<a href="${link('m:' + id, i.section, i.ids)}">${fmt(i.text)}</a>` : fmt(i.text)}${i.minutes ? ` <small>${i.minutes} Min.</small>` : ''}</li>`).join('')}</ul></details>`).join('')}</section>` : '') +
    (built ? '' : `<p>${btn('delmod', 'Modul löschen', 'ghost', { id })}</p>`);
}

/* ---------- Übungen ---------- */
function pick(l, ids, sec) {
  if (ids === 'weak') return l.filter(x => isWeak(sec, x));
  if (ids) { const s = ids.split(','); return l.filter(x => s.includes(x.id)); }
  return l;
}
const weakList = mods => ['mc', 'cards', 'tasks', 'cloze'].map(s => [s, items(mods, s).filter(x => isWeak(s, x))]).filter(([, l]) => l.length);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const empty = t => `<section class="panel"><p>${t}</p></section>`;

const VIEW = {
  topics(l) {
    return [1, 2, 3].map(p => { const x = l.filter(t => (t.priority || 2) === p); return x.length ? `<h2 class="area">${['Sehr wichtig', 'Wichtig', 'Zusatzwissen'][p - 1]}</h2><ul class="tasks panel">${x.map(t => { const d = credit('topics', t); return `<li class="task ${d ? 'done' : ''}"><button type="button" class="check" role="checkbox" aria-checked="${!!d}" aria-label="${esc(t.title)} kann ich" data-act="topic" data-m="${t.m}" data-id="${t.id}"></button><div><span class="t">${fmt(t.title)}</span><span class="s">${fmt(t.detail || '')}</span></div></li>`; }).join('')}</ul>` : ''; }).join('');
  },
  summary: l => l.map(s => `<section class="panel sum ${s.kind || 'wissen'}"><h2>${s.kind === 'falle' ? '<em>Klausurfalle</em> ' : ''}${esc(s.title)}</h2>${s.points ? `<ul>${s.points.map(p => `<li>${fmt(p)}</li>`).join('')}</ul>` : ''}${code(s.code)}</section>`).join(''),
  mc(l) {
    if (!ui.q) ui = { q: shuffle(l).map(x => ({ ...x, order: shuffle(x.options.map((_, i) => i)) })), i: 0, good: 0, sec: 'mc' };
    return quiz();
  },
  cards(l) {
    if (!ui.c) {
      const due = shuffle(dueCards(l)), started = l.filter(x => (prog('cards', x) || {}).f === today()).length;
      const fresh = newCards(l).slice(0, Math.max(0, 10 - started)); // höchstens 10 neue am Tag
      ui = { c: ui.all ? shuffle(l) : [...due, ...fresh], open: false, known: 0, all: l, rev: ui.rev };
    }
    if (!ui.c.length) {
      const nx = l.map(x => (prog('cards', x) || {}).due).filter(Boolean).sort()[0];
      return `<section class="panel center"><h2>Fertig für heute</h2><p>${ui.known ? ui.known + ' Karten gewusst. ' : ''}${nx && nx > today() ? 'Die nächsten sind am ' + fmtDate(nx, { weekday: 'long', day: 'numeric', month: 'long' }) + ' dran.' : ''}</p>${btn('cardsall', newCards(l).length ? 'Weitere Karten lernen' : 'Alle noch einmal durchgehen')}</section>`;
    }
    const x = ui.c[0], a = ui.rev ? x.back : x.front, b = ui.rev ? x.front : x.back;
    return `<p class="muted">Noch ${ui.c.length} ${ui.c.length === 1 ? 'Karte' : 'Karten'} ${btn('rev', 'Richtung wechseln', 'ghost small')}</p>
    <button type="button" class="flash" data-act="flip" ${ui.open ? 'disabled' : ''}><span>${fmt(a)}</span>${ui.open ? `<hr><span class="b">${fmt(b)}</span>` : '<small>Antippen zum Umdrehen</small>'}</button>
    ${ui.open ? `<div class="two">${btn('card', 'Nochmal', 'bad', { r: 'no' })}${btn('card', 'Kann ich', 'good', { r: 'ok' })}</div>` : ''}`;
  },
  tasks: l => l.map(t => {
    const p = prog('tasks', t), n = { ok: 'Sicher', half: 'Unsicher', no: 'Nochmal' };
    return `<section class="panel"><h2>${esc(t.title)}</h2><p class="muted">${[t.points && t.points + ' Punkte', t.minutes && 'ca. ' + t.minutes + ' Min.', p && 'zuletzt: ' + n[p.r]].filter(Boolean).join(' · ')}</p>
    <p>${fmt(t.q)}</p>${code(t.code)}${solution(t)}<p class="muted">Wie sicher warst du?</p><div class="three">${[['no', 'Nochmal', 'bad'], ['half', 'Unsicher', 'mid'], ['ok', 'Sicher', 'good']].map(([r, x, c]) => `<button type="button" class="btn ${c}" data-act="rate" data-m="${t.m}" data-id="${t.id}" data-r="${r}" aria-pressed="${!!p && p.r === r}">${x}</button>`).join('')}</div></section>`;
  }).join(''),
  cloze(l) {
    ui.z = ui.z || {};
    const groups = Object.create(null); l.forEach(x => (groups[x.group || 'Lückentext'] = groups[x.group || 'Lückentext'] || []).push(x));
    return Object.entries(groups).map(([g, xs]) => `<h2 class="area">${esc(g)}</h2>` + xs.map(x => {
      const k = x.m + ':' + x.id, st = ui.z[k]; let i = -1;
      const body = x.text.split(/(\{\{.+?\}\})/).map(s => {
        if (!s.startsWith('{{')) return fmt(s);
        i++; const v = st ? st.v[i] : '', ans = s.slice(2, -2).split('|');
        return `<input name="g${i}" class="gap ${st ? (st.ok[i] ? 'ok' : 'no') : ''}" style="width:${Math.max(7, ans[0].length + 3)}ch" value="${esc(v)}" aria-label="Lücke ${i + 1}" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">${st && !st.ok[i] ? ` <b class="right">${esc(ans[0])}</b>` : ''}`;
      }).join('');
      return `<form class="panel cloze" data-form="cloze" data-m="${x.m}" data-id="${x.id}"><p>${body}</p>${st ? `<p class="fb ${st.ok.every(Boolean) ? 'ok' : 'no'}">${st.ok.every(Boolean) ? 'Richtig.' : 'Noch nicht richtig.'} ${fmt(x.explain || '')}</p>` : ''}<button class="btn">Prüfen</button></form>`;
    }).join('')).join('');
  },
  reading(l) {
    if (ui.rq) return `<details class="panel"><summary>Text noch einmal lesen</summary><p>${fmt(ui.text)}</p></details>` + quiz();
    return l.map(r => `<section class="panel"><h2>${esc(r.title)}</h2><p class="read">${fmt(r.text)}</p>${btn('readq', r.questions.length + ' Fragen beantworten', 'main', { m: r.m, id: r.id })}</section>`).join('');
  },
  emails(l, ids, scope) {
    if (l.length !== 1) return `<div class="grid">${l.map(e => { const s = Store.get(`mail:${e.m}:${e.id}`) || {}; return `<a class="card" href="${link('m:' + e.m, 'emails', [e.id])}"><small>${esc(e.type)}</small><h3>${esc(e.title)}</h3><small>${s.done ? 'Erledigt' : s.text ? 'Angefangen' : 'Noch offen'}</small></a>`; }).join('')}</div>`;
    return mailView(l[0]);
  },
  weak(l, ids, scope) {
    const w = weakList(l);
    return w.length ? `<section class="panel"><p>Hier landet alles, was du falsch hattest oder mit „Unsicher“ oder „Nochmal“ markiert hast. Was sitzt, verschwindet von selbst.</p><div class="tiles">${w.map(([s, x]) => `<a href="${link(scope, s, ['weak'])}"><b>${NAMES[s]}</b><small>${x.length} zum Wiederholen</small></a>`).join('')}</div></section>` : empty('Noch keine Schwächen markiert. Übe zuerst Fragen, Karten oder Aufgaben.');
  },
  exam(l, ids, scope) { return examView(l[0], scope); }
};
const solution = t => `<details class="sol"><summary>Lösungsweg anzeigen</summary><ol>${t.steps.map(s => `<li>${fmt(s.text)}${code(s.code)}</li>`).join('')}</ol>${t.result ? `<p class="res"><b>Ergebnis:</b> ${fmt(t.result)}</p>` : ''}</details>`;

function quiz() {
  if (ui.i >= ui.q.length) return `<section class="panel center"><h2>${ui.good} von ${ui.q.length} richtig</h2><p>${ui.good === ui.q.length ? 'Alles richtig.' : 'Falsche Fragen findest du unter „Meine Schwächen“.'}</p>${btn('restart', 'Noch einmal', 'main')}</section>`;
  const x = ui.q[ui.i], a = ui.ans;
  return `<section class="panel"><p class="muted">Frage ${ui.i + 1} von ${ui.q.length}</p><h2 class="q">${fmt(x.q)}</h2>${code(x.code)}
  <div class="opts">${x.order.map(o => `<button type="button" data-act="answer" data-o="${o}" ${a !== undefined ? 'disabled' : ''} class="${a === undefined ? '' : o === x.correct ? 'ok' : o === a ? 'no' : ''}">${fmt(x.options[o])}</button>`).join('')}</div>
  ${a !== undefined ? `<p class="fb ${a === x.correct ? 'ok' : 'no'}" role="status">${a === x.correct ? 'Richtig.' : 'Falsch.'} ${fmt(x.explain)}</p>${btn('next', 'Weiter', 'main')}` : ''}</section>`;
}

/* ---------- E-Mail-Trainer ---------- */
const BASE_CHECK = ['Betreff nennt das Thema und eine Nummer oder ein Produkt', 'Anrede und Schlussformel passen zusammen', 'Erster Satz nennt den Grund der E-Mail', 'Alle Inhaltspunkte sind enthalten', 'Klare, höfliche Bitte mit Termin', 'Fachbegriffe stimmen', 'Zeitformen geprüft: Simple Past bei Datum, Present Perfect bei „already“ oder „yet“', 'Keine Kurzformen wie „don’t“ oder „we’ll“'];
function mailHints(t) {
  const h = [], n = (t.match(/[\p{L}\p{N}'’-]+/gu) || []).length;
  h.push(`${n} Wörter${n < 60 && n ? ' (Ziel: etwa 80 bis 150)' : ''}`);
  if (n > 15) {
    const sir = /dear (sir|madam)/i.test(t), name = /dear (mr|ms|mrs)\b/i.test(t);
    if (!sir && !name) h.push('Anrede fehlt: „Dear Ms …,“ oder „Dear Sir or Madam,“');
    if (sir && /yours sincerely/i.test(t)) h.push('Zu „Dear Sir or Madam“ passt „Yours faithfully“');
    if (name && /yours faithfully/i.test(t)) h.push('Zu einem Namen passt „Yours sincerely“');
    if (!/(yours (sincerely|faithfully)|kind regards|best regards)/i.test(t)) h.push('Schlussformel fehlt');
    if (!/^\s*subject:/im.test(t)) h.push('Betreff fehlt: „Subject: …“');
    if (/\b(don't|can't|won't|we'll|i'm|we're|didn't|haven't|don’t|can’t|won’t|we’ll|i’m|we’re|didn’t|haven’t)\b/i.test(t)) h.push('Kurzformen ausschreiben');
    if (/\binformations\b/i.test(t)) h.push('„information“ hat keine Mehrzahl');
    if (/look forward to (hear|receive|meet)\b/i.test(t)) h.push('look forward to + -ing: „hearing“');
    if (/\bif (you|we|i|they|he|she|it) (will|would)\b/i.test(t)) h.push('Prüfen: Im If-Teil steht meist kein will oder would');
  }
  return h.map(x => `<li>${esc(x)}</li>`).join('');
}
function mailView(e) {
  const key = `mail:${e.m}:${e.id}`, s = Store.get(key) || { text: '', c: [], done: false }, list = e.checklist && e.checklist.length ? e.checklist : BASE_CHECK;
  return `<section class="panel"><small>${esc(e.type)}</small><h2>${esc(e.title)}</h2><p>${fmt(e.situation)}</p>${e.points ? `<p><b>Das soll hinein:</b></p><ul>${e.points.map(p => `<li>${fmt(p)}</li>`).join('')}</ul>` : ''}
  ${e.phrases ? `<details><summary>Redemittel anzeigen</summary><ul>${e.phrases.map(p => `<li lang="en">${fmt(p)}</li>`).join('')}</ul></details>` : ''}</section>
  <section class="panel"><label for="mail"><b>Deine E-Mail</b></label><textarea id="mail" lang="en" rows="14" data-in="mail" data-key="${key}" placeholder="Subject: …">\n${esc(s.text)}</textarea><ul id="hints" class="hints">${mailHints(s.text)}</ul>
  <div class="row">${btn('copymail', 'Für KI-Korrektur kopieren', 'main', { m: e.m, id: e.id })}</div></section>
  <section class="panel"><h2>Checkliste</h2><ul class="tasks">${list.map((c, i) => `<li class="task ${s.c.includes(i) ? 'done' : ''}"><button type="button" class="check" role="checkbox" aria-checked="${s.c.includes(i)}" aria-label="${esc(c)}" data-act="mailcheck" data-key="${key}" data-i="${i}"></button><div><span class="t">${fmt(c)}</span></div></li>`).join('')}</ul>
  ${btn('maildone', s.done ? 'Wieder öffnen' : 'Als erledigt markieren', s.done ? '' : 'good', { key })}</section>
  ${e.sample ? `<details class="panel"><summary>Musterlösung anzeigen (erst selbst schreiben)</summary><p class="read" lang="en">${fmt(e.sample)}</p></details>` : ''}`;
}
const findMail = (m, id) => modules().find(x => x.id === m).emails.find(e => e.id === id);
function mailPrompt(e, text) {
  return `Du bist mein Englischlehrer (Fachschule Maschinenbautechnik, NRW, Niveau B1 bis B2). Korrigiere meine geschäftliche E-Mail.\n\nAUFGABE (${e.type}): ${e.title}\n${e.situation}\nInhaltspunkte:\n${(e.points || []).map(p => '- ' + p).join('\n')}\n\nMEIN TEXT:\n"""\n${text}\n"""\n\nBitte antworte auf Deutsch und so:\n1. Punkte von 15: Inhalt (5), Aufbau und Stil (5), Sprache (5)\n2. Tabelle: mein Satz | richtig | Regel in einem kurzen Satz\n3. Fehlende oder unklare Inhaltspunkte\n4. Prüfe Anrede, Schlussformel, Zeitformen und Fachbegriffe\n5. Eine verbesserte Fassung, die nah an meinem Text bleibt\n6. Meine 3 wichtigsten Fehler und zu jedem eine kurze Übung`;
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* älterer Weg */ }
  const a = document.createElement('textarea'); a.value = t; a.readOnly = true; a.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(a); a.focus(); a.select(); a.setSelectionRange(0, t.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* unten von Hand */ }
  a.remove(); if (ok) return true;
  // letzter Weg: Text anzeigen und von Hand kopieren
  const d = document.createElement('dialog'); d.innerHTML = '<p><b>Bitte von Hand kopieren:</b> Text antippen, alles markieren, kopieren.</p><textarea rows="10" readonly aria-label="Text zum Kopieren"></textarea><form method="dialog"><button class="btn main">Fertig</button></form>';
  d.querySelector('textarea').value = t; d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); d.querySelector('textarea').select();
  return null;
}

/* ---------- Probeklausur ---------- */
function examView(m, scope) {
  if (!m || !m.exam) return empty('Für dieses Modul gibt es keine Probeklausur.');
  const k = 'x:' + m.id, x = Local.get(k), q = (m.mc || []).filter(y => (m.exam.mc || []).includes(y.id)), t = (m.tasks || []).filter(y => (m.exam.tasks || []).includes(y.id));
  if (!x) return `<section class="panel"><h2>${m.exam.minutes} Minuten</h2><p>${q.length} Fragen und ${t.length} Aufgaben. Die Aufgaben löst du auf Papier. Lösungen siehst du erst nach dem Abgeben. Lege Taschenrechner und erlaubte Hilfsmittel bereit.</p>${btn('xstart', 'Starten', 'main', { id: m.id })}</section>`;
  const done = x.end, good = q.filter(y => x.a[y.id] === y.correct).length;
  const pts = t.reduce((a, y) => a + (y.points || 0), 0), got = t.reduce((a, y) => a + (x.p[y.id] || 0), 0);
  return `<div class="timer" id="timer" data-end="${x.start + m.exam.minutes * 6e4}" ${done ? 'hidden' : ''}></div>
  ${done ? `<section class="panel center"><h2>${good} von ${q.length} Fragen richtig</h2>${pts ? `<p>Aufgaben: <b id="xpts">${got}</b> von ${pts} Punkten. Trage deine Punkte unten selbst ein.</p>` : ''}${btn('xreset', 'Neue Probeklausur', '', { id: m.id })}</section>` : ''}
  ${q.map((y, i) => `<section class="panel"><p class="muted">Frage ${i + 1}</p><h2 class="q">${fmt(y.q)}</h2>${code(y.code)}<div class="opts">${y.options.map((o, j) => `<button type="button" data-act="xans" data-id="${m.id}" data-q="${y.id}" data-o="${j}" ${done ? 'disabled' : ''} class="${done ? (j === y.correct ? 'ok' : j === x.a[y.id] ? 'no' : '') : x.a[y.id] === j ? 'sel' : ''}">${fmt(o)}</button>`).join('')}</div>${done ? `<p class="fb ${x.a[y.id] === y.correct ? 'ok' : 'no'}">${fmt(y.explain)}</p>` : ''}</section>`).join('')}
  ${t.map(y => `<section class="panel"><h2>${esc(y.title)}</h2><p class="muted">${y.points || '?'} Punkte</p><p>${fmt(y.q)}</p>${code(y.code)}${done ? solution(y) + (y.points ? `<label>Meine Punkte <input class="gap" type="number" min="0" max="${y.points}" step="0.5" value="${x.p[y.id] ?? ''}" data-in="xpts" data-id="${m.id}" data-t="${y.id}" data-max="${y.points}"></label>` : '') : ''}</section>`).join('')}
  ${done ? '' : btn('xend', 'Abgeben und Lösungen zeigen', 'main', { id: m.id })}`;
}
function runTimer() {
  clearInterval(tick);
  const e = $('#timer'); if (!e || e.hidden) return;
  const f = () => { const s = Math.round((e.dataset.end - Date.now()) / 1000); e.textContent = s > 0 ? `Noch ${Math.floor(s / 60)}:${pad(s % 60)}` : 'Die Zeit ist um. Bitte abgeben.'; };
  f(); tick = setInterval(f, 1000);
}

/* ---------- Import, Mehr ---------- */
function vImport() {
  return head('Modul importieren', 'JSON-Block einfügen und auf Importieren tippen. Ein Modul mit gleicher Kennung wird aktualisiert, dein Lernstand bleibt.') +
    `<section class="panel"><form data-form="import"><textarea name="j" rows="10" aria-label="JSON" placeholder='{ "schema": "techniker-lernmodul/1", … }' spellcheck="false" class="mono"></textarea>
    <div class="row"><button class="btn main">Importieren</button><label class="btn">Datei wählen<input type="file" accept=".json,.txt,application/json" data-in="file" hidden></label></div></form><div id="imp" role="status"></div></section>
    <section class="panel"><h2>Neues Modul erstellen lassen</h2><p>Kopiere den Auftrag, füge ihn mit deinen Unterlagen in Claude ein und importiere das Ergebnis hier.</p>${btn('copyprompt', 'Auftrag mit Format kopieren')}</section>
    <section class="panel"><h2>Importierte Module</h2>${Store.list('mod:').map(([id, m]) => `<p><a href="#/modul/${id}">${esc(m.title)}</a> <small>${esc(subject(m.subject).name)}</small></p>`).join('') || '<p class="muted">Noch keine.</p>'}</section>`;
}
function doImport(raw) {
  const out = $('#imp');
  const fail = l => { out.innerHTML = `<div class="fb no"><b>Nicht importiert:</b><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`; };
  let m; try { m = parseModule(raw); } catch (e) { return fail([e.message]); }
  if (m && m.schema === 'techniker-backup/1') return restore(m, fail);
  let err; try { err = validateModule(m); } catch { err = ['Der Aufbau des Moduls stimmt nicht. Bitte das JSON neu erstellen lassen.']; }
  if (err.length) return fail(err);
  const old = Store.get('mod:' + m.id);
  if (!subjects().some(s => s.id === m.subject)) Store.set('subj:' + m.subject, { name: m.subjectName || m.subject });
  if (!Store.set('mod:' + m.id, m)) return;
  if (m.examDate && !Store.get('exam:' + m.id)) {
    const e = exams().find(x => x.subject === m.subject && x.date === m.examDate && (!x.mod || x.mod === m.id));
    if (e) Store.set('exam:' + e.id, { ...Store.get('exam:' + e.id), mod: m.id });
    else Store.set('exam:' + m.id, { subject: m.subject, title: 'Klausur ' + subject(m.subject).name, date: m.examDate, mod: m.id });
  }
  const n = ['topics', 'summary', 'mc', 'cards', 'tasks', 'cloze', 'reading', 'emails'].filter(s => m[s] && m[s].length).map(s => `${m[s].length} × ${NAMES[s]}`).join(', ');
  render();
  $('#imp').innerHTML = `<div class="fb ok"><b>${esc(m.title)}</b> ist ${old ? 'aktualisiert' : 'importiert'}: ${n}. <a href="#/modul/${m.id}">Jetzt öffnen</a></div>`;
}
function restore(b, fail) {
  if (!b.data || typeof b.data !== 'object') return fail(['Die Sicherung ist beschädigt.']);
  const okKey = /^(p|voc|mail|mod|exam|subj|done|todo|set):[\w:.-]+$/;
  const list = Object.entries(b.data).filter(([k]) => okKey.test(k));
  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const okVal = (k, v) => {
    const [t, r] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    if (t === 'mod') return validateModule(v).length === 0 && v.id === r;
    if (t === 'set') return !!VALID[r] && VALID[r](v);
    if (t === 'exam') return obj(v) && isDate(v.date) && typeof v.title === 'string' && /^[a-z0-9-]+$/.test(v.subject) && [v.mod, v.grade].every(x => x == null || typeof x === 'string');
    if (t === 'subj') return obj(v) && typeof v.name === 'string';
    if (t === 'voc') return obj(v) && typeof v.de === 'string' && typeof v.en === 'string';
    if (t === 'todo') return obj(v) && isDate(v.date) && typeof v.text === 'string';
    if (t === 'mail') return obj(v) && typeof v.text === 'string' && Array.isArray(v.c);
    if (t === 'p') return obj(v) && (v.due === undefined || (isDate(v.due) && Number.isInteger(v.box)));
    return v === 1 || v === true;
  };
  for (const [k, v] of list) { let ok = false; try { ok = okVal(k, v); } catch { /* ungültig */ } if (!ok) return fail([`Der Eintrag „${k}“ in der Sicherung ist ungültig. Es wurde nichts geändert.`]); }
  if (!confirm(`${list.length} Einträge aus der Sicherung übernehmen? Gleiche Einträge werden überschrieben.`)) return;
  list.forEach(([k, v]) => Store.set(k, v)); render(); toast('Sicherung übernommen');
}
function examRow(e, past) {
  const m = modulesOf(e.subject);
  return `<li><form data-form="examdate" data-id="${esc(e.id)}" class="row"><span>${esc(e.title)}</span><input type="date" name="d" value="${esc(e.date)}" aria-label="Datum ${esc(e.title)}" data-in="examdate">${past
    ? `<input name="g" class="grade" value="${esc(e.grade)}" placeholder="Note" maxlength="6" autocomplete="off" aria-label="Note ${esc(e.title)}" data-in="grade">`
    : m.length > 1 ? `<select name="m" class="wide" aria-label="Lernmodul für ${esc(e.title)}" data-in="exammod"><option value="">Lernmodul automatisch wählen</option>${m.map(x => `<option value="${esc(x.id)}" ${x.id === e.mod ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : ''}</form>${btn('delexam', '×', 'ghost small', { id: e.id }).replace('<button', '<button aria-label="Klausur löschen"')}</li>`;
}
function vMore() {
  const next = exams().filter(e => e.date >= today()), past = exams().filter(e => e.date < today()).reverse();
  const s = settings(), c = Sync.cfg(), se = Sync.session();
  const wd = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  return head('Mehr') + `
  <section class="panel"><h2>Abgleich zwischen Handy und Laptop</h2><p id="syncline"></p>
  ${!c ? '<p>Noch nicht eingerichtet. Die Schritte stehen in der Datei ANLEITUNG.md. Bis dahin bleibt alles auf diesem Gerät gespeichert.</p>' : se
    ? `<p>Angemeldet als <b>${esc(se.email)}</b></p><div class="row">${btn('syncnow', 'Jetzt abgleichen', 'main')}${btn('logout', 'Abmelden')}</div>`
    : `<form data-form="login" class="col"><label>E-Mail<input name="e" type="email" autocomplete="username" required></label><label>Passwort<input name="p" type="password" autocomplete="current-password" required></label><button class="btn main">Anmelden</button><p id="loginmsg" role="alert"></p></form>`}
  ${se || Sync.checkUrl(((window.LERN_CONFIG || {}).url || '').trim()) ? '' : `<details><summary>Supabase-Verbindung ${c ? 'ändern' : 'eintragen'}</summary><form data-form="cfg" class="col"><label>Projekt-URL<input name="u" value="${esc(c ? c.url : '')}" placeholder="https://….supabase.co" required></label><label>Publishable Key<input name="k" value="${esc(c ? c.key : '')}" placeholder="sb_publishable_…" required autocomplete="off"></label><button class="btn">Speichern</button></form></details>`}</section>
  <section class="panel"><h2>Klausuren</h2><ul class="list">${next.map(e => examRow(e)).join('') || '<li class="muted">Keine anstehende Klausur eingetragen.</li>'}</ul>
  <form data-form="exam" class="row"><select name="s" aria-label="Fach">${subjects().map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><input name="o" aria-label="Thema oder Lehrer, freiwillig" placeholder="Thema oder Lehrer (freiwillig)" maxlength="60" autocomplete="off"><input type="date" name="d" aria-label="Datum" required><button class="btn">Eintragen</button></form><p class="muted">Fehlt ein Fach? Unter <a href="#/faecher">Fächer</a> ganz unten kannst du es anlegen.</p>${past.length ? `<h3>Vorbei</h3><ul class="list">${past.map(e => examRow(e, true)).join('')}</ul>` : ''}</section>
  <section class="panel"><h2>Meine Lernzeiten</h2><form data-form="week"><div class="wk">${[1, 2, 3, 4, 5, 6, 0].map(i => `<label>${wd[i]}<input type="number" name="w${i}" min="0" max="240" step="5" value="${s.week[i]}"></label>`).join('')}</div><p class="muted">Minuten pro Tag in der Projektphase. 0 bedeutet lernfrei.</p>
  <div class="row"><label>Abends ab <input type="time" name="t" value="${esc(s.time)}"></label><label>Abschlussprüfung ab <input type="date" name="f" value="${esc(s.final)}" required></label></div><button class="btn">Speichern</button></form></section>
  <section class="panel"><h2>Sicherung</h2><p>Lade ab und zu eine Kopie herunter. Zurückspielen geht über „Import“.</p><p class="muted">Letzte Sicherung auf diesem Gerät: ${Local.get('backup') ? fmtDate(Local.get('backup')) : 'noch keine'}</p>${btn('backup', 'Sicherung herunterladen')}</section>`;
}
function paintSync(st) {
  const e = $('#sync'); e.dataset.s = st.state; e.textContent = { off: 'Nur dieses Gerät', login: 'Anmelden', offline: 'Offline gespeichert', busy: 'Gleicht ab …', ok: 'Synchronisiert', error: 'Abgleich-Fehler' }[st.state];
  const l = $('#syncline'); if (l) l.textContent = st.msg;
}

/* ---------- Steuerung ---------- */
let route = '', sent = null;
function render(keepScroll = true) {
  const parts = (location.hash.slice(2) || 'heute').split('/').map(x => { try { return decodeURIComponent(x); } catch { return ''; } });
  if (location.hash !== route) { ui = {}; route = location.hash; keepScroll = false; }
  const [a, b, c, d] = parts;
  let h;
  if (a === 'faecher') h = vSubjects();
  else if (a === 'fach') h = vSubject(b);
  else if (a === 'modul') h = vModule(b);
  else if (a === 'import') h = vImport();
  else if (a === 'mehr') h = vMore();
  else if (a === 'vok') h = vVok(b);
  else if (a === 's' && VIEW[c]) {
    const sc = scopeOf(b), raw = ['weak', 'exam'].includes(c) ? sc.mods : pick(items(sc.mods, c), d, c);
    ui.src = ui.src || raw;
    const l = ['mc', 'cards'].includes(c) ? ui.src : raw;
    const s = ui.src; h = head(NAMES[c], esc(sc.title), c === 'emails' && d ? link(b, 'emails') : sc.back) + (raw.length || ui.q || ui.c ? VIEW[c](l, d, b) : empty('Hier gibt es noch nichts zu üben.'));
    ui.src = s;
  }
  else h = vHome();
  const y = scrollY, same = keepScroll;
  // Angefangene Eingaben und den Tastatur-Fokus beim Neuzeichnen behalten
  const fkey = i => { const f = i.closest('form'); return f ? [f.dataset.form, f.dataset.m, f.dataset.id, i.name].join('|') : ''; };
  const fields = () => [...main.querySelectorAll('form input[name],form textarea[name]')].filter(i => i.type !== 'file');
  const kept = same ? fields().filter(i => i.value !== i.defaultValue && i.closest('form') !== sent).map(i => [fkey(i), i.value]) : [];
  const act = document.activeElement, sig = same && act && act.dataset && act.dataset.act ? JSON.stringify(act.dataset) : '';
  main.innerHTML = h;
  if (kept.length) fields().forEach(i => { const k = kept.find(x => x[0] === fkey(i)); if (k) i.value = k[1]; });
  if (sig) { const b = [...main.querySelectorAll('[data-act]')].find(x => JSON.stringify(x.dataset) === sig); if (b) b.focus({ preventScroll: true }); }
  const tab = a === 's' ? (scopeOf(b).mods.every(m => m.subject === 'englisch') ? 'englisch' : 'faecher') : a === 'vok' || a === 'fach' && b === 'englisch' ? 'englisch' : ['fach', 'modul'].includes(a) ? 'faecher' : ['import', 'mehr', 'faecher'].includes(a) ? a : 'heute';
  document.querySelectorAll('#nav a').forEach(x => x.dataset.tab === tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  document.title = (main.querySelector('h1') || {}).textContent + ' · Techniker-Lern-App';
  scrollTo(0, keepScroll ? y : 0);
  paintSync(Sync.st); runTimer();
  if (a === 'vok') vokAfter();
}
const setExam = (id, f) => { const x = Local.get('x:' + id); f(x); Local.set('x:' + id, x); };

const ACT = {
  ...VOK_ACT,
  mode(d) { Store.set('set:mode', d.v); render(); },
  day(d) { selDay = d.v; render(); },
  done(d) { Store.set(d.key, Store.get(d.key) ? null : 1); render(); },
  deltodo(d) { Store.set('todo:' + d.id, null); render(); },
  topic(d) { const x = { m: d.m, id: d.id }; Store.set(pkey('topics', x), credit('topics', x) ? null : { r: 'ok', n: 1 }); render(); },
  answer(d) {
    const x = ui.q[ui.i]; ui.ans = +d.o; const ok = ui.ans === x.correct;
    if (ok) ui.good++;
    mark(ui.sec, x, ok ? 'ok' : 'no'); render();
  },
  next() { ui.i++; ui.ans = undefined; render(false); },
  restart() { const s = ui.src; ui = {}; ui.src = s; render(false); },
  readq(d) {
    const r = modules().find(m => m.id === d.m).reading.find(x => x.id === d.id);
    ui = { rq: 1, text: r.text, sec: 'reading-q', q: r.questions.map(x => ({ ...x, m: d.m, order: shuffle(x.options.map((_, i) => i)) })), i: 0, good: 0, src: ui.src }; render(false);
  },
  flip() { ui.open = true; render(); },
  rev() { ui.rev = !ui.rev; ui.open = false; render(); },
  card(d) {
    const x = ui.c.shift(), p = prog('cards', x) || { box: 0 };
    if (d.r === 'ok') {
      // nur fällige oder neue Karten steigen auf, Zusatzrunden verschieben den Plan nicht
      if (!p.due || p.due <= today()) { const box = Math.min(6, p.box + 1); Store.set(pkey('cards', x), { f: p.f || today(), box, due: addDays(today(), BOX_DAYS[box]) }); }
      ui.known++;
    } else { Store.set(pkey('cards', x), { f: p.f || today(), box: 0, due: today() }); ui.c.splice(Math.min(3, ui.c.length), 0, x); }
    ui.open = false; render();
  },
  cardsall() {
    const l = ui.src, n = newCards(l).slice(0, 10); ui = { c: n.length ? n : shuffle(l), open: false, known: 0, all: l, rev: ui.rev, src: l }; render(false);
  },
  rate(d) { mark('tasks', { m: d.m, id: d.id }, d.r); document.querySelectorAll(`[data-act=rate][data-m="${d.m}"][data-id="${d.id}"]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.r === d.r)); toast('Gespeichert'); },
  mailcheck(d) { const s = Store.get(d.key) || { text: '', c: [], done: false }, i = +d.i; Store.set(d.key, { ...s, c: s.c.includes(i) ? s.c.filter(x => x !== i) : [...s.c, i] }); render(); },
  maildone(d) { const s = Store.get(d.key) || { text: '', c: [], done: false }; Store.set(d.key, { ...s, done: !s.done }); render(); },
  async copymail(d) {
    const text = $('#mail').value;
    if (!text.trim()) return toast('Schreibe zuerst deine E-Mail');
    if (await copy(mailPrompt(findMail(d.m, d.id), text))) toast('Kopiert. Jetzt in Claude oder Gemini einfügen.');
  },
  async copyprompt() { if (await copy(AI_PROMPT)) toast('Auftrag kopiert'); },
  xstart(d) { Local.set('x:' + d.id, { start: Date.now(), a: {}, p: {} }); render(false); },
  xans(d) { setExam(d.id, x => { x.a[d.q] = +d.o; }); render(); },
  xend(d) {
    const m = modules().find(y => y.id === d.id), x = Local.get('x:' + d.id), open = (m.exam.mc || []).filter(q => x.a[q] === undefined).length;
    if (!confirm(open ? `${open} Fragen sind noch offen. Trotzdem abgeben?` : 'Jetzt abgeben?')) return;
    (m.exam.mc || []).forEach(q => mark('mc', { m: m.id, id: q }, x.a[q] === m.mc.find(y => y.id === q).correct ? 'ok' : 'no'));
    setExam(d.id, y => { y.end = Date.now(); }); render(false);
  },
  xreset(d) { Local.set('x:' + d.id, null); render(false); },
  delmod(d) { if (confirm('Dieses Modul auf allen Geräten löschen? Dein Lernstand dazu bleibt gespeichert.')) { const s = Store.get('mod:' + d.id).subject; Store.set('mod:' + d.id, null); location.hash = '#/fach/' + s; } },
  delexam(d) { if (confirm('Diese Klausur löschen?')) { Store.set('exam:' + d.id, null); render(); } },
  syncnow() { Sync.now(); }, logout() { Sync.logout(); render(); },
  async backup() {
    const data = {}; for (const p of ['p:', 'voc:', 'mail:', 'mod:', 'exam:', 'subj:', 'done:', 'todo:', 'set:']) Store.list(p).forEach(([k, v]) => { data[p + k] = v; });
    const name = `lernapp-sicherung-${today()}.json`, json = JSON.stringify({ schema: 'techniker-backup/1', date: today(), data });
    const file = new File([json], name, { type: 'application/json' });
    const done = () => { Local.set('backup', today()); render(); };
    // iPhone: Teilen-Menü, dort „In Dateien sichern“
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return done(); } catch (e) { if (e.name === 'AbortError') return; }
    }
    const u = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = u; a.download = name; a.click(); done(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = s => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/[.,!?]+$/, '').replace(/\s+/g, ' ').trim();
const FORM = {
  ...VOK_FORM,
  todo(f) { const t = f.t.value.trim(); if (t) { Store.set('todo:' + uid(), { date: selDay, text: t }); render(); } },
  subject(f) {
    const n = f.n.value.trim(), id = n.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    if (!id) return toast('Bitte einen Namen eingeben'); if (subjects().some(s => s.id === id)) return toast('Das Fach gibt es schon');
    Store.set('subj:' + id, { name: n }); render(); toast('Fach angelegt');
  },
  import(f) { doImport(f.j.value); },
  cloze(f) {
    const { m, id } = f.dataset, x = modules().find(y => y.id === m).cloze.find(y => y.id === id);
    const ans = [...x.text.matchAll(/\{\{(.+?)\}\}/g)].map(a => a[1].split('|').map(norm)), v = ans.map((_, i) => f['g' + i].value), ok = v.map((t, i) => ans[i].includes(norm(t)));
    ui.z[m + ':' + id] = { v, ok }; mark('cloze', { m, id }, ok.every(Boolean) ? 'ok' : 'no');
    render();
  },
  async login(f) {
    const b = f.querySelector('button'), msg = $('#loginmsg'); b.disabled = true; msg.textContent = '';
    try { await Sync.login(f.e.value.trim(), f.p.value); render(); }
    catch (e) { b.disabled = false; msg.textContent = e instanceof TypeError ? 'Server nicht erreichbar. Stimmt die Projekt-URL?' : e.name === 'TimeoutError' ? 'Der Server antwortet nicht. Bitte später noch einmal versuchen.' : /invalid login/i.test(e.message) ? 'E-Mail oder Passwort stimmt nicht.' : /not confirmed/i.test(e.message) ? 'Der Benutzer ist in Supabase noch nicht bestätigt (Auto Confirm).' : /api key/i.test(e.message) ? 'Der Publishable Key in config.js stimmt nicht.' : e.message; }
  },
  cfg(f) {
    const url = Sync.checkUrl(f.u.value.trim()), key = f.k.value.trim();
    if (!url) return toast('Die URL muss auf .supabase.co enden');
    if (/^sb_secret_/.test(key)) return toast('Das ist der geheime Schlüssel. Bitte den Publishable Key nehmen.');
    Local.set('cfg', { url, key }); Sync.now(); render(); toast('Gespeichert');
  },
  exam(f) { Store.set('exam:' + uid(), { subject: f.s.value, title: 'Klausur ' + subject(f.s.value).name + (f.o.value.trim() ? ': ' + f.o.value.trim() : ''), date: f.d.value }); f.reset(); render(); toast('Klausur eingetragen'); },
  week(f) { Store.set('set:week', [0, 1, 2, 3, 4, 5, 6].map(i => Math.max(0, Math.min(240, +f['w' + i].value || 0)))); if (f.t.value) Store.set('set:time', f.t.value); Store.set('set:final', f.f.value); toast('Gespeichert'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](b.dataset); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (f) { e.preventDefault(); sent = f; if (FORM[f.dataset.form]) FORM[f.dataset.form](f); sent = null; } });
document.addEventListener('input', e => {
  const d = e.target.dataset;
  if (d.in === 'mail') { const s = Store.get(d.key) || { c: [], done: false }; Store.set(d.key, { ...s, text: e.target.value }); $('#hints').innerHTML = mailHints(e.target.value); }
  if (d.in === 'xpts') { const v = Math.max(0, Math.min(+d.max, +e.target.value || 0)); setExam(d.id, x => { x.p[d.t] = v; }); $('#xpts').textContent = Object.values(Local.get('x:' + d.id).p).reduce((a, b) => a + b, 0); }
});
document.addEventListener('change', async e => {
  const d = e.target.dataset;
  if (d.in === 'examdate' && e.target.value) { const id = e.target.closest('form').dataset.id; Store.set('exam:' + id, { ...Store.get('exam:' + id), date: e.target.value }); toast('Datum gespeichert'); }
  if (d.in === 'grade') { const id = e.target.closest('form').dataset.id; Store.set('exam:' + id, { ...Store.get('exam:' + id), grade: e.target.value.trim() }); toast('Note gespeichert'); }
  if (d.in === 'vokset') { Local.set('vokset', e.target.value); render(); }
  if (d.in === 'exammod') {
    const id = e.target.closest('form').dataset.id; Store.set('exam:' + id, { ...Store.get('exam:' + id), mod: e.target.value });
    Store.list('done:x:' + id + ':').forEach(([k]) => Store.set('done:x:' + id + ':' + k, null)); // Haken gehören zum alten Plan
    toast('Lernmodul gespeichert');
  }
  if (d.in === 'file' && e.target.files[0]) doImport(await e.target.files[0].text());
});
addEventListener('hashchange', () => render());
Sync.onStatus(paintSync);
const refresh = () => {
  // nicht mitten in einer Übung oder beim Tippen neu zeichnen
  const typing = document.activeElement && document.activeElement.matches('input,textarea,select');
  if (!typing && (!/^#\/(s|vok)\/./.test(location.hash) || /\/emails/.test(location.hash))) render();
};
Sync.onPulled(refresh); Store.onExternal(refresh);
let lastDay = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== lastDay) { if (selDay === lastDay) selDay = today(); lastDay = today(); if (/^(#\/(heute)?)?$/.test(location.hash)) render(); } });
render(); Sync.now();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
