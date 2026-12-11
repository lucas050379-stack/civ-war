// 컴퓨터끼리 여러 판을 프로세스 여럿으로 나눠 돌린다(12-11 사용자: 테스트가 오래 걸림) — 개발 때만
//   node tools/games.js [판 수=12] [1v1|3v3=3v3] [프로세스 수=코어 수 - 1]
// 결과: 판마다 한 줄 + 승패 · 판 길이 가운데값. 환경 변수 BONUS=1.3 이면 동쪽 컴퓨터 수입 배율(난이도)
const { fork } = require('child_process'), os = require('os'), path = require('path');
if (process.send) { // 자식: 받은 판 수만큼 돌리고 한 판씩 보냄
  const vm = require('vm'), fs = require('fs');
  const sub = (process.env.SUB || '').split('=>'); // 원인 찾기용: sim.js 글 한 곳을 바꿔서 돌림(SUB='옛 글=>새 글')
  for (const f of ['data.js', 'sim.js']) { let src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); if (sub.length === 2 && f === 'sim.js') { if (!src.includes(sub[0])) throw new Error('SUB 못 찾음'); src = src.replace(sub[0], () => sub[1]); } vm.runInThisContext(src, { filename: f }); }
  if (process.env.PATCH) vm.runInThisContext(process.env.PATCH); // 원인 찾기용: 함수 바꿔치기(예: PATCH='separate = () => {}')
  process.on('message', ({ n, mode, bonus }) => {
    for (let r = 0; r < n; r++) {
      const g = newGame(mode); if (bonus !== 1) for (const s of g.sides) if (s.team === 1) s.bonus = bonus;
      for (let i = 0; i < 150 * 300 && !g.over; i++) { step(g, 0.1); if (i % 20 === 0) for (const k of [...g.sides.keys()].sort(() => Math.random() - 0.5)) aiThink(g, k); }
      process.send({ turn: g.turn, win: g.over ? g.over.winner : -1, era: g.sides.map(s => s.era).join(''), tw: g.sides.map(s => s.twLv || 0).join(''), units: g.units.length,
        bad: g.sides.some(s => !Number.isFinite(s.gold) || !Number.isFinite(s.baseHp)) });
    }
    process.exit(0);
  });
} else {
  const N = +process.argv[2] || 12, mode = process.argv[3] || '3v3', J = Math.min(N, +process.argv[4] || Math.max(1, os.cpus().length - 1)), bonus = +process.env.BONUS || 1;
  const t0 = Date.now(), rows = []; let left = J;
  for (let j = 0; j < J; j++) { const c = fork(__filename); c.send({ n: Math.floor(N / J) + (j < N % J ? 1 : 0), mode, bonus });
    c.on('message', m => { rows.push(m); console.log(`판 ${rows.length}: ${m.turn}턴 ${m.win < 0 ? '안 끝남' : ['서쪽', '동쪽'][m.win] + ' 승'} · 시대 ${m.era} · 타워 ${m.tw} · 유닛 ${m.units}${m.bad ? ' · NaN!' : ''}`); });
    c.on('exit', code => { if (code) console.log('자식 오류 종료', code); if (--left) return;
      const len = rows.map(r => r.turn).sort((a, b) => a - b), w = [0, 1].map(k => rows.filter(r => r.win === k).length);
      console.log(`${mode} ${rows.length}판(프로세스 ${J}) · 서쪽 ${w[0]} · 동쪽 ${w[1]}${rows.length - w[0] - w[1] ? ' · 안 끝남 ' + (rows.length - w[0] - w[1]) : ''} · 판 길이 ${len[0]}~${len[len.length - 1]}턴(가운데값 ${len[len.length >> 1]}) · ${((Date.now() - t0) / 1000).toFixed(0)}초`); }); }
}
