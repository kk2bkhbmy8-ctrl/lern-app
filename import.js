'use strict';
/* Prüfen und Einlesen von Lernmodulen (Format techniker-lernmodul/1) */
const SECTIONS = ['topics', 'summary', 'mc', 'cards', 'tasks', 'cloze', 'reading', 'emails', 'exam', 'weak'];

function parseModule(raw) {
  let s = raw.replace(/^\uFEFF/, '').trim();
  const f = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (f) s = f[1].trim();
  else if (!/^[{[]/.test(s) || !/[}\]]$/.test(s)) { const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a >= 0 && b > a) s = s.slice(a, b + 1); } // Text drumherum
  if (!s) throw new Error('Das Feld ist leer.');
  let d;
  try { d = JSON.parse(s); } catch (e) {
    throw new Error('Das ist kein gültiges JSON. Meist fehlt der Anfang oder das Ende beim Kopieren. (' + e.message + ')');
  }
  return d;
}

function validateModule(m) {
  const err = [];
  const add = t => { if (err.length < 12) err.push(t); };
  const ID = /^[a-z0-9][a-z0-9-]*$/;
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  const str = (o, k, where, need = true) => {
    if (o[k] === undefined) { if (need) add(`${where}: „${k}“ fehlt`); }
    else if (typeof o[k] !== 'string' || (need && !o[k].trim())) add(`${where}: „${k}“ muss Text sein`);
  };
  const strs = (o, k, where) => { if (o[k] !== undefined && (!Array.isArray(o[k]) || o[k].some(x => typeof x !== 'string'))) add(`${where}: „${k}“ muss eine Liste aus Texten sein`); };
  const num = (o, k, where) => { if (o[k] !== undefined && typeof o[k] !== 'number') add(`${where}: „${k}“ muss eine Zahl sein`); };
  if (!isObj(m)) return ['Es wird ein einzelnes Modul { … } erwartet.'];
  if (m.schema !== 'techniker-lernmodul/1') add('„schema“ muss "techniker-lernmodul/1" sein');
  for (const k of ['id', 'subject']) if (typeof m[k] !== 'string' || !ID.test(m[k]) || m[k].length > 60) add(`„${k}“: nur Kleinbuchstaben, Ziffern und Bindestrich`);
  str(m, 'title', 'Modul'); str(m, 'description', 'Modul', false); str(m, 'subjectName', 'Modul', false);
  if (m.examDate !== undefined && (typeof m.examDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(m.examDate) || isNaN(Date.parse(m.examDate)))) add('„examDate“ muss so aussehen: 2027-01-08');

  const list = (k, fn, needId = true) => {
    if (m[k] === undefined) return;
    if (!Array.isArray(m[k])) return add(`„${k}“ muss eine Liste sein`);
    const seen = new Set();
    m[k].forEach((x, i) => {
      const w = `${k}, Nr. ${i + 1}`;
      if (!isObj(x)) return add(`${w}: muss ein Objekt sein`);
      if (needId) {
        if (typeof x.id !== 'string' || !ID.test(x.id) || x.id.length > 60) add(`${w}: „id“ fehlt oder ist ungültig`);
        else if (seen.has(x.id)) add(`${w}: „id“ ${x.id} kommt doppelt vor`);
        seen.add(x.id);
      }
      fn(x, w);
    });
  };
  const mc = (x, w) => {
    str(x, 'q', w); str(x, 'explain', w); str(x, 'code', w, false);
    if (!Array.isArray(x.options) || x.options.length < 2 || x.options.some(o => typeof o !== 'string')) add(`${w}: mindestens 2 Antworten nötig`);
    else if (!Number.isInteger(x.correct) || x.correct < 0 || x.correct >= x.options.length) add(`${w}: „correct“ passt nicht (gezählt wird ab 0)`);
  };
  list('topics', (x, w) => { str(x, 'title', w); str(x, 'detail', w, false); if (x.priority !== undefined && ![1, 2, 3].includes(x.priority)) add(`${w}: „priority“ ist 1, 2 oder 3`); });
  list('summary', (x, w) => { str(x, 'title', w); str(x, 'code', w, false); strs(x, 'points', w); if (x.kind !== undefined && !['wissen', 'formel', 'falle'].includes(x.kind)) add(`${w}: „kind“ ist wissen, formel oder falle`); }, false);
  list('mc', mc);
  list('cards', (x, w) => { str(x, 'front', w); str(x, 'back', w); str(x, 'group', w, false); str(x, 'ex', w, false); strs(x, 'accept', w); });
  list('tasks', (x, w) => {
    ['title', 'q'].forEach(k => str(x, k, w)); ['code', 'result'].forEach(k => str(x, k, w, false)); num(x, 'points', w); num(x, 'minutes', w);
    if (!Array.isArray(x.steps) || !x.steps.length || x.steps.some(s => !isObj(s) || typeof s.text !== 'string' || (s.code !== undefined && typeof s.code !== 'string'))) add(`${w}: „steps“ braucht Schritte mit „text“`);
  });
  list('cloze', (x, w) => { str(x, 'text', w); str(x, 'explain', w, false); str(x, 'group', w, false); if (typeof x.text === 'string' && !/\{\{.+?\}\}/.test(x.text)) add(`${w}: keine Lücke {{…}} gefunden`); });
  const qids = new Set();
  list('reading', (x, w) => {
    str(x, 'title', w); str(x, 'text', w);
    if (!Array.isArray(x.questions)) return add(`${w}: „questions“ fehlt`);
    x.questions.forEach((q, i) => {
      const ww = `${w}, Frage ${i + 1}`;
      if (!isObj(q)) return add(`${ww}: ungültig`);
      if (typeof q.id !== 'string' || !ID.test(q.id) || qids.has(q.id)) add(`${ww}: „id“ fehlt oder ist doppelt`);
      qids.add(q.id); mc(q, ww);
    });
  });
  list('emails', (x, w) => { ['type', 'title', 'situation'].forEach(k => str(x, k, w)); str(x, 'sample', w, false); ['points', 'checklist', 'phrases'].forEach(k => strs(x, k, w)); });
  list('plan', (x, w) => {
    str(x, 'title', w);
    if (!Number.isInteger(x.day) || x.day < 1 || x.day > 7) add(`${w}: „day“ muss 1 bis 7 sein`);
    if (!Array.isArray(x.items)) return add(`${w}: „items“ fehlt`);
    x.items.forEach((it, i) => {
      if (!isObj(it) || typeof it.text !== 'string') return add(`${w}, Punkt ${i + 1}: „text“ fehlt`);
      num(it, 'minutes', w);
      if (it.section === undefined) return;
      if (!SECTIONS.includes(it.section)) return add(`${w}, Punkt ${i + 1}: Bereich „${it.section}“ gibt es nicht`);
      strs(it, 'ids', w);
      if (Array.isArray(it.ids)) for (const id of it.ids) if (!(m[it.section] || []).some(y => y.id === id)) add(`${w}, Punkt ${i + 1}: „${id}“ gibt es in ${it.section} nicht`);
    });
  }, false);
  if (!['topics', 'summary', 'mc', 'cards', 'tasks', 'cloze', 'reading', 'emails'].some(k => Array.isArray(m[k]) && m[k].length)) add('Das Modul enthält keine Inhalte');
  if (m.exam !== undefined) {
    if (!isObj(m.exam) || typeof m.exam.minutes !== 'number') add('„exam“ braucht „minutes“');
    else for (const k of ['mc', 'tasks']) { strs(m.exam, k, 'exam'); (Array.isArray(m.exam[k]) ? m.exam[k] : []).forEach(id => { if (!(m[k] || []).some(y => y.id === id)) add(`exam: „${id}“ gibt es in ${k} nicht`); }); }
  }
  return err;
}

const AI_PROMPT = `Erstelle aus meinen Unterlagen ein Lernmodul für meine Techniker-Lern-App (Maschinenbautechnik, NRW). Fach: [FACH]. Klausur am: [DATUM].
Wenn etwas fehlt oder unleserlich ist, frag kurz nach, statt zu raten. Gib am Ende nur EIN gültiges JSON in einem Codeblock aus.

Regeln:
- Alle "id" nur aus a-z, 0-9 und "-", innerhalb einer Liste eindeutig. "correct" zählt ab 0.
- subject: englisch, ek (Entwicklung & Konstruktion), hp (Herstellen von Produkten), bm (Betriebliches Management), robotik, cnc (CNC/Fertigungstechnik), cad (Rechnergestütztes Konstruieren), mathe, deutsch (Deutsch/Kommunikation), bpw, politik, dv. Neues Fach: eigenes Kürzel und "subjectName".
- In Texten sind nur **fett** und \`code\` erlaubt, Zeilenumbruch als \\n, kein HTML.
- 10-15 mc, 15-20 cards, 5-8 tasks mit vollständigem Lösungsweg, plan für 7 Tage (1-5 Stoff, 6 Probeklausur mit section "exam", 7 nur Schwächen mit section "weak").
- Englische Vokabeln in cards: front deutsch, back englisch, freiwillig "group" (Lektion), "accept" (Liste auch richtiger Wörter), "ex" (Beispielsatz, das Wort in {{...}}).
- Nicht benötigte Listen weglassen.

{
  "schema": "techniker-lernmodul/1",
  "id": "fach-thema",
  "subject": "hp",
  "title": "Titel",
  "description": "Ein Satz",
  "examDate": "2027-01-31",
  "topics": [{ "id": "t1", "title": "Thema", "priority": 1, "detail": "Was genau (1 = sehr wichtig, 3 = weniger)" }],
  "summary": [{ "title": "Überschrift", "kind": "wissen | formel | falle", "points": ["Punkt"], "code": "optional" }],
  "mc": [{ "id": "q1", "q": "Frage", "code": "optional", "options": ["A", "B", "C", "D"], "correct": 0, "explain": "Warum richtig" }],
  "cards": [{ "id": "k1", "front": "Begriff", "back": "Erklärung" }],
  "tasks": [{ "id": "a1", "title": "Titel", "points": 5, "minutes": 10, "q": "Aufgabe", "code": "optional", "steps": [{ "text": "Schritt", "code": "optional" }], "result": "Ergebnis" }],
  "cloze": [{ "id": "l1", "group": "Passive Voice", "text": "The part {{is checked|gets checked}} (check).", "explain": "Regel" }],
  "reading": [{ "id": "r1", "title": "Titel", "text": "Text", "questions": [{ "id": "r1a", "q": "Frage", "options": ["A", "B"], "correct": 0, "explain": "Warum" }] }],
  "emails": [{ "id": "e1", "type": "Inquiry", "title": "Titel", "situation": "Ausgangslage", "points": ["Inhaltspunkt"], "checklist": ["Prüfpunkt"], "phrases": ["Redemittel"], "sample": "Musterlösung" }],
  "plan": [{ "day": 1, "title": "Tagesthema", "items": [{ "text": "Was tun", "minutes": 20, "section": "tasks", "ids": ["a1"] }] }],
  "exam": { "minutes": 80, "mc": ["q1"], "tasks": ["a1"] }
}`;
