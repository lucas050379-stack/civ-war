// 시험판 규칙 — 화면과 떨어져 있어 node 로도 돌린다(tools/check.js).
// 전투는 길마다 1차원(x: 0 = 서쪽 입구 … L = 동쪽 입구)으로 계산하고, 화면은 위에서 본 큰 지도에 옮겨 그린다.
const L = 1000;
const BEACON_X = [300, 500, 700];
const LANES = ['해상', '중앙', '하단'];
const SIDE_NAME = ['서쪽', '동쪽'];

// ── 지도(픽셀) ──
// 영상의 지도 짜임: 위 20% 바다 · 길 가로 셋 · 길 사이 땅 덩이 4개 · 가운데 세로 강 · 도시는 가장자리(1:1 은 가운데 도시 하나가 길 셋을 다 씀)
const W = 3200, H = 2600, GRID = 40, BS = 80;   // 건물은 2×2칸
const LX0 = 600, LX1 = 2600, PX = (LX1 - LX0) / L; // 길 입구 · 1 길단위 = PX 픽셀
const LY = [300, 1350, 2300];                     // 해상 · 중앙 · 하단 길의 y
const COAST = 520;                                // 이보다 위는 바다
const BASE_POS = [{ x: 300, y: 1350 }, { x: W - 300, y: 1350 }];
const RIVER = 60;                                 // 가운데 강 반폭
// 얕은 바다: 도시 쪽 바다 입구. 건물을 지을 수 있고 지상 유닛이 올라서서 싸운다(영상). 그 밖은 깊은 바다(배만)
const SHALLOW = [{ x0: 0, y0: 120, x1: LX0 + 280, y1: COAST }, { x0: LX1 - 280, y0: 120, x1: W, y1: COAST }];
const inShallow = (si, x, y, w = 0, h = 0) => { const r = SHALLOW[si]; return x >= r.x0 && x + w <= r.x1 && y >= r.y0 && y + h <= r.y1; };
const LAND_AT = [(SHALLOW[1].x0 - LX0) / PX, (SHALLOW[0].x1 - LX0) / PX]; // 이 x 를 넘으면 상대 얕은 바다 → 상륙
// 길 사이 땅 덩이(둘레가 길) — 위 둘 · 아래 둘
const REGIONS = [[LX0 + 80, COAST + 90, W / 2 - RIVER - 40, LY[1] - 120], [W / 2 + RIVER + 40, COAST + 90, LX1 - 80, LY[1] - 120],
  [LX0 + 80, LY[1] + 120, W / 2 - RIVER - 40, LY[2] - 120], [W / 2 + RIVER + 40, LY[1] + 120, LX1 - 80, LY[2] - 120]];
const entrance = (side, l) => ({ x: side ? LX1 : LX0, y: LY[l] });
const approach = l => Math.hypot(LX0 - BASE_POS[0].x, LY[l] - BASE_POS[0].y) / PX - 20; // 입구 → 상대 본진(길단위)
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// 유닛의 지도 위치: 내 기지에서 입구로 걸어가는 중 · 길 위 · 상대 기지 안
function unitWorld(u) {
  if (u.free) return { x: u.wx, y: u.wy };
  const out = u.side ? u.x > L : u.x < 0, deep = u.side ? u.x < 0 : u.x > L;
  const off = u.off || 0; // 옆 자리(px): 지어진 건물 위치에 따라 정해지고, 적이 보이면 그쪽으로 움직임
  if (out) { const e = entrance(u.side, u.lane); return lerp({ x: u.ox, y: u.oy }, { x: e.x, y: e.y + off }, Math.max(0, 1 - (u.side ? u.x - L : -u.x) / u.pre)); }
  if (deep) return lerp({ x: entrance(1 - u.side, u.lane).x, y: LY[u.lane] + off }, BASE_POS[1 - u.side], Math.min(1, (u.side ? -u.x : u.x - L) / (approach(u.lane) + 20)));
  return { x: LX0 + u.x * PX, y: LY[u.lane] + off };
}

// ── 랜드마크 효과 모으기(다 지은 랜드마크의 fx 를 한데) ──
function emptyFx() {
  return { seaGold: 0, beaconGold: 0, gold: 0, food: 0, buildSpd: 0, capAdd: 0, rateAdd: 0, discount: 0, shipDiscount: 0, refund: 0.8,
    reactivate: 1, pop: 0, speed: 1, landing: 0, atk: [], steal: [], aura: [], perTurn: [], extra: [], research: [], satellite: false, missile: 0,
    avAll: 0, regen: 0, rqAdd: 0, resCost: 1, upDiscount: 0, resTime: 1, eraNeed: 0, upTime: 1, charge: false, gunRng: 0, stealth: false, shipRegen: 0, revive: null };
}
function recalcFx(s) {
  const f = emptyFx();
  for (const b of s.bld) {
    if (!b.done || b.cat !== 'landmark') continue;
    const x = BUILD[b.kind].fx, at = { x: b.wx + BS / 2, y: b.wy + BS / 2 };
    for (const k of ['seaGold', 'beaconGold', 'gold', 'food', 'buildSpd', 'capAdd', 'rateAdd', 'discount', 'shipDiscount', 'pop', 'landing', 'rqAdd', 'upDiscount', 'eraNeed', 'gunRng', 'shipRegen', 'avAll', 'regen']) f[k] += x[k] || 0;
    for (const k of ['resCost', 'resTime', 'upTime']) if (x[k]) f[k] *= x[k];
    if (x.charge) f.charge = true; if (x.stealth) f.stealth = true; if (x.revive) f.revive = { p: x.revive, at, lane: b.lane };
    if (x.speed) f.speed *= x.speed;
    if (x.refund) f.refund = Math.max(f.refund, x.refund);
    if (x.reactivate) f.reactivate = Math.min(f.reactivate, x.reactivate);
    if (x.atk) f.atk.push(...x.atk);
    if (x.steal) f.steal.push(x.steal);
    if (x.aura) for (const a of x.aura) f.aura.push({ ...a, at });
    if (x.perTurn) f.perTurn.push({ type: x.perTurn, at, lane: b.lane });
    if (x.extra) f.extra.push(x.extra);
    if (x.research != null) f.research.push(x.research);
    if (x.satellite) f.satellite = true;
    if (x.missile) f.missile = Math.max(f.missile || 0, x.missile);
  }
  s.fx = f;
}
// 랜드마크 효과의 갈래 이름 → 그 유닛에 해당하는가
function matchF(d, f) {
  switch (f) {
    case 'all': return true;
    case 'sword': return d.line === 'sword';
    case 'cav': return !!d.cav || d.line === 'cav';
    case 'gun': return !!d.gun;
    case 'ship': return !!d.ship;
    case 'air': return !!d.air;
    case 'ground': return !d.air && !d.ship; // 지상 유닛 전용 버프(12-10 사용자)
    case 'vehicle': return !!d.armor;
    case 'aa': return !!d.aa;
    case 'ranged': return d.rng > 60 && !d.ship;
    case 'modernInf': return d.tier >= 7 && !d.armor && !d.air && !d.ship && d.role !== 'siege' && d.line !== 'siege'; // 포병은 보병이 아님
    default: return false;
  }
}
const near = (a, p, r) => Math.hypot(a.x - p.x, a.y - p.y) < r;
function atkMult(s, d, p) {
  let m = 1; // 여러 랜드마크의 공격 보너스는 곱하지 않고 더함(12-10 사용자: 곱연산은 불합리)
  for (const a of s.fx.atk) if (matchF(d, a.f)) m += a.m - 1;
  for (const a of s.fx.aura) if (a.atk && matchF(d, a.atk.f) && near(a.at, p, a.r)) m += a.atk.m - 1;
  return m;
}

function mkSide(i) {
  return { i, gold: ECON.startGold, food: ECON.startFood, baseHp: BASE_MAX[0], baseMax: BASE_MAX[0], era: 0, eraUp: null, bld: [], beaconCap: 0, last: null, total: 0,
    town: Object.fromEntries(TOWN_KEYS.map(k => [k, 0])), techs: [], research: null, fx: emptyFx() };
}
function mkTower(g, side, lane, d, built) {
  const te = TOWER_ERA[0], hp = built ? 500 : te.max; // 내가 지은 망루는 약하고 시대를 따라가지 않는다
  // 사거리는 공성 말고 모든 원거리보다 길게(시소 밸런스, docs/rules.md)
  return { id: g.id++, side, lane, x: side ? L - d : d, hp, max: hp, dmg: built ? 14 : te.dmg, av: built ? 5 : te.av, rng: te.rng, cd: 0, built };
}
function newGame() {
  const g = { t: 0, turn: 1, turnLen: 30, sides: [mkSide(0), mkSide(1)], units: [], towers: [], workers: [], beacons: [], shots: [], log: [], over: null, id: 1, marks: {}, seen: [new Set(), new Set()], cityT: [null, null] };
  // 망루 자리(12-09 사용자 그림): 중앙 입구에 세로 한 줄로 4개(길 위 2 · 아래 2), 해상 · 하단 입구 2개, 도시 위아래 둘레 4개
  // [길단위 d, 길에서 위아래로 떨어진 픽셀 dy]
  const TW = [[[30, -70], [30, 70]], [[20, -150], [20, -80], [20, 80], [20, 150]], [[30, -70], [30, 70]]]; // 12-10: 도시 앞으로 옮겼다가 되돌림 — 3:3 에서도 타워는 각자의 길 입구를 끼고 선다(사용자)
  for (let s = 0; s < 2; s++) {
    for (let l = 0; l < 3; l++) for (const [d, dy] of TW[l]) { const t = mkTower(g, s, l, d, false); t.dy = dy; g.towers.push(t); }
    const b = BASE_POS[s];
    for (const [dx, dy] of [[-80, -175], [80, -175], [-80, 225], [80, 225]]) { // 도시 둘레: 길 위가 아니라 지도 위 거리로 싸움
      const t = mkTower(g, s, -1, 0, false); t.wx = b.x + dx; t.wy = b.y + dy; g.towers.push(t);
    }
  }
  for (let l = 0; l < 3; l++) for (const x of BEACON_X) g.beacons.push({ lane: l, x, owner: -1 });
  for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) addWorker(g, s);
  return g;
}
// 일꾼 · 발명가는 뽑힌 시대를 지닌다(w.era). 발명가(w.inv)는 랜드마크만, 일꾼은 랜드마크 말고 다 짓는다
function addWorker(g, si, inv = false, era = g.sides[si].era) {
  const b = BASE_POS[si], k = g.workers.filter(w => w.side === si).length;
  g.workers.push({ id: g.id++, side: si, x: b.x + (si ? -1 : 1) * (150 + (k % 4) * 34), y: b.y + 120 + Math.floor(k / 4) * 40, tx: null, ty: null, job: null, era, inv });
}
const workerKind = w => (w.inv ? INVENTORS : WORKERS)[w.era];
function say(g, m) { g.log.push(`[${g.turn}턴] ${m}`); if (g.log.length > 8) g.log.shift(); }
// 유닛 하나를 내보낸다: 기지 안 o 에서 출발해 그 길 입구로 걸어감
const OFF_MAX = 44, SEE = 140; // 옆 자리 한도(px) · 적을 보고 다가가기 시작하는 거리(길단위)
function spawnUnit(g, s, type, lane, o, src, k = 0) {
  const d = U[type], e = entrance(s.i, lane), pre = Math.hypot(e.x - o.x, e.y - o.y) / PX + k * 8;
  const home = Math.max(-OFF_MAX, Math.min(OFF_MAX, (o.y - LY[lane]) * 0.15 + (g.id % 5 - 2) * 7));
  g.units.push({ id: g.id++, side: s.i, lane, type, x: s.i ? L + pre : -pre, pre, ox: o.x, oy: o.y, hp: d.hp, cd: 0, src, landed: false, off: home, home });
}

// ── 자원 ──
function popCap(s) { return 10 + s.town.농장 * 2 + s.beaconCap + s.fx.pop; } // 농장 한 단계당 인구 +2(12-09 사용자)
// 인구는 유닛이 아니라 건물이 먹는다(12-09 사용자). 짓는 중에도 먹는다. 한도를 넘어도(중앙 비콘을 잃는 등) 있던 건물은 그대로, 새로 못 지을 뿐
function popUsed(g, s) {
  let p = 0;
  for (const b of s.bld) p += BUILD[b.kind].pop * (b.lv || 1);
  return p;
}
// 건물 업그레이드(농장 · 무역항 · 관청 · 곡창): 한 단계 = 같은 건물 하나 더(값 · 인구 · 효과 같음, 자리만 아낌). 최대 단계 = 시대 + 2
const maxLv = s => s.era + 2;
// 이자 건물 바꿔 올리기: 금고 → 은행 → 증권거래소(다음 것의 값 · 시대 · 기술이 필요)
function convertUp(g, si, bid) {
  const s = g.sides[si], b = s.bld.find(b => b.id === bid), c = b && BUILD[b.kind], to = c && c.into;
  if (!b || !b.done || !to) return '더 올릴 수 없음';
  if (b.up) return '올리는 중';
  const n = BUILD[to];
  if ((n.era || 0) > s.era) return `${ERAS[n.era]} 시대가 필요함`;
  const need = (n.req || []).filter(t => !s.techs.includes(t));
  if (need.length) return `기술 필요: ${need.join(' · ')}`;
  const cost = buildCost(s, to);
  if (!pay(s, cost)) return '자원 부족';
  b.inv += cost.g; const t = BUILD[to].time * s.fx.upTime; b.up = { into: to, left: t, total: t };
  return null;
}
function levelUp(g, si, bid) {
  const s = g.sides[si], b = s.bld.find(b => b.id === bid), c = b && BUILD[b.kind];
  if (!b || !b.done || !c.lv) return '업그레이드되지 않는 건물';
  if (b.up) return '올리는 중';
  const lv = b.lv || 1;
  if (lv >= maxLv(s)) return `${ERAS[s.era]} 시대엔 ${maxLv(s)}단계까지`;
  if (c.pop && popCap(s) - popUsed(g, s) < c.pop) return '인구 부족';
  const cost = buildCost(s, b.kind);
  if (!pay(s, cost)) return '자원 부족';
  b.inv += cost.g; const t = Math.round(c.time * (1 + lv * 0.5) * s.fx.upTime); b.up = { lv: lv + 1, left: t, total: t }; // 다 되면 finishUpgrade(12-10 사용자: 올리는 건물은 전부 시간이 걸려야)
  return null;
}
function pay(s, c) {
  if (s.gold < (c.g || 0) || s.food < (c.f || 0)) return false;
  s.gold -= c.g || 0; s.food -= c.f || 0; return true;
}
// 절약형(야만전사 등)은 그 유닛으로 올리는 값이 25% 싸다 — 다음 단계 할인이 아님(12-09 사용자)
// 단계를 건너뛰면(6→8 등) 건너뛴 단계의 기본값 · 시간을 더함 — 지름길이 더 싸지 않게(12-10 사용자: 6→8 은 6→7→8 과 같은 값)
const skipped = (b, to) => { const out = []; for (let t = (b.type ? U[b.type].tier : 0) + 1; t < U[to].tier; t++) out.push(t); return out; };
function upCost(b, to, s) { const c = U[to].cost + skipped(b, to).reduce((a, t) => a + UP_COST[t], 0); return s && s.fx.upDiscount ? Math.round(c * (1 - s.fx.upDiscount) / 10) * 10 : c; } // 만국박람회장: 15% 할인 // data.js — 힘에 따라 · 10 단위
function refund(s, b) { return Math.round(b.inv * s.fx.refund); }
const reactivateCost = (s, b) => Math.round(refund(s, b) * s.fx.reactivate);
const interestCap = s => TOWN_KEYS.reduce((a, k) => a + (BUILD[k].cap || 0) * s.town[k], 0) + s.fx.capAdd;
const eraTechs = s => s.techs.filter(t => TECH[t].era === s.era).length;
// 유닛을 그 갈래로 올릴 수 있는가: 시대 · 기술
function unitLock(s, name) {
  const d = U[name];
  if (d.era > s.era) return `${ERAS[d.era]} 시대가 필요함`;
  const need = (d.req || []).filter(t => !s.techs.includes(t));
  return need.length ? `기술 필요: ${need.join(' · ')}` : null;
}

// ── 짓기 ──
// 건물이 차지하는 자리: 보통은 2×2칸(wx,wy 부터 BS). 랜드마크(길 위 성벽형 말고)는 그림이 커서 4×4칸 — 기준 칸에서 좌우로 한 칸씩, 위로 두 칸 더(12-10 사용자)
const foot = (kind, wx, wy) => BUILD[kind].cat === 'landmark' && !BUILD[kind].wall ? { x0: wx - GRID, y0: wy - GRID * 2, x1: wx + BS + GRID, y1: wy + BS } : { x0: wx, y0: wy, x1: wx + BS, y1: wy + BS };
const overlap = (a, kind, bx, by) => { const p = foot(a.kind, a.wx, a.wy), q = foot(kind, bx, by); return p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1; };
function watchLane(wy) { for (const l of [0, 1, 2]) if (Math.abs(wy + BS / 2 - LY[l]) <= 90) return l; return -1; }
function placeOk(g, si, kind, wx, wy) {
  const c = BUILD[kind], s = g.sides[si];
  if (!c) return '없는 건물';
  if ((c.era || 0) > s.era) return `${ERAS[c.era]} 시대가 필요함`;
  const need = (c.req || []).filter(t => !s.techs.includes(t));
  if (need.length) return `기술 필요: ${need.join(' · ')}`;
  if (c.from) return `${BUILD[c.from].name}에서 올려야 함`;                 // 은행 · 증권거래소는 새로 못 짓는다
  if (c.cap && s.bld.some(b => BUILD[b.kind].cap)) return '이자 건물은 하나만';   // 이자 건물은 플레이어마다 하나(12-09 사용자)
  if (c.cat === 'landmark') { // 판 전체에 하나
    if (g.marks[kind] != null) return `이미 ${SIDE_NAME[g.marks[kind]]}이 지음`;
    if (s.bld.some(b => b.kind === kind)) return '이미 짓는 중';
  }
  if (c.cat === 'watch' || c.wall) {
    const mid = (LX0 + LX1) / 2, own = si ? wx >= mid && wx + BS <= LX1 : wx >= LX0 && wx + BS <= mid;
    if (!own || watchLane(wy) < 0) return '내 쪽 절반의 길 위에만';
    if (watchLane(wy) === 0 && !inShallow(si, wx, wy, BS, BS)) return '바다 길에선 얕은 바다에만';
  } else {
    const ft = foot(kind, wx, wy), sea = inShallow(si, ft.x0, ft.y0, ft.x1 - ft.x0, ft.y1 - ft.y0);
    const land = (si ? ft.x0 >= LX1 && ft.x1 <= W : ft.x0 >= 0 && ft.x1 <= LX0) && ft.y0 >= COAST && ft.y1 <= H - 20;
    // 바다 위에는 부두와 바다 랜드마크(c.sea)만(12-10 사용자)
    if (c.coast ? !sea : !land && !(c.sea && sea)) return c.coast ? '부두는 내 쪽 얕은 바다에만' : c.sea ? '내 기지 땅이나 얕은 바다에만' : sea ? '바다에는 부두와 바다 랜드마크만' : '내 기지 땅에만';
    const bp = BASE_POS[si];
    if (Math.abs(wx + BS / 2 - bp.x) < 180 && Math.abs(wy + BS / 2 - bp.y) < 170) return '본진과 겹침'; // 도시 그림 크기만큼(12-10)
  }
  for (const s2 of g.sides) for (const b of s2.bld) if (overlap(b, kind, wx, wy)) return '다른 건물과 겹침';
  return null;
}
// 짓는 값: 피라미드 등 할인(랜드마크는 할인 없음)
function buildCost(s, kind) {
  const c = BUILD[kind];
  if (c.cat === 'landmark') return { g: c.g, f: c.f };
  const d = s.fx.discount + (kind === '갤리선' ? s.fx.shipDiscount : 0);
  return { g: Math.round(c.g * (1 - Math.min(0.6, d))), f: c.f };
}
// 성공하면 건물 id(수), 실패하면 까닭(글). wid 가 없으면 일꾼 없이 저절로 지어짐(컴퓨터용)
function startBuild(g, si, kind, wx, wy, wid) {
  const s = g.sides[si], c = BUILD[kind];
  const err = placeOk(g, si, kind, wx, wy);
  if (err) return err;
  if (wid != null) {
    const w = g.workers.find(w => w.id === wid && w.side === si);
    if (w && w.inv !== (c.cat === 'landmark')) return c.cat === 'landmark' ? '랜드마크는 발명가만 지음' : '발명가는 랜드마크만 지음';
    if (w && (c.era || 0) > w.era) return `${(w.inv ? INVENTORS : WORKERS)[c.era].name}이 필요함`;
  }
  if (c.pop && popCap(s) - popUsed(g, s) < c.pop) return '인구 부족';
  const cost = buildCost(s, kind);
  if (!pay(s, cost)) return '자원 부족';
  const lane = kind === '갤리선' ? 0 : c.cat === 'watch' || c.wall ? watchLane(wy) : wy + BS / 2 < (LY[1] + LY[2]) / 2 ? 1 : 2;
  const max = BLD_HP[c.cat] || 800; // 모든 건물에 체력(12-09 사용자) — 짓는 동안 10% 에서 차오른다
  const b = { id: g.id++, kind, type: c.cat === 'prod' ? kind : null, cat: c.cat, wx, wy, lane, on: true, inv: cost.g, paidF: cost.f || 0, prog: 0, done: false, crew: [], auto: wid == null, hp: max * 0.1, max };
  s.bld.push(b);
  if (wid != null) helpBuild(g, si, wid, b.id);
  return b.id;
}
// 일꾼을 짓는 곳에 붙인다. 두 번째 일꾼부터는 값의 10% 를 더 낸다(빨라지지만 돈이 더 듦)
function helpBuild(g, si, wid, bid) {
  const s = g.sides[si], w = g.workers.find(w => w.id === wid && w.side === si), b = s.bld.find(b => b.id === bid);
  if (!w || !b) return '없음';
  if (b.done) return '이미 다 지음'; // 짓기 시작은 정해진 일꾼 · 발명가만, 돕기는 누구나(12-09 사용자)
  if (!b.crew.includes(wid)) { // 돕는 값은 붙을 때가 아니라 뚝딱거리는 동안 조금씩(HELP_COST, 12-09 사용자)
    leaveJob(g, w);
    b.crew.push(wid);
  }
  w.job = bid; w.tx = b.wx + BS / 2 + (b.crew.indexOf(wid) - 1) * 30; w.ty = b.wy + BS + 30;
  return null;
}
function leaveJob(g, w) {
  for (const s of g.sides) for (const b of s.bld) b.crew = b.crew.filter(id => id !== w.id);
  w.job = null; w.fix = null;
}
// ── 수리: 일꾼이 걸어가서 금을 내며 고친다(체력 1당 REPAIR.gold). 수비만 하면 수리비로 진다(docs/tech.md) ──
const REPAIR = { hpPerSec: 100, gold: 0.25 }; // 12-09 사용자: 타워 회복이 너무 느림 → 40 에서 100
const towerWorld = t => t.wx != null ? { x: t.wx, y: t.wy } : { x: LX0 + t.x * PX, y: LY[t.lane] + t.dy }; // 길을 끼고 선다
function repair(g, si, wid, target) { // target: {k:'tower', id} | {k:'bld', id} | {k:'base'}
  const w = g.workers.find(w => w.id === wid && w.side === si);
  if (!w) return '일꾼 없음';
  if (w.inv) return '발명가는 수리하지 않음';
  let p;
  if (target.k === 'tower' || target.k === 'bld') {
    const t = target.k === 'tower' ? g.towers.find(t => t.id === target.id && t.side === si) : g.sides[si].bld.find(b => b.id === target.id && b.done);
    if (!t) return '내 것만 고칠 수 있음';
    if (t.hp >= t.max) return '다치지 않음';
    p = posOf(t);
  } else {
    if (g.sides[si].baseHp >= g.sides[si].baseMax) return '다치지 않음';
    p = BASE_POS[si];
  }
  leaveJob(g, w);
  w.fix = target; w.tx = p.x + (si ? -1 : 1) * 30; w.ty = p.y + 40;
  return null;
}
function moveWorker(g, si, wid, x, y) {
  const w = g.workers.find(w => w.id === wid && w.side === si);
  if (!w) return;
  leaveJob(g, w); w.tx = x; w.ty = y;
}
function trainWorker(g, si, inv = false, era = g.sides[si].era) { // 그 시대 일꾼 · 발명가 — 지난 시대 것도 뽑을 수 있다(12-09 사용자: 값이 쌈)
  const s = g.sides[si], k = (inv ? INVENTORS : WORKERS)[era];
  if (!k || era > s.era) return '아직 그 시대가 아님';
  if (!pay(s, { g: k.g })) return '금 부족';
  addWorker(g, si, inv, era); return null;
}
const hasMark = (s, k) => s.bld.some(b => b.kind === k && b.done);
function finish(g, s, b) {
  b.done = true;
  for (const id of b.crew) { const w = g.workers.find(w => w.id === id); if (w) w.job = null; }
  b.crew = [];
  const c = BUILD[b.kind], o = { x: b.wx + BS / 2, y: b.wy + BS / 2 };
  if (b.cat === 'town') s.town[b.kind]++;
  if (b.cat === 'watch' || c.wall) {
    const x = (o.x - LX0) / PX;
    const t = mkTower(g, s.i, b.lane, s.i ? L - x : x, true); t.wx = o.x; t.wy = o.y;
    if (c.wall) { const w = c.fx.wall; t.hp = t.max = w.hp; t.dmg = w.dmg; t.av = w.av; t.wall = true; }
    g.towers.push(t);
  }
  if (b.cat === 'landmark') {
    g.marks[b.kind] = s.i;
    say(g, `${SIDE_NAME[s.i]}이 ${c.name}을 완성했습니다`);
    const os = g.sides[1 - s.i], rival = os.bld.find(x => x.kind === b.kind && !x.done);
    if (rival) { // 상대가 짓던 같은 랜드마크는 자원을 뱉으며 취소
      os.gold += rival.inv; os.food += rival.paidF;
      for (const id of rival.crew) { const w = g.workers.find(w => w.id === id); if (w) w.job = null; }
      os.bld = os.bld.filter(x => x !== rival);
      say(g, `${SIDE_NAME[os.i]}이 짓던 ${c.name}이 취소되어 자원을 돌려받았습니다`);
    }
    if (c.fx.spawn) for (let k = 0; k < c.fx.spawn.n; k++) spawnUnit(g, s, c.fx.spawn.type, b.lane, o, -1, k); // 지은 자리에 가까운 길로(12-09 사용자)
    if (c.fx.tech && !s.techs.includes(c.fx.tech)) s.techs.push(c.fx.tech);
    if (c.fx.freeTech) s.freeTech = (s.freeTech || 0) + c.fx.freeTech;
    recalcFx(s);
  }
}
// ── 시대 올리기: 본진에서. 그 시대 기술을 1~2개 빼고 다 익혀야 ──
function canEraUp(g, si) {
  const s = g.sides[si], e = ERA_UP[s.era];
  if (!e) return '마지막 시대';
  if (s.eraUp) return '이미 시대를 올리는 중';
  const need = Math.max(1, e.needTechs - s.fx.eraNeed); // 아카데미아: -1
  if (eraTechs(s) < need) return `${ERAS[s.era]} 기술을 ${need}개 이상 익혀야 함(지금 ${eraTechs(s)}개)`;
  if (s.gold < e.g) return '금 부족';
  return null;
}
function eraUp(g, si) {
  const err = canEraUp(g, si);
  if (err) return err;
  const s = g.sides[si], e = ERA_UP[s.era];
  s.gold -= e.g; s.eraUp = { left: e.turns * g.turnLen };
  return null;
}
// 건물이 부서지면 사라진다 — 들인 돈도 날아감(그래서 막는 쪽은 부서지기 전에 꺼서 80% 를 건진다)
function destroyBld(g, s, b) {
  s.bld = s.bld.filter(x => x !== b);
  for (const id of b.crew) { const w = g.workers.find(w => w.id === id); if (w) w.job = null; }
  if (b.done && b.cat === 'town') s.town[b.kind] -= b.lv || 1;
  if (b.done && b.cat === 'landmark') { delete g.marks[b.kind]; recalcFx(s); }
  for (const t of g.towers) if (t.side === s.i && t.built && t.wx === b.wx + BS / 2 && t.wy === b.wy + BS / 2) t.hp = 0; // 망루 · 성벽 타워 건물이면 타워도
  say(g, `${SIDE_NAME[s.i]}의 ${BUILD[b.kind].name}이 부서졌습니다`);
}
function finishEra(g, s) {
  s.era++; s.eraUp = null;
  const te = TOWER_ERA[s.era];
  for (const t of g.towers) if (t.side === s.i && !t.built && te) { // 길 타워는 시대를 따라 자동으로 바뀐다
    const add = te.max - t.max; t.max = te.max; t.hp += add; t.dmg = te.dmg; t.av = te.av; t.rng = te.rng; // 시대마다 사거리도 조금씩(12-10 사용자)
  }
  s.baseHp += BASE_MAX[s.era] - s.baseMax; s.baseMax = BASE_MAX[s.era];
  say(g, `${SIDE_NAME[s.i]}이 ${ERAS[s.era]} 시대에 들어섰습니다`);
}

// ── 업그레이드 · 끄기/켜기 · 거래 (실패하면 까닭) ──
function upgrade(g, si, bid, to) {
  const s = g.sides[si], b = s.bld.find(b => b.id === bid);
  if (!b || !b.done || !b.type || !(U[b.type].next || []).includes(to)) return '갈 수 없는 갈래';
  if (!b.on) return '꺼진 건물';
  if (b.up) return '올리는 중';
  const lock = unitLock(s, to);
  if (lock) return lock;
  const c = upCost(b, to, s);
  if (s.gold < c) return '금 부족';
  s.gold -= c; b.inv += c;
  const t = (UP_TIME[U[to].tier] + skipped(b, to).reduce((a, k) => a + UP_TIME[k], 0)) * s.fx.upTime; b.up = { to, left: t, total: t }; // 병기창: 40% 단축 · 다 되면 finishUpgrade
  return null;
}
function finishUpgrade(g, b, s) {
  if (b.up.lv) { b.lv = b.up.lv; s.town[b.kind]++; b.up = null; return null; }
  if (b.up.into) { s.town[b.kind]--; s.town[b.up.into]++; b.kind = b.up.into; b.up = null; return null; }
  b.type = b.up.to; b.up = null; // 이미 나간 유닛은 그대로, 다음 턴부터 새 유닛(12-09 사용자 정정)
  return null;
}
function toggle(g, si, bid) {
  const s = g.sides[si], b = s.bld.find(b => b.id === bid);
  if (!b || b.cat !== 'prod' || !b.done) return '생산 건물만 끌 수 있음';
  if (b.up) return '올리는 중에는 끌 수 없음';
  if (b.on) { s.gold += refund(s, b); b.on = false; }
  else { const r = reactivateCost(s, b); if (s.gold < r) return `다시 켜려면 금 ${r}`; s.gold -= r; b.on = true; }
  return null;
}
// 기술 연구: 그 기술 시대의 연구 건물(또는 연구 랜드마크)마다 따로 돈다 — 2개 지으면 동시에 2개(12-09 사용자).
// 건물마다 예약 줄(rq, 최대 5)이 있고 값은 예약할 때 낸다. 앞 기술이 같은 건물 줄 앞에 있으면 예약할 수 있다
const LIB_OF = ['도서관', '대학교', '실험실', '연구소'];
const RQ_MAX = 5;
const resEraOf = b => b.cat === 'lib' ? BUILD[b.kind].libEra : b.cat === 'landmark' ? BUILD[b.kind].fx.research : undefined;
const holders = (s, era) => s.bld.filter(b => b.done && resEraOf(b) === era);
const load = b => (b.cur ? 1 : 0) + (b.rq ? b.rq.length : 0);
const inQueue = (b, k) => (b.cur && b.cur.key === k) || (b.rq || []).includes(k);
const researching = (s, k) => s.bld.some(b => inQueue(b, k));
function pickHolder(g, si, key, bid) {
  const s = g.sides[si], hs = holders(s, TECH[key].era);
  if (bid != null) return hs.find(b => b.id === bid);
  return hs.slice().sort((a, b) => load(a) - load(b))[0];
}
function canResearch(g, si, key, bid) {
  const s = g.sides[si], t = TECH[key];
  if (!t) return '없는 기술';
  if (s.techs.includes(key)) return '이미 익힘';
  if (researching(s, key)) return '이미 연구 중이거나 예약됨';
  if (t.era > s.era) return `${ERAS[t.era]} 시대가 필요함`;
  const h = pickHolder(g, si, key, bid);
  if (s.freeTech) { const need = t.req.filter(r => !s.techs.includes(r)); return need.length ? `먼저 익힐 기술: ${need.join(' · ')}` : null; }
  if (!h) return holders(s, t.era).length ? '이 건물에선 연구할 수 없음' : `${BUILD[LIB_OF[t.era]].name}이 필요함`;
  if (load(h) >= RQ_MAX + s.fx.rqAdd) return `예약이 가득 참(${RQ_MAX + s.fx.rqAdd}개)`;
  const need = t.req.filter(r => !s.techs.includes(r) && !inQueue(h, r));
  if (need.length) return `먼저 익힐 기술: ${need.join(' · ')}`;
  if (!s.freeTech && s.gold < techCost(s, key)) return '금 부족';
  return null;
}
const techCost = (s, key) => Math.round(TECH[key].g * s.fx.resCost / 10) * 10; // 대도서관: 20% 할인
function research(g, si, key, bid) {
  const err = canResearch(g, si, key, bid);
  if (err) return err;
  const s = g.sides[si];
  if (s.freeTech) { s.freeTech--; s.techs.push(key); return null; } // 왕립학회: 값 · 시간 없이 바로
  const h = pickHolder(g, si, key, bid);
  s.gold -= techCost(s, key);
  (h.rq = h.rq || []).push(key);
  return null;
}
function trade(g, si, want) {
  const s = g.sides[si];
  if (want === 'food' && !s.town.곡창) return '금 → 식량은 곡창에서';
  if (want === 'gold' && !s.town.무역항) return '식량 → 금은 무역항에서';
  const t = ECON.trade;
  if (want === 'food') { if (s.gold < t.gold) return '금 부족'; s.gold -= t.gold; s.food += t.food; }
  else { if (s.food < t.food) return '식량 부족'; s.food -= t.food; s.gold += t.back; }
  return null;
}

// ── 전투 ──
function tagMult(d, targetType) {
  if (!d.vs || !targetType) return 1;
  const t = U[targetType];
  return (t.cav && d.vs.cav) || (t.air && d.vs.air) || (t.ship && d.vs.ship) || (t.rng > 60 && d.vs.ranged) || 1;
}
const SOFT_ARM = ['none', 'leather', 'mail', 'plate'];
function dmgTo(d, arm, av, targetType) {
  const red = 0.06 * av / (1 + 0.06 * av);
  const soft = d.soft && SOFT_ARM.includes(arm) ? d.soft : 1; // 포병의 포탄은 사람에게 덜 듦(12-10: 범위 공격으로 유닛 싸움까지 전승이었음)
  return d.dmg * ARM[d.atk][arm] * tagMult(d, targetType) * (1 - red) * soft;
}
// ── 시야(12-09 사용자: 시야 없이 사거리만 닿아도 때리던 문제) — 우리 편 누군가가 보고 있는 적만 때린다.
//    사거리가 시야보다 긴 공성(대형 노포 · 투석기 등)은 앞에서 봐 주는 유닛이 있어야 쏜다
const SIGHT = { unit: 300, air: 360, tower: 450, bld: 280, base: 450, worker: 220 }; // 픽셀
function visionSources(g, side) {
  const v = [{ ...BASE_POS[side], r: SIGHT.base }];
  for (const b of g.sides[side].bld) v.push({ x: b.wx + BS / 2, y: b.wy + BS / 2, r: SIGHT.bld });
  for (const u of g.units) if (u.side === side) v.push({ ...unitWorld(u), r: U[u.type].air ? SIGHT.air : SIGHT.unit });
  for (const w of g.workers) if (w.side === side) v.push({ x: w.x, y: w.y, r: SIGHT.worker });
  for (const t of g.towers) if (t.side === side) v.push({ ...towerWorld(t), r: SIGHT.tower });
  if (g.sides[side].fx.satellite) v.push({ x: W / 2, y: H / 2, r: 4000 }); // 우주센터: 지도 전체가 늘 보임(12-10)
  return v;
}
function updateVision(g) { // 칸으로 나눠 가까운 시야만 본다(유닛 · 시야가 많아도 빠르게)
  const C = 450;
  for (const side of [0, 1]) {
    const src = visionSources(g, side), grid = new Map(), seen = new Set();
    for (const v of src) { if (v.r > C) { grid.set('all', [...(grid.get('all') || []), v]); continue; } const k = `${Math.floor(v.x / C)},${Math.floor(v.y / C)}`; (grid.get(k) || grid.set(k, []).get(k)).push(v); }
    const sees = p => {
      for (const v of grid.get('all') || []) if ((v.x - p.x) ** 2 + (v.y - p.y) ** 2 < v.r * v.r) return true;
      const cx = Math.floor(p.x / C), cy = Math.floor(p.y / C);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const v of grid.get(`${cx + a},${cy + b}`) || []) if ((v.x - p.x) ** 2 + (v.y - p.y) ** 2 < v.r * v.r) return true;
      return false;
    };
    for (const e of g.units) if (e.side !== side && sees(unitWorld(e))) seen.add(e.id);
    for (const t of g.towers) if (t.side !== side && sees(towerWorld(t))) seen.add(t.id);
    for (const b of g.sides[1 - side].bld) if (sees(posOf(b))) seen.add(b.id);
    g.seen[side] = seen;
  }
}
// 근접(사거리 60 이하, 대공 아님)은 공중 유닛을 못 때린다
// 공중을 때릴 수 있는 건 대공 유닛과 총탄뿐(12-09 사용자: 대비가 안 돼 있으면 공중을 잡을 수단이 마땅치 않은 게 공중의 핵심) — 칼 · 화살 · 포탄 · 폭발 · 철갑 · 화염은 못 때림. 타워는 때림
const canHitAir = d => !!d.aa || ['bullet', 'auto', 'missile'].includes(d.atk); // 저격 · 납탄은 못 때림
// ── 대상 종류: 유닛(type) · 타워(rng) · 건물(kind) · 도시(city) — 위치 · 크기 · 방어 ──
const isUnit = t => t.type != null && t.kind == null, isBld = t => t.kind != null, isCity = t => !!t.city;
const posOf = t => isUnit(t) ? unitWorld(t) : isBld(t) ? { x: t.wx + BS / 2, y: t.wy + BS / 2 } : isCity(t) ? BASE_POS[t.side] : towerWorld(t);
const sizeOf = t => isUnit(t) ? 0 : isBld(t) ? BS / 2 : isCity(t) ? 80 : 16;
const alive = (g, t) => isCity(t) ? g.sides[t.side].baseHp > 0 : t.hp > 0;
const cityOf = (g, side) => g.cityT[side] || (g.cityT[side] = { city: true, side, id: `city${side}` });
// 상대 기지 안(입구를 넘은 유닛)은 길을 벗어나 지도 위를 자유롭게 움직인다 — 가까운 적 · 건물 · 타워 · 도시를 부수며 올라간다(12-09 사용자)
const inOwnBase = u => u.side ? u.x > L : u.x < 0;
function rngOf(g, u, d) {
  const s = g.sides[u.side]; let r = d.rng + (d.gun ? s.fx.gunRng : 0);
  if (d.rng > 60) for (const a of s.fx.aura) if (a.rngAdd && near(a.at, unitWorld(u), a.r)) r += a.rngAdd;
  return r;
}
function findTarget(g, u, d) {
  const dir = u.side ? -1 : 1, seen = g.seen[u.side], rng = rngOf(g, u, d);
  let best = null, bd = Infinity;
  if (u.free || inOwnBase(u)) { // 기지 안: 지도 위 거리로
    const p = unitWorld(u), reach = rng * PX;
    const look = (t, bonus) => { const q = posOf(t), dd = Math.hypot(q.x - p.x, q.y - p.y) - sizeOf(t); if (dd <= reach && dd - bonus < bd) { bd = dd - bonus; best = t; } };
    for (const e of g.units) if (e.side !== u.side && seen.has(e.id) && (!U[e.type].air || canHitAir(d))) look(e, 60); // 유닛을 먼저
    for (const t of g.towers) if (t.side !== u.side && seen.has(t.id)) look(t, 0);
    if (u.free) {
      for (const b of g.sides[1 - u.side].bld) if (seen.has(b.id) && !(b.done && (b.cat === 'watch' || BUILD[b.kind].wall))) look(b, 0);
      look(cityOf(g, 1 - u.side), -30);
    }
    return best;
  }
  const lk = e => { const dx = (e.x - u.x) * dir; if (dx >= -10 && dx <= rng && dx < bd) { bd = dx; best = e; } };
  for (const e of g.units) if (e.side !== u.side && e.lane === u.lane && !e.free && seen.has(e.id) && (!U[e.type].air || canHitAir(d))) lk(e);
  for (const t of g.towers) if (t.side !== u.side && t.lane === u.lane && seen.has(t.id)) lk(t);
  return best;
}
// 자유 이동 유닛이 향할 곳: 가장 가까운 적 건물 · 도시 둘레 타워 · 도시
function goalOf(g, u) {
  const p = unitWorld(u), es = g.sides[1 - u.side];
  let best = cityOf(g, 1 - u.side), bd = Math.hypot(BASE_POS[1 - u.side].x - p.x, BASE_POS[1 - u.side].y - p.y);
  for (const t of [...es.bld, ...g.towers.filter(t => t.side !== u.side)]) { const q = posOf(t), dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < bd) { bd = dd; best = t; } }
  return best;
}
// ── 맞히기 · 투사체(12-09 사용자: 확정 공격 / 논타깃) ──
// 근접은 바로 맞힌다. 원거리는 투사체가 날아간다:
//  · 확정 공격(화살 · 총 · 범위 없는 것): 대상을 따라가 반드시 맞는다(가는 사이 대상이 죽으면 헛방)
//  · 논타깃(범위 공격 aoe): 쏜 순간 대상이 있던 자리에 떨어져 둘레 지상 적을 모두 때린다 — 그 사이 움직이면 피한다
// 피해는 ±15% 흔들린다(원작 공격 27~40 처럼) — 똑같은 두 편이 한가운데서 영원히 비기지 않게
const roll = () => 0.85 + Math.random() * 0.3;
function avOf(g, u) { let av = U[u.type].av + g.sides[u.side].fx.avAll; /* 기사단 본부: 모든 유닛 방어 */ for (const a of g.sides[u.side].fx.aura) if (a.av && near(a.at, unitWorld(u), a.r)) av += a.av; return av; } // 대성당
function applyHit(g, side, d, tgt, m, shooter) {
  const s = g.sides[side];
  const hit = (isUnit(tgt) ? dmgTo(d, U[tgt.type].arm, avOf(g, tgt), tgt.type) : dmgTo(d, 'fort', isBld(tgt) || isCity(tgt) ? BLD_AV : tgt.av ?? 3)) * m * roll();
  if (isCity(tgt)) g.sides[tgt.side].baseHp -= hit; else tgt.hp -= hit;
  if (shooter && shooter.hp > 0) for (const st of s.fx.steal) if (matchF(d, st.f)) shooter.hp = Math.min(d.hp, shooter.hp + hit * st.r); // 흡혈
}
function fire(g, u, d, t, m, p) {
  const q = posOf(t), lane = isUnit(t) && !t.free && !u.free;
  const aoe = d.aoe && lane && !U[t.type].air ? d.aoe : 0; // 범위는 길 위 유닛끼리만, 공중 · 건물 · 타워엔 확정
  const dur = Math.max(0.1, Math.hypot(q.x - p.x, q.y - p.y) / (d.aoe ? 260 : 700));
  g.shots.push({ side: u.side, lane: u.lane, type: u.type, shooter: u, tgt: t, lx: lane ? t.x : null, loff: t.off || 0, m, aoe, from: p, to: q, t: 0, dur });
}
function resolveShot(g, sh) {
  const d = U[sh.type];
  if (!sh.aoe) { if (alive(g, sh.tgt)) applyHit(g, sh.side, d, sh.tgt, sh.m, sh.shooter); return; }
  for (const e of g.units) if (e.side !== sh.side && e.lane === sh.lane && !U[e.type].air && Math.hypot(e.x - sh.lx, ((e.off || 0) - sh.loff) / PX) <= sh.aoe) applyHit(g, sh.side, d, e, sh.m, sh.shooter);
  for (const t of g.towers) if (t.side !== sh.side && t.lane === sh.lane && Math.abs(t.x - sh.lx) <= sh.aoe) applyHit(g, sh.side, d, t, sh.m, sh.shooter);
}
function step(g, dt) {
  if (g.over) return;
  g.t += dt;
  if ((g.visT = (g.visT || 0) - dt) <= 0) { updateVision(g); g.visT = 0.2; }
  // 목표를 모두 먼저 정한 뒤 움직인다 — 배열 앞쪽(서쪽)이 먼저 움직여 상대가 선공하는 치우침 방지
  const targets = g.units.map(u => findTarget(g, u, U[u.type]));
  g.units.forEach((u, i) => {
    const d = U[u.type], dir = u.side ? -1 : 1, s = g.sides[u.side];
    u.cd -= dt;
    const t = targets[i];
    if (!u.free && u.home != null) { // 옆 자리 움직이기
      let want = u.home;
      if (d.rng <= 60) {
        let foe = t && isUnit(t) ? t : null, bd = SEE;
        if (!foe) for (const e of g.units) if (e.side !== u.side && e.lane === u.lane && !e.free) { const dx = (e.x - u.x) * dir; if (dx >= -10 && dx < bd && (!U[e.type].air || canHitAir(d))) { bd = dx; foe = e; } }
        if (foe) want = foe.off || 0; else if (t && t.dy != null) want = Math.max(-OFF_MAX, Math.min(OFF_MAX, t.dy)); // 타워는 길 옆에 서 있음
      }
      // 같은 편이 바로 곁(앞뒤 9 · 옆 16px 안)에 있으면 서로 옆으로 비켜 섬 — 한 점에 뭉쳐 범위 공격 한 발에 다 맞던 것(12-10 사용자)
      for (const o of g.units) if (o !== u && o.side === u.side && o.lane === u.lane && !o.free && Math.abs(o.x - u.x) < 9 && Math.abs((o.off || 0) - u.off) < 16) want += (u.off > (o.off || 0) || (u.off === (o.off || 0) && u.id > o.id) ? 16 : -16);
      want = Math.max(-OFF_MAX, Math.min(OFF_MAX, want));
      const mv = 70 * dt; u.off += Math.max(-mv, Math.min(mv, want - u.off));
    }
    if (t) {
      if (u.cd <= 0) {
        const p = unitWorld(u); let m = atkMult(s, d, p);
        if (s.fx.charge && d.cav && d.rng <= 60 && !u.charged) { m *= 2; u.charged = true; } // 기사단본부: 기병 첫 공격 ×2
        if (d.rng > 60) fire(g, u, d, t, m, p); else applyHit(g, u.side, d, t, m, u);
        u.cd = d.cd;
      }
      return;
    }
    let spd = d.spd * (d.air || d.ship ? 1 : s.fx.speed);
    for (const a of g.sides[1 - u.side].fx.aura) if (a.slow && !d.air && near(a.at, unitWorld(u), a.r)) spd *= a.slow; // 장성: 둘레 적 -40%
    if (u.free) { // 상대 기지 안: 가장 가까운 건물 · 타워 · 도시로 곧장 간다
      const p = unitWorld(u), q = posOf(goalOf(g, u)), dd = Math.hypot(q.x - p.x, q.y - p.y), v = spd * PX * dt;
      if (dd > v) { u.wx += (q.x - p.x) / dd * v; u.wy += (q.y - p.y) / dd * v; }
      return;
    }
    u.x += dir * spd * dt;
    if (u.side ? u.x < 0 : u.x > L) { const e = entrance(1 - u.side, u.lane); u.free = true; u.wx = e.x; u.wy = e.y + (u.off || 0); } // 입구를 넘었다
    if (d.land && (u.side ? u.x <= LAND_AT[1] : u.x >= LAND_AT[0])) { // 상륙: 상대 얕은 바다에 닿으면 같은 단계 지상 유닛이 되어 그 자리에서 싸움
      const r = u.hp / d.hp, nd = U[d.land];
      u.type = d.land; u.landed = true; u.hp = Math.max(1, Math.min(nd.hp, Math.round(nd.hp * (r + s.fx.landing))));
      if (d.carrier) g.units.push({ id: g.id++, side: u.side, lane: u.lane, type: d.carrier, x: u.x, pre: 1, ox: 0, oy: 0, hp: U[d.carrier].hp, cd: 0, src: -1, landed: true }); // 함재기는 그대로 날아감
    }
  });
  for (const t of g.towers) {
    t.cd -= dt;
    if (t.cd > 0) continue;
    let best = null, bd = Infinity;
    // 근거리를 먼저 노린다(12-09 사용자) — 근접이 타워 앞을 막는 동안 뒤의 원거리가 쌓여 시소처럼 밀고 밀린다
    const q = towerWorld(t);
    for (const e of g.units) if (e.side !== t.side) { // 지도 위 거리(길단위로 환산)로 사거리를 잰다
      const p = unitWorld(e), dx = Math.hypot(p.x - q.x, p.y - q.y) / PX; if (dx > t.rng) continue;
      if (g.sides[e.side].fx.stealth && matchF(U[e.type], 'modernInf') && dx > t.rng * 0.6) continue; // 특수전사령부
      const sc = dx - (U[e.type].rng <= 60 ? 1000 : 0);
      if (sc < bd) { bd = sc; best = e; }
    }
    if (best) {
      const s = g.sides[t.side];
      let m = 1; for (const a of s.fx.aura) if (a.atk && a.atk.f === 'aa' && U[best.type].air && near(a.at, q, a.r)) m *= a.atk.m;
      best.hp -= dmgTo({ dmg: t.dmg * TOWER_DMG_MULT, atk: 'tower' }, U[best.type].arm, avOf(g, best)) * m * roll(); t.cd = 1.2;
    }
  }
  g.shots = g.shots.filter(sh => (sh.t += dt) < sh.dur || (resolveShot(g, sh), false)); // 닿은 투사체는 맞히고 지운다
  for (const u of g.units) if (u.hp <= 0 && !u.revived) { const rv = g.sides[u.side].fx.revive; // 야전병원: 30% 가 병원 옆에서 체력 절반으로
    if (rv && Math.random() < rv.p) { spawnUnit(g, g.sides[u.side], u.type, u.lane >= 0 ? u.lane : 1, rv.at, -1); const n = g.units[g.units.length - 1]; n.hp = U[u.type].hp / 2; n.revived = true; } }
  g.units = g.units.filter(u => u.hp > 0);
  for (const t of g.towers) if (t.hp <= 0 && t.built) for (const s of g.sides) for (const b of s.bld) if (t.wx === b.wx + BS / 2 && t.wy === b.wy + BS / 2) b.hp = 0;
  g.towers = g.towers.filter(t => t.hp > 0);
  for (const s of g.sides) for (const b of s.bld.filter(b => b.hp <= 0)) destroyBld(g, s, b); // 부서진 건물
  // 일꾼 걷기 · 짓기
  for (const w of g.workers) if (w.tx != null) {
    const dx = w.tx - w.x, dy = w.ty - w.y, dd = Math.hypot(dx, dy), v = 110 * dt;
    if (dd <= v) { w.x = w.tx; w.y = w.ty; w.tx = null; } else { w.x += dx / dd * v; w.y += dy / dd * v; }
  }
  for (const w of g.workers) if (w.fix && w.tx == null) {
    const s = g.sides[w.side], tw = w.fix.k === 'tower' ? g.towers.find(t => t.id === w.fix.id) : w.fix.k === 'bld' ? s.bld.find(b => b.id === w.fix.id) : null;
    const hp = tw ? tw.hp : s.baseHp, max = tw ? tw.max : s.baseMax;
    if ((w.fix.k !== 'base' && !tw) || hp >= max) { w.fix = null; continue; }
    const heal = Math.min(REPAIR.hpPerSec * dt, max - hp);
    w.owed = (w.owed || 0) + heal * REPAIR.gold;
    const pay1 = Math.floor(w.owed);
    if (pay1 > s.gold) { w.fix = null; if (s.i === 0) say(g, '금이 모자라 수리를 멈췄습니다'); continue; }
    s.gold -= pay1; w.owed -= pay1;
    if (tw) tw.hp += heal; else s.baseHp += heal;
  }
  for (const s of g.sides) for (const b of s.bld) if (!b.done) {
    const crew = b.crew.map(id => g.workers.find(w => w.id === id)).filter(w => w && w.tx == null && w.job === b.id);
    const sp = crew.length ? crew.reduce((a, w) => a + workerKind(w).speed, 0) / crew.length : 0; // 뒤 시대 일꾼은 더 빨리 짓는다
    let help = b.auto ? 0 : 0.6 * Math.max(0, crew.length - 1) * sp; // 둘째 일꾼부터 돕는 몫
    if (help && !s.fx.buildSpd) { // 피라미드가 있으면 돕는 값 없음(12-10) · 돕는 몫만큼 금이 조금씩 나감, 모자라면 돕기만 멈춤(처음 일꾼은 계속)
      const owed = (b.owed || 0) + help * dt / BUILD[b.kind].time * BUILD[b.kind].g * HELP_COST, pay = Math.floor(owed);
      if (pay > s.gold) help = 0; else { s.gold -= pay; b.owed = owed - pay; }
    }
    const rate = b.auto ? 1 : crew.length ? sp + help : 0;
    const dp = rate * (1 + s.fx.buildSpd) * dt / BUILD[b.kind].time; // 피라미드: 짓는 속도
    b.prog += dp; b.hp = Math.min(b.max, b.hp + b.max * 0.9 * dp);
    if (b.prog >= 1) finish(g, s, b);
  }
  for (const s of g.sides) { // 주변 랜드마크: 둘레 유닛 · 타워 회복
    for (const a of s.fx.aura) if (a.heal) {
      if (a.tower) { for (const t of g.towers) if (t.side === s.i && near(a.at, towerWorld(t), a.r)) t.hp = Math.min(t.max, t.hp + a.heal * dt); }
      else for (const u of g.units) if (u.side === s.i && (!a.f || matchF(U[u.type], a.f)) && near(a.at, unitWorld(u), a.r)) u.hp = Math.min(U[u.type].hp, u.hp + a.heal * dt);
    }
    for (const a of s.fx.aura) if (a.dps) for (const u of g.units) if (u.side !== s.i && (!a.airOnly || U[u.type].air) && near(a.at, unitWorld(u), a.r)) u.hp -= a.dps * dt; // 해안요새 · 방공망
    if (s.fx.regen) for (const u of g.units) if (u.side === s.i) u.hp = Math.min(U[u.type].hp, u.hp + U[u.type].hp * s.fx.regen * dt); // 철도망: 모든 유닛 회복(전체 힐)
    if (s.fx.shipRegen) for (const u of g.units) if (u.side === s.i && U[u.type].ship) u.hp = Math.min(U[u.type].hp, u.hp + U[u.type].hp * s.fx.shipRegen * dt); // 해군본부
    if (s.eraUp && (s.eraUp.left -= dt) <= 0) finishEra(g, s);
  }
  for (const b of g.beacons) { // 둘레에 한쪽만 있으면 그쪽이 차지
    const c = [0, 0];
    for (const u of g.units) if (u.lane === b.lane && Math.abs(u.x - b.x) < 60) c[u.side]++;
    const o = c[0] && !c[1] ? 0 : c[1] && !c[0] ? 1 : b.owner;
    if (o !== b.owner) { b.owner = o; say(g, `${LANES[b.lane]} 비콘(${b.x})을 ${SIDE_NAME[o]}이 차지했습니다`); }
  }
  for (const s of g.sides) if (s.baseHp <= 0) { g.over = { winner: 1 - s.i }; say(g, `${SIDE_NAME[1 - s.i]} 승리`); return; }
  for (const s of g.sides) for (const b of s.bld) { // 연구 건물마다 따로 진행, 끝나면 예약 줄의 다음 것
    if (b.up && (b.up.left -= dt) <= 0) finishUpgrade(g, b, s);
    if (!b.cur && b.rq && b.rq.length) { const k = b.rq.shift(); const tt = TECH[k].turns * g.turnLen * s.fx.resTime; b.cur = { key: k, left: tt, total: tt }; } // 연구단지: 30% 단축
    if (b.cur && (b.cur.left -= dt) <= 0) {
      s.techs.push(b.cur.key);
      if (s.i === 0) say(g, `완료: ${b.cur.key}`);
      b.cur = null;
    }
  }
  if (g.t >= g.turnLen) { settleTurn(g); g.t = 0; g.turn++; }
}

// 턴 끝: 그 순간의 비콘 · 가진 금으로 정산하고, 켜진 생산 건물에서 유닛이 무료로 나온다
function settleTurn(g) {
  for (const s of g.sides) {
    const own = [0, 0, 0], mid = [0, 0, 0]; // 길마다 가운데 비콘(500)은 두 배(12-09 사용자)
    for (const b of g.beacons) if (b.owner === s.i) { own[b.lane]++; if (b.x === 500) mid[b.lane]++; }
    const fx = s.fx;
    const interest = Math.min(Math.floor(s.gold * (ECON.interest + fx.rateAdd)), interestCap(s));
    const beaconBld = ECON.beaconBld * (s.town.무역항 * own[0] + s.town.관청 * own[1] * ECON.beaconMid / ECON.beaconBld + s.town.곡창 * own[2]);
    const marks = fx.seaGold * own[0] + fx.beaconGold * (own[0] + own[1] + own[2]) + fx.gold;
    const gi = Math.round((ECON.baseGold + (own[0] - mid[0]) * ECON.seaGold + mid[0] * ECON.seaMid + interest + beaconBld + marks));
    const fi = ECON.baseFood + (own[2] - mid[2]) * ECON.bottomFood + mid[2] * ECON.bottomMid + fx.food;
    s.gold += gi; s.food += fi; s.beaconCap = (own[1] + mid[1]) * ECON.centerPop; // 가운데 비콘은 두 배(12-09 사용자)
    s.last = { gi, fi, interest, own }; s.total += gi;
  }
  for (const s of g.sides) {
    for (const b of s.bld) {
      if (b.cat !== 'prod' || !b.done || !b.on) continue;
      const d = U[b.type], o = { x: b.wx + BS / 2, y: b.wy + BS / 2 };
      // 일반 건물은 턴마다 1기. 생산 시간 단축 랜드마크(병기창 · 군수공장 단지)만 몇 턴마다 1기 더
      const more = s.fx.extra.filter(e => g.turn % e.every === 0 && matchF(d, e.f)).length;
      for (let k = 0; k < d.n + more; k++) spawnUnit(g, s, b.type, b.lane, o, b.id, k);
    }
    for (const p of s.fx.perTurn) spawnUnit(g, s, p.type, p.lane, p.at, -1); // 유닛을 내는 랜드마크 — 지은 자리에 가까운 길로
    if (s.fx.missile && g.turn % 2 === 0) { // 미사일 기지: 적이 가장 많은 비콘 한 곳 폭격
      let tgt = null, most = 0;
      for (const b of g.beacons) { const n = g.units.filter(u => u.side !== s.i && u.lane === b.lane && Math.abs(u.x - b.x) < 80).length; if (n > most) { most = n; tgt = b; } }
      if (tgt) { for (const u of g.units) if (u.side !== s.i && u.lane === tgt.lane && Math.abs(u.x - tgt.x) < 80) u.hp -= s.fx.missile; say(g, `${SIDE_NAME[s.i]}의 미사일이 ${LANES[tgt.lane]} 비콘(${tgt.x})을 때렸습니다`); }
    }
  }
}

// ── 컴퓨터 ── shortcut: 컴퓨터는 일꾼 없이 건물이 저절로 지어진다(일꾼 한 명 속도). 일꾼 AI 는 재미 확인 뒤에
function pickCounter(opts, enemies, s) {
  // 12-09 사용자: 컴퓨터 테크가 다양하지 않음 — 1등만 고르던 것을 점수에 비례한 뽑기로, 같은 유닛 · 역할은 덜, 판마다 좋아하는 갈래(s.fav)는 더
  const have = {}, haveT = {}; if (s) for (const b of s.bld) if (b.type) { have[U[b.type].role] = (have[U[b.type].role] || 0) + 1; haveT[b.type] = (haveT[b.type] || 0) + 1; }
  const w = opts.map(o => {
    const d = U[o];
    let sc = enemies.length ? 0 : 1;
    for (const e of enemies) { // 공중: 못 때리는 상대는 0점, 나를 못 때리는 상대에겐 크게
      const ed = U[e.type], give = ed.air && !canHitAir(d) ? 0 : ARM[d.atk][ed.arm] * tagMult(d, e.type), take = d.air && !canHitAir(ed) ? 0.25 : ARM[ed.atk][d.arm] * tagMult(ed, o);
      sc += give / take;
    }
    if (enemies.length) sc /= enemies.length;
    sc /= (1 + 0.25 * (have[d.role] || 0)) * (1 + 0.5 * (haveT[o] || 0));
    if (s && s.fav && s.fav.includes(d.line)) sc *= 1.6;
    return sc * sc + 0.02; // 제곱: 상성이 분명하면 그쪽으로 기울되, 1등만 나오지는 않게
  });
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < opts.length; i++) if ((r -= w[i]) <= 0) return opts[i];
  return opts[opts.length - 1];
}
// 컴퓨터가 쓸 일꾼: 쉬는 일꾼(랜드마크는 발명가) 가운데 그 건물을 지을 수 있는 시대의 것. 없으면 뽑고(일꾼 3 · 발명가 1 까지) 이번엔 못 지음
function aiWorker(g, si, c) {
  const s = g.sides[si], inv = c.cat === 'landmark';
  const ws = g.workers.filter(w => w.side === si && !!w.inv === inv && w.era >= (c.era || 0));
  for (const w of ws) if (w.job && !s.bld.some(b => b.id === w.job && !b.done)) w.job = null; // 짓던 건물이 사라졌으면 풀어 줌
  const idle = ws.find(w => !w.job && !w.fix);
  if (!idle && ws.length < (inv ? 1 : 3)) trainWorker(g, si, inv);
  return idle;
}
function aiBuild(g, si, kind, lane) {
  const c = BUILD[kind], w = aiWorker(g, si, c);
  if (!w) return '일꾼 없음';
  for (let k = 0; k < 80; k++) {
    let wx, wy;
    if (c.cat === 'watch' || c.wall) {
      wx = si ? LX1 - BS - GRID * (2 + Math.floor(Math.random() * 18)) : LX0 + GRID * (2 + Math.floor(Math.random() * 18));
      wy = LY[lane] - BS / 2;
    } else {
      const r = SHALLOW[si];
      wx = c.coast ? r.x0 + GRID * Math.floor(Math.random() * ((r.x1 - r.x0 - BS) / GRID + 1)) : (si ? LX1 : 0) + GRID * Math.floor(Math.random() * ((LX0 - BS) / GRID + 1));
      wy = c.coast ? r.y0 + GRID * Math.floor(Math.random() * ((r.y1 - r.y0 - BS) / GRID + 1)) : lane != null ? LY[lane] - BS / 2 + GRID * (Math.floor(Math.random() * 9) - 4) : COAST + GRID * Math.floor(Math.random() * ((H - 20 - BS - COAST) / GRID));
    }
    if (!placeOk(g, si, kind, wx, wy)) return startBuild(g, si, kind, wx, wy, w.id);
  }
  return '자리 없음';
}
const TECH_ORDER = Object.keys(TECH), AI_ECON_TECH = ['목축', '바퀴', '항해', '문자', '화폐', '석공', '은행업', '주식회사'];
// 컴퓨터 성향(12-09: 두 컴퓨터가 같은 플레이를 하면 비김) — 판마다 하나씩 고른다
//  물량: 생산 건물을 많이 · 이자 안 모음 / 테크: 생산은 적게, 연구 · 시대 먼저 / 이자: 금을 쥐고 이자를 받으며 짓기
const LM_PREF = { 물량: ['콜로세움', '병기창', '기사단본부', '사관학교', '군수공장단지', '특수전사령부', '공군기지', '미사일기지'], 테크: ['피라미드', '대도서관', '아카데미아', '만국박람회장', '왕립학회', '연구단지', '우주센터'],
  이자: ['공중정원', '상인길드은행', '중앙은행', '준비은행', '동인도무역센터', '세계무역센터'] };
const LM_FOCUS = [['거상', '대조선소', '해군본부', '항모전단사령부', '해안요새'], ['신전', '대성당', '성채', '장성', '야전병원', '방공망'], ['철도망', '제철소', '장성', '성채']];
const AI_PROFILES = [
  { name: '물량', prodMax: 8, hold: 0.15, eraFirst: false, upMargin: 50 },
  { name: '테크', prodMax: 4, hold: 0.3, eraFirst: true, upMargin: 150 },
  { name: '이자', prodMax: 6, hold: 0.6, eraFirst: true, upMargin: 100 },
];
// 저장 · 불러오기: 날아가는 투사체는 버리고(대상 참조), Set 은 배열로
function packGame(g) { const shots = g.shots; g.shots = []; const j = JSON.stringify(g, (k, v) => v instanceof Set ? { __set: [...v] } : v); g.shots = shots; return j; }
function unpackGame(j) { return JSON.parse(j, (k, v) => v && v.__set ? new Set(v.__set) : v); }
function aiThink(g, si) {
  const s = g.sides[si], enemies = g.units.filter(u => u.side !== si);
  const P = s.ai || (s.ai = AI_PROFILES[Math.floor(Math.random() * AI_PROFILES.length)]);
  if (!s.fav) s.fav = ['sword', 'spear', 'bow', 'cav', 'barb', 'siege'].sort(() => Math.random() - 0.5).slice(0, 2).concat(['shipA', 'shipB', 'shipC'][Math.floor(Math.random() * 3)]); // 판마다 좋아하는 갈래
  // 판마다 몰아줄 길(12-09 사용자): 0 해상(금 · 무역항) · 1 중앙(인구 · 싼 관청) · 2 하단(식량 · 곡창) — 그 길에 생산 · 업그레이드 · 수입 건물을 먼저
  if (s.focus == null) s.focus = Math.floor(Math.random() * 3);
  const F = s.focus, FB = ['무역항', '관청', '곡창'][F], byFocus = (a, b) => (a.lane !== F) - (b.lane !== F);
  // 이자: 정산 순간의 가진 금에 이자가 붙으니 얼마쯤은 쥐고 있는다 — 생산 늘리기 · 업그레이드 · 랜드마크에만 적용(경제 · 연구 · 시대는 쥔 금도 씀)
  const keep = P.hold * Math.min(interestCap(s) / (ECON.interest + s.fx.rateAdd), 2000), spare = s.gold - keep;
  // 기지가 뚫리면: 부서지기 직전 생산 건물은 꺼서 80% 를 건지고, 적이 없으면 다시 켠다
  const raid = g.units.some(u => u.side !== si && u.free);
  for (const b of s.bld) if (b.cat === 'prod' && b.done && !b.up) {
    if (b.on && b.hp < b.max * 0.35) { toggle(g, si, b.id); return; }
    if (!b.on && !raid && s.gold >= reactivateCost(s, b) + 200) { toggle(g, si, b.id); return; }
  }
  const hurtT = g.towers.find(t => t.side === si && t.hp < t.max * 0.6), hurtB = s.bld.find(b => b.done && b.hp < b.max * 0.6);
  const idle = g.workers.find(w => w.side === si && !w.fix && !w.job && !w.inv);
  for (const [k, h] of [['tower', hurtT], ['bld', hurtB]]) if (h && idle && s.gold > 200 && !g.workers.some(w => w.fix && w.fix.id === h.id) && !repair(g, si, idle.id, { k, id: h.id })) return;
  if (popCap(s) - popUsed(g, s) < 4 && s.gold >= BUILD.농장.g) { // 농장: 올릴 수 있으면 올리고, 아니면 새로
    const f = s.bld.find(b => b.kind === '농장' && b.done && !b.up && (b.lv || 1) < maxLv(s));
    if (f) return levelUp(g, si, f.id);
    if (s.town.농장 < 30) return aiBuild(g, si, '농장');
  }
  const prod = s.bld.filter(b => b.type), upOpts = b => b.done && b.on && !b.up ? (U[b.type].next || []).filter(n => !unitLock(s, n)) : [];
  const tryUp = (b, budget) => { const nx = upOpts(b); if (!nx.length) return false; const to = pickCounter(nx, enemies, s); return budget >= upCost(b, to, s) && !upgrade(g, si, b.id, to); };
  // 처음: 길마다 생산 건물 둘(땅) · 부두 하나
  for (const l of [1, 2, 0]) if (prod.filter(b => b.lane === l).length < (l ? 2 : 1) && s.gold >= BUILD.갤리선.g) return aiBuild(g, si, l === 0 ? '갤리선' : '전사', l);
  // 그 시대 연구 건물
  const lib = LIB_OF[s.era], libs = s.bld.filter(b => b.kind === lib).length;
  if (!holders(s, s.era).length && !libs && s.gold >= BUILD[lib].g) return aiBuild(g, si, lib);
  // 경제(12-09 사용자: 컴퓨터가 이자 · 곡창을 잘 안 굴림) — 본전을 가장 빨리 뽑으니 쥔 금도 쓴다
  // 비콘 수입 건물: 쥔 비콘 수로 본전 뽑는 턴을 따져 짓고 단계를 올린다. 식량이 모자라면 곡창에서 산다
  const ownB = [0, 0, 0]; for (const b of g.beacons) if (b.owner === si) ownB[b.lane]++;
  for (const [k, l] of [['곡창', 2], ['무역항', 0], ['관청', 1]].sort((a, b) => (a[1] !== F) - (b[1] !== F))) {
    const c = BUILD[k], cost = buildCost(s, k), b = s.bld.find(b => b.kind === k);
    if ((c.req || []).some(t => !s.techs.includes(t)) || !ownB[l] || (b && (!b.done || (b.lv || 1) >= maxLv(s)))) continue;
    if ((cost.g + cost.f * ECON.foodGold) / ((l === 1 ? ECON.beaconMid : ECON.beaconBld) * ownB[l]) > (b ? 12 : 16) + (l === F ? 8 : 0)) continue; // 첫 채는 조금 느려도(곡창은 식량 거래를 엶)
    if (c.pop && popCap(s) - popUsed(g, s) < c.pop) continue;
    if (s.food < cost.f) { if (s.town.곡창 && s.gold >= ECON.trade.gold + cost.g && !trade(g, si, 'food')) return; continue; }
    if (s.gold < cost.g + 50) continue;
    if (b ? !levelUp(g, si, b.id) : typeof aiBuild(g, si, k) === 'number') return;
  }
  // 이자 건물: 없으면 금고, 있으면 다음 단계로
  const bank = s.bld.find(b => BUILD[b.kind].cap);
  if (!bank && s.techs.includes('화폐') && s.gold > BUILD.금고.g + 100) return aiBuild(g, si, '금고');
  if (bank && bank.done && BUILD[bank.kind].into && s.gold > BUILD[BUILD[bank.kind].into].g + 200 && !convertUp(g, si, bank.id)) return;
  // 군대가 시대에 뒤처지면 연구 · 시대보다 업그레이드 먼저(12-09 통계: 시대만 오르고 유닛은 옛것) — 물량 성향은 한 시대만 뒤져도, 나머지는 절반 넘게 뒤질 때
  const behind = prod.filter(b => U[b.type].era < s.era && upOpts(b).length).sort((a, b) => byFocus(a, b) || U[a.type].tier - U[b.type].tier);
  const lagging = behind.length > prod.length * (P.eraFirst ? 0.5 : 0.25);
  // 적 공중이 보이는데 때릴 생산 건물이 없으면 대공 수단부터(12-09 사용자: 대비가 없으면 공중을 못 잡음) — 대공 · 총탄 · 연사 · 미사일 유닛으로 올린다
  if (enemies.some(u => U[u.type].air) && !prod.some(b => b.on && canHitAir(U[b.type]))) {
    for (const b of prod) { const to = upOpts(b).find(n => canHitAir(U[n])); if (to && s.gold >= upCost(b, to, s) && !upgrade(g, si, b.id, to)) return; }
  }
  if (lagging && tryUp(behind[0], s.gold - keep * 0.5 - P.upMargin)) return;
  // 연구: 경제 건물을 여는 기술 → 내 생산 건물의 다음 유닛이 요구하는 기술 → 나머지. 지난 시대 연구 건물도 계속 돌린다
  if (libs === 1 && g.turn > 12 && spare > BUILD[lib].g + 400) return aiBuild(g, si, lib);
  const wantT = [...BUILD[FB].req, ...AI_ECON_TECH, ...prod.flatMap(b => (U[b.type].next || []).flatMap(n => U[n].req || [])), ...TECH_ORDER];
  if (!lagging || s.gold > 600) for (let e = s.era; e >= 0; e--) for (const h of holders(s, e)) if (!load(h) && s.gold > 300) for (const k of wantT) if (TECH[k] && !research(g, si, k, h.id)) return;
  // 시대 올리기: 테크 · 이자 성향은 생산을 늘리기 전에(군대가 너무 뒤처지지 않았을 때)
  if ((P.eraFirst || F === 1) && !lagging && !canEraUp(g, si)) return eraUp(g, si);
  if (behind.length && tryUp(behind[0], spare - P.upMargin)) return;
  if (g.turn > 8 && spare > 300 && s.bld.filter(b => b.cat === 'landmark').length < 1 + s.era && Math.random() < 0.5) { // 시대마다 하나쯤(값을 낼 수 있는 것만) // 랜드마크 경쟁: 아직 아무도 안 지은 것 하나(지금 시대까지)
    const free = LANDMARKS.filter(k => BUILD[k].era <= s.era && g.marks[k] == null && !s.bld.some(b => b.kind === k) && BUILD[k].g <= spare);
    const like = free.filter(k => LM_PREF[P.name].includes(k) || LM_FOCUS[F].includes(k)), pool = like.length && Math.random() < 0.75 ? like : free; // 성향 · 몰아주는 길에 맞는 것을 먼저(12-10)
    if (pool.length) { const k = pool[Math.floor(Math.random() * pool.length)]; if (typeof aiBuild(g, si, k, k === '해안요새' ? 0 : F || 1) === 'number') return; }
  }
  // 공중(12-10 사용자: 중후반부터): 산업 시대에 광학이 있으면 비행장 하나 — 몰아주는 땅 길로
  if (s.era >= 2 && s.bld.filter(b => b.kind === '열기구정찰대').length < s.era - 1 && spare >= BUILD.열기구정찰대.g && typeof aiBuild(g, si, '열기구정찰대', F || 1) === 'number') return;
  for (const l of [F, ...[1, 2, 0].filter(l => l !== F)]) { // 생산 늘리기(뒤처진 건물이 있으면 길마다 셋까지만) — 몰아주는 길은 더 많이, 나머지는 덜
    const n = prod.filter(b => b.lane === l).length, base = l === 0 ? Math.min(3, 1 + Math.floor(g.turn / 8)) : Math.min(P.prodMax, 2 + Math.floor(g.turn / 6));
    const want = l === F && F !== 1 ? base + 2 : base; // 다른 길을 줄이면 거기가 뚫림(12-09 예전 AI 와 60판: 줄이면 26승 · 안 줄이면 45승) · 중앙은 타워 4개라 물량 대신 테크(원작: 타워를 믿고 고급 유닛으로 기습)
    if (n < want && (n < 3 || !behind.length) && spare >= BUILD.전사.g) { // 공성(포병)도 길마다: 중세까지 1채, 산업부터 2채 — 타워를 밖에서 치는 수단(12-10)
      const sg = prod.filter(b => b.lane === l && U[b.type].line === 'siege').length;
      return aiBuild(g, si, l === 0 ? '갤리선' : n >= 2 && sg < (s.era >= 2 ? 2 : 1) ? '노포' : '전사', l);
    }
  }
  for (const b of [...prod].sort((a, b) => byFocus(a, b) || U[a.type].tier - U[b.type].tier)) if (tryUp(b, spare - P.upMargin)) return;
  if (!lagging && !canEraUp(g, si) && spare >= 0) return eraUp(g, si);
}
