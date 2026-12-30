'use strict';
/* Datum, Fächer und Tagesplan */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = s => new Date(s + 'T12:00:00');
const today = () => iso(new Date());
const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const fmtDate = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => day(s).toLocaleDateString('de-DE', o);
const monday = s => addDays(s, -((day(s).getDay() + 6) % 7));

const DEFAULT_SUBJECTS = [
  { id: 'englisch', name: 'Englisch', area: 'Dauer-Fokus' },
  { id: 'ek', code: 'EKPB', name: 'Entwicklung & Konstruktion', area: 'Prüfungsbereiche', info: 'Technische Mechanik, Festigkeit, Maschinenelemente, CAD, Zeichnungen' },
  { id: 'hp', code: 'HPBM', name: 'Herstellen von Produkten', area: 'Prüfungsbereiche', info: 'Fertigungstechnik, CNC, Schweißen, Werkstoffe, Produktionsplanung' },
  { id: 'bm', code: 'BEMA', name: 'Betriebliches Management', area: 'Prüfungsbereiche', info: 'Kostenrechnung, Investition, Personal, QM/ISO, Prozesse' },
  { id: 'robotik', code: 'HPBM', name: 'Robotik', area: 'Weitere Fächer' },
  { id: 'cnc', name: 'CNC-Technik / Fertigungstechnik', area: 'Weitere Fächer' },
  { id: 'cad', name: 'Rechnergestütztes Konstruieren', area: 'Weitere Fächer', info: 'CAD' },
  { id: 'mathe', code: 'FHR', name: 'Mathematik', area: 'Weitere Fächer' },
  { id: 'deutsch', name: 'Deutsch / Kommunikation', area: 'Weitere Fächer' },
  { id: 'bpw', code: 'BPWI', name: 'Betriebs- und Personalwirtschaft', area: 'Weitere Fächer' },
  { id: 'politik', name: 'Politik', area: 'Weitere Fächer' },
  { id: 'dv', code: 'DV', name: 'Datenverarbeitung', area: 'Weitere Fächer' }
];
// Schulkürzel steht überall hinter dem Fachnamen, base ist der Name ohne Kürzel
DEFAULT_SUBJECTS.forEach(s => { s.base = s.name; if (s.code) s.name += ` (${s.code})`; });
const subjects = () => {
  const own = Store.list('subj:').map(([id, s]) => ({ id, name: s.name, area: 'Weitere Fächer' }));
  return [...DEFAULT_SUBJECTS, ...own.filter(o => !DEFAULT_SUBJECTS.some(d => d.id === o.id))];
};
const subject = id => subjects().find(s => s.id === id) || { id, name: id, area: 'Weitere Fächer' };
const modules = () => {
  const own = Store.list('mod:').map(([, m]) => m);
  return [...(window.LERN_BUILTIN || []).filter(b => !own.some(o => o.id === b.id)), ...own];
};
const modulesOf = sid => modules().filter(m => m.subject === sid);

const DEFAULT_WEEK = [45, 25, 15, 25, 15, 20, 45]; // So, Mo … Sa in Minuten
// Prüft auch Werte aus Sicherungen, damit ein defekter Eintrag die App nicht blockiert
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const VALID = {
  mode: v => ['projekt', 'sprint', 'endspurt'].includes(v),
  week: v => Array.isArray(v) && v.length === 7 && v.every(n => Number.isFinite(n) && n >= 0),
  time: v => /^\d{2}:\d{2}$/.test(v), final: isDate
};
const setting = (k, def) => { const v = Store.get('set:' + k); return v !== null && VALID[k](v) ? v : def; };
const settings = () => ({
  mode: setting('mode', 'projekt'), week: setting('week', DEFAULT_WEEK),
  time: setting('time', '20:30'), final: setting('final', '2027-05-31')
});
const examTitle = e => { const s = subject(e.subject), t = String(e.title); return s.base && !t.includes(s.name) ? t.replace(s.base, () => s.name) : t; };
const exams = () => Store.list('exam:').filter(([, e]) => e && isDate(e.date)).map(([id, e]) => ({ id, ...e, title: examTitle(e) })).sort((a, b) => a.date.localeCompare(b.date));
const nextExam = from => exams().find(e => e.date >= from);

const link = (scope, sec, ids) => `#/s/${scope}/${sec}${ids && ids.length ? '/' + ids.join(',') : ''}`;

function sprintDay(e, n) {
  const mod = modulesOf(e.subject).filter(m => m.plan && m.plan.length).sort((a, b) => (b.examDate === e.date) - (a.examDate === e.date))[0];
  const sid = e.subject, name = subject(sid).name;
  const p = mod && mod.plan.find(x => x.day === n);
  const items = p ? p.items : [
    null,
    [['Themenliste durchgehen, Lücken markieren', 'topics', 20], ['Spickzettel lesen', 'summary', 25]],
    [['Karteikarten: erste Runde', 'cards', 20], ['Fragen üben', 'mc', 25]],
    [['Rechen- und Praxisaufgaben', 'tasks', 45], ['Karteikarten', 'cards', 10]],
    [['Aufgaben ohne Hilfe wiederholen', 'tasks', 45], ['Fragen üben', 'mc', 15]],
    [['Schwächen gezielt üben', 'weak', 40], ['Karteikarten', 'cards', 10]],
    [['Probeklausur oder Altklausur unter Zeitdruck', 'tasks', 80]],
    [['Nur Schwächen wiederholen', 'weak', 30], ['Spickzettel ein letztes Mal lesen', 'summary', 15]]
  ][n].map(([text, section, minutes]) => ({ text, section, minutes }));
  const scope = p ? 'm:' + mod.id : 'f:' + sid;
  return {
    title: `${name}, Tag ${n}` + (p ? ': ' + p.title : ''),
    tasks: items.map((x, i) => ({ key: `done:x:${e.id}:${n}:${i}`, title: x.text, min: x.minutes, sub: name, href: x.section ? link(scope, x.section, x.ids) : null }))
  };
}

function planFor(date) {
  const { mode, week, final } = settings();
  const wd = day(date).getDay(), mins = week[wd];
  const wk = Math.floor(diff('2026-01-05', date) / 7);
  const en = 'f:englisch';
  const T = (id, title, min, sub, href) => ({ key: `done:${date}:${mode}:${id}`, title, min, sub, href });
  const mails = modulesOf('englisch').flatMap(m => (m.emails || []).map(e => ({ ...e, m: m.id })));
  const mail = k => {
    if (!mails.length) return ['E-Mail schreiben', link(en, 'emails')];
    const x = mails[((k % mails.length) + mails.length) % mails.length];
    return ['E-Mail schreiben: ' + x.title, link('m:' + x.m, 'emails', [x.id])];
  };
  let title = '', tasks = [], note = '';
  const english = () => {
    if (!mins) return [];
    const c = Math.min(10, mins), rest = mins - c;
    const cards = T('cards', 'Fällige Vokabeln wiederholen', c, 'Englisch', link(en, 'cards'));
    if (rest < 5) return [cards];
    const m1 = mail(wk * 2), m2 = mail(wk * 2 + 1);
    const main = {
      1: T('mail', m1[0], rest, 'Englisch', m1[1]),
      2: T('cloze', 'Lückentexte: Passiv und If-Sätze', rest, 'Englisch', link(en, 'cloze')),
      3: T('fix', 'E-Mail vom Montag mit KI-Korrektur verbessern', rest, 'Englisch', m1[1]),
      4: T('sum', 'Redemittel und Regeln lesen', rest, 'Englisch', link(en, 'summary')),
      5: T('cloze', 'Lückentexte: Zeitformen und E-Mail-Sprache', rest, 'Englisch', link(en, 'cloze')),
      6: T('mail', m2[0], rest, 'Englisch', m2[1]),
      0: T('read', 'Lesen oder Mediation üben', rest, 'Englisch', link(en, 'reading'))
    }[wd];
    return [cards, main];
  };

  if (mode === 'projekt') {
    title = wd === 0 || wd === 6 ? 'Wochenend-Block Englisch' : 'Englisch am Abend';
    tasks = english();
    if (!tasks.length) note = 'Heute ist lernfrei.';
  } else if (mode === 'sprint') {
    const e = nextExam(date);
    if (!e) { title = 'Klausur-Sprint'; note = 'Es ist keine Klausur eingetragen. Trage unter „Mehr“ eine ein.'; tasks = english(); }
    else {
      const left = diff(date, e.date), name = subject(e.subject).name;
      if (left === 0) { title = 'Klausurtag: ' + name; tasks = [T('last', 'Spickzettel noch einmal ruhig lesen', 10, name, link('f:' + e.subject, 'summary'))]; note = 'Viel Erfolg!'; }
      else if (left > 7) { title = `Sprint für ${name} startet am ${fmtDate(addDays(e.date, -7), { day: 'numeric', month: 'long' })}`; tasks = english(); }
      else { const s = sprintDay(e, 8 - left); title = s.title; tasks = [...s.tasks, T('cards', 'Fällige Vokabeln wiederholen', 10, 'Englisch', link(en, 'cards'))]; }
    }
  } else {
    const left = diff(date, final), rot = [null, 'ek', 'hp', 'bm', 'ek', 'hp', ['bm', 'ek', 'hp'][((wk % 3) + 3) % 3], null][wd === 0 ? 7 : wd];
    const phase = left < 0 ? 0 : left <= 7 ? 3 : left <= 28 ? 2 : 1;
    title = ['Prüfung vorbei', 'Phase 1: Stoff auffrischen', 'Phase 2: Aufgaben und Altklausuren', 'Phase 3: nur noch Schwächen'][phase];
    if (phase) {
      const m = Math.max(30, mins);
      if (rot) {
        const n = subject(rot).name, sc = 'f:' + rot;
        if (wd === 6 && phase < 3) tasks.push(T('exam', 'Altklausur unter Zeitdruck', 90, n, link(sc, 'tasks')));
        else if (phase === 1) tasks.push(T('sum', 'Spickzettel und Themenliste', Math.round(m / 2), n, link(sc, 'summary')), T('mc', 'Fragen üben', Math.round(m / 2), n, link(sc, 'mc')));
        else if (phase === 2) tasks.push(T('task', 'Aufgaben mit Lösungsweg', m, n, link(sc, 'tasks')));
        else tasks.push(T('weak', 'Schwächen wiederholen', m, n, link(sc, 'weak')));
      } else tasks.push(T('weak', 'Wochenrückblick: Schwächen aller drei Bereiche', 45, 'Prüfungsbereiche', '#/faecher'));
      const e = mail(wk);
      tasks.push(wd === 3 || wd === 0 ? T('mail', e[0], 20, 'Englisch', e[1]) : T('cards', 'Fällige Vokabeln wiederholen', 10, 'Englisch', link(en, 'cards')));
    }
  }
  const own = Store.list('todo:').filter(([, t]) => t.date === date).map(([id, t]) => ({ key: 'done:todo:' + id, title: t.text, own: id }));
  return { title, note, tasks: [...tasks, ...own] };
}

/* Offene Sprint-Aufgaben von früheren Tagen */
function sprintBacklog(date) {
  if (settings().mode !== 'sprint') return [];
  const e = nextExam(date); if (!e) return [];
  const left = diff(date, e.date); if (left > 6 || left < 1) return [];
  const out = [];
  for (let n = 1; n < 8 - left; n++) sprintDay(e, n).tasks.forEach(t => { if (!Store.get(t.key)) out.push({ ...t, sub: 'Tag ' + n }); });
  return out;
}
