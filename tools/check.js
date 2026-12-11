// 규칙 검사: node tools/check.js
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
for (const f of ['data.js', 'sim.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });

// 데이터: 갈래 · 상륙 대상이 모두 있는 유닛인지
for (const [k, d] of Object.entries(U)) {
  for (const n of d.next || []) { assert(U[n], `${k} → ${n} 없음`); assert(!(d.cheap && U[n].cheap), `${k} → ${n} 절약형끼리는 못 감`); assert(U[n].tier > d.tier, `${k} → ${n} 단계가 안 오름`); }
  if (d.line === 'shipAir') { assert((d.next || []).every(n => U[n].line === 'shipAir'), `${k}: 모함의 다음은 모함만`); assert(d.carrier && U[d.carrier].air && U[d.carrier].tier === d.tier, `${k}: 함재기는 같은 단계 공중 유닛`); assert(d.req.includes('비행') || d.req.some(t => TECH[t].req.includes('비행')), `${k}: 비행 기술이 있어야`); }
  else if (d.next && d.next.every(n => U[n].tier === 9)) assert(d.air && d.tier === 8, `${k}: 9단계(스트라이커)로는 8단계 비행기만`);
  else if (d.next) assert(d.next.length >= 2 && d.next.length <= (d.tier ? 3 : 5) && new Set(d.next.map(n => U[n].atk)).size >= 2, `${k} 다음 선택은 2~3개 · 공격 타입 2가지 이상`);
  if (d.land) assert(U[d.land] && !U[d.land].ship && U[d.land].era === d.era, `${k} 상륙 대상 ${d.land}`);
  for (const t of d.req || []) assert(TECH[t] && TECH[t].era <= d.era, `${k} 필요 기술 ${t}`);
  assert.equal(d.n, 1, `${k} 는 턴마다 1기`);
}
for (const [k, t] of Object.entries(TECH)) for (const r of t.req) assert(TECH[r] && TECH[r].era <= t.era, `${k} 앞 기술 ${r}`);
for (const k of LANDMARKS) { const f = BUILD[k].fx; if (f.spawn) assert(U[f.spawn.type]); if (f.perTurn) assert(U[f.perTurn]); if (f.tech) assert(TECH[f.tech]); }
assert.equal(LANDMARKS.length, 24, '랜드마크 5 · 5 · 7 · 7(12-10: 34 → 24)');
// 업그레이드 잠금: 시대 · 기술
{
  const g0 = newGame(), s0 = g0.sides[0];
  assert(/중세 시대/.test(unitLock(s0, '장검사')));
  s0.era = 1; assert(/축성/.test(unitLock(s0, '장검사')));
  s0.techs.push('축성'); assert.equal(unitLock(s0, '장검사'), null);
}
const run = (g, sec) => { for (let i = 0; i < sec * 10; i++) step(g, 0.1); };

// 배치: 내 기지 땅만, 겹치면 안 됨, 부두는 바닷가 줄만, 망루는 내 쪽 길 위만
let g = newGame();
assert(placeOk(g, 0, '전사', 2400, 3250));               // 길 한가운데
assert(placeOk(g, 0, '전사', 5600, 3250));               // 상대 기지
assert(placeOk(g, 0, '갤리선', 600, 1100));               // 바닷가 아님
assert.equal(placeOk(g, 0, '갤리선', 200, 600), null);       // 얕은 바다
assert(placeOk(g, 0, '갤리선', 3000, 400));                  // 깊은 바다
assert.equal(placeOk(g, 0, '농장', 400, 500), '바다에는 부두와 바다 랜드마크만'); // 바다엔 부두와 바다 랜드마크만(12-10)
{ const g5 = newGame(); g5.sides[0].era = 3; g5.sides[0].techs = Object.keys(TECH); assert.equal(placeOk(g5, 0, '거상', 400, 500), null); assert.equal(placeOk(g5, 0, '피라미드', 400, 500), '바다에는 부두와 바다 랜드마크만'); }
assert.equal(placeOk(g, 0, '망루', 1600, LY[1] - 40), null);
assert(placeOk(g, 0, '망루', 3400, LY[1] - 40));         // 상대 쪽 절반

// 일꾼이 걸어가서 짓는다. 일꾼이 없으면 안 지어짐. 둘이 지으면 더 빠르고, 돕는 동안 조금씩 돈이 나감
const [w1, w2] = g.workers.filter(w => w.side === 0);
const gold0 = g.sides[0].gold;
const bid = startBuild(g, 0, '전사', 40, 2650, w1.id);
assert.equal(typeof bid, 'number');
assert.equal(helpBuild(g, 0, w2.id, bid), null);
assert.equal(g.sides[0].gold, gold0 - BUILD.전사.g, '붙을 때는 돕는 값이 안 나감');
const b = g.sides[0].bld.find(b => b.id === bid);
run(g, 4); const p2 = b.prog;                            // 걸어가는 동안은 안 오름
assert(!b.done);
run(g, 11); assert(b.done, '걸어가서 둘이 짓고 끝나야 함');
const helpPaid = gold0 - BUILD.전사.g - g.sides[0].gold;
assert(helpPaid > 0 && helpPaid <= BUILD.전사.g * 0.12, '돕는 값 ' + helpPaid);
assert(p2 >= 0);

// 끄기 80% 환급 · 다시 켜면 그대로 냄
const g1 = g.sides[0].gold;
toggle(g, 0, bid); assert.equal(g.sides[0].gold, g1 + BUILD.전사.g * 0.8);
toggle(g, 0, bid); assert.equal(g.sides[0].gold, g1);

// 턴 끝에 유닛이 기지에서 나와 걸어가고, 업그레이드해도 이미 나간 유닛은 그대로(12-09 정정)
settleTurn(g);
const mine = () => g.units.filter(u => u.side === 0);
assert.equal(mine().length, 1); // 생산 건물 하나에 턴마다 1기
assert(mine().every(u => u.x < 0 && unitWorld(u).x < LX0), '기지 안에서 출발');
g.sides[0].gold = 3000;
assert.equal(upgrade(g, 0, bid, '야만전사'), null);
assert(mine().every(u => u.type === '전사'), '올리는 동안은 그대로');
assert.equal(upgrade(g, 0, bid, '검병'), '올리는 중');
for (let i = 0; i < UP_TIME[U.야만전사.tier] * 10 + 1; i++) step(g, .1);
assert(mine().every(u => u.type === '전사'), '이미 나간 유닛은 그대로');
assert.equal(b.type, '야만전사', '건물은 바뀜');
assert(!U['군단병'].cheap && upCost(b, '군단병') >= UP_COST[2] * 0.8 - 5); // 절약형에서 다음은 할인 없음
assert(upCost({ type: '전사' }, '야만전사') <= UP_COST[1] * 0.75 * 1.25); // 절약형으로 올리는 값이 25% 쌈(12-09 사용자)
assert.equal(upCost({ type: '복엽기' }, '폭격기'), U.폭격기.total - U.복엽기.total, '올리는 값 = 총비용의 차'); assert.equal(upCost({ type: '야만전사' }, U.야만전사.next[0]), U[U.야만전사.next[0]].cost, '절약형에서 다음 단계 값은 보통과 같음(12-11 사용자)'); assert(upCost({ type: '복엽기' }, '폭격기') > U.폭격기.cost + UP_COST[7] * 0.9, '6→8 은 건너뛴 7단계 값도 듦(12-10 사용자)');
for (const [k, u] of Object.entries(U)) for (const n of u.next || []) assert(!(u.rng > 110 && U[n].rng <= 60), `${k} → ${n}: 원거리에서 근접으로 급변하면 안 됨(12-11 사용자)`);
{ const gl = newGame(), sl = gl.sides[0]; sl.gold = 99999; sl.era = 3; sl.techs = Object.keys(TECH); const id = startBuild(gl, 0, '콜로세움', 80, 3250), b = sl.bld.find(b => b.id === id); b.prog = 1; finish(gl, sl, b);
  assert.equal(gl.units.length, 0, '다 지을 때 한꺼번에 내지 않음'); settleTurn(gl); settleTurn(gl); assert.equal(gl.units.filter(u => u.type === '검투사').length, 2, '콜로세움: 턴마다 검투사 1기(12-11 사용자)');
  assert.equal(BUILD.콜로세움.pop, 2); }
for (let e = 0; e < 4; e++) { const gs = LANDMARKS.filter(k => BUILD[k].era === e).map(k => BUILD[k].g); assert(Math.max(...gs) <= Math.min(...gs) * 2, `${ERAS[e]} 랜드마크끼리 값 차이가 2배를 넘음(12-11 사용자: 같은 시대 값 차이가 심하면 안 됨)`); }
assert.deepEqual([0, 1, 2, 3].map(e => LANDMARKS.filter(k => BUILD[k].era === e && BUILD[k].fx.perTurn).length), [1, 1, 1, 1], '유닛을 내는 랜드마크는 시대마다 하나(12-11 사용자)');
for (const k of LANDMARKS) if (BUILD[k].fx.perTurn) { assert.equal(U[BUILD[k].fx.perTurn].era, BUILD[k].era, k + ': 그 시대 유닛을 냄'); assert(BUILD[k].g > U[BUILD[k].fx.perTurn].total, k + ': 값이 유닛 총비용보다 비싸야(12-11 사용자)'); }
{ const g = newGame(); g.sides[0].gold = 9999; trainWorker(g, 0); trainWorker(g, 0, true); finishEra(g, g.sides[0]); const ws = g.workers.filter(w => piOf(w) === 0); // 12-11 사용자: 시대가 올라도 발명가는 그대로(옛 시대 랜드마크를 지어야), 일꾼만 오름
  assert(ws.filter(w => w.inv).every(w => w.era === 0), '발명가는 뽑은 시대 그대로'); assert(ws.filter(w => !w.inv).every(w => w.era === 1), '일꾼은 시대를 따라 오름'); }
// 12-11: 노포 · 포는 붙은 적이 있으면 못 쏨 · 8단계 보병은 장갑차가 먼저 맞음
{ const mk = (g, side, type, x) => { const u = { id: g.id++, side, pi: side, lane: 1, type, x, pre: 0, ox: 0, oy: 0, hp: U[type].hp, cd: 0, src: null, landed: false, off: 0 }; g.units.push(u); return u; };
  let g = newGame(); g.towers = []; mk(g, 0, '연발노포', 1000); const far = mk(g, 1, '장검사', 1150); far.hp = 1e6; for (let i = 0; i < 80; i++) { step(g, 0.1); far.x = 1150; } assert(far.hp < 1e6, '멀리 있는 적은 쏨');
  g = newGame(); g.towers = []; const np = mk(g, 0, '연발노포', 1000); np.hp = 1e6; const near = mk(g, 1, '장검사', 1020), far2 = mk(g, 1, '장검사', 1150); near.hp = far2.hp = 1e6; for (let i = 0; i < 80; i++) { step(g, 0.1); near.x = 1020; far2.x = 1150; } assert.equal(far2.hp, 1e6, '붙은 적이 있으면 못 쏨');
  const fake = newGame(), inf = mk(fake, 1, '강습보병', 1100), hp0 = inf.hp; applyHit(fake, 0, U.기관총사수, inf, 1, null); assert.equal(inf.hp, hp0, '장갑차가 먼저 맞음'); assert(inf.ride < U.강습보병.ride.hp); inf.ride = 0; applyHit(fake, 0, U.기관총사수, inf, 1, null); assert(inf.hp < hp0, '내린 뒤엔 제 체력'); }
for (const k of LANDMARKS) { const c = BUILD[k]; // 랜드마크 기술 조건(12-11 사용자): 연구 랜드마크는 조건 없음 · 조건 기술은 그 시대까지의 것 · 조건 있는 것이 시대마다 있음
  if (c.fx.research != null) assert(!c.req, k + ': 연구 랜드마크는 조건이 없어야');
  for (const t of c.req || []) assert(TECH[t] && TECH[t].era <= c.era, k + ': 조건 기술 ' + t + ' 은 그 시대까지의 기술이어야'); }
for (const e of [0, 1, 2, 3]) assert(LANDMARKS.some(k => BUILD[k].era === e && BUILD[k].req), e + '시대: 기술로 열리는 랜드마크가 있어야');
for (const [k, u] of Object.entries(U)) if (u.line === 'siege' && u.rng > 60) assert(u.aoe > 0, k + ': 노포 공방 갈래는 모두 범위(12-11 사용자)');
for (const [k, u] of Object.entries(U)) assert.equal(u.tgt === 'ground', !canHitAir(u), k + ': 공격 대상 분류가 canHitAir 와 같아야'); assert(TGT_MULT.air > TGT_MULT.ground && TGT_MULT.ground > TGT_MULT.both, '한쪽만 치는 유닛이 지대공보다 셈(12-11 사용자)');
// 총비용 = 스탯(12-11 사용자): 올릴 때마다 값이 들고, 같은 역할이면 총비용이 큰 유닛이 더 셈 · 절약형은 이전 유닛보다 세고 같은 단계 보통 유닛보다 약함
for (const [k, u] of Object.entries(U)) for (const n of u.next || []) assert(upCost({ type: k }, n) >= 10, `${k} → ${n} 값 ${upCost({ type: k }, n)}`);
{ const pw = k => U[k].hp * U[k].dmg / U[k].cd; for (const [a, c, b] of [['전사', '야만전사', '검병'], ['검병', '농민병', '군단병'], ['군단병', '용병', '장검사']]) assert(pw(a) < pw(c) && pw(c) < pw(b), `절약형 ${c}: ${a} < ${c} < ${b}`);
  assert.equal(BUILD.열기구정찰대.g, U.열기구정찰대.total, '비행장 값 = 열기구정찰대까지의 총비용'); }
for (const [k, d] of Object.entries(U)) if (d.air) assert((d.next || []).every(n => U[n].air), `${k}: 공중의 다음은 공중만(12-10 사용자)`);
assert.equal(placeOk(newGame(), 0, '열기구정찰대', 40, 1400), '산업 시대가 필요함', '비행장은 산업 시대부터');
for (const [k, d] of Object.entries(U)) if (d.air && d.tier === 8) assert.deepEqual(d.next, ['스트라이커'], `${k}: 8단계 비행기는 모두 스트라이커로(12-10 사용자)`);
for (let t = 1; t < 9; t++) { const cs = s => Object.values(U).filter(d => d.tier === s && !d.cheap).map(d => d.cost); assert(Math.min(...cs(t + 1)) >= Math.max(...cs(t)), `${t + 1}단계가 ${t}단계보다 싸면 안 됨(12-10 사용자)`); }
for (const [k, d] of Object.entries(U)) for (const t of new Set((d.next || []).map(n => U[n].tier))) { const cs = d.next.filter(n => !U[n].cheap && U[n].tier === t).map(n => U[n].cost); if (cs.length > 1) assert(Math.max(...cs) <= Math.min(...cs) * 1.15, `${k} 의 같은 단계 선택지끼리 값 차이가 큼`); }
for (const [k, d] of Object.entries(U)) assert(d.cost % 10 === 0 && (d.tier === 0 || d.cost > 0), `${k} 값은 10 단위(12-10 사용자)`);

// 상륙: 갤리선이 상대 얕은 바다에 닿으면 검병이 됨
g = newGame();
g.units.push({ id: 999, side: 0, lane: 0, type: '갤리선', x: LAND_AT[0] - 10, pre: 1, ox: 0, oy: 0, hp: 260, cd: 0, src: 0, landed: false });
g.towers = g.towers.filter(t => t.lane !== 0);
run(g, 2);
const s = g.units.find(u => u.id === 999);
assert(s && s.type === '검병' && s.lane === 0 && s.landed); // 상대 얕은 바다 위에서 지상 유닛으로

// 기술: 경제 건물은 기술을 익혀야 열림. 연구 건물마다 따로 진행 + 예약 줄, 앞 기술은 같은 줄 앞에 있으면 예약 가능
g = newGame();
g.sides[0].gold = 3000;
assert(/^기술 필요/.test(placeOk(g, 0, '금고', 120, 3050)));
assert.equal(research(g, 0, '문자'), '도서관이 필요함');
const lib = startBuild(g, 0, '도서관', 120, 3050);
run(g, 13); assert(g.sides[0].bld.find(b => b.id === lib).done);
assert(/^먼저 익힐 기술/.test(research(g, 0, '화폐')));
assert.equal(research(g, 0, '문자'), null);
assert.equal(research(g, 0, '화폐'), null);                 // 문자 뒤에 예약
assert.equal(research(g, 0, '문자'), '이미 연구 중이거나 예약됨');
run(g, 31); assert(g.sides[0].techs.includes('문자') && !g.sides[0].techs.includes('화폐'));
run(g, 61); assert(g.sides[0].techs.includes('화폐'), '예약한 화폐가 이어서 끝남');
assert.equal(placeOk(g, 0, '금고', 200, 3050), null);
assert(/^기술 필요/.test(placeOk(g, 0, '곡창', 200, 3050)));
// 도서관 2개면 2개가 동시에
const lib2 = startBuild(g, 0, '도서관', 200, 3150); run(g, 13);
assert.equal(research(g, 0, '석공', lib), null); assert.equal(research(g, 0, '목축', lib2), null);
run(g, 31); assert(g.sides[0].techs.includes('석공') && g.sides[0].techs.includes('목축'), '동시에 2개');
// 건물 업그레이드: 농장 한 단계 = 인구 +2, 값 · 인구 효과는 하나 더 지은 것과 같음
const farm = startBuild(g, 0, '농장', 280, 3150); run(g, 9);
const cap0 = popCap(g.sides[0]);
assert.equal(levelUp(g, 0, farm), null); assert.equal(popCap(g.sides[0]), cap0, '올리는 동안엔 그대로(12-10: 올리기에도 시간)');
assert.equal(levelUp(g, 0, farm), '올리는 중'); run(g, 16); assert.equal(popCap(g.sides[0]), cap0 + 2);
assert(/2단계까지/.test(levelUp(g, 0, farm)), '고대는 2단계까지');

// 수리: 일꾼이 걸어가서 금을 내며 고침. 금이 없으면 멈춤
g = newGame();
const tw = g.towers.find(t => t.side === 0 && t.lane === 1);
tw.hp = tw.max - 400;
const fixer = g.workers.find(w => w.side === 0);
assert.equal(repair(g, 0, fixer.id, { k: 'tower', id: tw.id }), null);
assert(repair(g, 0, fixer.id, { k: 'tower', id: g.towers.find(t => t.side === 1).id })); // 상대 타워는 안 됨
const goldR = g.sides[0].gold;
run(g, 20);
assert.equal(tw.hp, tw.max);
assert(Math.abs(goldR - g.sides[0].gold - 400 * REPAIR.gold) <= 1, `수리비 ${goldR - g.sides[0].gold}`);
assert(!fixer.fix, '다 고치면 손을 뗌');
{ // 맞는 중에는 수리가 안 됨(12-10 사용자): 맞은 뒤 REPAIR.lock 초 동안
  const gr = newGame(), t = gr.towers.find(t => t.side === 0 && t.lane === 1), w = gr.workers.find(w => w.side === 0); t.hp = t.max - 500; gr.sides[0].gold = 5000;
  repair(gr, 0, w.id, { k: 'tower', id: t.id }); const q = towerWorld(t); w.x = w.tx; w.y = w.ty; w.tx = null;
  for (let i = 0; i < 20; i++) { t.hitT = gr.clock; step(gr, 0.1); } assert.equal(t.hp, t.max - 500, '맞는 동안은 그대로'); assert(w.wait && w.fix, '기다림');
  for (let i = 0; i < 40; i++) step(gr, 0.1); assert(t.hp > t.max - 500, '3초 뒤부터 고침'); }

// 발명가 · 랜드마크 경쟁: 일꾼은 못 짓고, 먼저 완성한 쪽만 가지며 상대 것은 자원을 돌려받고 취소
g = newGame();
g.sides[0].gold = g.sides[1].gold = 5000;
const wk = g.workers.find(w => w.side === 0);
assert.equal(startBuild(g, 0, '공중정원', 120, 3050, wk.id), '랜드마크는 발명가만 지음');
assert.equal(trainWorker(g, 0, true), null);
const inv = g.workers.filter(w => w.side === 0 && w.inv).pop();
assert.equal(startBuild(g, 0, '농장', 120, 3050, inv.id), '발명가는 랜드마크만 지음');
const mine2 = startBuild(g, 0, '공중정원', 120, 3050, inv.id);
assert.equal(typeof mine2, 'number');
const theirs = startBuild(g, 1, '공중정원', 6100, 3050);           // 컴퓨터식(일꾼 없이 1배속)
assert.equal(typeof theirs, 'number');
g.sides[1].bld.find(b => b.id === theirs).prog = 0.999;         // 동쪽이 거의 다 지음
const [gB, fB] = [g.sides[0].gold, g.sides[0].food];
run(g, 0.5);                                                    // 정산 전에 동쪽이 먼저 완성
assert.equal(g.marks.공중정원, 1);
assert(!g.sides[0].bld.some(b => b.id === mine2), '내 공중정원은 취소');
assert.equal(g.sides[0].gold - gB, BUILD.공중정원.g, '금을 돌려받음');
assert.equal(g.sides[0].food - fB, BUILD.공중정원.f, '식량을 돌려받음');
assert.equal(placeOk(g, 0, '공중정원', 200, 3050), '이미 동쪽이 지음');

// 랜드마크는 4×4칸: 바로 옆 칸에는 다른 건물을 못 지음(12-10 사용자)
{ const g4 = newGame(); g4.sides[0].gold = 9999; trainWorker(g4, 0, true);
  const lm = startBuild(g4, 0, '콜로세움', 80, 3250); assert.equal(typeof lm, 'number');
  assert.equal(placeOk(g4, 0, '농장', 160, 3250), '다른 건물과 겹침'); assert.equal(placeOk(g4, 0, '농장', 80, 3130), '다른 건물과 겹침');
  assert.equal(placeOk(g4, 0, '농장', 200, 3250), null); assert.equal(placeOk(g4, 0, '공중정원', 0, 3650), '내 기지 땅이나 내 쪽 길에만'); }
// 시대 올리기: 기술 4개 이상, 끝나면 길 타워가 향상된 망루로, 도시 체력도 오르고 중세 일꾼을 뽑음
g = newGame();
g.sides[0].gold = 5000;
assert(/기술을 4개/.test(eraUp(g, 0)));
g.sides[0].techs = ['문자', '석공', '목축', '항해'];
assert.equal(eraUp(g, 0), null);
run(g, 61);
assert.equal(g.sides[0].era, 1);
assert.equal(g.sides[0].twLv, 1); assert(g.towers.filter(t => t.side === 0 && !t.built).every(t => t.max === Math.round(TOWER_LV[1].max * (t.isle ? ISLE_TW.hp : 1))), '타워는 시대가 아니라 연구로(석공 = 1단계, 섬 포탑은 1.6배) — 12-10 사용자');
assert.equal(TOWER_LV.length, TOWER_TECH.length + 1); for (const k of TOWER_TECH) assert(TECH[k], '타워 기술 ' + k);
assert.equal(g.sides[0].baseMax, BASE_MAX[1]);
trainWorker(g, 0);
assert.equal(g.workers.filter(w => w.side === 0).pop().era, 1);
assert.equal(trainWorker(g, 0, true, 0), null);                 // 중세에서도 고대의 발명가를 뽑음
assert.equal(g.workers.filter(w => w.side === 0).pop().era, 0);
assert.equal(trainWorker(g, 0, true, 2), '아직 그 시대가 아님');

// 이자 건물은 플레이어마다 하나: 금고를 지어 은행 → 증권거래소로 바꿔 올린다
{
  const g2 = newGame(), s2 = g2.sides[0]; s2.gold = 9999; s2.techs.push('화폐', '은행업'); s2.era = 1;
  const id = startBuild(g2, 0, '금고', 120, 3050); assert.equal(typeof id, 'number');
  assert.equal(placeOk(g2, 0, '금고', 300, 3150), '이자 건물은 하나만');
  assert(/금고에서 올려야/.test(placeOk(g2, 0, '은행', 300, 3150)));
  for (let i = 0; i < 120; i++) step(g2, 0.1);
  assert.equal(convertUp(g2, 0, id), null); assert.equal(s2.town.은행, 0, "바꿔 올리는 동안엔 금고 그대로(12-10)");
  for (let i = 0; i < BUILD.은행.time * 10 + 1; i++) step(g2, 0.1);
  assert.equal(s2.town.은행, 1); assert.equal(s2.town.금고, 0);
}
// 비콘 수입: 금 기본 300 · 해상 끝 비콘 +20 · 가운데 +40 / 식량 기본 1 · 하단 끝 비콘 +1 · 가운데 +2
{
  const g3 = newGame(), s3 = g3.sides[0];
  for (const b of g3.beacons) if (b.lane !== 1) b.owner = 0;   // 해상 · 하단 비콘 셋씩
  const [g0, f0] = [s3.gold, s3.food]; settleTurn(g3);
  assert.equal(s3.food - f0, 1 + 1 + 2 + 1, '식량 1 + 끝 1 · 가운데 2 · 끝 1');
  assert.equal(s3.gold - g0, 300 + 20 + 40 + 20 + Math.min(Math.floor(g0 * 0.05), 0), '금 300 + 20 · 40 · 20');
}
// ── 랜드마크 새 효과가 실제로 작동하는가(12-10) ──
{
  const withMark = (kind, wx = 80, wy = 3250) => { // 그 랜드마크를 다 지은 판
    const g = newGame(), s = g.sides[0]; s.era = 3; s.techs = Object.keys(TECH); s.gold = 99999; s.food = 9999; s.beaconCap = 99;
    const id = startBuild(g, 0, kind, wx, wy); assert.equal(typeof id, 'number', kind + ' 짓기: ' + id);
    const b = s.bld.find(b => b.id === id); b.prog = 1; finish(g, s, b); return g;
  };
  const put = (g, side, type, x, lane = 1) => { const u = { id: g.id++, side, lane, type, x, pre: 0, ox: 0, oy: 0, hp: U[type].hp, cd: 0, src: null, landed: false, off: 0, home: 0 }; g.units.push(u); return u; };
  const WALL = [LX0 + 400, LY[1] - BS / 2]; // 중앙 길 위(길단위 220 근처)
  let g, s;
  g = withMark('대도서관'); s = g.sides[0]; assert.equal(s.fx.rqAdd, 2); assert(techCost(s, '화약') < TECH.화약.g, '대도서관: 기술 값 할인');
  g = withMark('피라미드'); { const id = startBuild(g, 0, '농장', 200, 3250); assert.equal(typeof id, 'number', id); const b = g.sides[0].bld.find(b => b.id === id); step(g, 1); assert(Math.abs(b.prog - 2 / BUILD.농장.time) < 0.02, '피라미드: 짓는 속도 +100% → ' + b.prog); }
  g = withMark('만국박람회장'); s = g.sides[0]; assert.equal(upCost({ type: '전사' }, '검병', s), upCost({ type: '전사' }, '검병'), '만국박람회장: 값 할인은 없음(12-10)');
  for (const k of LANDMARKS) assert(!BUILD[k].fx.discount && !BUILD[k].fx.upDiscount, k + ': 퍼센트 할인 금지(12-10 사용자)');
  { const fs2 = { fx: { atk: [{ f: 'all', m: 1.1 }, { f: 'ground', m: 1.07 }], aura: [] } }; assert(Math.abs(atkMult(fs2, U.검병, { x: 0, y: 0 }) - 1.17) < 1e-9, '공격 보너스는 더하기'); }
  g = withMark('연구단지'); assert(g.sides[0].fx.resTime < 1, '연구단지: 연구 시간');
  g = withMark('상인길드은행'); assert.equal(g.sides[0].fx.gold, 140, '상인길드은행: 턴마다 금');
  for (const k of LANDMARKS) assert(!BUILD[k].fx.goldMult && !BUILD[k].fx.beaconBldMult, k + ': 금 곱연산 금지(12-10 사용자)');
  g = withMark('기사단본부'); g.units = []; { const k = put(g, 0, '기사', 500), e = put(g, 1, '군단병', 510); step(g, 0.05); assert(k.charged, '기사단본부: 첫 공격 돌격'); }
  g = withMark('기사단본부'); { const p = { x: 2000, y: LY[1] }; assert(atkMult(g.sides[0], U.검병, p) > 1 && atkMult(g.sides[0], U.자주포, p) > 1 && atkMult(g.sides[0], U.전함, p) === 1 && atkMult(g.sides[0], U.전투기, p) === 1, '기사단 본부: 지상 유닛만 공격 버프'); }
  g = withMark('야전병원'); g.towers = []; { const u = put(g, 0, '검병', 400), a = put(g, 0, '전투기', 400); u.hp = a.hp = 10; for (let k = 0; k < 20; k++) step(g, 0.1); assert(u.hp > 10 && a.hp > 10, '야전병원: 모든 유닛 회복(전체 힐)'); }
  g = withMark('사관학교'); { const p = { x: 2000, y: LY[1] }; assert(atkMult(g.sides[0], U.검병, p) > 1 && atkMult(g.sides[0], U.전함, p) > 1 && atkMult(g.sides[0], U.전투기, p) > 1, '사관학교: 모든 유닛 공격(전체 버프)'); }
  g = withMark('해군본부'); { const u = put(g, 0, '전함', 500, 0); u.hp = 100; for (let i = 0; i < 20; i++) step(g, 0.1); assert(u.hp > 100, '해군본부: 배 회복'); }
  g = withMark('장성', ...WALL); g.towers = g.towers.filter(t => t.side === 0 && t.wall); { const a = put(g, 1, '전사', 400), x0 = a.x; g.towers = []; step(g, 1); const slow = x0 - a.x; const g2 = newGame(); g2.towers = []; const b = put(g2, 1, '전사', 400); step(g2, 1); assert(slow < (400 - b.x) * 0.8, '장성: 둘레 적 느려짐'); }
  g = withMark('성채', ...WALL); { const u = put(g, 0, '궁수', 225); assert(rngOf(g, u, U.궁수) > U.궁수.rng, '성채: 둘레 원거리 사거리'); const far = put(g, 0, '궁수', 900); assert.equal(rngOf(g, far, U.궁수), U.궁수.rng, '멀면 그대로'); }
  g = withMark('방공망', ...WALL); g.towers = []; { const air = put(g, 1, '전투기', 230), gnd = put(g, 1, '강습보병', 230); step(g, 0.5); assert(air.hp < U.전투기.hp && gnd.hp === U.강습보병.hp, '방공망: 둘레 공중 적만 피해'); }
  g = withMark('만국박람회장'); assert(g.sides[0].fx.upTime < 1, '만국박람회장: 업그레이드 시간도');
  g = withMark('철도망'); assert(g.sides[0].fx.extra.length === 0 && g.sides[0].fx.speed > 1, '철도망: 이동만(생산 1기 더는 12-10 사용자가 뺌)');
  g = withMark('대성당'); { const u = put(g, 0, '전함', 500, 0), w = put(g, 0, '궁수', 900); assert.equal(avOf(g, u), U.전함.av + g.sides[0].fx.avAll); assert(avOf(g, w) > U.궁수.av && !g.sides[0].fx.aura.length, '대성당: 모든 유닛 방어(전체) · 둘레 효과 없음'); }
  assert.equal(LANDMARKS.length, 24); assert.deepEqual([0, 1, 2, 3].map(e => LANDMARKS.filter(k => BUILD[k].era === e).length), [5, 5, 7, 7], '랜드마크 고대 · 중세 5 · 산업 · 현대 7');
  g = withMark('특수전사령부'); assert(g.sides[0].fx.stealth); g = withMark('우주센터'); assert(g.sides[0].fx.satellite); g = withMark('동인도무역센터'); assert(g.sides[0].fx.beaconGold > 0, '되살린 랜드마크');
}
// 랜드마크: 식량 0, 유닛을 내지 않으면 인구도 0
for (const k of LANDMARKS) { const c = BUILD[k]; assert.equal(c.f, 0, k); if (!c.fx.spawn && !c.fx.perTurn) assert.equal(c.pop, 0, k); }

// 건물 체력: 기지 입구를 넘은 적이 건물을 부수며 도시로 간다 · 배는 배마다 다른 기술
{
  const g4 = newGame(); g4.towers = g4.towers.filter(t => t.side === 1); const s4 = g4.sides[0]; s4.gold = 5000;
  const id = startBuild(g4, 0, '전사', 760, 2560); for (let i = 0; i < 130; i++) step(g4, 0.1);
  const b4 = s4.bld.find(x => x.id === id); assert(b4.done && b4.hp === b4.max, '다 지으면 체력 가득');
  for (let k = 0; k < 6; k++) g4.units.push({ id: g4.id++, side: 1, lane: 1, type: '군단병', x: -5, pre: 1, ox: 0, oy: 0, hp: U.군단병.hp, cd: 0, src: -1, landed: false });
  for (let i = 0; i < 600; i++) step(g4, 0.1);
  assert(!s4.bld.some(x => x.id === id), '건물이 부서져 사라짐'); assert(s4.baseHp < s4.baseMax, '도시도 맞음');
  const shipReq = Object.keys(U).filter(k => U[k].ship && U[k].req).map(k => U[k].req.join('+'));
  assert.equal(new Set(shipReq).size, shipReq.length, '배마다 다른 기술');
}

// ── 3:3(12-10 사용자): 도시 여섯 · 금 지원 · 도시가 무너져도 건물은 생산 · 편의 도시가 다 무너져야 짐 · 도시 미사일 ──
{
  const g = newGame('3v3');
  assert.equal(g.sides.length, 6); assert.deepEqual(g.sides.map(s => s.team), [0, 1, 0, 1, 0, 1]); assert.deepEqual(g.sides.map(s => s.seat), [1, 1, 0, 0, 2, 2]);
  assert.equal(new Set(g.sides.map(s => JSON.stringify(cityPos(s)))).size, 6, '도시 자리 여섯');
  assert.equal(g.workers.length, 18); assert(g.workers.every(w => w.side === g.sides[w.pi].team));
  assert(g.towers.filter(t => t.lane === 0).every(t => g.sides[t.pi].seat === 0), '해상 입구 타워는 위 도시 것');
  assert.equal(giveGold(g, 0, 2, 300), null); assert.equal(g.sides[0].gold, ECON.startGold - 300); assert.equal(g.sides[2].gold, ECON.startGold + 300);
  assert.equal(giveGold(g, 0, 1, 100), '같은 편에게만'); assert.equal(giveGold(g, 0, 2, 99999), '금 부족');
  const s2 = g.sides[2]; s2.gold = 5000; const id = startBuild(g, 2, '전사', 850, 1100); assert.equal(typeof id, 'number', '위 도시 둘레에 짓기: ' + id);
  const b = s2.bld.find(b => b.id === id); b.prog = 1; finish(g, s2, b);
  assert.equal(startBuild(g, 0, '농장', 500 - BS / 2, SEAT_Y[0] - BS / 2), '본진과 겹침', '같은 편 도시 자리엔 못 지음');
  s2.baseHp = 0; step(g, 0.05); assert(s2.out && !g.over, '도시 하나가 무너져도 판은 계속');
  const n0 = g.units.length; settleTurn(g); assert(g.units.some(u => u.pi === 2), '무너진 도시의 건물도 유닛을 냄');
  for (const s of teamPl(g, 0)) s.baseHp = 0; step(g, 0.05); assert.equal(g.over && g.over.winner, 1, '서쪽 도시가 다 무너지면 동쪽 승');
  // 도시 미사일: 도시 둘레의 적을 시대가 높을수록 세게
  const hit = era => { const g2 = newGame(); g2.towers = []; g2.sides[0].era = era; const u = { id: g2.id++, side: 1, lane: 1, type: '전사', x: -40, pre: 0, ox: 0, oy: 0, hp: 1e6, cd: 0, src: null, landed: false, off: 0, home: 0 }; g2.units.push(u); u.free = true; u.wx = BASE_POS[0].x + 200; u.wy = BASE_POS[0].y; u.spd = 0; for (let k = 0; k < 40; k++) { step(g2, 0.05); u.wx = BASE_POS[0].x + 200; u.wy = BASE_POS[0].y; } return 1e6 - u.hp; };
  const h0 = hit(0), h3 = hit(3); assert(h0 > 0 && h3 > h0 * 2, `도시 미사일 고대 ${Math.round(h0)} < 현대 ${Math.round(h3)}`);
}

// 길에도 짓기(12-10 사용자): 내 쪽 절반의 땅 길 폭 안만 — 거기서 나온 유닛은 그 자리에서 바로 출발
{ const g6 = newGame(), s6 = g6.sides[0]; s6.gold = 9999;
  assert.equal(placeOk(g6, 0, '전사', 1800, LY[1] - 40), null); assert(placeOk(g6, 0, '전사', 4000, LY[1] - 40), '상대 쪽 길은 안 됨'); assert(placeOk(g6, 0, '전사', 1800, LY[1] - 500), '길 밖 바위는 안 됨');
  const id = startBuild(g6, 0, '전사', 1800, LY[1] + 60), b = s6.bld.find(b => b.id === id); b.prog = 1; finish(g6, s6, b); settleTurn(g6);
  const u = g6.units.find(u => u.src === id); assert(u.x > 300 && Math.abs(unitWorld(u).x - 1840) < 5, '길 위 건물 앞에서 바로 출발'); }

// 취소(12-10 사용자): 연구 줄(뒤의 예약 · 지금 것) · 올리는 중인 건물 — 값을 그대로 돌려받음
{ const g7 = newGame(), s7 = g7.sides[0]; s7.gold = 5000;
  const lib = startBuild(g7, 0, '도서관', 120, 3050), lb = s7.bld.find(b => b.id === lib); lb.prog = 1; finish(g7, s7, lb);
  const g0 = s7.gold; research(g7, 0, '문자', lib); research(g7, 0, '화폐', lib); research(g7, 0, '목축', lib); step(g7, 0.1);
  assert.equal(lb.cur.key, '문자'); assert.deepEqual(lb.rq, ['화폐', '목축']);
  assert.equal(cancelResearch(g7, 0, lib, '목축'), null); assert.deepEqual(lb.rq, ['화폐']); assert.equal(s7.gold, g0 - techCost(s7, '문자') - techCost(s7, '화폐'), '예약 취소는 값을 돌려받음');
  assert.equal(cancelResearch(g7, 0, lib, '문자'), null); assert(!lb.cur && !lb.rq.length, '앞 기술을 취소하면 그걸 요구하는 뒤 예약도'); assert.equal(s7.gold, g0);
  assert.equal(cancelResearch(g7, 0, lib, '문자'), '연구 줄에 없음');
  const id = startBuild(g7, 0, '전사', 120, 3250), b = s7.bld.find(b => b.id === id); b.prog = 1; finish(g7, s7, b);
  const g1 = s7.gold, inv = b.inv; assert.equal(upgrade(g7, 0, id, '야만전사'), null); assert(s7.gold < g1);
  assert.equal(cancelUp(g7, 0, id), null); assert.equal(s7.gold, g1); assert.equal(b.inv, inv); assert(!b.up && b.type === '전사'); assert.equal(cancelUp(g7, 0, id), '올리는 중이 아님');
  const fm = startBuild(g7, 0, '농장', 280, 3250), fb = s7.bld.find(b => b.id === fm); fb.prog = 1; finish(g7, s7, fb);
  const g2 = s7.gold; assert.equal(levelUp(g7, 0, fm), null); assert.equal(cancelUp(g7, 0, fm), null); assert.equal(s7.gold, g2); assert.equal(fb.lv || 1, 1); }

// 요격기는 공중만 · 스트라이커는 땅 · 공중 모두 범위(12-10 사용자)
{ const mk = (g, side, type, x) => { const u = { id: g.id++, side, pi: side, lane: 1, type, x, pre: 0, ox: 0, oy: 0, hp: U[type].hp, cd: 0, src: null, landed: false, off: 0 }; g.units.push(u); return u; };
  let g9 = newGame(); g9.towers = []; const i9 = mk(g9, 0, '요격기', 1000), gr = mk(g9, 1, '강습보병', 1060); updateVision(g9);
  assert.equal(findTarget(g9, i9, U.요격기), null, '요격기는 땅을 안 노림'); const fl = mk(g9, 1, '전투기', 1080); updateVision(g9); assert.equal(findTarget(g9, i9, U.요격기), fl, '공중은 노림');
  g9 = newGame(); g9.towers = []; const st = mk(g9, 0, '스트라이커', 1000), a = mk(g9, 1, '전투기', 1100), b = mk(g9, 1, '기관총사수', 1105), c = mk(g9, 1, '폭격기', 1110); for (const u of [a, b, c]) u.hp = 1e5;
  for (let i = 0; i < 60; i++) { step(g9, 0.1); for (const u of [a, b, c]) u.x = u === a ? 1100 : u === b ? 1105 : 1110; st.x = 1000; }
  assert(a.hp < 1e5 && b.hp < 1e5 && c.hp < 1e5, '스트라이커 범위는 땅 · 공중 모두'); }

// 모함 · 비행장(12-10 사용자): 비행을 익히기 전엔 못 만들고, 모함은 턴마다 배 + 함재기
{ const g8 = newGame(), s8 = g8.sides[0]; s8.gold = 9999; s8.era = 2;
  assert.equal(placeOk(g8, 0, '열기구정찰대', 40, 2650), '기술 필요: 비행'); assert(/비행/.test(unitLock(s8, '기구모함')));
  s8.techs.push('비행'); assert.equal(placeOk(g8, 0, '열기구정찰대', 40, 2650), null); assert.equal(unitLock(s8, '기구모함'), null);
  const id = startBuild(g8, 0, '갤리선', 200, 800), b = s8.bld.find(b => b.id === id); b.prog = 1; finish(g8, s8, b); b.type = '기구모함'; settleTurn(g8);
  assert.deepEqual(g8.units.filter(u => u.src === id).map(u => u.type).sort(), ['기구모함', '열기구정찰대'].sort(), '모함은 배 + 함재기'); }

// 컴퓨터끼리 한 판(12-11 사용자: 10판은 너무 오래 걸림): 오류 · NaN 없이 도는지만 — 여러 판 · 승패는 node tools/games.js
const wins = [0, 0];
for (let r = 0; r < 1; r++) {
  g = newGame();
  for (let i = 0; i < 120 * 30 * 10 && !g.over; i++) {
    step(g, 0.1);
    if (i % 20 === 0) { const a = Math.random() < 0.5 ? 0 : 1; aiThink(g, a); aiThink(g, 1 - a); } // 먼저 생각하는 쪽이 유리하지 않게 섞음
    if (i % 300 === 0) for (const x of g.sides) assert(Number.isFinite(x.gold) && Number.isFinite(x.baseHp), 'NaN');
  }
  if (g.over) wins[g.over.winner]++;
  console.log(`판 ${r + 1}: ${g.turn}턴, ${g.over ? SIDE_NAME[g.over.winner] + ' 승' : '안 끝남'}, 기지 ${g.sides.map(x => Math.round(x.baseHp))}, 건물 ${g.sides.map(x => x.bld.length)}, 유닛 ${g.units.length}`);
}
console.log(`서쪽 ${wins[0]}승 · 동쪽 ${wins[1]}승`);
console.log('검사 통과');
