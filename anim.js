/* LiftLog exercise animations — tiny stick-figure SVGs driven by two key poses per exercise.
   Angles are absolute degrees: 0 = up, 90 = forward (right), 180 = down, 270/-90 = back (left).
   Segments point proximal -> distal (hip->shoulder, shoulder->elbow, elbow->hand, hip->knee, knee->ankle). */
'use strict';
window.ANIM = (() => {
  const L = { t: 34, ua: 19, fa: 18, th: 27, sh: 26 };
  const G = 114; // ground y
  const dir = a => { const r = a * Math.PI / 180; return [Math.sin(r), -Math.cos(r)]; };
  const add = (p, a, l) => { const v = dir(a); return [p[0] + v[0] * l, p[1] + v[1] * l]; };
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- poses ----------
  const STAND = { anchor: 'ankle', at: [82, G], shin: 180, thigh: 180, torso: 0, ua: 180, fa: 180 };
  const S = (o) => Object.assign({}, STAND, o);
  const plate = (at = 'ha', r = 7) => ({ t: 'plate', at, r });
  const db = (at = 'ha') => ({ t: 'db', at });
  const benchFlat = { t: 'rect', x: 34, y: 86, w: 78, h: 5 };
  const benchLegs = [{ t: 'line', x1: 42, y1: 91, x2: 42, y2: G }, { t: 'line', x1: 104, y1: 91, x2: 104, y2: G }];
  const seat = (x, y, w = 30) => [{ t: 'rect', x, y, w, h: 5 }, { t: 'line', x1: x + w / 2, y1: y + 5, x2: x + w / 2, y2: G }];
  const LYING = { anchor: 'hip', at: [92, 80], torso: 270, thigh: 102, shin: 178, neck: 0 };

  const D = {
    // ---- chest ----
    'bench': { A: { ...LYING, ua: 3, fa: 0 }, B: { ua: 105, fa: 0 }, props: [benchFlat, ...benchLegs, plate()] },
    'db-bench': { A: { ...LYING, ua: 3, fa: 0 }, B: { ua: 108, fa: 5 }, props: [benchFlat, ...benchLegs, db()] },
    'incline-db': {
      A: { anchor: 'hip', at: [92, 84], torso: 300, thigh: 100, shin: 180, ua: 30, fa: 30 }, B: { ua: 185, fa: 35 },
      props: [{ t: 'line', x1: 96, y1: 91, x2: 62, y2: 71, w: 5, c: 'bench' }, { t: 'line', x1: 82, y1: 88, x2: 82, y2: G, c: 'bench' }, db()]
    },
    'cable-fly': { A: S({ torso: 8, ua: 250, fa: 245 }), B: { ua: 120, fa: 110 }, props: [{ t: 'cable', from: [18, 44], to: 'ha' }] },
    'dips': {
      A: { anchor: 'hand', at: [84, 64], fa: 180, ua: 180, torso: 10, thigh: 175, shin: 215 },
      B: { fa: 160, ua: 250, torso: 20 },
      props: [{ t: 'line', x1: 70, y1: 66, x2: 100, y2: 66, w: 3, c: 'bar' }, { t: 'line', x1: 92, y1: 66, x2: 92, y2: G, c: 'bench' }]
    },
    // ---- back ----
    'cs-row': {
      A: { anchor: 'ankle', at: [60, G], shin: 175, thigh: 170, torso: 55, ua: 180, fa: 180 }, B: { ua: 265, fa: 185 },
      props: [{ t: 'seg', a: 'hip', b: 'sh', off: [7, 6], w: 5, c: 'bench' }, db()]
    },
    'bb-row': { A: S({ at: [74, G], shin: 192, thigh: 158, torso: 72 }), B: { ua: 255, fa: 185 }, props: [plate()] },
    'cable-row': {
      A: { anchor: 'hip', at: [52, 98], torso: 28, thigh: 92, shin: 115, ua: 95, fa: 92 },
      B: { torso: -5, ua: 228, fa: 95 },
      props: [...seat(36, 100, 34), { t: 'line', x1: 124, y1: 92, x2: 124, y2: G, w: 4, c: 'bench' }, { t: 'cable', from: [140, 92], to: 'ha' }]
    },
    'pulldown': {
      A: { anchor: 'hip', at: [74, 88], torso: -8, thigh: 92, shin: 180, ua: 8, fa: 5 },
      B: { ua: 205, fa: 12 },
      props: [...seat(58, 90, 32), { t: 'line', x1: 100, y1: 80, x2: 106, y2: 80, w: 4, c: 'bench' }, { t: 'cable', from: [80, 4], to: 'ha' }, { t: 'bar', at: 'ha', len: 16 }]
    },
    'pullup': {
      A: { anchor: 'hand', at: [82, 14], fa: 0, ua: 0, torso: -5, thigh: 175, shin: 205 },
      B: { ua: 195, fa: 15, torso: -12 },
      props: [{ t: 'line', x1: 50, y1: 14, x2: 114, y2: 14, w: 3, c: 'bar' }]
    },
    'db-row': {
      A: { anchor: 'ankle', at: [52, G], shin: 185, thigh: 165, torso: 82, ua: 180, fa: 180, ua2: 178, fa2: 178 },
      B: { ua: 260, fa: 182 },
      props: [{ t: 'rect', x: 74, y: 95, w: 48, h: 5 }, { t: 'line', x1: 114, y1: 100, x2: 114, y2: G, c: 'bench' }, db()]
    },
    // ---- shoulders ----
    'ohp': { A: S({ ua: 155, fa: 5 }), B: { ua: 0, fa: 0 }, props: [plate()] },
    'db-ohp': {
      A: { anchor: 'hip', at: [78, 86], torso: 0, thigh: 90, shin: 180, ua: 140, fa: 0 }, B: { ua: 10, fa: 5 },
      props: [...seat(64, 88, 28), { t: 'line', x1: 70, y1: 88, x2: 70, y2: 50, w: 4, c: 'bench' }, db()]
    },
    'lat-raise': { A: S({ front: true, ua: 172, fa: 170, thigh: 175, shin: 180 }), B: { ua: 98, fa: 95 }, props: [db(), db('ha2')] },
    'rear-delt': { A: S({ at: [74, G], shin: 190, thigh: 160, torso: 78, ua: 178, fa: 175 }), B: { ua: 262, fa: 268 }, props: [db()] },
    'face-pull': { A: S({ torso: -5, ua: 80, fa: 80 }), B: { ua: 262, fa: 60 }, props: [{ t: 'cable', from: [144, 30], to: 'ha' }, { t: 'bar', at: 'ha', len: 8, ang: 0 }] },
    // ---- arms ----
    'bb-curl': { A: S({ ua: 178, fa: 175 }), B: { fa: 25 }, props: [plate()] },
    'db-curl': {
      A: { anchor: 'hip', at: [86, 88], torso: -35, thigh: 92, shin: 180, ua: 192, fa: 190 }, B: { fa: 40 },
      props: [{ t: 'line', x1: 90, y1: 95, x2: 66, y2: 61, w: 5, c: 'bench' }, { t: 'line', x1: 84, y1: 92, x2: 84, y2: G, c: 'bench' }, db()]
    },
    'hammer': { A: S({ ua: 178, fa: 178 }), B: { fa: 35 }, props: [{ t: 'db', at: 'ha', vert: true }] },
    'pushdown': { A: S({ torso: 10, ua: 182, fa: 95 }), B: { fa: 178 }, props: [{ t: 'cable', from: [108, 6], to: 'ha' }, { t: 'bar', at: 'ha', len: 8 }] },
    'oh-ext': { A: S({ ua: -8, fa: 215 }), B: { fa: -5 }, props: [db()] },
    'skull': { A: { ...LYING, ua: -15, fa: -15 }, B: { fa: 245 }, props: [benchFlat, ...benchLegs, plate('ha', 6)] },
    // ---- legs ----
    'squat': { A: S({ torso: 6, ua: 200, fa: 350 }), B: { shin: 210, thigh: 100, torso: 42, ua: 205, fa: 10 }, props: [{ t: 'plate', at: 'sh', r: 7, off: [-9, 4] }] },
    'hack': {
      A: S({ torso: -14, ua: 200, fa: 30, shin: 175, thigh: 178 }), B: { shin: 218, thigh: 95, torso: -4 },
      props: [{ t: 'seg', a: 'hip', b: 'sh', off: [-5, 0], w: 5, c: 'bench' }, { t: 'line', x1: 60, y1: G - 2, x2: 118, y2: G - 2, w: 3, c: 'bench' }]
    },
    'leg-press': {
      A: { anchor: 'hip', at: [52, 92], torso: 295, thigh: 58, shin: 58, ua: 160, fa: 120, foot: 150 },
      B: { thigh: 15, shin: 138 },
      props: [{ t: 'line', x1: 30, y1: 76, x2: 60, y2: 98, w: 5, c: 'bench' }, { t: 'foot', at: 'an', ang: 58 }, { t: 'line', x1: 40, y1: 98, x2: 40, y2: G, c: 'bench' }]
    },
    'rdl': { A: S({ shin: 184, thigh: 178 }), B: { shin: 188, thigh: 158, torso: 80 }, props: [plate()] },
    'deadlift': { A: S({ shin: 182, thigh: 180 }), B: { shin: 208, thigh: 118, torso: 62 }, props: [plate('ha', 9)] },
    'trap-dl': { A: S({ shin: 182, thigh: 180 }), B: { shin: 212, thigh: 108, torso: 40 }, props: [{ t: 'db', at: 'ha' }, plate('ha', 8)] },
    'bss': {
      A: { anchor: 'ankle', at: [98, G], shin: 182, thigh: 172, torso: 4, ua: 180, fa: 180, thigh2: 220, shin2: 260, foot2: 275 },
      B: { shin: 200, thigh: 112, torso: 14, thigh2: 205, shin2: 310 },
      props: [{ t: 'rect', x: 22, y: 89, w: 34, h: 5 }, { t: 'line', x1: 39, y1: 94, x2: 39, y2: G, c: 'bench' }, db()]
    },
    'leg-curl': {
      A: { anchor: 'hip', at: [86, 82], torso: 270, thigh: 90, shin: 90, ua: 200, fa: 250, foot: 180 }, B: { shin: 5 },
      props: [{ t: 'rect', x: 30, y: 87, w: 92, h: 5 }, { t: 'line', x1: 76, y1: 92, x2: 76, y2: G, c: 'bench' }, { t: 'pad', at: 'an', off: [2, -4] }]
    },
    'leg-ext': {
      A: { anchor: 'hip', at: [74, 86], torso: -6, thigh: 90, shin: 182, ua: 190, fa: 120 }, B: { shin: 95 },
      props: [...seat(58, 88, 34), { t: 'line', x1: 62, y1: 88, x2: 60, y2: 50, w: 4, c: 'bench' }, { t: 'pad', at: 'an', off: [3, 0] }]
    },
    'hip-thrust': {
      A: { anchor: 'ankle', at: [112, G], shin: 182, thigh: 58, torso: 290, ua: 120, fa: 90 },
      B: { thigh: 90, torso: 270, ua: 115, fa: 90 },
      props: [{ t: 'rect', x: 22, y: 78, w: 34, h: 5 }, { t: 'line', x1: 30, y1: 83, x2: 30, y2: G, c: 'bench' }, { t: 'plate', at: 'hip', r: 7, off: [0, -9] }]
    },
    'calf': { A: S({}), B: { at: [82, G - 7], foot: 130 }, props: [{ t: 'rect', x: 82, y: G - 3, w: 22, h: 3 }, db()] },
    'seated-calf': {
      A: { anchor: 'hip', at: [70, 84], torso: 0, thigh: 90, shin: 180, ua: 150, fa: 100 }, B: { at: [70, 78], foot: 55 },
      props: [...seat(56, 86, 26), { t: 'pad', at: 'kn', off: [0, -5] }, { t: 'rect', x: 92, y: G - 3, w: 16, h: 3 }]
    },
    // ---- core ----
    'plank': {
      A: { anchor: 'hip', at: [86, 95], torso: 276, thigh: 96, shin: 96, ua: 180, fa: 270, foot: 180, neck: 10 },
      B: { at: [86, 92] }, props: []
    },
    'hlr': {
      A: { anchor: 'hand', at: [82, 14], fa: 0, ua: 0, torso: 0, thigh: 180, shin: 180 }, B: { thigh: 88, shin: 92 },
      props: [{ t: 'line', x1: 50, y1: 14, x2: 114, y2: 14, w: 3, c: 'bar' }]
    },
    'cable-crunch': {
      A: { anchor: 'hip', at: [74, 66], torso: 8, thigh: 180, shin: 270, foot: 180, ua: 150, fa: 340, neck: 10 },
      B: { torso: 95, ua: 205, fa: 60 },
      props: [{ t: 'cable', from: [74, 4], to: 'ha' }]
    },
  };

  // ---------- library v1 additions (programs) ----------
  const alias = (id, extra = {}) => ({ A: { ...D[id].A, ...(extra.A || {}) }, B: { ...D[id].B, ...(extra.B || {}) }, props: extra.props || D[id].props });
  const rails = x => ({ t: 'smith', x });
  const FRONT_SEAT = { anchor: 'hip', at: [80, 82], torso: 0, thigh: 172, shin: 180, front: true };
  Object.assign(D, {
    'incline-bb': alias('incline-db', { props: [D['incline-db'].props[0], D['incline-db'].props[1], plate()] }),
    'smith-incline': alias('incline-db', { props: [rails(70), D['incline-db'].props[0], D['incline-db'].props[1], plate()] }),
    'smith-bench': alias('bench', { props: [rails(64), benchFlat, ...benchLegs, plate()] }),
    'cgbp': alias('bench', { B: { ua: 112, fa: 2 } }),
    'db-fly': { A: { ...LYING, ua: 0, fa: 0 }, B: { ua: 255, fa: 275 }, props: [benchFlat, ...benchLegs, db()] },
    'machine-chest': {
      A: { anchor: 'hip', at: [70, 86], torso: -4, thigh: 90, shin: 180, ua: 165, fa: 60 }, B: { ua: 92, fa: 90 },
      props: [...seat(56, 88, 30), { t: 'line', x1: 60, y1: 88, x2: 58, y2: 46, w: 4, c: 'bench' }, { t: 'db', at: 'ha', vert: true }]
    },
    'pec-deck': {
      A: { ...FRONT_SEAT, ua: 95, fa: 90 }, B: { ua: 112, fa: 235 },
      props: [{ t: 'rect', x: 66, y: 84, w: 28, h: 5 }, { t: 'pad', at: 'ha' }, { t: 'pad', at: 'ha2' }]
    },
    'reverse-pec': {
      A: { ...FRONT_SEAT, ua: 112, fa: 235 }, B: { ua: 95, fa: 92 },
      props: [{ t: 'rect', x: 66, y: 84, w: 28, h: 5 }, { t: 'pad', at: 'ha' }, { t: 'pad', at: 'ha2' }]
    },
    'cable-lat': alias('lat-raise', { props: [{ t: 'cable', from: [40, G - 2], to: 'ha' }, db()] }),
    'machine-lat': {
      A: { ...FRONT_SEAT, ua: 172, fa: 175 }, B: { ua: 98, fa: 95 },
      props: [{ t: 'rect', x: 66, y: 84, w: 28, h: 5 }, { t: 'pad', at: 'el' }, { t: 'pad', at: 'el2' }]
    },
    'rear-cable': {
      A: S({ front: true, ua: 150, fa: 215 }), B: { ua: 95, fa: 92 },
      props: [{ t: 'cable', from: [36, 18], to: 'ha' }, { t: 'cable', from: [128, 18], to: 'ha2' }]
    },
    'machine-ohp': alias('db-ohp', { props: [...seat(64, 88, 28), { t: 'line', x1: 70, y1: 88, x2: 70, y2: 50, w: 4, c: 'bench' }, { t: 'bar', at: 'ha', len: 12 }] }),
    'machine-row': alias('cs-row', { props: [D['cs-row'].props[0], plate('ha', 6)] }),
    'tbar-row': alias('bb-row', { props: [{ t: 'lm', from: [20, G], to: 'ha' }, plate('ha', 7)] }),
    'sa-pulldown': { A: { anchor: 'hip', at: [78, 76], torso: -4, thigh: 180, shin: 270, foot: 180, ua: 18, fa: 14 }, B: { ua: 195, fa: 12 }, props: [{ t: 'cable', from: [100, 4], to: 'ha' }] },
    'cable-curl': alias('bb-curl', { props: [{ t: 'cable', from: [104, G - 2], to: 'ha' }, { t: 'bar', at: 'ha', len: 10 }] }),
    'preacher': {
      A: { anchor: 'hip', at: [66, 88], torso: 8, thigh: 92, shin: 180, ua: 138, fa: 140 }, B: { fa: 15 },
      props: [...seat(52, 90, 28), { t: 'seg', a: 'sh', b: 'el', off: [2, 6], w: 5, c: 'bench' }, plate('ha', 5)]
    },
    'assist-dip': alias('dips', { props: [...D.dips.props, { t: 'pad', at: 'kn', off: [0, 5] }] }),
    'smith-squat': alias('squat', { props: [rails(70), ...D.squat.props] }),
    'pendulum': alias('hack', { props: [{ t: 'seg', a: 'hip', b: 'sh', off: [-5, 0], w: 5, c: 'bench' }, { t: 'pad', at: 'sh', off: [2, -4] }, { t: 'line', x1: 60, y1: G - 2, x2: 118, y2: G - 2, w: 3, c: 'bench' }] }),
    'goblet': { A: S({ ua: 168, fa: 20 }), B: { shin: 212, thigh: 98, torso: 22, ua: 150, fa: 30 }, props: [{ t: 'rect', x: 74, y: G - 3, w: 10, h: 3 }, { t: 'db', at: 'ha', vert: true }] },
    'db-rdl': alias('rdl', { props: [db()] }),
    'smith-rdl': alias('rdl', { props: [rails(98), plate()] }),
    'back-ext': {
      A: { anchor: 'hip', at: [84, 62], torso: 150, thigh: 228, shin: 228, ua: 170, fa: 50, foot: 150 }, B: { torso: 48 },
      props: [{ t: 'line', x1: 76, y1: 70, x2: 98, y2: 52, w: 6, c: 'bench' }, { t: 'line', x1: 36, y1: 104, x2: 86, y2: 66, w: 3, c: 'bench' }]
    },
    'seated-leg-curl': {
      A: { anchor: 'hip', at: [70, 80], torso: -8, thigh: 90, shin: 95, ua: 175, fa: 100 }, B: { shin: 178 },
      props: [...seat(54, 82, 34), { t: 'line', x1: 58, y1: 82, x2: 56, y2: 44, w: 4, c: 'bench' }, { t: 'pad', at: 'an', off: [0, -4] }, { t: 'pad', at: 'kn', off: [0, -5] }]
    },
    'db-leg-curl': alias('leg-curl', { props: [{ t: 'rect', x: 30, y: 87, w: 92, h: 5 }, { t: 'line', x1: 76, y1: 92, x2: 76, y2: G, c: 'bench' }, { t: 'db', at: 'an', vert: true }] }),
    'walk-lunge': {
      A: { anchor: 'ankle', at: [100, G], shin: 182, thigh: 170, torso: 2, ua: 180, fa: 180, thigh2: 205, shin2: 232, foot2: 180 },
      B: { shin: 200, thigh: 100, torso: 6, thigh2: 178, shin2: 268 },
      props: [db()]
    },
    'smith-split': {
      A: { anchor: 'ankle', at: [100, G], shin: 182, thigh: 170, torso: 2, ua: 200, fa: 340, thigh2: 205, shin2: 232, foot2: 180 },
      B: { shin: 200, thigh: 100, torso: 4, thigh2: 178, shin2: 268 },
      props: [rails(80), { t: 'plate', at: 'sh', r: 7, off: [-7, 3] }]
    },
    'glute-bridge': alias('hip-thrust', { props: [{ t: 'rect', x: 22, y: 78, w: 34, h: 5 }, { t: 'line', x1: 30, y1: 83, x2: 30, y2: G, c: 'bench' }, { t: 'pad', at: 'hip', off: [0, -7] }] }),
    'cable-kickback': {
      A: S({ at: [96, G], torso: 25, ua: 150, fa: 150, thigh: 178, shin: 182, thigh2: 182, shin2: 188, foot2: 180 }), B: { thigh2: 238, shin2: 250 },
      props: [{ t: 'cable', from: [14, G - 2], to: 'an2' }, { t: 'line', x1: 120, y1: 30, x2: 120, y2: G, w: 3, c: 'bench' }]
    },
    'lp-calf': { A: { ...D['leg-press'].A, foot: 150 }, B: { foot: 115 }, props: D['leg-press'].props },
    'smith-calf': alias('calf', { props: [rails(70), { t: 'rect', x: 82, y: G - 3, w: 22, h: 3 }, { t: 'plate', at: 'sh', r: 7, off: [-8, 3] }] }),
    'db-shrug': { A: S({}), B: { shrug: 8 }, props: [db()] },
    'farmer': {
      A: { anchor: 'hip', at: [80, 62], torso: 0, ua: 180, fa: 180, thigh: 160, shin: 182, thigh2: 200, shin2: 190, foot2: 90 },
      B: { thigh: 200, shin: 190, thigh2: 160, shin2: 182 }, props: [{ t: 'db', at: 'ha', vert: true }]
    },
    'ab-machine': {
      A: { anchor: 'hip', at: [74, 86], torso: -4, thigh: 90, shin: 180, ua: 160, fa: 15, neck: 0 }, B: { torso: 55, neck: 20 },
      props: [...seat(60, 88, 30), { t: 'pad', at: 'ha' }]
    },
    'reverse-crunch': {
      A: { anchor: 'hip', at: [92, 108], torso: 270, thigh: 50, shin: 125, ua: 180, fa: 100, neck: 0 }, B: { thigh: -20, shin: 60 },
      props: []
    },
    'pallof': { A: S({ ua: 165, fa: 40 }), B: { ua: 92, fa: 90 }, props: [{ t: 'cable', from: [18, 66], to: 'ha' }, { t: 'line', x1: 14, y1: 20, x2: 14, y2: G, w: 3, c: 'bench' }] },
    'woodchop': { A: S({ ua: -58, fa: -60, torso: -6 }), B: { ua: 150, fa: 155, torso: 18, thigh: 168, shin: 192 }, props: [{ t: 'cable', from: [24, 8], to: 'ha' }, { t: 'bar', at: 'ha', len: 8 }] },
    'landmine-rot': { A: S({ ua: 150, fa: 60, torso: 4 }), B: { ua: 75, fa: 62, torso: 10, thigh: 170, shin: 186 }, props: [{ t: 'lm', from: [18, G], to: 'ha' }, plate('ha', 5)] },
    'mb-scoop': {
      A: S({ shin: 196, thigh: 150, torso: 35, ua: 215, fa: 220 }), B: { shin: 182, thigh: 178, torso: 0, ua: 72, fa: 62 },
      props: [{ t: 'wall', x: 150 }, { t: 'ball', at: 'ha', r: 7 }]
    },
    'kb-swing': { A: S({ shin: 192, thigh: 158, torso: 70, ua: 205, fa: 205 }), B: { shin: 182, thigh: 178, torso: 0, ua: 92, fa: 92 }, props: [{ t: 'ball', at: 'ha', r: 6 }] },
    'sl-rdl': { A: S({ shin: 182, thigh: 178, torso: 0, thigh2: 182, shin2: 182, foot2: 90 }), B: { torso: 84, thigh2: 268, shin2: 268, foot2: 180 }, props: [db()] },
    'hip-9090': {
      A: { anchor: 'hip', at: [78, 104], torso: 0, ua: 170, fa: 175, thigh: 40, shin: 150, foot: 90, thigh2: 70, shin2: 170, foot2: 90 },
      B: { thigh: -40, shin: 210, foot: 270, thigh2: -70, shin2: 190, foot2: 270 }, props: []
    },
    'tspine': {
      A: { anchor: 'hip', at: [104, 82], torso: 272, thigh: 182, shin: 92, foot: 92, ua: 180, fa: 182, ua2: 180, fa2: 182, neck: 15 },
      B: { ua2: 2, fa2: 0, neck: -40 }, props: []
    },
    'wgs': {
      A: { anchor: 'ankle', at: [112, G], shin: 200, thigh: 98, torso: 62, ua: 182, fa: 182, ua2: 182, fa2: 182, thigh2: 232, shin2: 262, foot2: 180 },
      B: { ua2: 15, fa2: 15, torso: 50 }, props: []
    },
  });
  // aliases by name for custom exercises that match a known movement
  const has = id => !!D[id];

  function solve(P) {
    let hip, sh, el, ha, kn, an;
    const k = P.anchor || 'ankle';
    if (k === 'hip') hip = P.at;
    else if (k === 'ankle') { an = P.at; kn = add(an, P.shin, -L.sh); hip = add(kn, P.thigh, -L.th); }
    else if (k === 'hand') { ha = P.at; el = add(ha, P.fa, -L.fa); sh = add(el, P.ua, -L.ua); hip = add(sh, P.torso, -L.t); }
    sh = sh || add(hip, P.torso, L.t); if (P.shrug) sh = [sh[0], sh[1] - P.shrug]; el = el || add(sh, P.ua, L.ua); ha = ha || add(el, P.fa, L.fa);
    kn = kn || add(hip, P.thigh, L.th); an = an || add(kn, P.shin, L.sh);
    const head = add(sh, P.torso + (P.neck || 0), 9.5);
    const toe = add(an, P.foot ?? 90, 7);
    const J = { hip, sh, el, ha, kn, an, head, toe };
    if (P.front) {
      const mx = x => 2 * sh[0] - x, mh = x => 2 * hip[0] - x;
      J.el2 = [mx(el[0]), el[1]]; J.ha2 = [mx(ha[0]), ha[1]];
      J.kn2 = [mh(kn[0]), kn[1]]; J.an2 = [mh(an[0]), an[1]]; J.toe2 = [mh(an[0]) - 5, an[1]]; J.toe = [an[0] + 5, an[1]];
    }
    if (P.ua2 != null && !P.front) { J.el2 = add(sh, P.ua2, L.ua); J.ha2 = add(J.el2, P.fa2, L.fa); }
    if (P.thigh2 != null) { J.kn2 = add(hip, P.thigh2, L.th); J.an2 = add(J.kn2, P.shin2, L.sh); J.toe2 = add(J.an2, P.foot2 ?? 90, 7); }
    return J;
  }
  function pose(def, t) {
    const A = def.A, B = Object.assign({}, A, def.B), P = {};
    for (const k in B) {
      const a = A[k], b = B[k];
      if (typeof b === 'number' && typeof a === 'number') P[k] = lerp(a, b, t);
      else if (Array.isArray(b) && Array.isArray(a)) P[k] = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      else P[k] = b ?? a;
    }
    return P;
  }
  const C = { body: '#e8e8ee', bench: '#4a4a55', bar: '#9a9aa6', red: '#e11d2e', cable: '#6b6b78' };
  const f = n => n.toFixed(1);
  const ln = (a, b, w = 3.2, c = C.body) => `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;

  function frame(id, t) {
    const def = D[id]; if (!def) return '';
    const J = solve(pose(def, t));
    let back = '', front = '';
    for (const p of def.props || []) {
      const at = p.at ? J[p.at] : null; const o = p.off || [0, 0];
      switch (p.t) {
        case 'rect': back += `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="2" fill="${C.bench}"/>`; break;
        case 'line': back += `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${C[p.c] || C.bench}" stroke-width="${p.w || 3}" stroke-linecap="round"/>`; break;
        case 'seg': back += ln([J[p.a][0] + o[0], J[p.a][1] + o[1]], [J[p.b][0] + o[0], J[p.b][1] + o[1]], p.w || 5, C.bench); break;
        case 'cable': back += `<circle cx="${p.from[0]}" cy="${p.from[1]}" r="3" fill="${C.bench}"/>` + ln(p.from, J[p.to], 1.2, C.cable); break;
        case 'plate': front += `<circle cx="${f(at[0] + o[0])}" cy="${f(at[1] + o[1])}" r="${p.r || 7}" fill="${C.red}" stroke="#0e0e10" stroke-width="1.2"/><circle cx="${f(at[0] + o[0])}" cy="${f(at[1] + o[1])}" r="1.6" fill="#0e0e10"/>`; break;
        case 'db': front += p.vert ? `<rect x="${f(at[0] - 2.5)}" y="${f(at[1] - 6)}" width="5" height="12" rx="1.5" fill="${C.red}"/>` : `<rect x="${f(at[0] - 6)}" y="${f(at[1] - 2.5)}" width="12" height="5" rx="1.5" fill="${C.red}"/>`; break;
        case 'bar': front += ln([at[0] - (p.len || 10) / 2, at[1]], [at[0] + (p.len || 10) / 2, at[1]], 2.5, C.bar); break;
        case 'pad': front += `<circle cx="${f(at[0] + o[0])}" cy="${f(at[1] + o[1])}" r="4" fill="${C.bench}" stroke="${C.bar}" stroke-width="1"/>`; break;
        case 'smith': back += `<line x1="${p.x}" y1="4" x2="${p.x}" y2="${G}" stroke="${C.bench}" stroke-width="3"/>`; break;
        case 'ball': front += `<circle cx="${f(at[0] + o[0])}" cy="${f(at[1] + o[1])}" r="${p.r || 7}" fill="#b45309" stroke="#0e0e10" stroke-width="1.2"/>`; break;
        case 'wall': back += `<line x1="${p.x}" y1="20" x2="${p.x}" y2="${G}" stroke="${C.bench}" stroke-width="4"/>`; break;
        case 'lm': back += ln(p.from, J[p.to], 3, C.bar); break;
        case 'foot': { const v = dir(p.ang + 90); front += ln([at[0] - v[0] * 9, at[1] - v[1] * 9], [at[0] + v[0] * 9, at[1] + v[1] * 9], 4, C.bench); break; }
      }
    }
    let body = '';
    const dim = '#8d8d99';
    if (J.kn2) body += ln(J.hip, J.kn2, 3.2, dim) + ln(J.kn2, J.an2, 3.2, dim) + ln(J.an2, J.toe2, 3.2, dim);
    if (J.el2) body += ln(J.sh, J.el2, 3.2, dim) + ln(J.el2, J.ha2, 3.2, dim);
    body += ln(J.hip, J.kn) + ln(J.kn, J.an) + ln(J.an, J.toe) + ln(J.hip, J.sh, 4) + ln(J.sh, J.el) + ln(J.el, J.ha)
      + `<circle cx="${f(J.head[0])}" cy="${f(J.head[1])}" r="6.5" fill="${C.body}"/>`;
    return `<line x1="4" y1="${G + 1.5}" x2="156" y2="${G + 1.5}" stroke="#2c2c34" stroke-width="2"/>` + back + body + front;
  }

  // ---------- animation loop ----------
  const PERIOD = 2600; // ms per rep (down + up)
  function phase(now) {
    const x = (now % PERIOD) / PERIOD; // 0..1
    // hold 12% at each end, ease between
    const e = v => v < .5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2;
    if (x < .12) return 0; if (x < .5) return e((x - .12) / .38);
    if (x < .62) return 1; return 1 - e((x - .62) / .38);
  }
  let last = 0;
  function tick(now) {
    if (now - last > 33) { // ~30fps is plenty
      last = now; const t = phase(now);
      document.querySelectorAll('svg[data-anim]').forEach(svg => { svg.innerHTML = frame(svg.dataset.anim, t); });
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  const svg = (id, cls = 'anim') => has(id) ? `<svg class="${cls}" data-anim="${id}" viewBox="0 0 160 120">${frame(id, 0)}</svg>` : '';
  return { svg, has, frame, ids: Object.keys(D) };
})();
