/* LiftLog — personal workout tracker. Offline-first (localStorage), optional Supabase sync via raw REST. */
'use strict';

/* ---------- utils ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayKey = (d = new Date()) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
const fmtClock = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; };
const fmtRest = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtNum = n => (Math.round(n * 10) / 10).toLocaleString();
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };
const e1rm = (w, r) => (w > 0 && r > 0) ? (r === 1 ? w : w * (1 + Math.min(r, 15) / 30)) : 0;
const animThumb = (id, cls = 'thumb', tap = true) => (window.ANIM && ANIM.has(id)) ? `<div class="anim-wrap ${cls}"${tap ? ` data-act="show-anim" data-id="${id}"` : ''}>${ANIM.svg(id)}</div>` : '';
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms); }

/* ---------- default data ---------- */
const DEFAULT_EXERCISES = [
  ['bench', 'Barbell Bench Press', 'Chest'], ['incline-db', 'Incline DB Press', 'Chest'], ['db-bench', 'DB Bench Press', 'Chest'],
  ['cable-fly', 'Cable Fly', 'Chest'], ['dips', 'Dips', 'Chest'],
  ['cs-row', 'Chest-Supported Row', 'Back'], ['bb-row', 'Barbell Row', 'Back'], ['cable-row', 'Seated Cable Row', 'Back'],
  ['pulldown', 'Lat Pulldown', 'Back'], ['pullup', 'Pull-Up', 'Back'], ['db-row', 'One-Arm DB Row', 'Back'],
  ['ohp', 'Overhead Press', 'Shoulders'], ['db-ohp', 'Seated DB Shoulder Press', 'Shoulders'], ['lat-raise', 'Lateral Raise', 'Shoulders'],
  ['rear-delt', 'Rear Delt Fly', 'Shoulders'], ['face-pull', 'Face Pull', 'Shoulders'],
  ['bb-curl', 'Barbell Curl', 'Arms'], ['db-curl', 'Incline DB Curl', 'Arms'], ['hammer', 'Hammer Curl', 'Arms'],
  ['pushdown', 'Triceps Pushdown', 'Arms'], ['oh-ext', 'Overhead Triceps Extension', 'Arms'], ['skull', 'Skull Crusher', 'Arms'],
  ['squat', 'Back Squat', 'Legs'], ['hack', 'Hack Squat', 'Legs'], ['leg-press', 'Leg Press', 'Legs'], ['rdl', 'Romanian Deadlift', 'Legs'],
  ['deadlift', 'Deadlift', 'Legs'], ['trap-dl', 'Trap Bar Deadlift', 'Legs'], ['bss', 'Bulgarian Split Squat', 'Legs'],
  ['leg-curl', 'Leg Curl', 'Legs'], ['leg-ext', 'Leg Extension', 'Legs'], ['hip-thrust', 'Hip Thrust', 'Legs'],
  ['calf', 'Standing Calf Raise', 'Legs'], ['seated-calf', 'Seated Calf Raise', 'Legs'],
  ['plank', 'Plank (sec)', 'Core'], ['hlr', 'Hanging Leg Raise', 'Core'], ['cable-crunch', 'Cable Crunch', 'Core'],
].map(([id, name, group]) => ({ id, name, group }));

const T = (exId, sets, repMin, repMax, rest) => ({ id: uid(), exId, sets, repMin, repMax, rest });
const DEFAULT_TEMPLATES = () => [
  { id: uid(), name: 'Upper A — Heavy', items: [T('bench', 3, 5, 8, 150), T('cs-row', 3, 6, 10, 120), T('ohp', 3, 6, 10, 120), T('pulldown', 3, 8, 12, 90), T('lat-raise', 3, 12, 20, 60), T('bb-curl', 2, 8, 12, 75), T('pushdown', 2, 10, 15, 75)] },
  { id: uid(), name: 'Lower A — Squat', items: [T('squat', 3, 5, 8, 180), T('rdl', 3, 6, 10, 150), T('leg-press', 2, 10, 15, 120), T('leg-curl', 3, 10, 15, 75), T('calf', 3, 10, 15, 60), T('cable-crunch', 3, 10, 15, 60)] },
  { id: uid(), name: 'Upper B — Volume', items: [T('incline-db', 3, 8, 12, 120), T('pullup', 3, 6, 10, 120), T('cable-row', 3, 8, 12, 90), T('db-ohp', 2, 8, 12, 90), T('rear-delt', 3, 12, 20, 60), T('hammer', 2, 10, 15, 60), T('oh-ext', 2, 10, 15, 60)] },
  { id: uid(), name: 'Lower B — Hinge', items: [T('trap-dl', 3, 3, 6, 180), T('bss', 3, 8, 12, 90), T('leg-ext', 3, 10, 15, 75), T('hip-thrust', 3, 8, 12, 90), T('seated-calf', 3, 12, 20, 60), T('hlr', 3, 10, 15, 60)] },
];

const DEFAULT_STATE = () => ({
  v: 1, updatedAt: 0,
  settings: { units: 'lb', step: 5, restDefault: 90, proteinTarget: 150, sound: true, wakeLock: true },
  exercises: DEFAULT_EXERCISES.slice(),
  templates: DEFAULT_TEMPLATES(),
  sessions: [], active: null, weights: [], protein: {},
});

/* ---------- state ---------- */
const LS = 'liftlog.state.v1', LS_AUTH = 'liftlog.auth', LS_CLOUD = 'liftlog.cloud';
let S = (() => { try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.v) return Object.assign(DEFAULT_STATE(), s); } catch (e) { } return DEFAULT_STATE(); })();
let cloud = (() => { try { return JSON.parse(localStorage.getItem(LS_CLOUD)) || {}; } catch (e) { return {}; } })();
const cfg = window.LIFTLOG_CONFIG || {};
if (!cloud.url && cfg.supabaseUrl) cloud.url = cfg.supabaseUrl;
if (!cloud.key && cfg.supabaseAnonKey) cloud.key = cfg.supabaseAnonKey;
if (!cloud.shortcut) cloud.shortcut = 'LiftLog Calories';
let auth = (() => { try { return JSON.parse(localStorage.getItem(LS_AUTH)); } catch (e) { return null; } })();

function save(skipSync) {
  S.updatedAt = Date.now();
  localStorage.setItem(LS, JSON.stringify(S));
  if (!skipSync) scheduleSync();
}
const saveCloud = () => localStorage.setItem(LS_CLOUD, JSON.stringify(cloud));
const saveAuth = () => auth ? localStorage.setItem(LS_AUTH, JSON.stringify(auth)) : localStorage.removeItem(LS_AUTH);
const ex = id => S.exercises.find(e => e.id === id) || { id, name: id, group: '' };
const unit = () => S.settings.units;

/* ---------- program library migration (one-time, additive only) ---------- */
function migratePrograms() {
  const L = window.LIFTLOG_PROGRAMS; if (!L) return false;
  S.migrations = S.migrations || [];
  if (S.migrations.includes('programs-v1')) return false;
  // rename only if still the original default name, so a custom name is never overwritten; ids never change
  const RENAME = { 'leg-curl': ['Leg Curl', 'Lying Leg Curl'], 'bb-curl': ['Barbell Curl', 'Barbell / EZ-Bar Curl'], 'pullup': ['Pull-Up', 'Pull-Up / Assisted Pull-Up'] };
  for (const e of L.exercises) {
    const cur = S.exercises.find(x => x.id === e.id);
    if (!cur) S.exercises.push({ id: e.id, name: e.name, group: e.group, muscle: e.muscle, sec: e.sec, equip: e.equip });
    else {
      if (cur.muscle == null) cur.muscle = e.muscle; if (cur.sec == null) cur.sec = e.sec; if (cur.equip == null) cur.equip = e.equip;
      const rn = RENAME[e.id]; if (rn && cur.name === rn[0]) cur.name = rn[1];
    }
  }
  const origIds = S.templates.map(t => t.id);
  const have = new Set(origIds);
  for (const t of L.templates) if (!have.has(t.id)) S.templates.push(JSON.parse(JSON.stringify(t)));
  S.programs = S.programs || [];
  if (origIds.length && !S.programs.some(p => p.id === 'orig')) S.programs.push({ id: 'orig', name: 'Original plans', templates: origIds });
  for (const p of L.programs) if (!S.programs.some(x => x.id === p.id)) S.programs.push(JSON.parse(JSON.stringify(p)));
  if (!S.activeProgram) S.activeProgram = L.defaultProgram;
  S.migrations.push('programs-v1');
  return true;
}
const progOf = () => (S.programs || []).find(p => p.id === S.activeProgram) || null;
function programTemplates() {
  const p = progOf(); if (!p) return S.templates;
  return p.templates.map(id => S.templates.find(t => t.id === id)).filter(Boolean);
}
const LIB = () => window.LIFTLOG_PROGRAMS || { routines: {}, cooldown: [], techText: {} };
const ENTRY_FIELDS = ['repMin', 'repMax', 'boMin', 'boMax', 'rest', 'rir', 'role', 'tech', 'superset', 'warm', 'alts', 'repNote'];
// Low-energy day: -1 set on every 3+ set exercise, no drop sets, then drop trailing accessory/core units until ~25% lighter (max ~35%)
function lowEnergyItems(items) {
  const base = items.reduce((a, i) => a + i.sets, 0);
  let out = items.map(i => ({ ...i, sets: i.sets >= 3 ? i.sets - 1 : i.sets, tech: i.tech === 'drop' ? undefined : i.tech }));
  const cut = arr => 1 - arr.reduce((a, i) => a + i.sets, 0) / base;
  let k = out.length - 1;
  while (cut(out) < 0.25 && k >= 0) {
    const it = out[k];
    if (!it.role || 'PSH'.includes(it.role)) { k--; continue; }
    const unitIdx = it.superset ? out.map((x, j) => x.superset === it.superset ? j : -1).filter(j => j >= 0) : [k];
    const trial = out.filter((x, j) => !unitIdx.includes(j));
    if (cut(trial) > 0.36) { k--; continue; }
    out = trial; k = Math.min(k, out.length) - 1;
  }
  return out;
}
const roundTo = (w, inc) => Math.round(w / inc) * inc;

/* ---------- history helpers ---------- */
function lastPerformance(exId, beforeTs = Infinity) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const s = S.sessions[i]; if (s.start >= beforeTs) continue;
    const en = s.entries.find(e => e.exId === exId);
    if (en) { const sets = en.sets.filter(x => x.done && x.r > 0); if (sets.length) return { date: s.start, sets }; }
  }
  return null;
}
function bestE1rm(exId, beforeTs = Infinity) {
  let best = 0;
  for (const s of S.sessions) { if (s.start >= beforeTs) continue; const en = s.entries.find(e => e.exId === exId); if (!en) continue; for (const x of en.sets) if (x.done) best = Math.max(best, e1rm(x.w, x.r)); }
  return best;
}
function sessionStats(s) {
  let sets = 0, vol = 0;
  for (const en of s.entries) for (const x of en.sets) if (x.done && x.r > 0) { sets++; vol += (x.w || 0) * x.r; }
  return { sets, vol, dur: ((s.end || Date.now()) - s.start) / 1000 };
}
function nextTemplate() {
  const list = programTemplates(); if (!list.length) return null;
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const idx = list.findIndex(t => t.id === S.sessions[i].templateId);
    if (idx >= 0) return list[(idx + 1) % list.length];
  }
  return list[0];
}

/* ---------- router ---------- */
let route = { view: 'home', p: null };
function go(view, p = null) { route = { view, p }; render(); window.scrollTo(0, 0); }
function render() {
  document.body.classList.toggle('in-workout', !!S.active && route.view === 'workout');
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.nav === route.view));
  const v = VIEWS[route.view] || VIEWS.home;
  $('#main').innerHTML = v(route.p);
  updateRestBar();
}

/* ---------- views ---------- */
const VIEWS = {};

VIEWS.home = () => {
  const nt = nextTemplate();
  const now = new Date(); const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = S.sessions.filter(s => s.start >= monday.getTime());
  const pToday = proteinTotal(todayKey());
  const lastW = S.weights.length ? S.weights[S.weights.length - 1] : null;
  return `
  <h1>LiftLog</h1>
  ${S.active ? `<div class="card" style="border-color:var(--red)"><div class="row between"><div><div class="mute small">In progress</div><h3>${esc(S.active.name)}</h3><div class="mute small">${fmtClock((Date.now() - S.active.start) / 1000)} elapsed</div></div><button class="primary" data-act="resume">Resume</button></div></div>` : ''}
  <div class="grid3" style="margin-bottom:12px">
    <div class="stat"><div class="v">${week.length}</div><div class="l">workouts this week</div></div>
    <div class="stat"><div class="v">${Math.round(pToday)}<span class="mute small">/${S.settings.proteinTarget}g</span></div><div class="l">protein today</div></div>
    <div class="stat"><div class="v">${lastW ? fmtNum(lastW.v) : '—'}</div><div class="l">body wt (${unit()})</div></div>
  </div>
  ${!S.active && nt ? `<div class="card"><div class="mute small">Up next</div><div class="row between" style="margin-top:4px"><div class="grow"><h3>${esc(nt.name)}</h3><div class="mute small">${nt.items.length} exercises · ${nt.items.reduce((a, i) => a + i.sets, 0)} sets</div></div><button class="primary" data-act="start" data-id="${nt.id}">Start</button></div></div>` : ''}
  <div class="row between"><h2>Program</h2><button class="sm" data-act="new-template">+ New plan</button></div>
  ${(S.programs || []).length ? `<select id="prog-select" style="margin-bottom:10px">${S.programs.map(p => `<option value="${p.id}" ${p.id === S.activeProgram ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
  <div class="card">
    ${programTemplates().map(t => `<div class="list-item"><div class="grow" data-act="edit-template" data-id="${t.id}"><div style="font-weight:600">${esc(t.name)}</div><div class="mute small">${t.items.map(i => esc(ex(i.exId).name)).join(' · ')}</div></div><button class="sm" data-act="start" data-id="${t.id}" ${S.active ? 'disabled' : ''}>Start</button></div>`).join('') || '<div class="mute">No plans yet.</div>'}
    <div class="list-item"><div class="grow mute">Empty workout</div><button class="sm" data-act="start" data-id="" ${S.active ? 'disabled' : ''}>Start</button></div>
  </div>`;
};

VIEWS.workout = () => {
  const a = S.active; if (!a) { route.view = 'home'; return VIEWS.home(); }
  return `
  <div class="wk-head"><div class="row between">
    <div class="grow"><div class="wk-title">${esc(a.name)}${a.low ? ' <span class="pill red">Low-energy</span>' : ''}</div><div class="wk-clock" id="wk-clock">${fmtClock((Date.now() - a.start) / 1000)}</div></div>
    <button class="sm ghost" data-act="minimize">Hide</button>
    <button class="sm primary" data-act="finish">Finish</button>
  </div></div>
  ${warmCard(a)}
  ${a.entries.map((en, i) => exCard(en, i)).join('')}
  <button class="block" data-act="add-ex">+ Add exercise</button>
  ${a.warmup && a.warmup !== 'none' && LIB().cooldown.length ? `<div class="card" style="margin-top:12px"><div class="mute small">Optional cool-down (5 min)</div><div class="small" style="margin-top:4px">${LIB().cooldown.map(esc).join(' · ')}</div></div>` : ''}
  <div style="height:10px"></div>
  <button class="block danger" data-act="discard">Discard workout</button>`;
};

function exCard(en, i) {
  const e = ex(en.exId), a = S.active;
  const last = lastPerformance(en.exId, a.start);
  const hint = progressHint(en, e, last);
  const rng = (a, b) => `${a}${b && b !== a ? '–' + b : ''}`;
  const n = en.target || en.sets.length;
  let target = '';
  if (en.tech === 'top' && en.boMin) target = `1 top × ${rng(en.repMin, en.repMax)} + ${n - 1} × ${rng(en.boMin, en.boMax)}`;
  else if (en.repMin) target = `${n} × ${rng(en.repMin, en.repMax)}${en.repNote === 'meters' ? ' m' : en.repNote ? ' ' + en.repNote : ''}`;
  if (en.rir) target += `${target ? ' · ' : ''}RIR ${en.rir}`;
  const partner = en.superset ? a.entries.find((x, j) => j !== i && x.superset === en.superset) : null;
  const notes = [en.tech && en.tech !== 'top' ? LIB().techText[en.tech] : '', partner ? `Superset with ${ex(partner.exId).name}` : ''].filter(Boolean);
  return `<div class="card ex-card" data-ei="${i}">
    <div class="ex-head">${animThumb(en.exId)}<div class="grow"><div class="ex-name">${esc(e.name)}</div>
      <div class="ex-target">${target}${target ? ' · ' : ''}rest ${fmtRest(en.rest || S.settings.restDefault)}</div>
      ${notes.length ? `<div class="ex-target" style="color:var(--text)">${notes.map(esc).join(' · ')}</div>` : ''}</div>
      <button class="sm ghost" data-act="ex-menu" data-ei="${i}">•••</button></div>
    ${en.warm ? `<div class="ex-last">Warm-up: ${esc(en.warm)}</div>` : ''}
    ${last ? `<div class="ex-last">Last (${fmtDate(last.date)}): ${last.sets.map(x => `${fmtNum(x.w || 0)}×${x.r}`).join(' · ')}</div>` : '<div class="ex-last">No history yet</div>'}
    ${hint ? `<div class="hint">${hint}</div>` : ''}
    <table class="sets"><thead><tr><th>Set</th><th>Prev</th><th>${unit()}</th><th>Reps</th><th></th></tr></thead><tbody>
    ${en.sets.map((x, j) => setRow(en, i, j, last)).join('')}
    </tbody></table>
    <div class="set-tools"><button class="sm" data-act="add-set" data-ei="${i}">+ Set</button><button class="sm ghost" data-act="del-set" data-ei="${i}">− Set</button></div>
  </div>`;
}
function progressHint(en, e, last) {
  if (!last || !en.repMax) return '';
  const lower = e.group === 'Legs', iso = en.role === 'I' || en.role === 'C';
  const kg = unit() === 'kg';
  const inc = iso ? (kg ? '+1–2.5' : '+2.5–5') : lower ? (kg ? '+5–10' : '+10–20') : (kg ? '+2.5–5' : '+5–10');
  if (en.tech === 'top') {
    const top = last.sets[0];
    return top && top.r >= en.repMax ? `↑ Top set hit ${top.r} reps last time — add ${inc} ${unit()} to the top set` : '';
  }
  const n = en.target || last.sets.length, working = last.sets.slice(0, n);
  if (working.length >= n && working.every(x => x.r >= en.repMax)) return `↑ Every set hit ${en.repMax} last time — add ${inc} ${unit()}; reps drop back toward ${en.repMin}`;
  return '';
}
function placeholderFor(en, j, last, field) {
  if (en.tech === 'top' && j > 0) {
    if (field === 'r') return en.boMax || en.repMax || '';
    const tw = num(en.sets[0].w) ?? num((last && last.sets[0] || {}).w);
    const prevBo = en.sets.slice(1, j).map(x => num(x.w)).filter(v => v != null).pop();
    if (prevBo != null) return prevBo;
    if (tw) return roundTo(tw * 0.9, unit() === 'kg' ? 2.5 : 5);
  }
  if (en.tech === 'top' && j === 0) {
    if (field === 'r') return en.repMax || '';
    const lt = last && last.sets[0]; return lt ? lt.w : '';
  }
  for (let k = j - 1; k >= 0; k--) { const v = en.sets[k][field]; if (v != null && v !== '') return v; }
  if (last) { const ls = last.sets[Math.min(j, last.sets.length - 1)]; if (ls && ls[field] != null) return ls[field]; }
  return field === 'r' && en.repMin ? en.repMax || en.repMin : '';
}
function setRow(en, i, j, last) {
  const x = en.sets[j]; const ls = last && last.sets[j];
  return `<tr class="${x.done ? 'done' : ''}" data-ei="${i}" data-si="${j}">
    <td class="n">${en.tech === 'top' ? (j === 0 ? 'Top' : 'B/O') : j + 1}</td>
    <td class="prev">${ls ? `${fmtNum(ls.w || 0)}×${ls.r}` : '—'}</td>
    <td><input inputmode="decimal" type="text" data-f="w" value="${x.w ?? ''}" placeholder="${esc(placeholderFor(en, j, last, 'w'))}"></td>
    <td><input inputmode="numeric" type="text" data-f="r" value="${x.r ?? ''}" placeholder="${esc(placeholderFor(en, j, last, 'r'))}"></td>
    <td class="ck"><button class="ckb" data-act="check">✓</button></td></tr>`;
}

function warmCard(a) {
  const list = (LIB().routines || {})[a.warmup]; if (!list || !list.length) return '';
  const done = a.warmDone || [], all = done.length >= list.length;
  if (a.warmHide || all) return `<div class="card row between" style="padding:10px 14px"><div class="small ${all ? 'green' : 'mute'}">${all ? '✓ Warm-up done' : 'Warm-up hidden'} · ${done.length}/${list.length}</div><button class="sm ghost" data-act="warm-toggle">${a.warmHide ? 'Show' : 'Hide'}</button></div>`;
  return `<div class="card"><div class="row between"><div><h3>Warm-up · ${a.warmup === 'upper' ? 'upper body' : a.warmup === 'lower' ? 'lower body' : 'full body'}</h3><div class="mute small">5 min bike or incline walk, then these (~7 min)</div></div><button class="sm ghost" data-act="warm-toggle">Hide</button></div>
    ${list.map((w, k) => `<div class="list-item" data-act="warm-tick" data-i="${k}" style="padding:9px 0"><span class="warm-ck ${done.includes(k) ? 'on' : ''}">${done.includes(k) ? '✓' : ''}</span><div class="grow small">${esc(w)}</div></div>`).join('')}</div>`;
}

VIEWS.summary = id => {
  const s = S.sessions.find(x => x.id === id); if (!s) return VIEWS.home();
  const st = sessionStats(s);
  const prs = s.entries.map(en => {
    const before = bestE1rm(en.exId, s.start); const now = Math.max(0, ...en.sets.filter(x => x.done).map(x => e1rm(x.w, x.r)));
    return now > before && before > 0 ? { name: ex(en.exId).name, now } : null;
  }).filter(Boolean);
  return `
  <h1>Done 💪</h1>
  <div class="card"><h3>${esc(s.name)}</h3><div class="mute small">${fmtDate(s.start)}</div>
    <div class="grid3" style="margin-top:12px">
      <div class="stat"><div class="v">${fmtClock(st.dur)}</div><div class="l">duration</div></div>
      <div class="stat"><div class="v">${st.sets}</div><div class="l">sets</div></div>
      <div class="stat"><div class="v">${Math.round(st.vol).toLocaleString()}</div><div class="l">volume (${unit()})</div></div>
    </div></div>
  ${prs.length ? `<div class="card"><h3>New estimated 1RM PRs</h3>${prs.map(p => `<div class="list-item"><div class="grow">${esc(p.name)}</div><div class="red" style="font-weight:700">${fmtNum(p.now)} ${unit()}</div></div>`).join('')}</div>` : ''}
  ${caloriesCard(s)}
  <button class="block primary" data-nav="home">Back to home</button>`;
};

function caloriesCard(s) {
  const canPull = cloudReady() && cloud.token;
  return `<div class="card" id="cal-card"><div class="row between"><h3>Calories burned</h3>${s.kcal ? `<span class="pill red">${Math.round(s.kcal)} kcal${s.kcalSource === 'watch' ? ' · Watch' : ''}</span>` : ''}</div>
    ${canPull ? `<button class="block" style="margin-top:10px" data-act="pull-kcal" data-id="${s.id}"> Pull from Apple Watch</button>
      <div class="mute small" style="margin-top:6px" id="kcal-status">${pendingKcal && pendingKcal.sessionId === s.id ? 'Waiting for the Shortcut…' : 'Runs your “' + esc(cloud.shortcut) + '” Shortcut, then swipe back here.'}</div>`
      : `<div class="mute small" style="margin-top:6px">Set up the Apple Watch Shortcut in Settings to pull this in automatically.</div>`}
    <div class="row" style="margin-top:10px"><input id="kcal-manual" inputmode="numeric" placeholder="Enter kcal manually" value=""><button data-act="save-kcal" data-id="${s.id}">Save</button></div></div>`;
}

VIEWS.history = (tab) => {
  tab = tab || 'sessions';
  let body = '';
  if (tab === 'sessions') {
    const list = S.sessions.slice().reverse();
    body = list.length ? `<div class="card">${list.map(s => { const st = sessionStats(s); return `<div class="list-item" data-act="open-session" data-id="${s.id}"><div class="grow"><div style="font-weight:600">${esc(s.name)}</div><div class="mute small">${fmtDate(s.start)} · ${fmtClock(st.dur)} · ${st.sets} sets${s.kcal ? ` · ${Math.round(s.kcal)} kcal` : ''}</div></div><span class="chev">›</span></div>`; }).join('')}</div>` : '<div class="card mute">No workouts logged yet.</div>';
  } else {
    const ids = [...new Set(S.sessions.flatMap(s => s.entries.filter(e => e.sets.some(x => x.done)).map(e => e.exId)))];
    const rows = ids.map(id => ({ id, name: ex(id).name, best: bestE1rm(id) })).sort((a, b) => a.name.localeCompare(b.name));
    body = rows.length ? `<div class="card">${rows.map(r => `<div class="list-item" data-act="open-ex" data-id="${r.id}"><div class="grow"><div style="font-weight:600">${esc(r.name)}</div><div class="mute small">Best est. 1RM ${fmtNum(r.best)} ${unit()}</div></div><span class="chev">›</span></div>`).join('')}</div>` : '<div class="card mute">Log a workout to see progress.</div>';
  }
  return `<h1>History</h1><div class="seg"><button class="${tab === 'sessions' ? 'on' : ''}" data-act="hist-tab" data-v="sessions">Workouts</button><button class="${tab === 'exercises' ? 'on' : ''}" data-act="hist-tab" data-v="exercises">Exercises</button></div>${body}`;
};

VIEWS.session = id => {
  const s = S.sessions.find(x => x.id === id); if (!s) return VIEWS.history();
  const st = sessionStats(s);
  return `<button class="sm ghost" data-act="back-history">‹ History</button>
  <h1 style="margin-top:10px">${esc(s.name)}</h1>
  <div class="mute small" style="margin:-8px 0 12px">${new Date(s.start).toLocaleString()} · ${fmtClock(st.dur)} · ${Math.round(st.vol).toLocaleString()} ${unit()} volume</div>
  ${s.entries.map(en => `<div class="card"><h3>${esc(ex(en.exId).name)}</h3><div class="mute" style="margin-top:6px">${en.sets.filter(x => x.done).map(x => `${fmtNum(x.w || 0)} × ${x.r}`).join('<br>') || 'No sets logged'}</div></div>`).join('')}
  ${caloriesCard(s)}
  <button class="block danger" data-act="del-session" data-id="${s.id}">Delete this workout</button>`;
};

VIEWS.exercise = id => {
  const pts = [];
  for (const s of S.sessions) { const en = s.entries.find(e => e.exId === id); if (!en) continue; const b = Math.max(0, ...en.sets.filter(x => x.done).map(x => e1rm(x.w, x.r))); if (b) pts.push({ x: s.start, y: b, s }); }
  return `<button class="sm ghost" data-act="hist-tab" data-v="exercises">‹ Exercises</button>
  <h1 style="margin-top:10px">${esc(ex(id).name)}</h1>
  <div class="card"><div class="mute small">Estimated 1RM per workout (${unit()})</div>${lineChart(pts)}</div>
  <div class="card">${pts.slice().reverse().map(p => { const en = p.s.entries.find(e => e.exId === id); return `<div class="list-item"><div class="grow"><div class="small mute">${fmtDate(p.x)}</div>${en.sets.filter(x => x.done).map(x => `${fmtNum(x.w || 0)}×${x.r}`).join(' · ')}</div><div style="font-weight:700">${fmtNum(p.y)}</div></div>`; }).join('')}</div>`;
};

function proteinTotal(day) { return (S.protein[day] || []).reduce((a, x) => a + x.g, 0); }

VIEWS.body = () => {
  const d = todayKey(), tot = proteinTotal(d), tgt = S.settings.proteinTarget || 1;
  const entries = (S.protein[d] || []);
  const days = []; for (let i = 6; i >= 0; i--) { const dt = new Date(); dt.setDate(dt.getDate() - i); const k = todayKey(dt); days.push({ k, v: proteinTotal(k), lbl: dt.toLocaleDateString(undefined, { weekday: 'narrow' }) }); }
  const wpts = S.weights.filter(w => w.ts > Date.now() - 120 * 864e5).map(w => ({ x: w.ts, y: w.v }));
  const avg7 = (() => { const recent = S.weights.filter(w => w.ts > Date.now() - 7 * 864e5); return recent.length ? recent.reduce((a, w) => a + w.v, 0) / recent.length : null; })();
  return `<h1>Body</h1>
  <div class="card">
    <div class="row between"><h3>Protein today</h3><span class="mute small">target ${tgt}g</span></div>
    <div style="font-size:34px;font-weight:800;margin:6px 0">${Math.round(tot)}<span class="mute" style="font-size:18px"> g</span></div>
    <div class="bar ${tot >= tgt ? 'ok' : ''}"><div style="width:${Math.min(100, tot / tgt * 100)}%"></div></div>
    <div class="quick">${[10, 20, 30, 40].map(g => `<button data-act="add-protein" data-v="${g}">+${g}</button>`).join('')}</div>
    <div class="row" style="margin-top:8px"><input id="p-custom" inputmode="numeric" placeholder="Other amount (g)"><input id="p-note" placeholder="What (optional)"><button data-act="add-protein-custom">Add</button></div>
    ${entries.length ? `<div style="margin-top:8px">${entries.map((x, i) => `<div class="list-item"><div class="grow"><b>${x.g}g</b> <span class="mute small">${new Date(x.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${x.note ? ' · ' + esc(x.note) : ''}</span></div><button class="sm ghost" data-act="del-protein" data-i="${i}">✕</button></div>`).join('')}</div>` : ''}
    <div class="mute small" style="margin-top:12px">Last 7 days</div>${barChart(days, tgt)}
  </div>
  <div class="card">
    <div class="row between"><h3>Body weight</h3>${avg7 ? `<span class="mute small">7-day avg ${fmtNum(avg7)} ${unit()}</span>` : ''}</div>
    <div class="row" style="margin-top:10px"><input id="bw" inputmode="decimal" placeholder="Today's weight (${unit()})"><button class="primary" data-act="log-weight">Log</button></div>
    ${wpts.length > 1 ? lineChart(wpts, true) : '<div class="mute small" style="margin-top:8px">Log a few days to see your trend.</div>'}
    ${S.weights.slice(-6).reverse().map(w => `<div class="list-item"><div class="grow">${fmtNum(w.v)} ${unit()}</div><div class="mute small">${fmtDate(w.ts)}</div><button class="sm ghost" data-act="del-weight" data-ts="${w.ts}">✕</button></div>`).join('')}
  </div>`;
};

VIEWS.settings = () => {
  const st = S.settings;
  const signedIn = !!(auth && auth.user_id);
  return `<h1>Settings</h1>
  <div class="card">
    <h3>Training</h3>
    <div class="grid2">
      <div><label>Units</label><select data-set="units"><option ${st.units === 'lb' ? 'selected' : ''}>lb</option><option ${st.units === 'kg' ? 'selected' : ''}>kg</option></select></div>
      <div><label>Weight jump (${st.units})</label><input data-set="step" inputmode="decimal" value="${st.step}"></div>
      <div><label>Default rest (sec)</label><input data-set="restDefault" inputmode="numeric" value="${st.restDefault}"></div>
      <div><label>Protein target (g)</label><input data-set="proteinTarget" inputmode="numeric" value="${st.proteinTarget}"></div>
    </div>
    <label class="row" style="color:var(--text);font-size:15px;margin-top:14px"><input type="checkbox" style="width:auto" data-set="sound" ${st.sound ? 'checked' : ''}> Beep when rest is over</label>
    <label class="row" style="color:var(--text);font-size:15px"><input type="checkbox" style="width:auto" data-set="wakeLock" ${st.wakeLock ? 'checked' : ''}> Keep screen awake during workouts</label>
  </div>

  <div class="card">
    <div class="row between"><h3>Cloud backup</h3><span class="pill ${signedIn ? '' : 'red'}">${signedIn ? 'Signed in' : 'Off'}</span></div>
    <div class="mute small" style="margin-top:4px">Backs everything up to Supabase so a lost phone doesn't mean lost data. Needed for the Apple Watch link.</div>
    <label>Supabase URL</label><input id="c-url" placeholder="https://xxxx.supabase.co" value="${esc(cloud.url || '')}" autocapitalize="off" autocorrect="off">
    <label>Anon key</label><input id="c-key" placeholder="eyJ..." value="${esc(cloud.key || '')}" autocapitalize="off" autocorrect="off">
    ${signedIn ? `<div class="mute small" style="margin-top:10px">${esc(auth.email)} · last sync ${cloud.lastSync ? new Date(cloud.lastSync).toLocaleString() : 'never'}</div>
      <div class="row" style="margin-top:10px"><button data-act="sync-now" class="grow">Sync now</button><button class="ghost" data-act="sign-out">Sign out</button></div>`
      : `<label>Email</label><input id="c-email" type="email" autocapitalize="off" value="${esc(cloud.email || '')}">
      <label>Password</label><input id="c-pass" type="password">
      <div class="row" style="margin-top:10px"><button class="primary grow" data-act="sign-in">Sign in</button><button data-act="sign-up">Create account</button></div>`}
  </div>

  <div class="card">
    <h3> Apple Watch calories</h3>
    <div class="mute small" style="margin-top:4px">Start a <b>Traditional Strength Training</b> workout on your watch when you start here. When you finish, tap <i>Pull from Apple Watch</i>. That runs an iOS Shortcut that adds up your Active Energy since you started and sends it back to this app.</div>
    ${!(signedIn && cloudReady()) ? '<div class="amber small" style="margin-top:8px">Sign in to cloud backup first.</div>' : `
      <label>Shortcut name</label><input id="c-shortcut" value="${esc(cloud.shortcut)}">
      <label>Your private link token</label>
      ${cloud.token ? `<div class="mono card" style="margin:0;padding:10px">${esc(cloud.token)}</div><div class="row" style="margin-top:8px"><button class="sm" data-act="copy-token">Copy token</button><button class="sm ghost" data-act="new-token">Regenerate</button></div>` : '<button class="block" data-act="new-token">Generate token</button>'}
      <div class="mute small" style="margin-top:12px"><b>Build the Shortcut once</b> (Shortcuts app → +):</div>
      <ol class="steps">
        <li>Name it exactly <b>${esc(cloud.shortcut)}</b>.</li>
        <li><b>Get Numbers from Input</b>. Input = Shortcut Input. Turn on "Receive Text" input in the shortcut's settings (ⓘ).</li>
        <li><b>Find Health Samples</b>: Type is <i>Active Energy</i>, add filter <i>Start Date is in the last</i> → tap the number and choose the <i>Numbers</i> variable, unit <i>minutes</i>. No limit.</li>
        <li><b>Get Details of Health Sample</b> → <i>Value</i>.</li>
        <li><b>Calculate Statistics</b> → <i>Sum</i> of Values.</li>
        <li><b>Round Number</b> → Ones place.</li>
        <li><b>Get Contents of URL</b>: <span class="mono">${esc((cloud.url || 'https://YOUR.supabase.co') + '/rest/v1/rpc/wk_import_energy')}</span><br>Method <b>POST</b>. Headers: <span class="mono">apikey</span> = your anon key, <span class="mono">Content-Type</span> = <span class="mono">application/json</span>. Request Body JSON: <span class="mono">p_token</span> (Text) = your token, <span class="mono">p_kcal</span> (Number) = Rounded Number, <span class="mono">p_minutes</span> (Number) = Numbers.</li>
        <li><b>Show Notification</b>: "Sent Rounded Number kcal to LiftLog".</li>
      </ol>
      <div class="mute small">The first run asks for Health access. Allow Active Energy.</div>`}
  </div>

  <div class="card">
    <h3>Data</h3>
    <div class="row" style="margin-top:10px"><button class="grow" data-act="export">Export backup</button><button class="grow" data-act="import">Import backup</button></div>
    <input type="file" id="import-file" accept="application/json" class="hidden">
    <div class="mute small" style="margin-top:10px">${S.sessions.length} workouts · ${S.templates.length} plans · ${S.exercises.length} exercises</div>
  </div>
  <div class="mute small" style="text-align:center">LiftLog v1</div>`;
};

/* ---------- template editor ---------- */
let editing = null; // working copy
VIEWS.template = () => {
  const t = editing; if (!t) return VIEWS.home();
  return `<div class="row between"><button class="sm ghost" data-act="cancel-template">Cancel</button><button class="sm primary" data-act="save-template">Save</button></div>
  <label>Plan name</label><input id="t-name" value="${esc(t.name)}">
  <div class="card" style="margin-top:12px">
    ${t.items.map((it, i) => `<div class="tmpl-item" data-ti="${i}">
      <div class="row" style="font-weight:600">${animThumb(it.exId, 'mini')}<div>${i + 1}. ${esc(ex(it.exId).name)}</div></div>
      <div class="row" style="gap:4px"><button class="sm ghost" data-act="t-up" data-i="${i}">↑</button><button class="sm ghost" data-act="t-down" data-i="${i}">↓</button><button class="sm ghost" data-act="t-swap" data-i="${i}">⇄</button><button class="sm ghost" data-act="t-del" data-i="${i}">✕</button></div>
      <div class="tmpl-nums">
        <div><label>Sets</label><input data-tf="sets" inputmode="numeric" value="${it.sets}"></div>
        <div><label>Rep min</label><input data-tf="repMin" inputmode="numeric" value="${it.repMin ?? ''}"></div>
        <div><label>Rep max</label><input data-tf="repMax" inputmode="numeric" value="${it.repMax ?? ''}"></div>
        <div><label>Rest s</label><input data-tf="rest" inputmode="numeric" value="${it.rest ?? ''}"></div>
        <div><label>RIR</label><input data-tf="rir" value="${esc(it.rir ?? '')}"></div>
      </div></div>`).join('') || '<div class="mute">No exercises yet.</div>'}
    <button class="block" style="margin-top:10px" data-act="t-add">+ Add exercise</button>
  </div>
  ${S.templates.some(x => x.id === t.id) ? `<button class="block danger" data-act="del-template">Delete plan</button>` : ''}`;
};

/* ---------- exercise picker (modal) ---------- */
let pickerCb = null;
function openPicker(cb) {
  pickerCb = cb;
  const m = $('#modal');
  m.innerHTML = `<div class="sheet"><div class="row between"><h2>Choose exercise</h2><button class="sm ghost" data-act="close-modal">Close</button></div>
    <input id="pk-q" placeholder="Search or type a new name" autocomplete="off"><div id="pk-list" style="margin-top:8px"></div></div>`;
  m.classList.remove('hidden');
  const draw = () => {
    const q = $('#pk-q').value.trim().toLowerCase();
    const items = S.exercises.filter(e => !q || e.name.toLowerCase().includes(q));
    const groups = {}; items.forEach(e => (groups[e.group || 'Other'] ||= []).push(e));
    $('#pk-list').innerHTML = (q && !S.exercises.some(e => e.name.toLowerCase() === q) ? `<div class="card" style="margin:6px 0"><div class="row"><div class="grow">Create “${esc($('#pk-q').value.trim())}”</div><select id="pk-group" style="width:auto">${['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Other'].map(g => `<option>${g}</option>`).join('')}</select><button class="sm primary" data-act="pk-create">Add</button></div></div>` : '')
      + Object.keys(groups).sort().map(g => `<div class="mute small" style="margin:12px 0 2px">${g}</div>${groups[g].map(e => `<div class="list-item" data-act="pk-pick" data-id="${e.id}">${animThumb(e.id, 'mini', false)}<div class="grow">${esc(e.name)}</div></div>`).join('')}`).join('');
  };
  $('#pk-q').addEventListener('input', draw); draw();
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }
function sheet(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet">${html}</div>`; m.classList.remove('hidden'); }

/* ---------- workout actions ---------- */
function startWorkout(tid, low) {
  if (S.active) return go('workout');
  const t = S.templates.find(x => x.id === tid);
  const a = { id: uid(), templateId: t ? t.id : null, name: t ? t.name : 'Workout', start: Date.now(), restEnd: null, entries: [], low: !!low, warmup: t && t.warmup ? t.warmup : (t ? 'full' : null), warmDone: [] };
  if (t) a.entries = (low ? lowEnergyItems(t.items) : t.items).map(it => newEntry(it.exId, it, a.start));
  S.active = a; save(); go('workout'); requestWake(); unlockAudio();
}
function newEntry(exId, it = {}, ts = Date.now()) {
  const last = lastPerformance(exId, ts);
  const n = it.sets || (last ? last.sets.length : 3);
  const e = { exId, target: it.sets || null, sets: Array.from({ length: n }, () => ({ w: null, r: null, done: false })) };
  for (const f of ENTRY_FIELDS) e[f] = it[f] != null ? it[f] : (f === 'repMin' || f === 'repMax' || f === 'rest' ? null : undefined);
  return e;
}
function finishWorkout() {
  const a = S.active; if (!a) return;
  const pending = a.entries.reduce((n, en) => n + en.sets.filter(x => !x.done).length, 0);
  const doneCount = a.entries.reduce((n, en) => n + en.sets.filter(x => x.done).length, 0);
  if (!doneCount) { if (confirm('No sets checked off. Discard this workout?')) discardWorkout(true); return; }
  if (pending && !confirm(`${pending} set(s) not checked off. They'll be dropped. Finish anyway?`)) return;
  a.end = Date.now();
  a.entries = a.entries.map(en => ({ ...en, sets: en.sets.filter(x => x.done) })).filter(en => en.sets.length);
  delete a.restEnd;
  S.sessions.push(a); S.active = null; save(); releaseWake();
  go('summary', a.id);
}
function discardWorkout(skipConfirm) {
  if (!skipConfirm && !confirm('Discard this workout? Logged sets will be lost.')) return;
  S.active = null; save(); releaseWake(); go('home');
}

/* ---------- rest timer ---------- */
let audioCtx = null, beeped = false;
function unlockAudio() { try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { } }
function beep() {
  if (!S.settings.sound || !audioCtx) return;
  [0, .25, .5].forEach(t => { const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination); g.gain.setValueAtTime(.25, audioCtx.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + t + .18); o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + .2); });
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}
function startRest(sec) { if (!S.active) return; S.active.restEnd = Date.now() + sec * 1000; beeped = false; save(true); localStorage.setItem(LS, JSON.stringify(S)); updateRestBar(); }
function updateRestBar() {
  const bar = $('#restbar'); const a = S.active;
  if (!a || !a.restEnd || route.view !== 'workout') { bar.classList.add('hidden'); return; }
  const left = Math.round((a.restEnd - Date.now()) / 1000);
  bar.classList.remove('hidden');
  bar.classList.toggle('over', left <= 0);
  $('#rest-time').textContent = left > 0 ? fmtRest(left) : '+' + fmtRest(-left);
  if (left <= 0 && !beeped) { beeped = true; beep(); }
  if (left < -600) { a.restEnd = null; bar.classList.add('hidden'); }
}
setInterval(() => {
  updateRestBar();
  const c = $('#wk-clock'); if (c && S.active) c.textContent = fmtClock((Date.now() - S.active.start) / 1000);
}, 250);

/* ---------- wake lock ---------- */
let wakeLock = null;
async function requestWake() { if (!S.settings.wakeLock || !('wakeLock' in navigator)) return; try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { } }
function releaseWake() { try { wakeLock && wakeLock.release(); } catch (e) { } wakeLock = null; }

/* ---------- Supabase (raw REST) ---------- */
const cloudReady = () => !!(cloud.url && cloud.key);
async function authCall(path, body) {
  const r = await fetch(cloud.url.replace(/\/$/, '') + '/auth/v1/' + path, { method: 'POST', headers: { apikey: cloud.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || j.message || ('HTTP ' + r.status));
  return j;
}
function setAuthFrom(j) {
  if (!j.access_token) throw new Error('No session returned. If you just created the account, confirm the email first, then sign in.');
  auth = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000, user_id: j.user.id, email: j.user.email };
  saveAuth();
}
async function token() {
  if (!auth) throw new Error('Not signed in');
  if (Date.now() > auth.expires_at - 60000) setAuthFrom(await authCall('token?grant_type=refresh_token', { refresh_token: auth.refresh_token }));
  return auth.access_token;
}
async function rest(path, opts = {}) {
  const t = await token();
  const r = await fetch(cloud.url.replace(/\/$/, '') + '/rest/v1/' + path, { ...opts, headers: { apikey: cloud.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) { const txt = await r.text(); throw new Error(txt || ('HTTP ' + r.status)); }
  const txt = await r.text(); return txt ? JSON.parse(txt) : null;
}
let syncTimer = null, syncing = false;
function scheduleSync() { if (!auth || !cloudReady()) return; clearTimeout(syncTimer); syncTimer = setTimeout(push, 2500); }
async function push() {
  if (!auth || !cloudReady() || syncing) return; syncing = true;
  try {
    await rest('wk_state', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: auth.user_id, data: S, updated_at: new Date(S.updatedAt || Date.now()).toISOString() }) });
    cloud.lastSync = Date.now(); saveCloud();
  } catch (e) { console.warn('push failed', e); } finally { syncing = false; }
}
async function pullAndMerge(announce) {
  if (!auth || !cloudReady()) return;
  try {
    const rows = await rest('wk_state?select=data,updated_at&user_id=eq.' + auth.user_id);
    const remote = rows && rows[0] && rows[0].data;
    if (remote && (remote.updatedAt || 0) > (S.updatedAt || 0)) {
      const keepActive = S.active && !remote.active ? S.active : null;
      S = Object.assign(DEFAULT_STATE(), remote); if (keepActive) S.active = keepActive;
      if (migratePrograms()) save(); else localStorage.setItem(LS, JSON.stringify(S)); render(); if (announce) toast('Pulled latest from cloud');
    } else if (!remote || (S.updatedAt || 0) > (remote.updatedAt || 0)) { await push(); if (announce) toast('Backed up to cloud'); }
    else if (announce) toast('Already in sync');
    cloud.lastSync = Date.now(); saveCloud();
  } catch (e) { console.warn(e); if (announce) toast('Sync failed: ' + e.message.slice(0, 80), 4000); }
}

/* ---------- Apple Watch calorie import ---------- */
let pendingKcal = null; // {sessionId, since}
// any logged session: lifting or running (running lives in S.run.sessions)
const findAnySession = id => S.sessions.find(x => x.id === id) || ((S.run && S.run.sessions) || []).find(x => x.id === id);
function pullKcal(sid) {
  const s = findAnySession(sid); if (!s) return;
  const minutes = Math.ceil(((s.end || Date.now()) - s.start) / 60000) + 2;
  const fromNow = Math.ceil((Date.now() - s.start) / 60000) + 2;
  if (fromNow - minutes > 30) toast('Heads up: this only counts energy from the last ' + fromNow + ' min, so it may include time after the workout.', 5000);
  pendingKcal = { sessionId: sid, since: Date.now() - 5000, until: Date.now() + 5 * 60000 };
  const st = $('#kcal-status'); if (st) st.textContent = 'Waiting for the Shortcut…';
  location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(cloud.shortcut) + '&input=text&text=' + fromNow;
  pollKcal();
}
async function pollKcal() {
  if (!pendingKcal) return;
  if (Date.now() > pendingKcal.until) { pendingKcal = null; const st = $('#kcal-status'); if (st) st.textContent = 'Nothing arrived. Check the Shortcut, or enter it manually.'; return; }
  try {
    const rows = await rest('wk_energy?select=*&consumed=eq.false&created_at=gte.' + encodeURIComponent(new Date(pendingKcal.since).toISOString()) + '&order=created_at.desc&limit=1');
    if (rows && rows[0]) {
      const s = findAnySession(pendingKcal.sessionId);
      if (s) { s.kcal = Number(rows[0].active_kcal); s.kcalSource = 'watch'; save(); }
      await rest('wk_energy?id=eq.' + rows[0].id, { method: 'PATCH', body: JSON.stringify({ consumed: true }) });
      pendingKcal = null; toast(`Got ${Math.round(s ? s.kcal : rows[0].active_kcal)} kcal from your watch`); render(); return;
    }
  } catch (e) { console.warn(e); }
  setTimeout(pollKcal, 2000);
}
function randomToken() { const a = new Uint8Array(18); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { if (nav.dataset.nav === 'home' && S.active && route.view === 'workout') return; return go(nav.dataset.nav); }
  const el = e.target.closest('[data-act]'); if (!el) { if (e.target.id === 'modal') closeModal(); return; }
  const act = el.dataset.act, id = el.dataset.id;
  unlockAudio();
  switch (act) {
    case 'start': {
      const t = S.templates.find(x => x.id === id);
      if (!t || !t.items.length) return startWorkout(id);
      const full = t.items.reduce((a, i) => a + i.sets, 0), lowN = lowEnergyItems(t.items).reduce((a, i) => a + i.sets, 0);
      return sheet(`<h2>${esc(t.name)}</h2><div class="stack">
        <button class="block primary" data-act="start-go" data-id="${id}">Start · ${full} working sets</button>
        <button class="block" data-act="start-go" data-id="${id}" data-low="1">Low-energy day · ${lowN} sets</button>
        <div class="mute small">Low-energy keeps the main lifts at full weight and cuts ~25–33% of sets. If you're dizzy, nauseous or unusually weak, skip today.</div>
        <button class="block ghost" data-act="close-modal">Cancel</button></div>`);
    }
    case 'start-go': closeModal(); return startWorkout(id, el.dataset.low === '1');
    case 'warm-tick': { const k = +el.dataset.i; const w = S.active.warmDone; const p = w.indexOf(k); if (p >= 0) w.splice(p, 1); else w.push(k); save(); return render(); }
    case 'warm-toggle': S.active.warmHide = !S.active.warmHide; save(); return render();
    case 'ex-alt': {
      const i = +el.dataset.ei; const en = S.active.entries[i];
      return sheet(`<h2>Use alternative</h2><div class="mute small" style="margin:-6px 0 8px">For ${esc(ex(en.exId).name)} · today only, each keeps its own history</div>${(en.alts || []).map(a => `<div class="list-item" data-act="use-alt" data-ei="${i}" data-id="${a}">${animThumb(a, 'mini', false)}<div class="grow">${esc(ex(a).name)}<div class="mute small">${esc(ex(a).equip || '')}</div></div><span class="chev">›</span></div>`).join('')}<button class="block ghost" style="margin-top:10px" data-act="close-modal">Cancel</button>`);
    }
    case 'use-alt': {
      const i = +el.dataset.ei; const old = S.active.entries[i];
      if (old.sets.some(x => x.done) && !confirm('Sets already logged for this exercise will be replaced. Continue?')) return;
      const it = { sets: old.target || old.sets.length }; ENTRY_FIELDS.forEach(f => { if (old[f] != null) it[f] = old[f]; });
      it.alts = [old.exId, ...(old.alts || []).filter(a => a !== id)];
      S.active.entries[i] = newEntry(id, it); save(); closeModal(); return render();
    }
    case 'resume': return go('workout');
    case 'minimize': return go('home');
    case 'finish': return finishWorkout();
    case 'discard': return discardWorkout();
    case 'check': {
      const tr = el.closest('tr'); const ei = +tr.dataset.ei, si = +tr.dataset.si; const en = S.active.entries[ei]; const x = en.sets[si];
      if (!x.done) {
        const wi = $('input[data-f=w]', tr), ri = $('input[data-f=r]', tr);
        const w = num(wi.value) ?? num(wi.placeholder) ?? 0, r = num(ri.value) ?? num(ri.placeholder);
        if (!r) { ri.focus(); return toast('Enter reps'); }
        x.w = w; x.r = Math.round(r); x.done = true; x.t = Date.now(); wi.value = w; ri.value = x.r;
        tr.classList.add('done'); startRest(en.rest || S.settings.restDefault);
        // refresh following rows' placeholders
        const card = el.closest('.ex-card'); const last = lastPerformance(en.exId, S.active.start);
        $$('tbody tr', card).forEach((row, j) => { if (j > si) { $('input[data-f=w]', row).placeholder = placeholderFor(en, j, last, 'w'); $('input[data-f=r]', row).placeholder = placeholderFor(en, j, last, 'r'); } });
      } else { x.done = false; tr.classList.remove('done'); }
      return save();
    }
    case 'add-set': { const en = S.active.entries[+el.dataset.ei]; en.sets.push({ w: null, r: null, done: false }); save(); return render(); }
    case 'del-set': { const en = S.active.entries[+el.dataset.ei]; if (en.sets.length > 1) { const lastSet = en.sets[en.sets.length - 1]; if (lastSet.done && !confirm('Remove the last set? It is already logged.')) return; en.sets.pop(); save(); render(); } return; }
    case 'add-ex': return openPicker(exId => { S.active.entries.push(newEntry(exId)); save(); render(); setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 50); });
    case 'ex-menu': {
      const i = +el.dataset.ei;
      return sheet(`<h2>${esc(ex(S.active.entries[i].exId).name)}</h2><div class="stack">
        ${(S.active.entries[i].alts || []).length ? `<button class="block primary" data-act="ex-alt" data-ei="${i}">Use alternative (machine taken?)</button>` : ''}
        <button class="block" data-act="ex-swap" data-ei="${i}">Swap for any exercise</button>
        <button class="block" data-act="ex-up" data-ei="${i}">Move up</button>
        <button class="block" data-act="ex-down" data-ei="${i}">Move down</button>
        <button class="block" data-act="ex-rest" data-ei="${i}">Change rest time</button>
        <button class="block danger" data-act="ex-remove" data-ei="${i}">Remove from workout</button>
        <button class="block ghost" data-act="close-modal">Cancel</button></div>`);
    }
    case 'ex-swap': { const i = +el.dataset.ei; closeModal(); return openPicker(exId => { const old = S.active.entries[i]; const it = { sets: old.target || old.sets.length }; ENTRY_FIELDS.forEach(f => { if (old[f] != null && f !== 'alts') it[f] = old[f]; }); const ne = newEntry(exId, it); S.active.entries[i] = ne; save(); render(); }); }
    case 'ex-up': case 'ex-down': { const i = +el.dataset.ei, j = act === 'ex-up' ? i - 1 : i + 1; const arr = S.active.entries; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; save(); } closeModal(); return render(); }
    case 'ex-rest': { const i = +el.dataset.ei; const en = S.active.entries[i]; const v = prompt('Rest seconds', en.rest || S.settings.restDefault); if (v && num(v)) { en.rest = Math.round(num(v)); save(); } closeModal(); return render(); }
    case 'ex-remove': { const i = +el.dataset.ei; const en = S.active.entries[i]; if (en.sets.some(x => x.done) && !confirm('This exercise has logged sets. Remove it?')) return; S.active.entries.splice(i, 1); save(); closeModal(); return render(); }
    case 'rest-adj': if (S.active && S.active.restEnd) { S.active.restEnd += (+el.dataset.v) * 1000; if (S.active.restEnd > Date.now()) beeped = false; save(true); updateRestBar(); } return;
    case 'rest-skip': if (S.active) { S.active.restEnd = null; save(true); updateRestBar(); } return;
    case 'show-anim': e.stopPropagation(); return sheet(`<div class="row between"><h2>${esc(ex(id).name)}</h2><button class="sm ghost" data-act="close-modal">Close</button></div><div class="anim-wrap big">${ANIM.svg(id)}</div><div class="mute small" style="margin-top:8px">${esc(ex(id).group)}</div>`);
    case 'close-modal': return closeModal();
    case 'pk-pick': { const cb = pickerCb; closeModal(); return cb && cb(id); }
    case 'pk-create': { const name = $('#pk-q').value.trim(); if (!name) return; const e2 = { id: 'c-' + uid(), name, group: $('#pk-group').value }; S.exercises.push(e2); save(); const cb = pickerCb; closeModal(); return cb && cb(e2.id); }

    case 'new-template': editing = { id: uid(), name: 'New plan', items: [] }; return go('template');
    case 'edit-template': editing = JSON.parse(JSON.stringify(S.templates.find(t => t.id === id))); return go('template');
    case 'cancel-template': editing = null; return go('home');
    case 'save-template': {
      readTemplateForm(); const i = S.templates.findIndex(t => t.id === editing.id);
      if (i >= 0) S.templates[i] = editing; else { S.templates.push(editing); const p = progOf(); if (p) p.templates.push(editing.id); }
      editing = null; save(); toast('Plan saved'); return go('home');
    }
    case 'del-template': if (confirm(`Delete plan “${editing.name}”? Past workouts stay in history.`)) { S.templates = S.templates.filter(t => t.id !== editing.id); (S.programs || []).forEach(p => p.templates = p.templates.filter(x => x !== editing.id)); editing = null; save(); go('home'); } return;
    case 't-add': readTemplateForm(); return openPicker(exId => { editing.items.push({ id: uid(), exId, sets: 3, repMin: 8, repMax: 12, rest: S.settings.restDefault }); render(); });
    case 't-swap': { readTemplateForm(); const i = +el.dataset.i; return openPicker(exId => { editing.items[i].exId = exId; render(); }); }
    case 't-del': { readTemplateForm(); editing.items.splice(+el.dataset.i, 1); return render(); }
    case 't-up': case 't-down': { readTemplateForm(); const i = +el.dataset.i, j = act === 't-up' ? i - 1 : i + 1; if (j >= 0 && j < editing.items.length) [editing.items[i], editing.items[j]] = [editing.items[j], editing.items[i]]; return render(); }

    case 'hist-tab': return go('history', el.dataset.v);
    case 'open-session': return go('session', id);
    case 'back-history': return go('history');
    case 'open-ex': return go('exercise', id);
    case 'del-session': if (confirm('Delete this workout permanently?')) { S.sessions = S.sessions.filter(s => s.id !== id); save(); go('history'); } return;
    case 'pull-kcal': return pullKcal(id);
    case 'save-kcal': { const v = num($('#kcal-manual').value); if (!v) return toast('Enter a number'); const s = findAnySession(id); s.kcal = v; s.kcalSource = 'manual'; save(); toast('Saved'); return render(); }

    case 'add-protein': return addProtein(+el.dataset.v);
    case 'add-protein-custom': { const v = num($('#p-custom').value); if (!v) return toast('Enter grams'); return addProtein(v, $('#p-note').value.trim()); }
    case 'del-protein': { const d = todayKey(); S.protein[d].splice(+el.dataset.i, 1); save(); return render(); }
    case 'log-weight': {
      const v = num($('#bw').value); if (!v) return toast('Enter a weight');
      const d = todayKey(); S.weights = S.weights.filter(w => todayKey(new Date(w.ts)) !== d); S.weights.push({ ts: Date.now(), v }); S.weights.sort((a, b) => a.ts - b.ts); save(); toast('Logged'); return render();
    }
    case 'del-weight': if (confirm('Delete this weigh-in?')) { S.weights = S.weights.filter(w => String(w.ts) !== el.dataset.ts); save(); render(); } return;

    case 'sign-in': case 'sign-up': {
      readCloudForm(); const email = $('#c-email').value.trim(), pass = $('#c-pass').value;
      if (!cloudReady()) return toast('Enter the Supabase URL and anon key first');
      if (!email || !pass) return toast('Enter email and password');
      cloud.email = email; saveCloud();
      try {
        const j = act === 'sign-in' ? await authCall('token?grant_type=password', { email, password: pass }) : await authCall('signup', { email, password: pass });
        setAuthFrom(j); toast('Signed in'); await pullAndMerge(true); await loadToken(); render();
      } catch (err) { toast(err.message, 5000); }
      return;
    }
    case 'sign-out': if (confirm('Sign out? Data stays on this phone.')) { auth = null; saveAuth(); cloud.token = null; saveCloud(); render(); } return;
    case 'sync-now': readCloudForm(); return pullAndMerge(true);
    case 'new-token': {
      if (cloud.token && !confirm('Regenerate? You will need to paste the new token into the Shortcut.')) return;
      const tk = randomToken();
      try { await rest('wk_tokens', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: auth.user_id, token: tk }) }); cloud.token = tk; saveCloud(); render(); toast('Token ready'); }
      catch (err) { toast('Could not save token: ' + err.message.slice(0, 80), 5000); }
      return;
    }
    case 'copy-token': try { await navigator.clipboard.writeText(cloud.token); toast('Copied'); } catch (err) { toast('Long-press the token to copy'); } return;
    case 'export': {
      const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }); const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `liftlog-backup-${todayKey()}.json`; a.click(); return;
    }
    case 'import': return $('#import-file').click();
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.f && S.active) { // set inputs: update state without re-render
    const tr = t.closest('tr'); const x = S.active.entries[+tr.dataset.ei].sets[+tr.dataset.si];
    const v = t.value.trim() === '' ? null : num(t.value); x[t.dataset.f] = v; save();
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'prog-select') { S.activeProgram = t.value; save(); return render(); }
  if (t.dataset.set) {
    const k = t.dataset.set; let v = t.type === 'checkbox' ? t.checked : t.value;
    if (['step', 'restDefault', 'proteinTarget'].includes(k)) v = num(v) || S.settings[k];
    S.settings[k] = v; save(); if (k === 'units') render();
  }
  if (['c-url', 'c-key', 'c-shortcut'].includes(t.id)) { readCloudForm(); if (t.id !== 'c-shortcut') render(); }
  if (t.id === 'import-file' && t.files[0]) {
    const fr = new FileReader();
    fr.onload = () => { try { const d = JSON.parse(fr.result); if (!d.v || !Array.isArray(d.sessions)) throw new Error('Not a LiftLog backup'); if (!confirm(`Replace everything on this phone with this backup (${d.sessions.length} workouts)?`)) return; S = Object.assign(DEFAULT_STATE(), d); save(); toast('Imported'); render(); } catch (err) { toast(err.message); } };
    fr.readAsText(t.files[0]);
  }
});
document.addEventListener('focusin', e => { if (e.target.matches('.sets input')) setTimeout(() => e.target.select(), 10); });

function readTemplateForm() {
  if (!editing) return; const n = $('#t-name'); if (n) editing.name = n.value.trim() || 'Plan';
  $$('.tmpl-item').forEach(row => { const it = editing.items[+row.dataset.ti]; $$('input[data-tf]', row).forEach(inp => { if (inp.dataset.tf === 'rir') { it.rir = inp.value.trim() || undefined; return; } const v = num(inp.value); it[inp.dataset.tf] = inp.dataset.tf === 'sets' ? Math.max(1, Math.round(v || 1)) : (v == null ? null : Math.round(v)); }); });
}
function readCloudForm() {
  const u = $('#c-url'), k = $('#c-key'), sc = $('#c-shortcut');
  if (u) cloud.url = u.value.trim().replace(/\/$/, ''); if (k) cloud.key = k.value.trim(); if (sc) cloud.shortcut = sc.value.trim() || 'LiftLog Calories';
  saveCloud();
}
async function loadToken() { try { const r = await rest('wk_tokens?select=token&user_id=eq.' + auth.user_id); if (r && r[0]) { cloud.token = r[0].token; saveCloud(); } } catch (e) { } }
function addProtein(g, note) { const d = todayKey(); (S.protein[d] ||= []).push({ t: Date.now(), g, note: note || '' }); save(); toast(`+${g}g protein`); render(); }

/* ---------- charts (tiny SVG) ---------- */
function lineChart(pts, withAvg) {
  if (pts.length < 2) return '<div class="mute small" style="padding:20px 0">Need at least two data points.</div>';
  const W = 340, H = 150, P = 28; const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); if (y1 - y0 < 1) { y0 -= 1; y1 += 1; } const pad = (y1 - y0) * .12; y0 -= pad; y1 += pad;
  const X = x => P + (x - x0) / (x1 - x0 || 1) * (W - P - 8), Y = y => 8 + (1 - (y - y0) / (y1 - y0)) * (H - 30);
  const line = pts.map(p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  let avg = '';
  if (withAvg) { const a = pts.map((p, i) => { const win = pts.filter(q => q.x <= p.x && q.x > p.x - 7 * 864e5); return { x: p.x, y: win.reduce((s, q) => s + q.y, 0) / win.length }; }); avg = `<polyline fill="none" stroke="#e11d2e" stroke-width="2.5" points="${a.map(p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}"/>`; }
  const dot = withAvg ? '#6b6b78' : '#e11d2e';
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    <line x1="${P}" x2="${W - 8}" y1="${Y(y1 - pad)}" y2="${Y(y1 - pad)}" stroke="#2c2c34"/><line x1="${P}" x2="${W - 8}" y1="${Y(y0 + pad)}" y2="${Y(y0 + pad)}" stroke="#2c2c34"/>
    <text x="2" y="${Y(y1 - pad) + 4}" fill="#9a9aa6" font-size="10">${Math.round(y1 - pad)}</text><text x="2" y="${Y(y0 + pad) + 4}" fill="#9a9aa6" font-size="10">${Math.round(y0 + pad)}</text>
    <polyline fill="none" stroke="${withAvg ? '#4a4a55' : '#e11d2e'}" stroke-width="${withAvg ? 1.5 : 2.5}" points="${line}"/>${avg}
    ${pts.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" fill="${dot}"/>`).join('')}
    <text x="${P}" y="${H - 4}" fill="#9a9aa6" font-size="10">${new Date(x0).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>
    <text x="${W - 8}" y="${H - 4}" fill="#9a9aa6" font-size="10" text-anchor="end">${new Date(x1).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text></svg>`;
}
function barChart(days, tgt) {
  const W = 340, H = 90, max = Math.max(tgt, ...days.map(d => d.v)) * 1.1, bw = W / days.length;
  const Y = v => H - 16 - v / max * (H - 22);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}"><line x1="0" x2="${W}" y1="${Y(tgt)}" y2="${Y(tgt)}" stroke="#22c55e" stroke-dasharray="4 4" opacity=".6"/>
    ${days.map((d, i) => `<rect x="${i * bw + 8}" y="${Y(d.v)}" width="${bw - 16}" height="${Math.max(0, H - 16 - Y(d.v))}" rx="4" fill="${d.v >= tgt ? '#22c55e' : '#e11d2e'}"/><text x="${i * bw + bw / 2}" y="${H - 3}" fill="#9a9aa6" font-size="10" text-anchor="middle">${d.lbl}</text>`).join('')}</svg>`;
}

/* ---------- lifecycle ---------- */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (auth && cloudReady()) push(); }
  else { if (S.active && route.view === 'workout') requestWake(); if (pendingKcal) pollKcal(); render(); }
});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
if (migratePrograms()) save(); else if (!S.updatedAt) save(true);
if (S.active) route.view = 'workout';
render();
if (auth && cloudReady()) pullAndMerge(false).then(() => { if (!cloud.token) loadToken(); });
