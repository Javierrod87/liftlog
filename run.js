/* LiftLog running module — interval programs, timer, logging, dashboard.
   Data lives in S.run (synced with the rest of the app state). Lifting data (S.sessions) is never touched,
   so strength progression, PRs and lifting volume are unaffected by runs. */
'use strict';
(() => {
  /* ---------- defaults ---------- */
  const C25K_WEEKS = [[30, 120, 8], [45, 120, 8], [60, 120, 8], [90, 120, 7], [120, 120, 6], [180, 120, 5], [240, 120, 4], [300, 120, 4], [480, 120, 3], [720, 120, 2], [900, 120, 2], [1800, 0, 1]];
  const DEFAULT_C25K = () => ({
    id: 'c25k-mod', name: 'Couch to 5K – Modified', builtIn: true, sessionsPerWeek: 2,
    weeks: C25K_WEEKS.map(([work, rest, reps]) => ({ warm: 300, work, rest, reps, cool: 300 }))
  });
  const DEFAULT_RUN = () => ({
    v: 1, programs: [DEFAULT_C25K()], activeProgram: 'c25k-mod', progress: {}, sessions: [], active: null, flag: null,
    settings: {
      speeds: { warm: '2.5–3.0', walk: '2.8–3.3', jog: '3.8–4.5', cool: '2.5', incline: '0%', rpe: '3–5' },
      schedule: ['rest', 'lift', 'lift', 'run', 'lift', 'lift', 'run'], // index 0 = Sunday
      voice: true, indoor: true
    }
  });
  function ensureRun() {
    if (!S.run || !S.run.v) { S.run = DEFAULT_RUN(); return; }
    const d = DEFAULT_RUN();
    for (const k in d) if (S.run[k] === undefined) S.run[k] = d[k];
    for (const k in d.settings) if (S.run.settings[k] === undefined) S.run.settings[k] = d.settings[k];
    for (const k in d.settings.speeds) if (S.run.settings.speeds[k] === undefined) S.run.settings.speeds[k] = d.settings.speeds[k];
    if (!S.run.programs.some(p => p.id === 'c25k-mod')) S.run.programs.unshift(DEFAULT_C25K());
  }
  const R = () => S.run;
  const runProg = () => R().programs.find(p => p.id === R().activeProgram) || R().programs[0];
  const runProgress = p => (R().progress[p.id] = R().progress[p.id] || { week: 1, done: {} });
  const LABEL = { warm: 'Warm-up walk', walk: 'Walk', jog: 'Jog', cool: 'Cool-down walk' };
  const SPEEDKEY = { warm: 'warm', walk: 'walk', jog: 'jog', cool: 'cool' };
  const fmtDur = s => s < 60 ? `${s} s` : s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const mins = s => Math.round(s / 60);
  function buildSegs(w) {
    const s = [];
    if (w.warm) s.push({ k: 'warm', d: w.warm });
    for (let i = 0; i < w.reps; i++) {
      s.push({ k: 'jog', d: w.work, n: i + 1, of: w.reps });
      if (w.rest && i < w.reps - 1) s.push({ k: 'walk', d: w.rest, n: i + 1, of: w.reps - 1 });
    }
    if (w.cool) s.push({ k: 'cool', d: w.cool });
    return s;
  }
  const segTotal = segs => segs.reduce((a, x) => a + x.d, 0);
  const weekDesc = w => w.rest ? `${w.reps} × ${fmtDur(w.work)} jog / ${fmtDur(w.rest)} walk` : `${fmtDur(w.work)} continuous jog`;
  function completion(p) {
    const pr = runProgress(p); let n = 0;
    for (let w = 1; w <= p.weeks.length; w++) n += Math.min(pr.done[w] || 0, p.sessionsPerWeek);
    return { n, total: p.weeks.length * p.sessionsPerWeek };
  }
  const currentSessionNo = p => { const pr = runProgress(p); return Math.min((pr.done[pr.week] || 0) + 1, p.sessionsPerWeek); };
  const weekComplete = p => { const pr = runProgress(p); return (pr.done[pr.week] || 0) >= p.sessionsPerWeek; };

  /* ---------- timer engine (timestamp-based: correct across locks/backgrounding) ---------- */
  function effSec(a, now = Date.now()) { return (now - a.startedAt - a.pausedMs - (a.pausedAt ? now - a.pausedAt : 0) + a.offsetMs) / 1000; }
  function locate(a, pos) {
    let t = 0;
    for (let i = 0; i < a.segs.length; i++) { const d = a.segs[i].d; if (pos < t + d) return { i, into: pos - t, left: t + d - pos }; t += d; }
    return { i: a.segs.length, into: 0, left: 0, done: true };
  }
  // attribute effective time from a.acctPos to pos to the segments it passed through
  function account(a, pos) {
    const T = segTotal(a.segs); pos = Math.min(pos, T);
    let p = a.acctPos;
    while (p < pos - 1e-6) { const L = locate(a, p); if (L.done) break; const c = Math.min(L.left, pos - p); a.segSec[L.i] = (a.segSec[L.i] || 0) + c; p += c; }
    a.acctPos = Math.max(a.acctPos, p);
  }
  let lastPersist = 0;
  const persist = force => { if (force || Date.now() - lastPersist > 3000) { lastPersist = Date.now(); save(true); } };

  /* ---------- audio / speech / vibration cues ---------- */
  function tone(freq, t0, dur, vol = .3) {
    if (!audioCtx) return;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + t0;
    o.frequency.value = freq; o.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.start(t); o.stop(t + dur + .02);
  }
  const vib = p => { if (navigator.vibrate) try { navigator.vibrate(p); } catch (e) { } };
  function say(text) {
    if (!R().settings.voice || !('speechSynthesis' in window)) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.05; speechSynthesis.speak(u); } catch (e) { }
  }
  function cue(a, i) {
    const s = a.segs[i]; if (!s) return;
    if (s.k === 'jog') { tone(660, 0, .18); tone(990, .22, .3); vib([250, 100, 250]); }
    else { tone(880, 0, .18); tone(520, .22, .35); vib([500]); }
    say(`${LABEL[s.k]}, ${s.d % 60 === 0 ? s.d / 60 + (s.d === 60 ? ' minute' : ' minutes') : s.d + ' seconds'}`);
  }
  function cueDone() { tone(660, 0, .15); tone(880, .18, .15); tone(1100, .36, .4); vib([200, 100, 200, 100, 400]); say('Workout complete. Nice work.'); }
  const tickBeep = () => tone(1000, 0, .07, .18);

  /* ---------- run lifecycle ---------- */
  function startRun(indoor) {
    if (R().active) return go('runActive');
    const p = runProg(), pr = runProgress(p), w = p.weeks[pr.week - 1];
    unlockAudio(); say(' ');
    const now = Date.now();
    R().active = {
      id: uid(), programId: p.id, programName: p.name, week: pr.week, sessionNo: currentSessionNo(p), indoor: !!indoor,
      segs: buildSegs(w), startedAt: now, pausedAt: null, pausedMs: 0, offsetMs: 0, acctPos: 0, segSec: [], skipped: [],
      lastSeg: 0, lastTick: now, lastCount: ''
    };
    R().settings.indoor = !!indoor;
    save(); requestWake(); go('runActive'); cue(R().active, 0);
  }
  function tick() {
    const a = R() && R().active; if (!a || a.endedAt) return;
    if (recoverInterrupted()) { if (/^run/.test(route.view)) render(); return; }
    const now = Date.now(), live = now - (a.lastTick || 0) < 4000;
    const pos = Math.min(effSec(a, now), segTotal(a.segs));
    if (!a.pausedAt) account(a, pos);
    const L = locate(a, pos);
    if (L.i !== a.lastSeg) { if (live && !a.pausedAt && !L.done) cue(a, L.i); a.lastSeg = L.i; if (route.view === 'runActive') render(); }
    if (!a.pausedAt && !L.done) {
      const sl = Math.ceil(L.left);
      if (sl >= 1 && sl <= 3 && a.lastCount !== L.i + ':' + sl) { a.lastCount = L.i + ':' + sl; if (live) tickBeep(); }
    }
    a.lastTick = now;
    if (L.done) { if (live) cueDone(); return endRun('completed'); }
    persist(false);
    if (route.view === 'runActive') paintTimer(a, pos, L);
  }
  function endRun(status) {
    const a = R().active; if (!a || a.endedAt) return;
    if (!a.pausedAt) account(a, Math.min(effSec(a), segTotal(a.segs)));
    a.endedAt = a.pausedAt || Date.now();
    a.autoStatus = status === 'completed' && a.skipped.some(i => a.segs[i] && a.segs[i].k === 'jog') ? 'partial' : status;
    releaseWake(); save(); go('runFinish');
  }
  function totals(a) {
    let jog = 0, walk = 0, wc = 0, longest = 0;
    a.segs.forEach((s, i) => {
      const t = a.segSec[i] || 0;
      if (s.k === 'jog') { jog += t; if (!a.skipped.includes(i)) longest = Math.max(longest, Math.min(t, s.d)); }
      else if (s.k === 'walk') walk += t; else wc += t;
    });
    return { jog: Math.round(jog), walk: Math.round(walk), wc: Math.round(wc), dur: Math.round(jog + walk + wc), longest: Math.round(longest) };
  }
  // recover a run interrupted by a crash, closed app or long background
  // A gap of 5+ minutes with no timer ticks means the app was closed, crashed or the phone was locked for a while.
  // Freeze the run at the last moment we saw it, then let the user choose: count the gap (kept running) or resume from there.
  const AWAY_MS = 5 * 60e3;
  function recoverInterrupted() {
    const a = R().active; if (!a || a.endedAt || a.pausedAt) return false;
    const gap = Date.now() - (a.lastTick || a.startedAt);
    if (gap > AWAY_MS) { a.pausedAt = a.lastTick || a.startedAt; a.interrupted = true; a.awayMin = Math.round(gap / 60e3); save(true); return true; }
    return false;
  }

  /* ---------- progression ---------- */
  function applyProgress(sess) {
    if (sess.status !== 'completed') return;
    const p = R().programs.find(x => x.id === sess.programId); if (!p) return;
    const pr = runProgress(p), w = sess.week;
    pr.done[w] = (pr.done[w] || 0) + 1;
    const flagged = (sess.discomfort != null && sess.discomfort >= 5) || (sess.rpe != null && sess.rpe >= 8);
    R().flag = flagged ? { programId: p.id, week: w, discomfort: sess.discomfort, rpe: sess.rpe, at: Date.now() } : null;
    if (pr.week === w && pr.done[w] >= p.sessionsPerWeek && w < p.weeks.length) {
      if (flagged) R().flag.hold = true;
      else { pr.week = w + 1; toast(`Week ${w + 1} unlocked`); }
    }
  }

  /* ---------- views ---------- */
  const runSessions = () => R().sessions.slice().sort((a, b) => b.start - a.start);
  const done = s => s.status !== 'skipped';
  function statsOf(list) {
    const ok = list.filter(done);
    const sum = f => ok.reduce((a, s) => a + (num(s[f]) || 0), 0);
    const withPace = ok.filter(s => num(s.distance) > 0 && s.durSec > 0);
    return {
      runs: ok.length, dist: sum('distance'), jog: sum('jogSec'), walk: ok.reduce((a, s) => a + (s.walkSec || 0) + (s.wcSec || 0), 0),
      kcal: sum('kcal'), longest: Math.max(0, ...ok.map(s => s.longestJog || 0)), longestDist: Math.max(0, ...ok.map(s => num(s.distance) || 0)),
      bestPace: withPace.length ? Math.min(...withPace.map(s => s.durSec / 60 / num(s.distance))) : null,
      mostJog: Math.max(0, ...ok.map(s => s.jogSec || 0))
    };
  }
  const paceStr = p => p ? `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, '0')} /mi` : '—';
  function barChart(labels, vals, unitLbl) {
    const W = 340, H = 120, max = Math.max(1, ...vals), bw = W / vals.length;
    const Y = v => H - 18 - v / max * (H - 30);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">${vals.map((v, i) => `<rect x="${(i * bw + 3).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(0, H - 18 - Y(v)).toFixed(1)}" rx="3" fill="#e11d2e"/>${v ? `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${(Y(v) - 3).toFixed(1)}" fill="#9a9aa6" font-size="9" text-anchor="middle">${Math.round(v)}</text>` : ''}<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 4}" fill="#9a9aa6" font-size="9" text-anchor="middle">${labels[i]}</text>`).join('')}</svg><div class="mute small">${unitLbl}</div>`;
  }
  function weeklyJog(list) {
    const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
    const thisW = monday(Date.now()), out = [];
    for (let k = 7; k >= 0; k--) {
      const ws = thisW - k * 7 * 864e5, we = ws + 7 * 864e5;
      const m = list.filter(s => done(s) && s.start >= ws && s.start < we).reduce((a, s) => a + (s.jogSec || 0), 0) / 60;
      out.push({ lbl: new Date(ws).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }), v: m });
    }
    return out;
  }

  VIEWS.run = () => {
    const p = runProg(), pr = runProgress(p), w = p.weeks[pr.week - 1], c = completion(p), a = R().active;
    const segs = buildSegs(w), st = statsOf(R().sessions), list = runSessions(), f = R().flag;
    const sp = R().settings.speeds, wc = weekComplete(p), last = pr.week >= p.weeks.length && wc;
    const wk = weeklyJog(R().sessions);
    const pacePts = list.filter(s => done(s) && num(s.distance) > 0 && s.durSec).map(s => ({ x: s.start, y: s.durSec / 60 / num(s.distance) })).reverse();
    const hrPts = list.filter(s => done(s) && num(s.avgHr)).map(s => ({ x: s.start, y: num(s.avgHr) })).reverse();
    const rpePts = list.filter(s => done(s) && s.rpe != null).map(s => ({ x: s.start, y: s.rpe })).reverse();
    const durPts = list.filter(done).map(s => ({ x: s.start, y: s.longestJog / 60 })).reverse();
    return `<h1>Run</h1>
    ${R().programs.length > 1 ? `<select id="run-prog" style="margin-bottom:10px">${R().programs.map(x => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
    ${a ? `<div class="card" style="border-color:var(--red)"><div class="row between"><div><div class="mute small">${a.endedAt ? 'Finished — not saved yet' : a.interrupted ? 'Interrupted run' : 'Run in progress'}</div><h3>Week ${a.week} · Session ${a.sessionNo}</h3></div><button class="primary" data-act="r-resume">${a.endedAt ? 'Save' : 'Resume'}</button></div></div>` : ''}
    ${f && f.programId === p.id ? `<div class="card" style="border-color:var(--amber)"><div class="amber" style="font-weight:700">Recovery check</div>
      <div class="small" style="margin-top:4px">Last run: ${f.discomfort != null ? `discomfort ${f.discomfort}/10` : ''}${f.discomfort != null && f.rpe != null ? ', ' : ''}${f.rpe != null ? `effort ${f.rpe}/10` : ''}. Take an extra rest day before the next run, and ${f.hold ? `repeat week ${f.week} before moving up` : 'keep the next session easy'}. Sharp pain or pain that lasts more than a few days is a reason to stop and get it checked.</div>
      <div class="row" style="margin-top:10px;flex-wrap:wrap">${f.hold ? `<button class="sm primary" data-act="r-repeat-week">Repeat week ${f.week}</button><button class="sm" data-act="r-advance">Advance anyway</button>` : ''}<button class="sm ghost" data-act="r-flag-ok">Dismiss</button></div></div>` : ''}
    <div class="card">
      <div class="row between"><div><div class="mute small">${esc(p.name)}</div><h3>Week ${pr.week} of ${p.weeks.length} · ${wc ? 'week complete' : `Session ${currentSessionNo(p)} of ${p.sessionsPerWeek}`}</h3></div><button class="sm ghost" data-act="r-edit-prog">Edit</button></div>
      <div style="margin:8px 0 2px;font-weight:600">${weekDesc(w)}</div>
      <div class="mute small">${fmtDur(w.warm)} warm-up · ${fmtDur(w.cool)} cool-down · ${mins(segTotal(segs))} min total</div>
      <div class="mute small" style="margin-top:6px">Treadmill: walk ${esc(sp.walk)} · jog ${esc(sp.jog)} mph · incline ${esc(sp.incline)} · effort ${esc(sp.rpe)}/10</div>
      ${last ? '<div class="green" style="margin-top:10px;font-weight:700">Program complete — 30 minutes continuous! 🎉</div>' : wc && !(f && f.hold) ? `<button class="block primary" style="margin-top:12px" data-act="r-advance">Start week ${pr.week + 1}</button>` : `
      <div class="seg" style="margin:12px 0 8px"><button class="${R().settings.indoor ? 'on' : ''}" data-act="r-io" data-v="1">Treadmill</button><button class="${!R().settings.indoor ? 'on' : ''}" data-act="r-io" data-v="0">Outdoor</button></div>
      <button class="block primary" data-act="r-start" ${a ? 'disabled' : ''}>▶ Start week ${pr.week}, session ${currentSessionNo(p)}</button>
      <div class="mute small" style="margin-top:6px">Start an <b>${R().settings.indoor ? 'Indoor' : 'Outdoor'} Run</b> on your watch at the same time.</div>`}
      <div class="bar" style="margin-top:14px"><div style="width:${(c.n / c.total * 100).toFixed(1)}%"></div></div>
      <div class="row between small mute" style="margin-top:4px"><span>${c.n} of ${c.total} sessions</span><span>${Math.round(c.n / c.total * 100)}%</span></div>
      <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:6px">
        <button class="sm" data-act="r-repeat-session">Repeat last session</button>
        <button class="sm" data-act="r-repeat-week">Restart week</button>
        <select id="run-week" style="width:auto;padding:6px 8px;font-size:14px">${p.weeks.map((_, i) => `<option value="${i + 1}" ${i + 1 === pr.week ? 'selected' : ''}>Week ${i + 1}</option>`).join('')}</select>
        <button class="sm ghost" data-act="r-skip-log">Log skipped</button>
      </div>
    </div>
    <div class="grid3" style="margin-bottom:12px">
      <div class="stat"><div class="v">${st.dist ? fmtNum(st.dist) : '—'}</div><div class="l">miles total</div></div>
      <div class="stat"><div class="v">${mins(st.jog)}</div><div class="l">jog minutes</div></div>
      <div class="stat"><div class="v">${mins(st.walk)}</div><div class="l">walk minutes</div></div>
      <div class="stat"><div class="v">${st.longest ? fmtDur(st.longest) : '—'}</div><div class="l">longest continuous jog</div></div>
      <div class="stat"><div class="v">${st.longestDist ? fmtNum(st.longestDist) : '—'}</div><div class="l">longest distance (mi)</div></div>
      <div class="stat"><div class="v">${st.runs}</div><div class="l">runs logged</div></div>
    </div>
    <div class="card"><h3>Weekly jogging volume</h3>${barChart(wk.map(x => x.lbl), wk.map(x => x.v), 'Jog minutes per week (week starting)')}</div>
    <div class="card"><h3>Longest continuous jog per run</h3><div class="mute small">minutes</div>${lineChart(durPts)}</div>
    <div class="card"><h3>Overall pace</h3><div class="mute small">min/mi, whole workout incl. walking — lower is faster</div>${lineChart(pacePts)}</div>
    ${hrPts.length ? `<div class="card"><h3>Average heart rate</h3><div class="mute small">bpm</div>${lineChart(hrPts)}</div>` : ''}
    <div class="card"><h3>Perceived effort</h3><div class="mute small">1–10</div>${lineChart(rpePts)}</div>
    <div class="card"><h3>Personal records</h3>
      <div class="list-item"><div class="grow">Longest continuous jog</div><b>${st.longest ? fmtDur(st.longest) : '—'}</b></div>
      <div class="list-item"><div class="grow">Most jogging in one run</div><b>${st.mostJog ? fmtClock(st.mostJog) : '—'}</b></div>
      <div class="list-item"><div class="grow">Longest distance</div><b>${st.longestDist ? fmtNum(st.longestDist) + ' mi' : '—'}</b></div>
      <div class="list-item"><div class="grow">Fastest overall pace</div><b>${paceStr(st.bestPace)}</b></div>
      <div class="list-item"><div class="grow">Calories recorded</div><b>${st.kcal ? Math.round(st.kcal).toLocaleString() + ' kcal' : '—'}</b></div>
    </div>
    <div class="row between"><h2>Recent runs</h2><button class="sm" data-act="r-settings">Running settings</button></div>
    ${runList(list.slice(0, 10))}
    <div class="row" style="margin-top:6px"><button class="sm ghost" data-act="r-new-prog">+ Create a program</button></div>`;
  };
  function runList(list) {
    if (!list.length) return '<div class="card mute">No runs logged yet.</div>';
    return `<div class="card">${list.map(s => `<div class="list-item" data-act="r-open" data-id="${s.id}"><div class="grow"><div style="font-weight:600">W${s.week} S${s.sessionNo} · ${esc(s.programName || '')}</div><div class="mute small">${fmtDate(s.start)} · ${s.status === 'skipped' ? 'skipped' : `${fmtClock(s.durSec)} · jog ${mins(s.jogSec)} min${num(s.distance) ? ` · ${fmtNum(num(s.distance))} mi` : ''}${s.status === 'partial' ? ' · partial' : ''}`}</div></div><span class="chev">›</span></div>`).join('')}</div>`;
  }

  VIEWS.runActive = () => {
    const a = R().active; if (!a) { route.view = 'run'; return VIEWS.run(); }
    if (a.endedAt) { route.view = 'runFinish'; return VIEWS.runFinish(); }
    const pos = Math.min(effSec(a), segTotal(a.segs)), L = locate(a, pos), s = a.segs[L.i] || a.segs[a.segs.length - 1], nx = a.segs[L.i + 1];
    const jogs = a.segs.filter(x => x.k === 'jog').length;
    return `<div class="run-screen k-${s.k}">
      <div class="row between"><div class="mute small">Week ${a.week} · Session ${a.sessionNo} · ${a.indoor ? 'Treadmill' : 'Outdoor'}</div><button class="sm ghost" data-act="r-end">End</button></div>
      ${a.interrupted ? `<div class="card" style="margin:10px 0 0;border-color:var(--amber)"><div class="amber small" style="font-weight:700">Away for about ${a.awayMin || '?'} min</div><div class="small" style="margin-top:4px">The run is paused at the point the app last saw it.</div><div class="row" style="margin-top:8px;flex-wrap:wrap"><button class="sm primary" data-act="r-away-keep">I kept going — count that time</button><button class="sm" data-act="r-resume-timer">Resume from where I left</button></div></div>` : ''}
      <div class="run-kind" id="r-kind">${LABEL[s.k]}${s.k === 'jog' ? ` <span class="run-of">${s.n} of ${jogs}</span>` : s.k === 'walk' ? ` <span class="run-of">${s.n} of ${s.of}</span>` : ''}</div>
      <div class="run-time" id="r-left">${fmtClock(L.left)}</div>
      <div class="run-speed" id="r-speed">${a.indoor ? `${esc(R().settings.speeds[SPEEDKEY[s.k]])} mph · incline ${esc(R().settings.speeds.incline)}` : `Effort ${esc(R().settings.speeds.rpe)}/10`}</div>
      <div class="run-next" id="r-next">${nx ? `Next: ${LABEL[nx.k]} ${fmtDur(nx.d)}` : 'Last interval'}</div>
      <div class="bar" style="margin:16px 0 6px"><div id="r-bar" style="width:${(pos / segTotal(a.segs) * 100).toFixed(1)}%"></div></div>
      <div class="row between small mute"><span>Elapsed <b id="r-el">${fmtClock(pos)}</b></span><span>Interval <b>${L.i + 1}/${a.segs.length}</b></span><span>Left <b id="r-rem">${fmtClock(segTotal(a.segs) - pos)}</b></span></div>
      <div class="run-controls">
        <button class="ghost" data-act="r-restart-int">↺ Restart</button>
        <button class="primary run-big" data-act="${a.pausedAt ? 'r-resume-timer' : 'r-pause'}">${a.pausedAt ? '▶ Resume' : '❚❚ Pause'}</button>
        <button class="ghost" data-act="r-skip-int">Skip ⏭</button>
      </div>
      <div class="mute small" style="text-align:center;margin-top:14px">Keep LiftLog open with the screen on for sound cues. iPhone mutes web apps when locked, but the timer stays correct.</div>
    </div>`;
  };
  function paintTimer(a, pos, L) {
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    set('r-left', fmtClock(L.left)); set('r-el', fmtClock(pos)); set('r-rem', fmtClock(segTotal(a.segs) - pos));
    const b = document.getElementById('r-bar'); if (b) b.style.width = (pos / segTotal(a.segs) * 100).toFixed(1) + '%';
  }

  VIEWS.runFinish = (editId) => {
    const ed = editId ? R().sessions.find(s => s.id === editId) : null;
    const a = R().active;
    if (!ed && (!a || !a.endedAt)) { route.view = 'run'; return VIEWS.run(); }
    const t = ed ? { dur: ed.durSec, jog: ed.jogSec, walk: ed.walkSec, wc: ed.wcSec, longest: ed.longestJog } : totals(a);
    const v = ed || { indoor: a.indoor, status: a.autoStatus, week: a.week, sessionNo: a.sessionNo };
    const opt = (n0, n1, cur) => Array.from({ length: n1 - n0 + 1 }, (_, i) => n0 + i).map(n => `<option ${cur === n ? 'selected' : ''}>${n}</option>`).join('');
    return `<h1>${ed ? 'Edit run' : 'Run finished'}</h1>
    <div class="card"><div class="mute small">Week ${v.week} · Session ${v.sessionNo}</div>
      <div class="grid3" style="margin-top:10px">
        <div class="stat"><div class="v">${fmtClock(t.dur)}</div><div class="l">total time</div></div>
        <div class="stat"><div class="v">${fmtClock(t.jog)}</div><div class="l">jogging</div></div>
        <div class="stat"><div class="v">${fmtClock(t.walk + t.wc)}</div><div class="l">walking (incl. warm-up/cool-down)</div></div>
      </div><div class="mute small" style="margin-top:8px">Longest continuous jog: ${fmtDur(t.longest)}. Times come from the interval timer.</div></div>
    <div class="card">
      <label>Status</label>
      <div class="seg" id="rf-status">${['completed', 'partial', 'skipped'].map(s => `<button class="${v.status === s ? 'on' : ''}" data-act="r-status" data-v="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
      <div class="seg">${[['1', 'Treadmill'], ['0', 'Outdoor']].map(([k, l]) => `<button class="${(v.indoor ? '1' : '0') === k ? 'on' : ''}" data-act="r-fio" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="grid2">
        <div><label>Distance (mi)</label><input id="rf-dist" inputmode="decimal" value="${esc(v.distance ?? '')}" placeholder="from watch/treadmill"></div>
        <div><label>Calories (kcal)</label><input id="rf-kcal" inputmode="numeric" value="${esc(v.kcal ?? '')}" placeholder="or pull from Watch after saving"></div>
        <div><label>Avg heart rate</label><input id="rf-ahr" inputmode="numeric" value="${esc(v.avgHr ?? '')}"></div>
        <div><label>Max heart rate</label><input id="rf-mhr" inputmode="numeric" value="${esc(v.maxHr ?? '')}"></div>
        <div><label>Avg jog speed (mph)</label><input id="rf-js" inputmode="decimal" value="${esc(v.jogSpeed ?? '')}"></div>
        <div><label>Avg walk speed (mph)</label><input id="rf-ws" inputmode="decimal" value="${esc(v.walkSpeed ?? '')}"></div>
        <div><label>Effort (1–10)</label><select id="rf-rpe"><option value="">—</option>${opt(1, 10, v.rpe)}</select></div>
        <div><label>Joint/muscle discomfort (0–10)</label><select id="rf-dis"><option value="">—</option>${opt(0, 10, v.discomfort)}</select></div>
      </div>
      <label>Notes</label><textarea id="rf-notes" rows="2">${esc(v.notes || '')}</textarea>
      <div class="mute small" style="margin-top:8px">Leave anything you don't know blank. Nothing is estimated except where it's labeled.</div>
    </div>
    <button class="block primary" data-act="r-save" data-id="${ed ? ed.id : ''}">${ed ? 'Save changes' : 'Save run'}</button>
    ${ed ? '' : '<button class="block danger" style="margin-top:10px" data-act="r-discard">Discard this run</button>'}`;
  };

  VIEWS.runSession = id => {
    const s = R().sessions.find(x => x.id === id); if (!s) return VIEWS.run();
    const d = num(s.distance), pace = d && s.durSec ? s.durSec / 60 / d : null;
    const estJog = num(s.jogSpeed) && s.jogSec ? s.jogSec / 3600 * num(s.jogSpeed) : null;
    const row = (k, v) => v == null || v === '' ? '' : `<div class="list-item"><div class="grow mute">${k}</div><div>${v}</div></div>`;
    return `<button class="sm ghost" data-act="r-back">‹ Run</button>
    <h1 style="margin-top:10px">Week ${s.week} · Session ${s.sessionNo}</h1>
    <div class="mute small" style="margin:-8px 0 12px">${new Date(s.start).toLocaleString()} · ${esc(s.programName || '')} · ${s.indoor ? 'Treadmill' : 'Outdoor'} · <b>${s.status}</b></div>
    <div class="card">
      ${row('Total time', s.status === 'skipped' ? null : fmtClock(s.durSec))}
      ${row('Jogging', s.status === 'skipped' ? null : fmtClock(s.jogSec))}
      ${row('Walking (incl. warm-up/cool-down)', s.status === 'skipped' ? null : fmtClock((s.walkSec || 0) + (s.wcSec || 0)))}
      ${row('Longest continuous jog', s.longestJog ? fmtDur(s.longestJog) : null)}
      ${row('Distance (total)', d ? fmtNum(d) + ' mi' : null)}
      ${row('Jogging distance (est. from jog speed)', estJog ? fmtNum(estJog) + ' mi' : null)}
      ${row('Average pace (whole workout)', pace ? paceStr(pace) : null)}
      ${row('Avg jog speed', num(s.jogSpeed) ? s.jogSpeed + ' mph' : null)}
      ${row('Avg walk speed', num(s.walkSpeed) ? s.walkSpeed + ' mph' : null)}
      ${row('Avg / max heart rate', num(s.avgHr) || num(s.maxHr) ? `${s.avgHr || '—'} / ${s.maxHr || '—'} bpm` : null)}
      ${row('Effort', s.rpe != null ? s.rpe + '/10' : null)}
      ${row('Discomfort', s.discomfort != null ? s.discomfort + '/10' : null)}
      ${s.notes ? `<div class="small" style="margin-top:8px">${esc(s.notes)}</div>` : ''}
    </div>
    ${s.status !== 'skipped' ? caloriesCard(s) : ''}
    <button class="block" data-act="r-edit" data-id="${s.id}">Edit</button>
    <button class="block danger" style="margin-top:10px" data-act="r-del" data-id="${s.id}">Delete this run</button>`;
  };

  let progDraft = null;
  VIEWS.runProgEdit = () => {
    const p = progDraft; if (!p) return VIEWS.run();
    return `<div class="row between"><button class="sm ghost" data-act="r-prog-cancel">Cancel</button><button class="sm primary" data-act="r-prog-save">Save</button></div>
    <label>Program name</label><input id="rp-name" value="${esc(p.name)}" ${p.builtIn ? 'disabled' : ''}>
    <div class="grid2"><div><label>Sessions per week</label><input id="rp-spw" inputmode="numeric" value="${p.sessionsPerWeek}"></div><div></div></div>
    <div class="card" style="margin-top:12px;overflow-x:auto">
      <table class="rp-table"><thead><tr><th>Wk</th><th>Warm (min)</th><th>Jog (sec)</th><th>Walk (sec)</th><th>Reps</th><th>Cool (min)</th></tr></thead><tbody>
      ${p.weeks.map((w, i) => `<tr data-w="${i}"><td>${i + 1}</td><td><input data-f="warm" value="${w.warm / 60}"></td><td><input data-f="work" value="${w.work}"></td><td><input data-f="rest" value="${w.rest}"></td><td><input data-f="reps" value="${w.reps}"></td><td><input data-f="cool" value="${w.cool / 60}"></td></tr>`).join('')}
      </tbody></table>
      <div class="row" style="margin-top:10px"><button class="sm" data-act="r-week-add">+ Week</button><button class="sm ghost" data-act="r-week-del">− Last week</button></div>
    </div>
    ${p.builtIn ? '<button class="block" data-act="r-prog-reset">Reset to the original plan</button>' : '<button class="block danger" data-act="r-prog-del">Delete this program</button>'}
    <div class="mute small" style="margin-top:10px">Changes apply to future runs. Your progress and logged runs aren't affected.</div>`;
  };
  function readProgForm() {
    const p = progDraft; if (!p) return;
    const n = $('#rp-name'); if (n && !p.builtIn) p.name = n.value.trim() || p.name;
    const sp = num(($('#rp-spw') || {}).value); if (sp) p.sessionsPerWeek = Math.max(1, Math.min(7, Math.round(sp)));
    $$('.rp-table tr[data-w]').forEach(tr => {
      const w = p.weeks[+tr.dataset.w];
      $$('input', tr).forEach(inp => {
        const v = num(inp.value); if (v == null) return;
        const f = inp.dataset.f; w[f] = f === 'warm' || f === 'cool' ? Math.max(0, Math.round(v * 60)) : f === 'reps' ? Math.max(1, Math.round(v)) : Math.max(0, Math.round(v));
      });
    });
  }

  /* ---------- schedule / home + history integration ---------- */
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayKey = d => todayKey(new Date(d));
  function heavyLegsOn(key) {
    return S.sessions.some(s => dayKey(s.start) === key && (() => {
      const t = S.templates.find(x => x.id === s.templateId);
      if (t && t.warmup === 'lower') return true;
      const legSets = s.entries.reduce((a, en) => a + (ex(en.exId).group === 'Legs' ? en.sets.length : 0), 0);
      return legSets >= 8;
    })());
  }
  function todayCard() {
    const now = new Date(), plan = R().settings.schedule[now.getDay()], key = todayKey(now);
    const yest = todayKey(new Date(Date.now() - 864e5));
    const p = runProg(), pr = runProgress(p);
    const ranToday = R().sessions.some(s => dayKey(s.start) === key && done(s)), liftedToday = S.sessions.some(s => dayKey(s.start) === key);
    // week strip Mon..Sun
    const mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const strip = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon.getTime() + i * 864e5), k = todayKey(d), pl = R().settings.schedule[d.getDay()];
      const did = R().sessions.some(s => dayKey(s.start) === k && done(s)) ? 'R' : S.sessions.some(s => dayKey(s.start) === k) ? 'L' : '';
      return `<div class="wk-day ${k === key ? 'today' : ''} ${did ? 'did' : ''}"><div class="small">${DAYS[d.getDay()][0]}</div><div class="wk-p">${did ? '✓' : pl === 'run' ? 'R' : pl === 'lift' ? 'L' : '–'}</div></div>`;
    }).join('');
    let body = '';
    if (plan === 'run') {
      const warn = heavyLegsOn(yest) ? '<div class="amber small" style="margin-top:6px">Yesterday was a heavy leg day. Keep the run easy, or swap it with tomorrow.</div>' : '';
      body = ranToday ? '<div class="green">✓ Run done today</div>' : `<div class="row between"><div><div style="font-weight:700">Run · Week ${pr.week}, session ${currentSessionNo(p)}</div><div class="mute small">${weekDesc(p.weeks[pr.week - 1])}</div></div><button class="primary" data-nav="run">Go</button></div>${warn}`;
    } else if (plan === 'lift') body = liftedToday ? '<div class="green">✓ Lift done today</div>' : '<div style="font-weight:700">Lifting day</div><div class="mute small">Your next workout is below.</div>';
    else body = '<div style="font-weight:700">Rest day</div><div class="mute small">Recovery counts. Easy walking is fine.</div>';
    return `<div class="card"><div class="row between"><div class="mute small">Today · ${DAYS[now.getDay()]}</div><button class="sm ghost" data-act="r-settings">Schedule</button></div><div style="margin-top:6px">${body}</div><div class="wk-strip">${strip}</div></div>`;
  }
  const baseHome = VIEWS.home;
  VIEWS.home = p => baseHome(p).replace('<h1>LiftLog</h1>', '<h1>LiftLog</h1>' + todayCard());
  const baseHistory = VIEWS.history;
  VIEWS.history = tab => {
    if (tab === 'runs') return `<h1>History</h1><div class="seg"><button data-act="hist-tab" data-v="sessions">Workouts</button><button data-act="hist-tab" data-v="exercises">Exercises</button><button class="on" data-act="hist-tab" data-v="runs">Runs</button></div>${runList(runSessions())}`;
    return baseHistory(tab).replace(/(<button class="[^"]*" data-act="hist-tab" data-v="exercises">Exercises<\/button>)/, '$1<button data-act="hist-tab" data-v="runs">Runs</button>');
  };

  function settingsSheet() {
    const st = R().settings, sp = st.speeds, sch = st.schedule;
    const order = [1, 2, 3, 4, 5, 6, 0];
    const rest = sch.includes('rest');
    sheet(`<div class="row between"><h2>Running settings</h2><button class="sm ghost" data-act="close-modal">Done</button></div>
      <h3>Weekly schedule</h3>
      <div class="sched">${order.map(d => `<div><div class="small mute">${DAYS[d]}</div><select data-rs-day="${d}">${['lift', 'run', 'rest'].map(o => `<option value="${o}" ${sch[d] === o ? 'selected' : ''}>${o[0].toUpperCase() + o.slice(1)}</option>`).join('')}</select></div>`).join('')}</div>
      ${rest ? '' : '<div class="amber small" style="margin-top:6px">No rest day this week. Keep at least one full rest day.</div>'}
      <div class="mute small" style="margin-top:6px">Try to put runs after an upper-body day or a rest day, not right after heavy legs.</div>
      <h3 style="margin-top:16px">Treadmill guide (informational)</h3>
      <div class="grid2">${[['warm', 'Warm-up mph'], ['walk', 'Walk mph'], ['jog', 'Jog mph'], ['cool', 'Cool-down mph'], ['incline', 'Incline'], ['rpe', 'Target effort /10']].map(([k, l]) => `<div><label>${l}</label><input data-rs-speed="${k}" value="${esc(sp[k])}"></div>`).join('')}</div>
      <label class="row" style="color:var(--text);font-size:15px;margin-top:14px"><input type="checkbox" style="width:auto" data-rs-voice ${st.voice ? 'checked' : ''}> Spoken cues ("Jog, 2 minutes")</label>`);
  }

  /* ---------- events ---------- */
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act; if (!act.startsWith('r-') && act !== 'hist-tab') return;
    const id = el.dataset.id;
    const p = runProg(), pr = runProgress(p);
    switch (act) {
      case 'hist-tab': if (el.dataset.v === 'runs') { e.stopImmediatePropagation(); go('history', 'runs'); } return;
      case 'r-start': return startRun(R().settings.indoor);
      case 'r-io': R().settings.indoor = el.dataset.v === '1'; save(); return render();
      case 'r-resume': return go(R().active && R().active.endedAt ? 'runFinish' : 'runActive');
      case 'r-pause': { const a = R().active; if (a && !a.pausedAt) { account(a, effSec(a)); a.pausedAt = Date.now(); persist(true); render(); } return; }
      case 'r-resume-timer': {
        const a = R().active; if (!a || !a.pausedAt) return;
        unlockAudio(); a.pausedMs += Date.now() - a.pausedAt; a.pausedAt = null; a.interrupted = false; a.lastTick = Date.now();
        persist(true); requestWake(); render(); return;
      }
      case 'r-skip-int': {
        const a = R().active; if (!a) return; const pos = effSec(a); if (!a.pausedAt) account(a, pos);
        const L = locate(a, pos); if (L.done) return;
        a.skipped.push(L.i); a.offsetMs += L.left * 1000; a.acctPos = pos + L.left; a.lastTick = Date.now() - 5000; // silent catch-up, then cue
        persist(true); const nL = locate(a, effSec(a)); a.lastSeg = nL.i; if (!nL.done) cue(a, nL.i); a.lastTick = Date.now(); tick(); render(); return;
      }
      case 'r-restart-int': {
        const a = R().active; if (!a) return; const pos = effSec(a); if (!a.pausedAt) account(a, pos);
        const L = locate(a, pos); if (L.done) return;
        a.offsetMs -= L.into * 1000; a.acctPos = pos - L.into; a.lastCount = ''; persist(true); cue(a, L.i); render(); return;
      }
      case 'r-away-keep': {
        const a = R().active; if (!a || !a.pausedAt) return;
        a.pausedAt = null; a.interrupted = false; // gap counts as running time
        const L = locate(a, Math.min(effSec(a), segTotal(a.segs))); a.lastSeg = L.i; a.lastTick = Date.now(); account(a, Math.min(effSec(a), segTotal(a.segs)));
        persist(true); requestWake(); render(); return tick();
      }
      case 'r-end':
        return sheet(`<h2>End this run?</h2><div class="stack">
          <button class="block primary" data-act="r-end-partial">End and log it as partial</button>
          <button class="block danger" data-act="r-discard">Discard it (nothing saved)</button>
          <button class="block ghost" data-act="close-modal">Keep going</button></div>`);
      case 'r-end-partial': closeModal(); return endRun('partial');
      case 'r-discard':
        if (!confirm('Discard this run? It won\'t be saved and progress won\'t change.')) return;
        closeModal(); R().active = null; releaseWake(); save(); return go('run');
      case 'r-status': $$('#rf-status button').forEach(b => b.classList.toggle('on', b === el)); return;
      case 'r-fio': el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); return;
      case 'r-save': {
        const status = ($('#rf-status .on') || {}).dataset?.v || 'completed';
        const io = document.querySelector('[data-act="r-fio"].on'); const indoor = !io || io.dataset.v !== '0';
        const val = id => { const v = $(id).value.trim(); return v === '' ? null : v; };
        const n = (id, lo, hi) => { const v = num(val(id)); return v == null || v < lo || v > hi ? null : v; };
        const fields = {
          status, indoor, distance: n('#rf-dist', 0, 100), kcal: n('#rf-kcal', 0, 5000), avgHr: n('#rf-ahr', 30, 230), maxHr: n('#rf-mhr', 30, 240),
          jogSpeed: n('#rf-js', 0, 20), walkSpeed: n('#rf-ws', 0, 10), rpe: n('#rf-rpe', 1, 10), discomfort: n('#rf-dis', 0, 10), notes: val('#rf-notes') || ''
        };
        if (fields.kcal != null) fields.kcalSource = 'manual';
        if (id) { // edit existing
          const s = R().sessions.find(x => x.id === id); if (!s) return;
          const wasCompleted = s.status === 'completed';
          if (fields.kcal == null) { delete fields.kcal; delete fields.kcalSource; }
          Object.assign(s, fields);
          if (!wasCompleted && s.status === 'completed') applyProgress(s);
          save(); toast('Saved'); return go('runSession', id);
        }
        const a = R().active; if (!a || !a.endedAt) return;
        if (R().sessions.some(x => x.id === a.id)) { R().active = null; save(); return go('runSession', a.id); } // duplicate guard
        const t = totals(a);
        const sess = Object.assign({
          id: a.id, kind: 'run', programId: a.programId, programName: a.programName, week: a.week, sessionNo: a.sessionNo,
          start: a.startedAt, end: a.endedAt, plannedSec: segTotal(a.segs), durSec: status === 'skipped' ? 0 : t.dur, jogSec: t.jog, walkSec: t.walk, wcSec: t.wc, longestJog: t.longest
        }, fields);
        R().sessions.push(sess); R().active = null;
        applyProgress(sess); save(); toast('Run saved'); return go('runSession', sess.id);
      }
      case 'r-open': return go('runSession', id);
      case 'r-back': return go('run');
      case 'r-edit': return go('runFinish', id);
      case 'r-del': {
        const s = R().sessions.find(x => x.id === id); if (!s || !confirm('Delete this run permanently?')) return;
        R().sessions = R().sessions.filter(x => x.id !== id);
        if (s.status === 'completed') { const pp = R().programs.find(x => x.id === s.programId); if (pp) { const q = runProgress(pp); q.done[s.week] = Math.max(0, (q.done[s.week] || 0) - 1); } }
        save(); return go('run');
      }
      case 'r-skip-log': {
        if (!confirm(`Log week ${pr.week}, session ${currentSessionNo(p)} as skipped? It won't advance your program.`)) return;
        const now = Date.now();
        R().sessions.push({ id: uid(), kind: 'run', programId: p.id, programName: p.name, week: pr.week, sessionNo: currentSessionNo(p), start: now, end: now, status: 'skipped', durSec: 0, jogSec: 0, walkSec: 0, wcSec: 0, longestJog: 0, indoor: R().settings.indoor });
        save(); toast('Logged as skipped'); return render();
      }
      case 'r-repeat-session': if ((pr.done[pr.week] || 0) > 0) { pr.done[pr.week]--; save(); toast(`Session ${currentSessionNo(p)} again`); } else if (pr.week > 1 && confirm(`Go back to the last session of week ${pr.week - 1}?`)) { pr.week--; pr.done[pr.week] = Math.max(0, (pr.done[pr.week] || 0) - 1); save(); } return render();
      case 'r-repeat-week': pr.done[pr.week] = 0; if (R().flag && R().flag.programId === p.id) { if (R().flag.week !== pr.week) pr.week = R().flag.week; pr.done[pr.week] = 0; R().flag = null; } save(); toast(`Week ${pr.week} restarted`); return render();
      case 'r-advance': if (pr.week < p.weeks.length) { pr.week++; } if (R().flag) R().flag = null; save(); toast(`Week ${pr.week}`); return render();
      case 'r-flag-ok': R().flag = null; save(); return render();
      case 'r-settings': return settingsSheet();
      case 'r-edit-prog': progDraft = JSON.parse(JSON.stringify(p)); return go('runProgEdit');
      case 'r-prog-cancel': progDraft = null; return go('run');
      case 'r-week-add': { readProgForm(); const l = progDraft.weeks[progDraft.weeks.length - 1]; progDraft.weeks.push({ ...l }); return render(); }
      case 'r-week-del': readProgForm(); if (progDraft.weeks.length > 1) progDraft.weeks.pop(); return render();
      case 'r-prog-reset': if (confirm('Reset all weeks to the original Couch to 5K – Modified plan?')) { progDraft.weeks = DEFAULT_C25K().weeks; progDraft.sessionsPerWeek = 2; render(); } return;
      case 'r-prog-save': {
        readProgForm(); const i = R().programs.findIndex(x => x.id === progDraft.id);
        if (i >= 0) R().programs[i] = progDraft; else R().programs.push(progDraft);
        const q = runProgress(progDraft); if (q.week > progDraft.weeks.length) q.week = progDraft.weeks.length;
        R().activeProgram = progDraft.id; progDraft = null; save(); toast('Program saved'); return go('run');
      }
      case 'r-prog-del':
        if (!confirm(`Delete "${progDraft.name}"? Runs you've logged stay in your history.`)) return;
        R().programs = R().programs.filter(x => x.id !== progDraft.id); delete R().progress[progDraft.id];
        R().activeProgram = 'c25k-mod'; progDraft = null; save(); return go('run');
      case 'r-new-prog':
        return sheet(`<h2>Create a program</h2>
          <label>Name</label><input id="np-name" placeholder="e.g. Zone 2 walk/jog">
          <div class="grid2">
            <div><label>Weeks</label><input id="np-weeks" inputmode="numeric" value="8"></div>
            <div><label>Sessions per week</label><input id="np-spw" inputmode="numeric" value="2"></div>
            <div><label>Warm-up (min)</label><input id="np-warm" inputmode="decimal" value="5"></div>
            <div><label>Cool-down (min)</label><input id="np-cool" inputmode="decimal" value="5"></div>
            <div><label>Work / jog (sec)</label><input id="np-work" inputmode="numeric" value="60"></div>
            <div><label>Recovery / walk (sec)</label><input id="np-rest" inputmode="numeric" value="120"></div>
            <div><label>Repetitions</label><input id="np-reps" inputmode="numeric" value="6"></div>
          </div>
          <div class="mute small" style="margin-top:6px">Every week starts the same; you can then change any week. Set recovery to 0 for one continuous block (e.g. incline walking).</div>
          <button class="block primary" style="margin-top:12px" data-act="r-new-create">Create</button>`);
      case 'r-new-create': {
        const g = (s, d) => num($(s).value) ?? d;
        const name = $('#np-name').value.trim() || 'My program';
        const w = { warm: Math.round(g('#np-warm', 5) * 60), work: Math.max(10, Math.round(g('#np-work', 60))), rest: Math.max(0, Math.round(g('#np-rest', 120))), reps: Math.max(1, Math.round(g('#np-reps', 6))), cool: Math.round(g('#np-cool', 5) * 60) };
        const nw = Math.max(1, Math.min(52, Math.round(g('#np-weeks', 8))));
        progDraft = { id: 'rp-' + uid(), name, builtIn: false, sessionsPerWeek: Math.max(1, Math.min(7, Math.round(g('#np-spw', 2)))), weeks: Array.from({ length: nw }, () => ({ ...w })) };
        closeModal(); return go('runProgEdit');
      }
    }
  }, true);
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'run-prog') { R().activeProgram = t.value; save(); return render(); }
    if (t.id === 'run-week') { const p = runProg(), pr = runProgress(p); pr.week = +t.value; save(); toast(`Week ${pr.week}`); return render(); }
    if (t.dataset.rsDay != null) { R().settings.schedule[+t.dataset.rsDay] = t.value; save(); settingsSheet(); return render(); }
    if (t.dataset.rsSpeed) { R().settings.speeds[t.dataset.rsSpeed] = t.value.trim(); save(); return; }
    if (t.hasAttribute('data-rs-voice')) { R().settings.voice = t.checked; save(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && R() && R().active && !R().active.endedAt) { recoverInterrupted(); if (route.view === 'runActive') { requestWake(); render(); } tick(); }
  });

  /* ---------- wiring ---------- */
  const baseRender = render;
  render = function () { // eslint-disable-line no-global-assign
    ensureRun(); baseRender();
    document.body.classList.toggle('in-workout', (!!S.active && route.view === 'workout') || route.view === 'runActive');
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.nav === route.view || (b.dataset.nav === 'run' && /^run/.test(route.view))));
  };
  setInterval(tick, 250);
  window.LiftLogRun = { buildSegs, effSec, locate, totals, completion, applyProgress, DEFAULT_C25K, recoverInterrupted, tick, endRun, runProgress, runProg };
  ensureRun(); recoverInterrupted();
  if (R().active && !S.active) route.view = R().active.endedAt ? 'runFinish' : 'runActive';
  render();
})();
