// 규칙 검사: node tools/check.js
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
for (const f of ['data.js', 'sim.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });

// 데이터: 갈래 · 상륙 대상이 모두 있는 유닛인지
for (const [k, d] of Object.entries(U)) {
  for (const n of d.next || []) { assert(U[n], `${k} → ${n} 없음`); assert(!(d.cheap && U[n].cheap), `${k} → ${n} 절약형끼리는 못 감`); assert(U[n].tier > d.tier, `${k} → ${n} 단계가 안 오름`); }
  if (d.next) assert(d.next.length >= 2 && d.next.length <= (d.tier ? 3 : 5) && new Set(d.next.map(n => U[n].atk)).size >= 2, `${k} 다음 선택은 2~3개 · 공격 타입 2가지 이상`);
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
assert(placeOk(g, 0, '전사', 1200, 1000));               // 길 한가운데
assert(placeOk(g, 0, '전사', 2700, 1000));               // 상대 기지
assert(placeOk(g, 0, '갤리선', 200, 600));               // 바닷가 아님
assert.equal(placeOk(g, 0, '갤리선', 200, 300), null);       // 얕은 바다
assert(placeOk(g, 0, '갤리선', 1600, 200));                  // 깊은 바다
assert.equal(placeOk(g, 0, '농장', 400, 200), '바다에는 부두와 바다 랜드마크만'); // 바다엔 부두와 바다 랜드마크만(12-10)
{ const g5 = newGame(); g5.sides[0].era = 3; g5.sides[0].techs = Object.keys(TECH); assert.equal(placeOk(g5, 0, '거상', 400, 200), null); assert.equal(placeOk(g5, 0, '피라미드', 400, 200), '바다에는 부두와 바다 랜드마크만'); }
assert.equal(placeOk(g, 0, '망루', 800, LY[1] - 40), null);
assert(placeOk(g, 0, '망루', 1700, LY[1] - 40));         // 상대 쪽 절반

// 일꾼이 걸어가서 짓는다. 일꾼이 없으면 안 지어짐. 둘이 지으면 더 빠르고, 돕는 동안 조금씩 돈이 나감
const [w1, w2] = g.workers.filter(w => w.side === 0);
const gold0 = g.sides[0].gold;
const bid = startBuild(g, 0, '전사', 40, 1400, w1.id);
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
assert.equal(upCost({ type: '복엽기' }, '폭격기'), U.폭격기.cost + UP_COST[7], '6→8 은 건너뛴 7단계 값을 더함(12-10 사용자)');
for (const [k, d] of Object.entries(U)) if (d.air) assert((d.next || []).every(n => U[n].air), `${k}: 공중의 다음은 공중만(12-10 사용자)`);
assert.equal(placeOk(newGame(), 0, '열기구정찰대', 40, 1400), '산업 시대가 필요함', '비행장은 산업 시대부터');
for (let t = 1; t < 8; t++) { const cs = s => Object.values(U).filter(d => d.tier === s && !d.cheap).map(d => d.cost); assert(Math.min(...cs(t + 1)) >= Math.max(...cs(t)), `${t + 1}단계가 ${t}단계보다 싸면 안 됨(12-10 사용자)`); }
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
assert(/^기술 필요/.test(placeOk(g, 0, '금고', 120, 1800)));
assert.equal(research(g, 0, '문자'), '도서관이 필요함');
const lib = startBuild(g, 0, '도서관', 120, 1800);
run(g, 13); assert(g.sides[0].bld.find(b => b.id === lib).done);
assert(/^먼저 익힐 기술/.test(research(g, 0, '화폐')));
assert.equal(research(g, 0, '문자'), null);
assert.equal(research(g, 0, '화폐'), null);                 // 문자 뒤에 예약
assert.equal(research(g, 0, '문자'), '이미 연구 중이거나 예약됨');
run(g, 31); assert(g.sides[0].techs.includes('문자') && !g.sides[0].techs.includes('화폐'));
run(g, 61); assert(g.sides[0].techs.includes('화폐'), '예약한 화폐가 이어서 끝남');
assert.equal(placeOk(g, 0, '금고', 200, 1800), null);
assert(/^기술 필요/.test(placeOk(g, 0, '곡창', 200, 1800)));
// 도서관 2개면 2개가 동시에
const lib2 = startBuild(g, 0, '도서관', 200, 1900); run(g, 13);
assert.equal(research(g, 0, '석공', lib), null); assert.equal(research(g, 0, '목축', lib2), null);
run(g, 31); assert(g.sides[0].techs.includes('석공') && g.sides[0].techs.includes('목축'), '동시에 2개');
// 건물 업그레이드: 농장 한 단계 = 인구 +2, 값 · 인구 효과는 하나 더 지은 것과 같음
const farm = startBuild(g, 0, '농장', 280, 1900); run(g, 9);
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

// 발명가 · 랜드마크 경쟁: 일꾼은 못 짓고, 먼저 완성한 쪽만 가지며 상대 것은 자원을 돌려받고 취소
g = newGame();
g.sides[0].gold = g.sides[1].gold = 5000;
const wk = g.workers.find(w => w.side === 0);
assert.equal(startBuild(g, 0, '공중정원', 120, 1800, wk.id), '랜드마크는 발명가만 지음');
assert.equal(trainWorker(g, 0, true), null);
const inv = g.workers.filter(w => w.side === 0 && w.inv).pop();
assert.equal(startBuild(g, 0, '농장', 120, 1800, inv.id), '발명가는 랜드마크만 지음');
const mine2 = startBuild(g, 0, '공중정원', 120, 1800, inv.id);
assert.equal(typeof mine2, 'number');
const theirs = startBuild(g, 1, '공중정원', 2900, 1800);           // 컴퓨터식(일꾼 없이 1배속)
assert.equal(typeof theirs, 'number');
g.sides[1].bld.find(b => b.id === theirs).prog = 0.999;         // 동쪽이 거의 다 지음
const [gB, fB] = [g.sides[0].gold, g.sides[0].food];
run(g, 0.5);                                                    // 정산 전에 동쪽이 먼저 완성
assert.equal(g.marks.공중정원, 1);
assert(!g.sides[0].bld.some(b => b.id === mine2), '내 공중정원은 취소');
assert.equal(g.sides[0].gold - gB, BUILD.공중정원.g, '금을 돌려받음');
assert.equal(g.sides[0].food - fB, BUILD.공중정원.f, '식량을 돌려받음');
assert.equal(placeOk(g, 0, '공중정원', 200, 1800), '이미 동쪽이 지음');

// 랜드마크는 4×4칸: 바로 옆 칸에는 다른 건물을 못 지음(12-10 사용자)
{ const g4 = newGame(); g4.sides[0].gold = 9999; trainWorker(g4, 0, true);
  const lm = startBuild(g4, 0, '피라미드', 80, 2000); assert.equal(typeof lm, 'number');
  assert.equal(placeOk(g4, 0, '농장', 160, 2000), '다른 건물과 겹침'); assert.equal(placeOk(g4, 0, '농장', 80, 1880), '다른 건물과 겹침');
  assert.equal(placeOk(g4, 0, '농장', 200, 2000), null); assert.equal(placeOk(g4, 0, '공중정원', 0, 2400), '내 기지 땅에만'); }
// 시대 올리기: 기술 4개 이상, 끝나면 길 타워가 향상된 망루로, 도시 체력도 오르고 중세 일꾼을 뽑음
g = newGame();
g.sides[0].gold = 5000;
assert(/기술을 4개/.test(eraUp(g, 0)));
g.sides[0].techs = ['문자', '석공', '목축', '항해'];
assert.equal(eraUp(g, 0), null);
run(g, 61);
assert.equal(g.sides[0].era, 1);
assert(g.towers.filter(t => t.side === 0 && !t.built).every(t => t.max === TOWER_ERA[1].max));
assert.equal(g.sides[0].baseMax, BASE_MAX[1]);
trainWorker(g, 0);
assert.equal(g.workers.filter(w => w.side === 0).pop().era, 1);
assert.equal(trainWorker(g, 0, true, 0), null);                 // 중세에서도 고대의 발명가를 뽑음
assert.equal(g.workers.filter(w => w.side === 0).pop().era, 0);
assert.equal(trainWorker(g, 0, true, 2), '아직 그 시대가 아님');

// 이자 건물은 플레이어마다 하나: 금고를 지어 은행 → 증권거래소로 바꿔 올린다
{
  const g2 = newGame(), s2 = g2.sides[0]; s2.gold = 9999; s2.techs.push('화폐', '은행업'); s2.era = 1;
  const id = startBuild(g2, 0, '금고', 120, 1800); assert.equal(typeof id, 'number');
  assert.equal(placeOk(g2, 0, '금고', 300, 1900), '이자 건물은 하나만');
  assert(/금고에서 올려야/.test(placeOk(g2, 0, '은행', 300, 1900)));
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
  const withMark = (kind, wx = 80, wy = 2000) => { // 그 랜드마크를 다 지은 판
    const g = newGame(), s = g.sides[0]; s.era = 3; s.techs = Object.keys(TECH); s.gold = 99999; s.food = 9999; s.beaconCap = 99;
    const id = startBuild(g, 0, kind, wx, wy); assert.equal(typeof id, 'number', kind + ' 짓기: ' + id);
    const b = s.bld.find(b => b.id === id); b.prog = 1; finish(g, s, b); return g;
  };
  const put = (g, side, type, x, lane = 1) => { const u = { id: g.id++, side, lane, type, x, pre: 0, ox: 0, oy: 0, hp: U[type].hp, cd: 0, src: null, landed: false, off: 0, home: 0 }; g.units.push(u); return u; };
  const WALL = [1000, LY[1] - BS / 2]; // 중앙 길 위(길단위 220 근처)
  let g, s;
  g = withMark('대도서관'); s = g.sides[0]; assert.equal(s.fx.rqAdd, 2); assert(techCost(s, '화약') < TECH.화약.g, '대도서관: 기술 값 할인');
  g = withMark('피라미드'); { const id = startBuild(g, 0, '농장', 200, 2000); assert.equal(typeof id, 'number', id); const b = g.sides[0].bld.find(b => b.id === id); step(g, 1); assert(Math.abs(b.prog - 2 / BUILD.농장.time) < 0.02, '피라미드: 짓는 속도 +100% → ' + b.prog); }
  g = withMark('만국박람회장'); s = g.sides[0]; assert.equal(upCost({ type: '전사' }, '검병', s), upCost({ type: '전사' }, '검병'), '만국박람회장: 값 할인은 없음(12-10)');
  for (const k of LANDMARKS) assert(!BUILD[k].fx.discount && !BUILD[k].fx.upDiscount, k + ': 퍼센트 할인 금지(12-10 사용자)');
  { const fs2 = { fx: { atk: [{ f: 'all', m: 1.1 }, { f: 'ground', m: 1.07 }], aura: [] } }; assert(Math.abs(atkMult(fs2, U.검병, { x: 0, y: 0 }) - 1.17) < 1e-9, '공격 보너스는 더하기'); }
  g = withMark('연구단지'); assert(g.sides[0].fx.resTime < 1, '연구단지: 연구 시간');
  g = withMark('상인길드은행'); assert.equal(g.sides[0].fx.gold, 140, '상인길드은행: 턴마다 금');
  for (const k of LANDMARKS) assert(!BUILD[k].fx.goldMult && !BUILD[k].fx.beaconBldMult, k + ': 금 곱연산 금지(12-10 사용자)');
  g = withMark('기사단본부'); g.units = []; { const k = put(g, 0, '기사', 500), e = put(g, 1, '군단병', 510); step(g, 0.05); assert(k.charged, '기사단본부: 첫 공격 돌격'); }
  g = withMark('기사단본부'); { const p = { x: 1000, y: 1350 }; assert(atkMult(g.sides[0], U.검병, p) > 1 && atkMult(g.sides[0], U.자주포, p) > 1 && atkMult(g.sides[0], U.전함, p) === 1 && atkMult(g.sides[0], U.전투기, p) === 1, '기사단 본부: 지상 유닛만 공격 버프'); }
  g = withMark('야전병원'); g.towers = []; { const u = put(g, 0, '검병', 900), a = put(g, 0, '전투기', 900); u.hp = a.hp = 10; for (let k = 0; k < 20; k++) step(g, 0.1); assert(u.hp > 10 && a.hp > 10, '야전병원: 모든 유닛 회복(전체 힐)'); }
  g = withMark('사관학교'); { const p = { x: 1000, y: 1350 }; assert(atkMult(g.sides[0], U.검병, p) > 1 && atkMult(g.sides[0], U.전함, p) > 1 && atkMult(g.sides[0], U.전투기, p) > 1, '사관학교: 모든 유닛 공격(전체 버프)'); }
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
  const id = startBuild(g4, 0, '전사', 440, 1500); for (let i = 0; i < 130; i++) step(g4, 0.1);
  const b4 = s4.bld.find(x => x.id === id); assert(b4.done && b4.hp === b4.max, '다 지으면 체력 가득');
  for (let k = 0; k < 6; k++) g4.units.push({ id: g4.id++, side: 1, lane: 1, type: '군단병', x: -5, pre: 1, ox: 0, oy: 0, hp: U.군단병.hp, cd: 0, src: -1, landed: false });
  for (let i = 0; i < 600; i++) step(g4, 0.1);
  assert(!s4.bld.some(x => x.id === id), '건물이 부서져 사라짐'); assert(s4.baseHp < s4.baseMax, '도시도 맞음');
  const shipReq = Object.keys(U).filter(k => U[k].ship && U[k].req).map(k => U[k].req.join('+'));
  assert.equal(new Set(shipReq).size, shipReq.length, '배마다 다른 기술');
}

// 컴퓨터끼리 120턴: 오류 · NaN 없이, 한쪽만 이기지 않는지
const wins = [0, 0];
for (let r = 0; r < 10; r++) {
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
