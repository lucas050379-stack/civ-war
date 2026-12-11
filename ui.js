// 시험판 화면 — 워크3 짜임: 위에서 본 큰 지도(화면 이동) · 일꾼으로 짓기 · 전장의 안개
// 위 메뉴 · 오른쪽 위 점수판 · 아래 콘솔(미니맵 / 정보 / 명령 카드). 나는 서쪽(0), 컴퓨터는 동쪽(1)
const ME = 0, AI = 1; // ME = 내 플레이어 번호(서쪽 편 0), AI = 상대 편(3:3 에선 상대 셋 모두)
let G = newGame(), speed = 1, paused = false, last = performance.now(), aiT = 0;
let sel = null;          // {k:'workers', ids} | {k:'bld', side, id} | {k:'base', side} | {k:'unit', id} | {k:'tower', id}
let placing = null;      // 짓기 자리 고르는 중인 건물 종류
const msgs = [], seen = new Set(), hpPrev = new Map(), flash = new Map();
const cam = { x: 0, y: BASE_POS[ME].y - 256 };
const mouse = { x: 0, y: 0, sx: 640, sy: 360, in: false }, keys = new Set();
let drag = null;         // 끌어서 고르기 {x0,y0,x1,y1} (화면 좌표)

const $ = id => document.getElementById(id);
const cv = $('cv'), cx = cv.getContext('2d'), mini = $('mini'), mx = mini.getContext('2d');
const VW = cv.width, VH = cv.height;
const fog = document.createElement('canvas'); fog.width = VW; fog.height = VH; const fx = fog.getContext('2d');
const KO = { slash: '베기', thrust: '찌르기', crush: '충격', arrow: '화살', shot: '납탄', bullet: '총탄', auto: '연사', snipe: '저격', missile: '미사일', shell: '포탄', blast: '폭발', ap: '철갑', fire: '화염', tower: '타워', none: '무장갑', leather: '가죽', mail: '사슬갑', plate: '중갑', wood: '목조', steel: '강철', fort: '요새' };
for (const [k, a] of Object.entries(ARMOR)) KO[k] = a.ko;
// 상성 설명에 보일 방어 타입: 시대 공통 + 그 시대 + 다음 시대 것만(12-11 사용자 — 타입이 늘어도 설명은 짧게)
const armsFor = era => ARM_TYPES.filter(a => ARMOR[a].era == null || ARMOR[a].era === era || ARMOR[a].era === era + 1), myEra = () => G.sides[ME].era;
const SIDE_COL = ['#3b8cff', '#ff4a3a'];
// 유닛 종류 아이콘(12-11 사용자: 검 · 창 · 활 · 기병 · 공성 · 폭발 · 공중 아이콘이 달리면 알아보기 쉬움) — 전장의 체력 막대 옆 · 유닛 나무 · 상세 정보에
const KIND = { air: ['✈️', '공중'], shipA: ['⚓️', '돌격함 · 수송함'], shipB: ['🚢', '포격함'], shipC: ['🔥', '특수함(화공 · 어뢰 · 잠수)'], shipAir: ['🛫', '모함'], siege: ['🏰', '공성(건물 잡이)'], blast: ['💥', '폭발(범위)'], rapid: ['🔫', '연사 화기'], sword: ['⚔️', '검'], spear: ['🔱', '창'], bow: ['🏹', '활 · 총'], cav: ['🐎', '기병'], barb: ['🪓', '절약형'], armor: ['🛡️', '기갑(전차 · 장갑차)'] };
const iconKind = d => d.air ? 'air' : d.ship ? d.line : d.role === 'vehicle' ? 'armor' : d.line === 'siege' ? (d.atk === 'shell' || d.rng <= 60 ? 'siege' : d.atk === 'auto' ? 'rapid' : 'blast') : d.line;
const kindIcon = d => (KIND[iconKind(d)] || ['', ''])[0], kindName = d => (KIND[iconKind(d)] || ['', ''])[1];
const KIND_CV = {}; // 글자를 프레임마다 그리면 느려서 작은 캔버스에 한 번 그려 두고 찍음
function kindCv(d) { const k = iconKind(d); if (KIND_CV[k] === undefined) { KIND_CV[k] = null; if (KIND[k]) { const c = document.createElement('canvas'); c.width = c.height = 44; const x = c.getContext('2d'); x.fillStyle = 'rgba(12,16,24,.78)'; x.beginPath(); x.arc(22, 22, 20, 0, 7); x.fill(); x.strokeStyle = '#d9c27a'; x.lineWidth = 2; x.stroke(); /* 어두운 둥근 바탕 — 풀밭 위에서도 보이게 */ x.font = '25px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; x.fillStyle = '#fff'; /* 색 없는 글자로 나오는 기기에서도 보이게 흰색 */ x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(KIND[k][0], 22, 24); KIND_CV[k] = c; } } return KIND_CV[k]; }
const towerPos = towerWorld;
// ── WebGL 그리기(12-10 사용자: 그리기가 렉의 원인) — 그림(바닥 · 도시 · 건물 · 유닛 · 이펙트 · 안개)은 아래 #gl 에 그래픽 카드로,
//    글씨 · 체력 막대 · 고리 · 투사체는 위 #cv(투명)에 그대로. WebGL 이 안 되거나 ?gl=0 이면 예전처럼 #cv 하나에 다 그림
// shortcut: WebGL 문맥을 잃으면(드묾) 그림이 멈춤 — 다시 불러오면 됨. 자주 나오면 webglcontextlost 에서 2D 로 바꾸기
let GLR = (() => {
  const c = $('gl'); if (!c || new URLSearchParams(location.search).get('gl') === '0') { if (c) c.style.display = 'none'; return null; }
  const gl = c.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: true });
  if (!gl) { c.style.display = 'none'; return null; }
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec3 t; uniform vec2 r; varying vec3 v; void main() { v = t; gl_Position = vec4(p.x / r.x * 2.0 - 1.0, 1.0 - p.y / r.y * 2.0, 0.0, 1.0); }'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float; uniform sampler2D s; varying vec3 v; void main() { gl_FragColor = texture2D(s, v.xy) * v.z; }'));
  gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { c.style.display = 'none'; return null; }
  gl.useProgram(pr);
  const N = 2000, buf = new Float32Array(N * 30), vb = gl.createBuffer(); // 한 번에 그림 2000장까지 모아 그림
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
  const ap = gl.getAttribLocation(pr, 'p'), at = gl.getAttribLocation(pr, 't'), ur = gl.getUniformLocation(pr, 'r');
  gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 20, 8);
  gl.enable(gl.BLEND); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const TX = new WeakMap(); let n = 0, cur = null, add = false;
  const tex = (src, dirty) => { // 그림 → 텍스처(한 번만 올림, dirty 면 다시)
    let t = TX.get(src); if (t && !dirty) return t;
    if (!t) { t = gl.createTexture(); TX.set(src, t); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
    else gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); return t;
  };
  const flush = () => { if (!n) return; gl.bindTexture(gl.TEXTURE_2D, cur); gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, n * 30)); gl.drawArrays(gl.TRIANGLES, 0, n * 6); n = 0; };
  return {
    canvas: c,
    begin() { gl.viewport(0, 0, c.width, c.height); gl.uniform2f(ur, c.width, c.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); },
    // m = 2D 캔버스의 지금 변환(DOMMatrix): 2D 로 그리던 코드를 그대로 두고 그림만 이쪽으로 보냄
    quad(src, m, dx, dy, dw, dh, sx, sy, sw, sh, a, ad, dirty) {
      const t = tex(src, dirty); if (t !== cur || ad !== add || n >= N) { flush(); cur = t; add = ad; }
      const u0 = sx / src.width, v0 = sy / src.height, u1 = (sx + sw) / src.width, v1 = (sy + sh) / src.height;
      let o = n * 30; const put = (x, y, u, v) => { buf[o++] = m.a * x + m.c * y + m.e; buf[o++] = m.b * x + m.d * y + m.f; buf[o++] = u; buf[o++] = v; buf[o++] = a; };
      put(dx, dy, u0, v0); put(dx + dw, dy, u1, v0); put(dx, dy + dh, u0, v1); put(dx, dy + dh, u0, v1); put(dx + dw, dy, u1, v0); put(dx + dw, dy + dh, u1, v1); n++;
    },
    end: flush,
    drop(src) { const t = TX.get(src); if (t) { flush(); gl.deleteTexture(t); TX.delete(src); if (cur === t) cur = null; } },
  };
})();
// 그림(src 의 sx,sy,sw,sh 부분)을 지금 cx 의 변환 · 투명도 · 덧칠 그대로 (dx,dy,dw,dh) 에 — WebGL 이면 아래 캔버스로
// 로컬 파일(file://)로 열면 크롬이 그림을 다른 출처로 보아 WebGL 이 보안 오류를 냄(12-10 사용자: 켜지는데 아무것도 없음) → 그때부터 예전 방식(2D)으로
function blit(src, dx, dy, dw, dh, sx = 0, sy = 0, sw = src.width, sh = src.height, dirty = false) {
  if (GLR) try { return GLR.quad(src, cx.getTransform(), dx, dy, dw, dh, sx, sy, sw, sh, cx.globalAlpha, cx.globalCompositeOperation === 'lighter', dirty); }
  catch (e) { console.warn('WebGL 그리기를 끄고 2D 로 그립니다:', e.message); GLR.canvas.style.display = 'none'; GLR = null; }
  cx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
}
// 화면 안인가(x, y = 그림의 바닥): 그림은 바닥에서 위로 서므로 아래쪽 여유를 크게(12-10 — 화면 밖은 그리지 않음)
const inView = (x, y) => x > cam.x - 170 && x < cam.x + VW + 170 && y > cam.y - 40 && y < cam.y + VH + 330;
// 유닛 발밑 팀 색 원: 그림 아래에 깔려야 해서 그림으로 만들어 둠(위 #cv 에 그리면 발을 덮음)
const DISC = new Map();
function teamDisc(side, rx, ry) {
  const k = side + ':' + Math.round(rx) + ':' + Math.round(ry) + ':' + RES; let c = DISC.get(k); if (c) return c;
  c = document.createElement('canvas'); c.width = Math.ceil((rx * 2 + 4) * RES); c.height = Math.ceil((ry * 2 + 4) * RES);
  const x = c.getContext('2d'); x.scale(RES, RES); x.fillStyle = side ? 'rgba(255,60,45,.38)' : 'rgba(50,130,255,.38)';
  x.beginPath(); x.ellipse(rx + 2, ry + 2, rx, ry, 0, 0, 7); x.fill(); x.strokeStyle = SIDE_COL[side]; x.lineWidth = 1.5; x.stroke();
  DISC.set(k, c); return c;
}
const unitPos = u => { const p = unitWorld(u); return u.off != null && !u.free ? p : { x: p.x, y: p.y - 36 + (u.id % 7) * 12 }; }; // 길 위 옆 자리는 sim 의 u.off(12-10). 상대 기지 안 · 옛 저장 판만 화면에서 흩음

// ── 무대 맞추기 · 화면 좌표 ──
let fpsShown = 60, fpsT = 0, simMs = 0, drawMs = 0, simShown = 0, drawShown = 0; // 한 장면에 계산 · 그리기가 걸린 시간(12-10 렉 원인 찾기)
let scale = 1, RES = 1, frameMs = 16, RESCAP = 2; try { RESCAP = +localStorage.getItem("civwar-res") || 2; } catch (e) {} // RESCAP: 화질(2 · 1.5 · 1) — 위 막대의 fps 를 누르면 바뀜 // RES: 캔버스 실제 픽셀 / 게임 픽셀 — 화면 확대 · 배율만큼 크게 그려야 안 뭉개짐(12-10 사용자: 건물이 뭉개져 보임)
function fit() {
  scale = Math.min(innerWidth / 1280, innerHeight / 720);
  RES = Math.min(RESCAP, Math.max(1, scale * (devicePixelRatio || 1))); // 2배 넘으면 그리는 양만 늘고 차이는 잘 안 보임
  for (const c of [cv, $('gl')]) { c.width = Math.round(VW * RES); c.height = Math.round(VH * RES); c.style.width = VW + 'px'; c.style.height = VH + 'px'; }
  Object.assign($('stage').style, { transformOrigin: 'center', transform: `translate(-50%,-50%) scale(${scale})` });
}
addEventListener('resize', fit); fit();
const toCanvas = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH }; };
const toWorld = p => ({ x: p.x + cam.x, y: p.y + cam.y });

// ── 시야: 규칙과 같은 시야(sim.js visionSources)로 안개를 그린다 ──
const sources = side => visionSources(G, side);
let vis = [];
const visible = (x, y) => vis.some(s => (s.x - x) ** 2 + (s.y - y) ** 2 < s.r * s.r);

// ── 돌리기 ──
function loop(now) {
  frameMs = frameMs * 0.9 + (now - last) * 0.1; // 화면 한 장 걸린 시간(위 막대에 fps 로)
  if (now - fpsT > 500) { fpsT = now; fpsShown = Math.round(1000 / frameMs); simShown = simMs; drawShown = drawMs; }
  const real = Math.min(0.1, (now - last) / 1000);
  let dt = real * speed;
  last = now;
  const t0 = performance.now();
  if (!paused) while (dt > 0 && !G.over) {
    const d = Math.min(dt, 0.05);
    step(G, d); dt -= d; aiT += d;
    if (aiT >= (G.diff ? 1 : 2)) { aiT = 0; for (let i = 1; i < G.sides.length; i++) aiThink(G, i); } // 어려움부터는 두 배 자주 판단 // 나 말고 모두 컴퓨터(3:3 은 같은 편 둘 포함)
  }
  const t1 = performance.now();
  scroll(real);
  vis = sources(ME);
  for (const s of teamPl(G, AI)) { for (const b of s.bld) if (visible(b.wx + BS / 2, b.wy + BS / 2)) seen.add(b.id); const c = cityPos(s); if (visible(c.x, c.y)) seen.add('base' + s.i); }
  pullLog();
  watchAlerts(now);
  draw(); drawMini(); renderTop(); renderBoard(); renderMsgs();
  simMs = simMs * 0.9 + (t1 - t0) * 0.1; drawMs = drawMs * 0.9 + (performance.now() - t1) * 0.1;
  requestAnimationFrame(loop);
}
function scroll(dt) {
  const v = 1400 * dt; // 지도 2배(12-10)
  if (keys.has('ArrowLeft') || keys.has('a') || (mouse.in && mouse.sx < 10)) cam.x -= v;
  if (keys.has('ArrowRight') || keys.has('d') || (mouse.in && mouse.sx > 1270)) cam.x += v;
  if (keys.has('ArrowUp') || keys.has('w') || (mouse.in && mouse.sy < 10)) cam.y -= v;
  if (keys.has('ArrowDown') || keys.has('s') || (mouse.in && mouse.sy > 710)) cam.y += v;
  cam.x = Math.max(0, Math.min(W - VW, cam.x)); cam.y = Math.max(0, Math.min(H - VH + 120, cam.y));
}
function pullLog() { // sim 은 마지막 8줄만 두므로 마지막 줄 문구로 새 알림을 가린다
  const l = G.log[G.log.length - 1];
  if (l && l !== pullLog.prev) { pullLog.prev = l; notify(l.replace(/^\[\d+턴\] /, '')); }
}
function notify(text, err) { if (err && typeof sfx === 'function') sfx('cancel', 0.7, 200); msgs.push({ text, t: performance.now(), err }); if (msgs.length > 6) msgs.shift(); }

// ── 전장 그리기 ──
// ── 땅 텍스처: 몬스터 오픈월드의 손그림 바닥(art/tex_*.png, 512px 반복). 불러오기 전에는 색으로 ──
const TEX = {}, TEX_FALLBACK = { grass: '#4f8a2e', dirt: '#b98a5a', rock_top: '#8a7a66', stone: '#9a8a70', water: '#2fa8c8', sand: '#e8cf96', pave: '#b8aa90', cave_rock: '#4a3e38' };
for (const k of Object.keys(TEX_FALLBACK)) {
  const im = new Image();
  im.onload = () => { const p = cx.createPattern(im, 'repeat'); p.setTransform(new DOMMatrix().scale(0.6)); TEX[k] = p; };
  im.src = `art/tex_${k}.png`;
}
const tex = k => TEX[k] || TEX_FALLBACK[k];
// ── 생성 그림(12-10, art/sprites — tools/export_sprites.py): 서쪽 = 파랑 그대로, 동쪽 = *_r(빨강) 을 좌우로 뒤집어. 없거나 덜 불렸으면 임시 도형 ──
const SPR = {};
function spr(name, side) {
  const k = side ? name + '_r' : name;
  if (!(k in SPR)) { const im = new Image(); SPR[k] = null; im.onload = () => { SPR[k] = im; }; im.src = `art/sprites/${encodeURIComponent(k)}.webp`; }
  return SPR[k];
}
// 그림 테두리 그림자: 밝은 풀밭에 붙인 스티커처럼 보이지 않게(12-10 사용자: 허접해 보임)
// 그릴 크기 그대로(화면 픽셀 1:1) 미리 만들어 둔 그림 — 큰 원본을 매 장면 줄여 그리는 게 가장 무거웠음(12-10 측정: 초당 17장).
// 미리 만든 그림을 다시 줄여 그리면 더 느려짐(초당 4장) → 반드시 1:1 로. sh = 그림자 입히기(건물 · 나무), 유닛은 그림자 없이
const SHC = new WeakMap();
function sized(im, w, h, sh) {
  let m = SHC.get(im); if (!m) SHC.set(im, m = {});
  const p = sh ? 8 : 0, key = Math.round(w * RES) + (sh ? 's' : 'n');
  let c = m[key]; if (c) return c;
  c = m[key] = document.createElement('canvas'); c.width = Math.round((w + p * 2) * RES); c.height = Math.round((h + p * 2) * RES); c.pad = p;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.scale(RES, RES);
  if (sh) { x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 5 * RES; x.shadowOffsetX = 2 * RES; x.shadowOffsetY = 3 * RES; }
  x.drawImage(im, p, p, w, h); return c;
}
// 그림을 (가운데 아래 = 0,0) 에 w×h 로
function blitShadowed(im, w, h, sh = true) { const c = sized(im, w, h, sh), p = c.pad; blit(c, -w / 2 - p, -h - p, c.width / RES, c.height / RES); }
const outline = () => { cx.shadowColor = 'rgba(0,0,0,.55)'; cx.shadowBlur = 5; cx.shadowOffsetX = 2; cx.shadowOffsetY = 3; };
// 그림을 (x, 바닥 y) 에 세워 그림: 긴 쪽을 size 에 맞추고, flip 이면 좌우 뒤집기
function drawSpr(im, x, y, size, flip, lift = 0) {
  const s = size / Math.max(im.width, im.height), w = im.width * s, h = im.height * s;
  cx.save(); cx.translate(x, y - lift); if (flip) cx.scale(-1, 1); blitShadowed(im, w, h); cx.restore(); return h;
}
// ── 유닛 움직임(12-10 사용자: 그림이 미끄러지기만 함) — 정지 그림 한 장에 코드로 ──
//  걷기: 통통 튀며 좌우로 기울기 · 기계: 덜컹 · 배: 출렁 · 공중: 떠서 흔들 + 헬기 · 프로펠러 날개 회전
//  공격(쿨다운이 다시 찬 순간): 근접은 앞으로 찌르기, 원거리 · 포는 뒤로 반동 · 죽음: 쓰러지며 흐려짐
const ANIM = new Map(), GHOSTS = [];
// 이펙트: 몬스터 오픈월드의 8칸 줄 그림(art/fx, 128px × 8)을 한 번 틀고 사라짐
const FXS = [], FXIM = {};
function fxAdd(name, x, y, size, flip) {
  if (FXS.length < 150) FXS.push({ name, x, y, size, flip, t0: performance.now() });
  const q = FX_SND[name]; if (q && x > cam.x && x < cam.x + VW && y > cam.y && y < cam.y + VH) sfx(q[0], q[1], q[2]); // 화면 안에서 터진 것만 소리
}
function drawFx(now) {
  for (let i = FXS.length - 1; i >= 0; i--) {
    const e = FXS[i], fr = Math.floor((now - e.t0) / 55);
    if (fr >= 8) { FXS.splice(i, 1); continue; }
    if (!(e.name in FXIM)) { const im = new Image(); FXIM[e.name] = null; im.onload = () => { FXIM[e.name] = im; }; im.src = 'art/fx/' + e.name + '.webp'; }
    const im = FXIM[e.name]; if (!im || !inView(e.x, e.y + e.size / 2)) continue;
    cx.save(); cx.translate(e.x, e.y); if (e.flip) cx.scale(-1, 1); blit(im, -e.size / 2, -e.size / 2, e.size, e.size, fr * 128, 0, 128, 128); cx.restore();
  }
}
// 바닥 장식(몬스터 오픈월드의 나무 · 바위): 유닛이 안 다니는 바위 지대와 아래쪽 풀밭에만, 판마다 같은 자리
const DECO = (() => {
  let sd = 11; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, out = [];
  const SZ = { crag_0: 150, crag_3: 150, rocks: 96, pine: 124, cut_tree: 78, oak: 130, hedge: 70 };
  for (const [x0, y0, x1, y1] of REGIONS) {
    const n = Math.round((x1 - x0) * (y1 - y0) / 38000);
    for (let i = 0; i < n; i++) { const k = ['crag_0', 'crag_3', 'rocks', 'rocks', 'pine', 'pine', 'cut_tree'][Math.floor(rnd() * 7)]; out.push({ k, x: x0 + 120 + rnd() * (x1 - x0 - 240), y: y0 + 150 + rnd() * (y1 - y0 - 240), s: SZ[k] * (0.8 + rnd() * 0.4), f: rnd() < 0.5 }); }
  }
  for (let i = 0; i < 120; i++) { const k = ['oak', 'pine', 'hedge', 'cut_tree'][Math.floor(rnd() * 4)], x = LX0 + 60 + rnd() * (LX1 - LX0 - 120); if (Math.abs(x - W / 2) > RIVER + 50) out.push({ k, x, y: LY[2] + 170 + rnd() * Math.max(10, H - LY[2] - 200), s: SZ[k] * (0.8 + rnd() * 0.4), f: rnd() < 0.5 }); }
  return out.sort((a, b) => a.y - b.y);
})();
const ROTOR = /헬기/, PROP = ['복엽기', '정찰기', '체펠린', '비행선폭격대'];
const isMachine = d => d.armor || d.role === 'vehicle' || d.role === 'siege' || (d.line === 'siege' && d.tier > 0);
function drawUnit(u, d, im, p, now, hit) {
  let a = ANIM.get(u.id);
  if (!a) { a = { x: p.x, y: p.y, cd: u.cd, atk: -1e9, walk: 0, ph: (u.id % 13) / 13 }; ANIM.set(u.id, a); }
  const moved = Math.hypot(p.x - a.x, p.y - a.y);
  a.walk = Math.min(1, Math.max(0, a.walk + (moved > 0.15 ? 0.15 : -0.1))); // 걷는 정도(멈추면 서서히 0)
  if (u.cd > a.cd + 0.05) { // 쿨다운이 다시 찼다 = 방금 공격
    a.atk = now; const sz = unitSize(d), dr = u.side ? -1 : 1;
    if (d.rng <= 60 && ['slash', 'thrust', 'crush', 'fire'].includes(d.atk)) fxAdd(d.atk === 'slash' ? 'hit_slash' : d.atk === 'fire' ? 'hit_fire' : 'hit_normal', p.x + dr * sz * 0.5, p.y - sz * 0.3, 54, !!u.side);
    else if (d.atk === 'shot' || d.atk === 'shell') fxAdd('hit_smog', p.x + dr * sz * 0.45, p.y - sz * 0.45 - (d.air ? 30 : 0), d.atk === 'shell' ? 50 : 34, !!u.side); // 화약 연기
  }
  a.x = p.x; a.y = p.y; a.cd = u.cd; a.type = u.type; a.side = u.side; a.seen = now;
  const size = unitSize(d), dir = u.side ? -1 : 1, t = now / 1000 + a.ph * 10;
  let dx = 0, dy = 0, rot = 0, lift = d.air ? 30 : 0;
  if (d.ship) { dy = Math.sin(t * 2) * 2; rot = Math.sin(t * 1.6) * 0.03; }
  else if (d.air) { dy = Math.sin(t * 2.4) * 4; rot = Math.sin(t * 1.3) * 0.04; }
  else if (isMachine(d)) { dy = a.walk * (Math.sin(t * 22) > 0.6 ? -1.2 : 0); rot = a.walk * Math.sin(t * 9) * 0.012; }
  else { const f = d.cav ? 9 : 11; dy = -a.walk * Math.abs(Math.sin(t * f)) * (d.cav ? 5 : 4); rot = a.walk * Math.sin(t * f) * (d.cav ? 0.05 : 0.08); }
  const k = (now - a.atk) / 220; // 공격 몸짓 0..1
  if (k >= 0 && k < 1) {
    const e = Math.sin(k * Math.PI);
    const ram = d.ship && ['crush', 'slash'].includes(d.atk); // 충각 · 백병전 배는 근접(12-10 사용자)
    if (ram) { dx += dir * e * 12; rot += dir * e * 0.04; }                                                             // 들이받기
    else if (d.rng > 60 || d.ship || isMachine(d)) { dx -= dir * e * (isMachine(d) || d.ship ? 5 : 3); rot -= dir * e * 0.05; } // 반동
    else { dx += dir * e * 10; rot += dir * e * 0.18; }                                                                 // 찌르기
  }
  { const rx = size * 0.28 * (d.air ? 0.7 : 1), ry = size * 0.1; blit(teamDisc(u.side, rx, ry), p.x - rx - 2, p.y + 10 - ry - 2, rx * 2 + 4, ry * 2 + 4); } // 발밑 팀 색(뭉쳐도 편이 보이게)
  const s = size / Math.max(im.width, im.height), w = im.width * s, h = im.height * s;
  cx.save(); cx.translate(p.x + dx, p.y + 10 + dy - lift); cx.rotate(rot); if (u.side) cx.scale(-1, 1);
  blitShadowed(im, w, h, false);
  if (hit) { cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.7; blitShadowed(im, w, h, false); cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1; } // 맞으면 밝게(필터는 무거워서 덧칠로)
  // 유닛은 그림자 없이(12-10 사용자) — 발밑 팀 색 원만
  if (ROTOR.test(u.type)) { // 회전날개: 위에서 본 흐린 원판 + 도는 날개 둘
    const ry = -h * 0.93, rw = w * 0.62, ang = now / 18;
    cx.fillStyle = 'rgba(40,40,40,.18)'; cx.beginPath(); cx.ellipse(w * 0.04, ry, rw, rw * 0.22, 0, 0, 7); cx.fill();
    cx.strokeStyle = 'rgba(30,30,30,.55)'; cx.lineWidth = 2;
    for (const o of [0, Math.PI / 2]) { const c = Math.cos(ang + o) * rw, sn = Math.sin(ang + o) * rw * 0.22; cx.beginPath(); cx.moveTo(w * 0.04 - c, ry - sn); cx.lineTo(w * 0.04 + c, ry + sn); cx.stroke(); }
    cx.lineWidth = 1;
  } else if (PROP.includes(u.type)) { // 프로펠러: 앞쪽(또는 꼬리)에 세로로 도는 흐린 원판
    const px = u.type === '체펠린' || u.type === '비행선폭격대' ? -w * 0.47 : w * 0.47, py = -h * 0.55, r = h * 0.32;
    cx.fillStyle = 'rgba(40,40,40,.2)'; cx.beginPath(); cx.ellipse(px, py, r * 0.18, r, 0, 0, 7); cx.fill();
    cx.strokeStyle = 'rgba(30,30,30,.6)'; cx.lineWidth = 2; const c = Math.cos(now / 15) * r; cx.beginPath(); cx.moveTo(px, py - c); cx.lineTo(px, py + c); cx.stroke(); cx.lineWidth = 1;
  }
  cx.restore();
  return p.y + 10 + dy - lift - h;
}
// 사라진 유닛 = 죽음: 0.6초 동안 쓰러지며 흐려짐(배는 가라앉음)
function drawGhosts(now) {
  let alive = null; // 안개로 가려진 것은 죽음이 아님 — 판에서 정말 사라졌을 때만
  for (const [id, a] of ANIM) if (now - a.seen > 120) { ANIM.delete(id); alive = alive || new Set(G.units.map(u => u.id)); if (now - a.seen < 400 && !alive.has(id)) { GHOSTS.push({ ...a, t0: now }); const gd = U[a.type]; if (isMachine(gd) || gd.air || gd.ship) fxAdd('explosion', a.x, a.y - 18, unitSize(gd) * 0.9); } }
  for (let i = GHOSTS.length - 1; i >= 0; i--) {
    const g = GHOSTS[i], k = (now - g.t0) / 600, d = U[g.type], im = spr('u_' + g.type, g.side);
    if (k >= 1 || !im) { GHOSTS.splice(i, 1); continue; }
    if (!inView(g.x, g.y)) continue;
    const size = unitSize(d), s = size / Math.max(im.width, im.height), w = im.width * s, h = im.height * s, dir = g.side ? -1 : 1;
    cx.save(); cx.globalAlpha = 1 - k; cx.translate(g.x, g.y + 10 + (d.ship ? k * 14 : d.air ? k * 40 : 0));
    if (!d.ship && !isMachine(d)) cx.rotate(-dir * Math.min(1, k * 2) * 1.2); // 사람 · 기병은 뒤로 쓰러짐
    if (g.side) cx.scale(-1, 1);
    blitShadowed(im, w, h, false); cx.restore();
  }
}
// 유닛 그림 크기(긴 쪽 px): 사람 < 기병 < 기계 < 배 · 공중. 단계가 오르면 조금씩 크게
// 12-10 사용자: 작은 배와 큰 배(지상군도) 크기 차이가 적음 → 단계에 따라 크게 벌림. 사람은 조금만, 배 · 탈것 · 공중은 크게(갤리선 84 → 전함 196)
const unitSize = d => d.ship ? 84 + d.tier * 14 : d.air ? 84 + d.tier * 7 : d.armor || d.role === 'vehicle' || d.role === 'siege' || d.line === 'siege' && d.tier ? 76 + d.tier * 7 : d.cav ? 80 + d.tier * 2 : 66 + d.tier * 1.5;
const bldSprite = b => {
  const c = BUILD[b.kind];
  if (c.cat === 'prod') { const d = U[b.type]; return 'b_' + d.line + '_' + d.era; }
  if (c.cat === 'landmark') return 'm_' + b.kind;
  return 'b_' + b.kind;
};
// 바닥을 칠함(c = 그릴 곳). 매 장면 하면 화면 가득 무늬를 열다섯 번 칠하게 돼 가장 무거웠음 → bakeLand 가 한 번만 부름
function paintLand(c) {
  const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  // 땅 · 바다 · 길
  c.fillStyle = tex('grass'); c.fillRect(0, 0, W, H);
  c.fillStyle = tex('water'); c.fillRect(0, 0, W, COAST);
  c.fillStyle = 'rgba(4,24,70,.55)'; c.fillRect(0, 0, W, COAST);                        // 깊은 바다는 어둡게
  for (const r of SHALLOW) { // 얕은 바다: 밝은 물
    c.fillStyle = tex('water'); rr(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0 + 20, 60); c.fill();
    c.fillStyle = 'rgba(160,240,220,.22)'; rr(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0 + 20, 60); c.fill();
  }
  for (const n of INLET) { c.fillStyle = tex('sand'); rr(n.x0 - 14, n.y0 - 30, n.x1 - n.x0 + 28, n.y1 - n.y0 + 44, 50); c.fill(); c.fillStyle = tex('water'); rr(n.x0, n.y0 - 30, n.x1 - n.x0, n.y1 - n.y0 + 30, 40); c.fill(); c.fillStyle = 'rgba(160,240,220,.22)'; rr(n.x0, n.y0 - 30, n.x1 - n.x0, n.y1 - n.y0 + 30, 40); c.fill(); } // 만: 본진 근처 얕은 바다
  for (const i of ISLE) { c.fillStyle = tex('sand'); rr(i.x0 - 16, i.y0 - 16, i.x1 - i.x0 + 32, i.y1 - i.y0 + 32, 90); c.fill(); c.fillStyle = tex('grass'); rr(i.x0, i.y0, i.x1 - i.x0, i.y1 - i.y0, 80); c.fill(); } // 섬: 해상 타워 자리
  c.fillStyle = tex('sand'); c.fillRect(0, COAST - 14, W, 30);                           // 바닷가 모래
  c.fillStyle = tex('water'); c.fillRect(W / 2 - RIVER, COAST, RIVER * 2, H - COAST);       // 가운데 강
  c.fillStyle = 'rgba(4,24,70,.3)'; c.fillRect(W / 2 - RIVER, COAST, RIVER * 2, H - COAST);
  for (const l of [1, 2]) { c.fillStyle = tex('grass'); c.fillRect(W / 2 - RIVER - 2, LY[l] - LANE_HALF - 30, RIVER * 2 + 4, (LANE_HALF + 30) * 2); } // 길 폭만큼 강을 덮어 건너는 땅(12-10: 길이 넓어져 유닛이 물 위를 걷던 것)
  for (const [x0, y0, x1, y1] of REGIONS) { // 땅 덩이: 둘레가 흙길, 속은 지나갈 수 없는 바위
    c.strokeStyle = tex('dirt'); c.lineWidth = 46; rr(x0, y0, x1 - x0, y1 - y0, 90); c.stroke();
    c.fillStyle = tex('cave_rock'); rr(x0 + 30, y0 + 30, x1 - x0 - 60, y1 - y0 - 60, 70); c.fill();
    c.fillStyle = tex('rock_top'); rr(x0 + 70, y0 + 70, x1 - x0 - 140, y1 - y0 - 140, 50); c.fill();
  }
  for (const l of [1, 2]) for (const [a, b] of HILLS) { // 언덕: 밝은 높은 땅 + 가장자리 비탈 그늘(12-10)
    const x0 = Math.max(LX0 - 160, LX0 + a * PX), x1 = Math.min(LX1 + 160, LX0 + b * PX), y0 = LY[l] - LANE_HALF - 70, y1 = LY[l] + LANE_HALF + 70;
    c.fillStyle = 'rgba(255,250,200,.10)'; c.fillRect(x0, y0, x1 - x0, y1 - y0);
    for (const [ex, dir] of [[x0, -1], [x1, 1]]) { if (ex <= LX0 - 160 || ex >= LX1 + 160) continue; const gr = c.createLinearGradient(ex, 0, ex + dir * 46, 0); gr.addColorStop(0, 'rgba(20,40,10,.38)'); gr.addColorStop(1, 'rgba(20,40,10,0)'); c.fillStyle = gr; c.fillRect(Math.min(ex, ex + dir * 46), y0, 46, y1 - y0); }
  }
  for (const l of [1, 2]) { c.fillStyle = tex('dirt'); c.fillRect(LX0 - 40, LY[l] - 50, LX1 - LX0 + 80, 100); for (const e of [-1, 1]) c.fillRect(LX0 - 40, LY[l] + e * (LANE_HALF + 10) - 14, LX1 - LX0 + 80, 28); } // 길: 가운데 흙길 + 양쪽 가장자리 길(영상의 넓은 중앙 길)
  for (const s of [0, 1]) { const vx = s ? LX1 + 40 : LX0 - 40; c.fillStyle = tex('dirt'); c.fillRect(vx - 30, COAST, 60, LY[2] - COAST + 40); } // 길 셋을 잇는 세로 흙길
  for (const p of G.sides) { // 도시마다 세로 길로 가는 흙길 · 도시 둘레 자갈길(3:3 은 편마다 셋)
    const vx = p.team ? LX1 + 40 : LX0 - 40, bp = cityPos(p);
    c.strokeStyle = tex('dirt'); c.lineWidth = 60; c.beginPath(); c.moveTo(bp.x, bp.y); c.lineTo(vx, bp.y); c.stroke();
    c.fillStyle = tex('pave'); c.beginPath(); c.arc(bp.x, bp.y, 225, 0, 7); c.fill();
  }
  c.lineWidth = 1;
}
const landReady = () => Object.keys(TEX).length === Object.keys(TEX_FALLBACK).length && DECO.every(o => spr('d_' + o.k, 0));
// 바닥 조각(12-10 지도 2배): 6400×5200 한 장은 너무 커서 1024 칸 조각을 처음 보일 때 구워 두고 오래 안 본 것부터 버림 — 나무 · 바위도 함께
const TILE = 1024, TILES = new Map(); let tilesReady = false;
function groundTile(tx, ty) {
  const k = tx + ',' + ty; let c = TILES.get(k);
  if (c) { TILES.delete(k); TILES.set(k, c); return c; } // 최근 것은 뒤로
  c = document.createElement('canvas'); c.width = c.height = TILE;
  const x = c.getContext('2d'), X0 = tx * TILE, Y0 = ty * TILE; x.imageSmoothingQuality = 'high';
  x.translate(-X0, -Y0); x.beginPath(); x.rect(X0, Y0, TILE, TILE); x.clip(); paintLand(x); // 무늬는 지도 좌표에 붙어 조각끼리 이어짐
  x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 5; x.shadowOffsetX = 2; x.shadowOffsetY = 3;
  for (const o of DECO) { if (o.x < X0 - 200 || o.x > X0 + TILE + 200 || o.y < Y0 - 20 || o.y > Y0 + TILE + 260) continue;
    const im = spr('d_' + o.k, 0); if (!im) continue; const s = o.s / Math.max(im.width, im.height), w = im.width * s, h = im.height * s;
    x.save(); x.translate(o.x, o.y); if (o.f) x.scale(-1, 1); x.drawImage(im, -w / 2, -h, w, h); x.restore(); }
  TILES.set(k, c);
  if (TILES.size > 24) { const [ok, oc] = TILES.entries().next().value; TILES.delete(ok); if (GLR) GLR.drop(oc); }
  return c;
}
function draw() {
  if (GLR) { GLR.begin(); cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height); } // 위 #cv 는 투명하게 비우고 글씨 · 막대만
  cx.setTransform(RES, 0, 0, RES, 0, 0); // 게임 좌표(1280×512)로 그리면 실제 픽셀로 늘어남
  cx.imageSmoothingQuality = 'high'; // 큰 그림을 줄여 그릴 때 거칠지 않게(12-10)
  cx.save(); cx.translate(-cam.x, -cam.y);
  // 땅 · 바다 · 길 · 나무 · 바위: 구워 둔 조각(groundTile)에서 보이는 것만 — 다 불러오기 전에는 그때그때 칠함
  // 바닥은 늘 조각으로(위 #cv 에 칠하면 WebGL 그림을 덮음 — 12-10 그림이 늦게 오는 동안 건물 · 유닛이 안 보이던 것). 다 불러오면 조각을 다시 구움
  { const ready = landReady(); if (ready !== tilesReady) { tilesReady = ready; for (const c of TILES.values()) if (GLR) GLR.drop(c); TILES.clear(); } }
  { for (let ty = Math.floor(cam.y / TILE); ty * TILE < Math.min(H, cam.y + VH); ty++) for (let tx = Math.floor(cam.x / TILE); tx * TILE < Math.min(W, cam.x + VW); tx++) blit(groundTile(tx, ty), tx * TILE, ty * TILE, TILE, TILE); }
  cx.lineWidth = 1;
  // 건설 격자(짓는 중일 때만)
  if (placing) {
    cx.strokeStyle = 'rgba(255,255,255,.07)';
    for (let x = 0; x <= W; x += GRID) { cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x, H); cx.stroke(); }
    for (let y = 0; y <= H; y += GRID) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W, y); cx.stroke(); }
    cx.strokeStyle = 'rgba(255,255,255,.22)'; // 구획 선(4×4칸): 랜드마크 하나 또는 건물 넷이 들어가는 칸(12-10 사용자)
    for (let x = 0; x <= LX0; x += BLOCK) { cx.beginPath(); cx.moveTo(x, BLOCK_Y0); cx.lineTo(x, H); cx.stroke(); }
    for (let y = BLOCK_Y0; y <= H; y += BLOCK) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(LX0, y); cx.stroke(); }
  }
  // 비콘
  for (const b of G.beacons) {
    const x = LX0 + b.x * PX, y = LY[b.lane] - 60;
    if (!inView(x, LY[b.lane] + 70)) continue;
    const bim = spr('beacon_' + (b.owner < 0 ? 'n' : b.owner), 0);
    if (bim) drawSpr(bim, x, LY[b.lane] + 10, 76, false);
    else {
      cx.fillStyle = '#ccc'; cx.fillRect(x - 2, y, 4, 50);
      cx.fillStyle = b.owner < 0 ? '#999' : SIDE_COL[b.owner];
      const wave = Math.sin(performance.now() / 200 + b.x) * 3;
      cx.beginPath(); cx.moveTo(x + 2, y); cx.lineTo(x + 34, y + 10 + wave); cx.lineTo(x + 2, y + 22); cx.fill();
    }
    cx.strokeStyle = 'rgba(255,255,255,.25)'; cx.beginPath(); cx.arc(x, LY[b.lane], 60 * PX / 1.2, 0, 7); cx.stroke();
  }
  const things = [], labels = []; // y 순서로 그릴 것 · 그 위에 얹을 이름
  // 본진
  for (const s of G.sides) {
    if (s.team === AI && !seen.has('base' + s.i)) continue;
    const p = cityPos(s);
    if (!inView(p.x, p.y + 140)) continue;
    things.push({ y: p.y + 95, f: () => {
    if (s.out) cx.globalAlpha = 0.45; cityArt(s, p); cx.globalAlpha = 1; // 무너진 도시는 흐리게(건물은 남아 생산)
    cx.fillStyle = s.out ? '#aaa' : '#fff'; cx.font = 'bold 16px sans-serif'; cx.textAlign = 'center'; cx.fillText(s.out ? '무너진 도시' : G.sides.length > 2 ? `${pname(G, s.i)} · ${ERAS[s.era]}도시${s.i === ME ? ' (나)' : ''}` : `${ERAS[s.era]}도시`, p.x, p.y + 118); cx.textAlign = 'left';
    if (!s.out) hpBar(p.x - 60, p.y - 150, 120, s.baseHp / s.baseMax, 5); // 도시 그림 위
    if (sel && sel.k === 'base' && sel.side === s.i) ring(p.x, p.y + 20, 130, 100);
    } });
  }
  // 건물 (적은 본 적 있는 것만)
  for (const s of G.sides) for (const b of s.bld) {
    if (s.team === AI && !seen.has(b.id)) continue;
    const ox = b.wx, oy = b.wy;
    if (!inView(ox + BS / 2, oy + BS + 20)) continue;
    things.push({ y: oy + BS + 4, f: () => {
    cx.globalAlpha = b.done ? 1 : 0.55;
    const bim = spr(bldSprite(b), s.team);
    if (bim) { // 그림: 칸보다 조금 크게, 바닥을 칸 아래에 맞춤 (둥근 바닥 그림자는 떠 보여서 뺌 — 12-10 사용자)
      drawSpr(bim, ox + BS / 2, oy + BS + 4, b.cat === 'landmark' ? (BUILD[b.kind].wall ? BS * 1.8 : BS * 2.1) : BS * 1.38, false);
      if (b.lv > 1) { cx.fillStyle = '#ffd34a'; cx.font = 'bold 12px sans-serif'; cx.textAlign = 'right'; cx.fillText('Lv' + b.lv, ox + BS - 4, oy + 14); cx.textAlign = 'left'; }
    } else {
      cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(ox + 4, oy + 6, BS - 4, BS - 4);     // 그림자
      cx.fillStyle = SIDE_COL[s.team]; cx.fillRect(ox + 2, oy + BS - 6, BS - 4, 4);           // 편 색 띠
      bldArt(b, s, ox, oy);
    }
    { const gt = glow.get(b.id), k = gt ? (performance.now() - gt) / 1200 : 1; // 완료 반응: 금빛 고리가 퍼지며 사라짐
      if (k < 1) { cx.strokeStyle = `rgba(255,220,90,${1 - k})`; cx.lineWidth = 4; cx.beginPath(); cx.ellipse(ox + BS / 2, oy + BS - 6, 46 + k * 40, 20 + k * 18, 0, 0, 7); cx.stroke(); cx.lineWidth = 1; } }
    if (!b.on) { cx.fillStyle = 'rgba(30,30,30,.6)'; cx.fillRect(ox, oy, BS, BS); cx.fillStyle = '#fff'; cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.fillText('꺼짐', ox + BS / 2, oy + BS / 2 + 5); cx.textAlign = 'left'; }
    cx.globalAlpha = 1;
    labels.push([b.type || (BUILD[b.kind].name || b.kind), ox + BS / 2, oy + BS + 14]);
    if (!b.done) { cx.fillStyle = '#000'; cx.fillRect(ox + 6, oy + BS - 12, BS - 12, 6); cx.fillStyle = '#ffcc00'; cx.fillRect(ox + 6, oy + BS - 12, (BS - 12) * b.prog, 6); }
    if (b.up) { cx.fillStyle = '#000'; cx.fillRect(ox + 6, oy + BS - 12, BS - 12, 6); cx.fillStyle = '#7fd0ff'; cx.fillRect(ox + 6, oy + BS - 12, (BS - 12) * (1 - b.up.left / b.up.total), 6); }
    if (b.hp < b.max) hpBar(ox + 6, oy - 6, BS - 12, b.hp / b.max, 4); // 다친 건물만 체력 막대
    if (sel && sel.k === 'bld' && (sel.ids ? sel.ids.includes(b.id) : sel.id === b.id)) ring(ox + BS / 2, oy + BS / 2 + 10, 52, 44);
    } });
  }
  // 타워
  for (const t of G.towers) {
    const p = towerPos(t);
    if (!inView(p.x, p.y + 24) || t.side === AI && !visible(p.x, p.y)) continue;
    things.push({ y: p.y + 24, f: () => {
    const tim = spr(t.built ? 'b_망루' : 'b_tower_' + Math.min(3, (G.sides[piOf(t)].twLv || 0) >> 1), t.side); // 그림은 두 단계마다(4장)
    if (tim) drawSpr(tim, p.x, p.y + 24, 86, !!t.side);
    else {
      cx.fillStyle = '#2a2a2a'; cx.fillRect(p.x - 16, p.y - 16, 32, 32);
      cx.fillStyle = t.side ? '#b9382c' : '#2f73c8'; cx.fillRect(p.x - 11, p.y - 30, 22, 38);
      cx.fillStyle = '#ddd'; cx.fillRect(p.x - 14, p.y - 34, 28, 6);
    }
    hpBar(p.x - 16, p.y - 68, 32, t.hp / t.max);
    if (sel && sel.k === 'tower' && sel.id === t.id) ring(p.x, p.y + 6, 26, 22);
    } });
  }
  // 일꾼: 건물 · 타워와 같은 y 순서 줄에(건물 앞이면 위에, 뒤면 가려짐)
  for (const w of G.workers) {
    if (!inView(w.x, w.y + 14) || w.side === AI && !visible(w.x, w.y)) continue;
    things.push({ y: w.y + 14, f: () => {
    const wim = spr(`w_${w.inv ? 'inventor' : 'worker'}_${w.era}`, w.side);
    if (wim) drawSpr(wim, w.x, w.y + 14, 72, (w.tx != null ? w.tx < w.x : !!w.side));
    else { cx.fillStyle = w.inv ? '#b070d0' : w.side ? '#e0a080' : '#d8c070'; cx.beginPath(); cx.arc(w.x, w.y, w.era ? 11 : 9, 0, 7); cx.fill(); }
    if (wim) {} else if (w.inv) { cx.fillStyle = '#fff'; cx.font = 'bold 10px sans-serif'; cx.textAlign = 'center'; cx.fillText('발', w.x, w.y + 4); cx.textAlign = 'left'; } // 발명가
    else { cx.fillStyle = '#6b4a2a'; cx.fillRect(w.x + 5, w.y - 10, 3, 14); } // 일꾼 망치
    if (sel && sel.k === 'workers' && sel.ids.includes(w.id)) ring(w.x, w.y + 12, wim ? 24 : 14, wim ? 14 : 10);
    } });
  }
  things.sort((a, b) => a.y - b.y); for (const t of things) t.f();
  cx.font = 'bold 11px sans-serif'; cx.textAlign = 'center'; cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.75)'; cx.fillStyle = '#fff';
  for (const [nm, x, y] of labels) { cx.strokeText(nm, x, y); cx.fillText(nm, x, y); }
  cx.textAlign = 'left'; cx.lineWidth = 1;
  // 유닛
  const now = performance.now();
  const vu = []; // 화면 안 · 보이는 유닛만 골라 아래쪽이 위에 오게(위치는 한 번만 계산)
  for (const u of G.units) { const p = unitPos(u); if (inView(p.x, p.y + 10) && !(u.side === AI && !visible(p.x, p.y))) vu.push([p.y, u, p]); }
  vu.sort((a, b) => a[0] - b[0]);
  for (const [, u, p] of vu) {
    const d = U[u.type];
    const prev = hpPrev.get(u.id); if (prev !== undefined && u.hp < prev) flash.set(u.id, now); hpPrev.set(u.id, u.hp);
    const hit = now - (flash.get(u.id) || 0) < 90, uim = spr('u_' + u.type, u.side);
    if (uim) u.top = drawUnit(u, d, uim, p, now, hit);
    else {
      cx.fillStyle = hit ? '#fff' : u.side ? ['#ffb3a8', '#ff8a7a', '#ff6a58', '#f04a38', '#dc3626', '#c92a1b', '#a51d10', '#8a160c', '#6d0f06'][d.tier] : ['#c2e0ff', '#8ec2ff', '#62aaff', '#3f92f6', '#2f7ce4', '#1b62c9', '#124aa0', '#0e3d88', '#0a2f6c'][d.tier]; // 단계가 오를수록 짙게
      shape(d, p.x, p.y, cx.fillStyle, 1.3);
    }
    if (uim) hpBar(p.x - 13, u.top - 5, 26, u.hp / d.hp); else hpBar(p.x - 9, p.y - 14, 18, u.hp / d.hp);
    { const ic = kindCv(d); if (ic) cx.drawImage(ic, uim ? p.x - 35 : p.x - 30, (uim ? u.top - 5 : p.y - 14) - 10, 20, 20); } // 종류 아이콘: 체력 막대 왼쪽
    if (sel && sel.k === 'unit' && sel.id === u.id) ring(p.x, p.y + 8, uim ? 24 : 14, uim ? 14 : 10);
  }
  if (hpPrev.size > 3000) hpPrev.clear();
  drawGhosts(now);
  // 투사체: 공격 타입마다 모양이 다름(화살 · 총알 줄 · 포탄 · 미사일 · 불) — 맞은 자리에 이펙트. 범위 공격은 떨어질 자리에 원
  for (const sh of G.shots) {
    const k = Math.min(1, sh.t / sh.dur), to = sh.aoe || !sh.tgt.type ? sh.to : (sh.tgt.hp > 0 ? unitWorld(sh.tgt) : sh.to);
    const p = lerp(sh.from, to, k), arc = sh.aoe ? Math.sin(k * Math.PI) * 40 : 0;
    if (!inView(p.x, p.y) || sh.side === AI && !visible(p.x, p.y)) continue;
    const atk = sh.type && U[sh.type] ? U[sh.type].atk : sh.atk || 'arrow'; // 타워 · 도시: 쏠 때 정해 둔 모양
    const big = !!sh.aoe || ['shell', 'blast', 'missile'].includes(atk);
    if (k > 0.92 && !sh.fxd && sh.aoeLen) for (let i = 0; i < 6; i++) fxAdd('explosion', to.x + (i / 5 - 0.5) * 2 * sh.aoeLen * PX, to.y - 16 + ((i * 37) % 5 - 2) * sh.aoe * PX * 0.3, 64); // 다연장: 띠를 따라 여러 발
    if (k > 0.92 && !sh.fxd) { sh.fxd = 1; fxAdd(big ? 'explosion' : atk === 'fire' ? 'hit_fire' : atk === 'arrow' || atk === 'thrust' ? 'hit_normal' : 'hit_steel', to.x, to.y - 16, big ? 48 + (sh.aoe || 0) * PX * 1.2 : 34); }
    cx.save(); cx.translate(p.x, p.y - 20 - arc); cx.rotate(Math.atan2(to.y - sh.from.y - Math.cos(k * Math.PI) * arc * 2, to.x - sh.from.x));
    if (atk === 'arrow' || atk === 'thrust') { line([-10, 0, 8, 0], 2, '#efe6cc'); line([8, 0, 4, -2.5], 1.5, '#efe6cc'); line([8, 0, 4, 2.5], 1.5, '#efe6cc'); }
    else if (['shot', 'bullet', 'auto', 'snipe', 'ap'].includes(atk)) line([-12, 0, 4, 0], atk === 'ap' ? 3 : 2, '#ffe680');
    else if (atk === 'missile') { line([-26, 0, -7, 0], 5, 'rgba(255,255,255,.45)'); line([-7, 0, 7, 0], 3.5, '#e4e4e4'); line([-9, 0, -6, 0], 4, '#ff9a3a'); }
    else if (atk === 'fire') { cx.fillStyle = '#ff7a1a'; cx.beginPath(); cx.arc(0, 0, 6, 0, 7); cx.fill(); cx.fillStyle = '#ffe680'; cx.beginPath(); cx.arc(1, 0, 3, 0, 7); cx.fill(); }
    else { cx.fillStyle = '#2a211a'; cx.beginPath(); cx.arc(0, 0, sh.aoe ? 6 : 4, 0, 7); cx.fill(); }
    cx.restore();
    if (sh.aoe && k > 0.85) { cx.strokeStyle = 'rgba(255,160,60,.6)'; cx.beginPath(); if (sh.aoeLen) cx.ellipse(sh.to.x, sh.to.y, sh.aoeLen * PX, sh.aoe * PX, 0, 0, 7); else cx.arc(sh.to.x, sh.to.y, sh.aoe * PX, 0, 7); cx.stroke(); }
  }
  drawFx(now);
  if (order) { const k = (performance.now() - order.t) / (order.fix ? 800 : 450); if (k >= 1) order = null; else { cx.strokeStyle = order.fix ? `rgba(255,220,70,${1 - k})` : `rgba(90,255,90,${1 - k})`; cx.lineWidth = order.fix ? 4 : 2; cx.beginPath(); const r = order.fix ? 60 : 22; cx.ellipse(order.x, order.y, r * (1 - k * 0.6), r * 0.5 * (1 - k * 0.6), 0, 0, 7); cx.stroke(); cx.lineWidth = 1; } } // 명령 내린 자리(수리는 대상 위 노란 큰 고리)
  // 수리 상태(12-10 사용자: 수리 명령이 들어갔는지 알기 힘듦): 가는 동안 점선, 대상 위에 「수리 중」 · 「맞는 중 — 수리 멈춤」
  { const shown = new Set();
    for (const w of G.workers) { if (piOf(w) !== ME || !w.fix) continue; const p = fixPos(w.fix); if (!p) continue; const going = w.tx != null;
      if (going) { cx.strokeStyle = 'rgba(255,220,70,.8)'; cx.lineWidth = 2; cx.setLineDash([7, 6]); cx.beginPath(); cx.moveTo(w.x, w.y); cx.lineTo(p.x, p.y); cx.stroke(); cx.setLineDash([]); cx.lineWidth = 1; }
      const key = w.fix.k + (w.fix.id || ''), prev = shown.has(key); if (prev && going) continue; shown.add(key);
      const txt = going ? '수리하러 가는 중' : w.wait ? '맞는 중 — 수리 멈춤' : '수리 중', col = going ? '#ffe36a' : w.wait ? '#ff6a5a' : '#7dff8a';
      cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.8)'; cx.strokeText(txt, p.x, p.y - p.top); cx.fillStyle = col; cx.fillText(txt, p.x, p.y - p.top); cx.textAlign = 'left'; cx.lineWidth = 1; } }
  // 짓기 자리 미리 보기
  if (placing && mouse.in && mouse.y >= 0 && mouse.y <= VH) {
    const p = snap(toWorld(mouse)), ok = !placeOk(G, ME, placing, p.x, p.y);
    const ft = foot(placing, p.x, p.y); // 랜드마크는 4×4칸
    cx.fillStyle = ok ? 'rgba(80,255,80,.35)' : 'rgba(255,60,60,.35)'; cx.fillRect(ft.x0, ft.y0, ft.x1 - ft.x0, ft.y1 - ft.y0);
    cx.strokeStyle = ok ? '#5f5' : '#f55'; cx.strokeRect(ft.x0, ft.y0, ft.x1 - ft.x0, ft.y1 - ft.y0);
  }
  cx.restore();
  // 안개: 지금 보이는 곳만 밝게 — 0.1초마다만 다시 만듦(후반에 시야가 많아 매 장면은 무거움). 화면을 움직이면 바로
  let fogNew = false;
  if (performance.now() - fogT > 100 || cam.x !== fogCam.x || cam.y !== fogCam.y) { fogT = performance.now(); fogCam.x = cam.x; fogCam.y = cam.y; fogNew = true;
  fx.globalCompositeOperation = 'source-over'; fx.clearRect(0, 0, VW, VH); fx.fillStyle = 'rgba(0,0,0,.62)'; fx.fillRect(0, 0, VW, VH);
  fx.globalCompositeOperation = 'destination-out';
  for (const s of vis) { const gr = fx.createRadialGradient(s.x - cam.x, s.y - cam.y, s.r * 0.7, s.x - cam.x, s.y - cam.y, s.r); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); fx.fillStyle = gr; fx.beginPath(); fx.arc(s.x - cam.x, s.y - cam.y, s.r, 0, 7); fx.fill(); }
  }
  blit(fog, 0, 0, VW, VH, 0, 0, VW, VH, fogNew);
  if (GLR) GLR.end();
  if (drag) { cx.strokeStyle = '#3f3'; cx.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0); }
  $('over').style.display = G.over ? 'flex' : 'none';
  if (G.over && $('over').dataset.w !== String(G.over.winner)) { $('over').dataset.w = G.over.winner; $('over').innerHTML = `<div style="display:flex;flex-direction:column;align-items:center">${G.over.winner === ME ? '승리' : '패배'}<span class="tb" onclick="showTitle(false)">메뉴로</span></div>`; }
}
const snap = p => ({ x: Math.round((p.x - BS / 2) / GRID) * GRID, y: Math.round((p.y - BS / 2) / GRID) * GRID });
// ── 임시 그림(12-09 사용자: 그림 뽑기 전까지 종류가 구별되게) — 몸은 편 색, 무기 · 생김새는 흰 선 ──
function line(pts, w = 2, col = '#fff') { cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); cx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) cx.lineTo(pts[i], pts[i + 1]); cx.stroke(); cx.lineWidth = 1; }
function kindOf(d) { // 유닛 모양 갈래
  if (d.ship) return 'ship'; if (d.air) return 'air'; if (d.armor) return 'tank'; if (d.aa) return 'aa';
  if (d.role === 'siege') return d.tier >= 5 || d.atk === 'shell' && d.tier === 4 ? 'cannon' : 'catapult';
  if (d.cav) return d.rng > 60 ? 'hcav' : 'cav';
  if (d.gun) return 'gun'; if (d.role === 'ranged') return 'bow';
  if (d.line === 'spear' || d.role === 'pike') return 'spear'; if (d.line === 'barb') return 'axe';
  return 'sword';
}
function shape(d, x, y, body = cx.fillStyle, s = 1) {
  const k = kindOf(d), o = '#fff', dark = 'rgba(0,0,0,.55)';
  cx.save(); cx.translate(x, y); cx.scale(s, s); cx.fillStyle = body;
  const disc = r => { cx.beginPath(); cx.arc(0, 0, r, 0, 7); cx.fill(); cx.strokeStyle = dark; cx.stroke(); };
  if (k === 'ship') {
    cx.beginPath(); cx.moveTo(-16, -2); cx.lineTo(16, -2); cx.lineTo(10, 8); cx.lineTo(-10, 8); cx.fill(); cx.strokeStyle = dark; cx.stroke();
    if (d.tier >= 5) { cx.fillStyle = '#444'; cx.fillRect(-3, -12, 6, 10); cx.fillStyle = '#ccc'; cx.fillRect(-10, -7, 6, 5); } // 증기선 · 군함: 굴뚝 · 함교
    else { line([0, -2, 0, -18], 2, '#6b4a2a'); cx.fillStyle = o; cx.beginPath(); cx.moveTo(1, -17); cx.lineTo(11, -6); cx.lineTo(1, -5); cx.fill(); } // 돛
  } else if (k === 'air') {
    cx.beginPath(); cx.ellipse(0, -10, 3.5, 13, 0, 0, 7); cx.fill();              // 몸통
    cx.beginPath(); cx.moveTo(-15, -10); cx.lineTo(15, -10); cx.lineTo(13, -5); cx.lineTo(-13, -5); cx.fill(); // 날개
    cx.fillRect(-6, 0, 12, 3);                                                     // 꼬리 날개
    cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(0, 10, 9, 3, 0, 0, 7); cx.fill(); // 그림자
  } else if (k === 'tank') {
    cx.fillStyle = '#333'; cx.fillRect(-13, -9, 26, 4); cx.fillRect(-13, 5, 26, 4); // 궤도
    cx.fillStyle = body; cx.fillRect(-11, -6, 22, 12); cx.strokeStyle = dark; cx.strokeRect(-11, -6, 22, 12);
    disc(5); line([4, 0, 17, 0], 3, '#ddd');                                       // 포탑 · 포
  } else if (k === 'catapult' || k === 'cannon') {
    cx.fillRect(-11, -4, 22, 7); cx.strokeStyle = dark; cx.strokeRect(-11, -4, 22, 7);
    cx.fillStyle = '#3a2a1a'; for (const wx of [-8, 8]) { cx.beginPath(); cx.arc(wx, 5, 4, 0, 7); cx.fill(); } // 바퀴
    if (k === 'cannon') line([-4, -1, 15, -9], 4, '#ddd');                        // 포신
    else { line([-6, 0, 9, -14], 2.5, '#c8a060'); cx.fillStyle = '#c8a060'; cx.beginPath(); cx.arc(9, -14, 3, 0, 7); cx.fill(); } // 던지는 팔
  } else if (k === 'cav' || k === 'hcav') {
    cx.beginPath(); cx.ellipse(0, 3, 12, 6, 0, 0, 7); cx.fill(); cx.strokeStyle = dark; cx.stroke(); // 말 몸
    cx.beginPath(); cx.ellipse(12, -3, 4, 3, -0.6, 0, 7); cx.fill();               // 말 머리
    cx.fillStyle = '#e8d8b0'; cx.beginPath(); cx.arc(-1, -5, 4.5, 0, 7); cx.fill(); // 탄 사람
    if (k === 'hcav') { cx.strokeStyle = o; cx.lineWidth = 1.8; cx.beginPath(); cx.arc(-5, -5, 7, -1.2, 1.2); cx.stroke(); cx.lineWidth = 1; }
    else line([-2, -6, 16, -14], 2, o);                                             // 창 · 칼
  } else {
    disc(8);
    if (k === 'sword') { line([-5, 6, 9, -10], 2.5, o); line([-1, -2, 4, 3], 2, o); }
    else if (k === 'axe') { line([-6, 7, 7, -8], 2, '#c8a060'); cx.fillStyle = o; cx.beginPath(); cx.moveTo(4, -11); cx.lineTo(12, -6); cx.lineTo(7, -3); cx.fill(); }
    else if (k === 'spear') { line([2, 12, 2, -16], 2, '#c8a060'); cx.fillStyle = o; cx.beginPath(); cx.moveTo(2, -21); cx.lineTo(5, -14); cx.lineTo(-1, -14); cx.fill(); }
    else if (k === 'bow') { cx.strokeStyle = o; cx.lineWidth = 2; cx.beginPath(); cx.arc(2, 0, 11, -1.1, 1.1); cx.stroke(); line([7, -10, 7, 10], 1, o); }
    else if (k === 'gun') line([-8, 2, 15, -3], 3, '#222');
    else if (k === 'aa') { line([-3, 0, 3, -17], 2.5, '#ddd'); line([3, 0, 9, -17], 2.5, '#ddd'); }
  }
  cx.restore();
}
// 건물 그림: 판 위에 종류마다 다른 생김새 + 아래 이름
function bldArt(b, s, x, y) {
  const c = BUILD[b.kind], m = BS / 2, X = x + m, Y = y + m, team = SIDE_COL[s.i], wood = '#7a5530', stone = '#b8b0a0', roof = s.i ? '#8a2a22' : '#2a4f8a';
  const box = (x0, y0, w, h, col) => { cx.fillStyle = col; cx.fillRect(X + x0, Y + y0, w, h); cx.strokeStyle = 'rgba(0,0,0,.5)'; cx.strokeRect(X + x0, Y + y0, w, h); };
  const tri = (x0, y0, w, h, col) => { cx.fillStyle = col; cx.beginPath(); cx.moveTo(X + x0, Y + y0 + h); cx.lineTo(X + x0 + w / 2, Y + y0); cx.lineTo(X + x0 + w, Y + y0 + h); cx.fill(); };
  if (c.cat === 'prod') {
    if (b.kind === '갤리선') { // 부두: 나무 잔교 + 기둥
      cx.fillStyle = wood; cx.fillRect(x + 6, y + 18, BS - 12, 30); cx.strokeStyle = '#4a3018';
      for (let i = 1; i < 7; i++) { cx.beginPath(); cx.moveTo(x + 6 + i * 10, y + 18); cx.lineTo(x + 6 + i * 10, y + 48); cx.stroke(); }
      cx.fillStyle = '#4a3018'; for (const px of [10, 36, 62]) cx.fillRect(x + px, y + 48, 6, 10);
    } else if (b.kind === '노포') { box(-30, -8, 60, 30, wood); tri(-34, -26, 68, 18, roof); cx.fillStyle = '#3a2a1a'; cx.fillRect(X - 10, Y + 6, 20, 16); } // 공방: 넓은 창고
    else { box(-26, -6, 52, 28, stone); tri(-30, -26, 60, 20, roof); cx.fillStyle = '#3a2a1a'; cx.fillRect(X - 6, Y + 8, 12, 14); line([X + 22, Y - 6, X + 22, Y - 32], 2, '#ddd'); cx.fillStyle = team; cx.fillRect(X + 23, Y - 32, 12, 8); } // 양성소: 집 + 깃발
    if (b.type) shape(U[b.type], X - 20, Y + 10, team, 0.8); // 나오는 유닛을 앞에
  } else if (b.kind === '농장') {
    cx.fillStyle = '#6f8a2a'; cx.fillRect(x + 6, y + 10, BS - 12, BS - 20);
    for (let i = 0; i < 6; i++) line([x + 10, y + 16 + i * 9, x + BS - 10, y + 16 + i * 9], 3, '#9a7a3a');
    box(14, -30, 18, 16, wood); tri(12, -42, 22, 12, roof);
  } else if (c.cat === 'lib') { // 연구: 기둥 셋 + 지붕 + 책
    box(-28, 14, 56, 8, stone); tri(-30, -30, 60, 14, stone);
    for (const px of [-22, -4, 14]) box(px, -16, 8, 30, '#ddd');
    cx.fillStyle = '#8a5a2a'; cx.fillRect(X - 8, Y + 24, 16, 8);
  } else if (c.cap) { // 금고 · 은행 · 증권거래소: 금 기둥 건물 + 동전
    box(-28, -14, 56, 36, '#d8c890'); tri(-30, -30, 60, 16, '#a88a3a');
    cx.fillStyle = '#ffd34a'; cx.beginPath(); cx.arc(X, Y + 4, 10, 0, 7); cx.fill(); cx.fillStyle = '#7a5a10'; cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.fillText('$', X, Y + 9);
  } else if (b.kind === '무역항') { // 닻
    box(-28, -10, 56, 32, '#5a7a9a'); cx.strokeStyle = '#fff'; cx.lineWidth = 3; cx.beginPath(); cx.arc(X, Y + 2, 11, 0.2, Math.PI - 0.2); cx.stroke(); cx.lineWidth = 1;
    line([X, Y - 16, X, Y + 13], 3); line([X - 7, Y - 10, X + 7, Y - 10], 3);
  } else if (b.kind === '관청') { box(-26, -6, 52, 28, stone); cx.fillStyle = roof; cx.beginPath(); cx.arc(X, Y - 6, 18, Math.PI, 0); cx.fill(); line([X, Y - 24, X, Y - 34], 2); } // 둥근 지붕
  else if (b.kind === '곡창') { for (const px of [-20, 4]) { box(px, -14, 16, 36, '#c8b070'); cx.fillStyle = '#8a6a2a'; cx.beginPath(); cx.arc(X + px + 8, Y - 14, 8, Math.PI, 0); cx.fill(); } } // 사일로 둘
  else if (c.cat === 'watch') { box(-10, -24, 20, 46, stone); for (const px of [-12, -4, 4]) box(px, -32, 6, 8, stone); }
  else if (c.cat === 'landmark') { // 랜드마크: 금빛 받침 + 종류별 생김새
    cx.fillStyle = '#6a5520'; cx.fillRect(x + 4, y + 4, BS - 8, BS - 8);
    const k = c.kind;
    if (/^연구/.test(k)) { box(-24, -4, 48, 26, '#e8dcc0'); cx.fillStyle = '#d0b050'; cx.beginPath(); cx.arc(X, Y - 4, 18, Math.PI, 0); cx.fill(); }
    else if (/^타워/.test(k)) { box(-12, -30, 24, 52, '#a8a090'); for (const px of [-14, -5, 4]) box(px, -38, 7, 8, '#a8a090'); }
    else if (/^골드/.test(k)) { for (let i = 0; i < 4; i++) { cx.fillStyle = '#ffd34a'; cx.beginPath(); cx.ellipse(X, Y + 16 - i * 9, 18, 6, 0, 0, 7); cx.fill(); cx.strokeStyle = '#7a5a10'; cx.stroke(); } }
    else if (/^인첸트/.test(k)) { cx.fillStyle = '#ffd34a'; cx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 10 : 26, a = i * Math.PI / 5 - Math.PI / 2; cx.lineTo(X + Math.cos(a) * r, Y + Math.sin(a) * r); } cx.fill(); }
    else if (/^주변/.test(k)) { box(-14, -10, 28, 32, '#e8dcc0'); cx.strokeStyle = '#7fffd0'; cx.lineWidth = 2; cx.beginPath(); cx.arc(X, Y, 30, 0, 7); cx.stroke(); cx.lineWidth = 1; }
    else { cx.fillStyle = '#e0c060'; cx.beginPath(); cx.moveTo(X - 30, Y + 24); cx.lineTo(X, Y - 30); cx.lineTo(X + 30, Y + 24); cx.fill(); cx.strokeStyle = '#7a5a10'; cx.stroke(); } // 상시: 피라미드
    cx.strokeStyle = '#ffd34a'; cx.lineWidth = 3; cx.strokeRect(x + 4, y + 4, BS - 8, BS - 8); cx.lineWidth = 1;
  } else box(-24, -16, 48, 38, stone);
  if (b.lv > 1) { cx.fillStyle = '#ffd34a'; cx.font = 'bold 12px sans-serif'; cx.textAlign = 'right'; cx.fillText('Lv' + b.lv, x + BS - 4, y + 14); cx.textAlign = 'left'; }
}
// 도시: 성벽(톱니) + 가운데 큰 성
function cityArt(s, p) {
  const im = spr('b_city_' + s.era, s.team); // 시대마다 도시 그림(12-10)
  if (im) { drawSpr(im, p.x, p.y + 95, 290, !!s.team); return; }
  const team = SIDE_COL[s.team], wall = '#a8a090';
  cx.fillStyle = wall; cx.fillRect(p.x - 80, p.y - 70, 160, 140); cx.strokeStyle = '#555'; cx.strokeRect(p.x - 80, p.y - 70, 160, 140);
  cx.fillStyle = '#8a8070'; for (let i = 0; i < 9; i++) cx.fillRect(p.x - 80 + i * 19, p.y - 80, 10, 10);
  for (const [dx, dy] of [[-80, -70], [80, -70], [-80, 70], [80, 70]]) { cx.fillStyle = wall; cx.beginPath(); cx.arc(p.x + dx, p.y + dy, 16, 0, 7); cx.fill(); cx.strokeStyle = '#555'; cx.stroke(); }
  cx.fillStyle = '#d8d0c0'; cx.fillRect(p.x - 36, p.y - 40, 72, 70); cx.fillStyle = team; cx.beginPath(); cx.moveTo(p.x - 44, p.y - 40); cx.lineTo(p.x, p.y - 78); cx.lineTo(p.x + 44, p.y - 40); cx.fill();
  cx.fillStyle = '#3a2a1a'; cx.beginPath(); cx.arc(p.x, p.y + 30, 14, Math.PI, 0); cx.fill(); cx.fillRect(p.x - 14, p.y + 30, 28, 0.1);
}
// 유닛이 지금 받는 버프(다 지은 랜드마크 · 둘레 효과) — 이름과 함께
function buffsOf(u) {
  const s = G.sides[piOf(u)], d = U[u.type], p = unitWorld(u), out = [], pc = m => Math.round((m - 1) * 100);
  for (const b of s.bld) {
    if (!b.done || b.cat !== 'landmark') continue;
    const c = BUILD[b.kind], x = c.fx, at = { x: b.wx + BS / 2, y: b.wy + BS / 2 }, nm = c.name || b.kind;
    for (const a of x.atk || []) if (matchF(d, a.f)) out.push(`${nm} 공격 +${pc(a.m)}%`);
    if (x.steal && matchF(d, x.steal.f)) out.push(`${nm} 흡혈 ${Math.round(x.steal.r * 100)}%`);
    if (x.avAll) out.push(`${nm} 방어 +${x.avAll}`);
    if (x.regen) out.push(`${nm} 회복 초당 ${Math.round(x.regen * 1000) / 10}%`);
    if (x.speed && !d.air && !d.ship) out.push(`${nm} 이동 +${pc(x.speed)}%`);
    if (x.landing && u.landed) out.push(`${nm} 상륙 회복`);
    for (const a of x.aura || []) {
      if (a.tower || !near(at, p, a.r)) continue;
      if (a.atk && matchF(d, a.atk.f)) out.push(`${nm} 둘레 공격 +${pc(a.atk.m)}%`);
      if (a.av) out.push(`${nm} 둘레 방어 +${a.av}`);
      if (a.rngAdd && d.rng > 60) out.push(`${nm} 둘레 사거리 +${a.rngAdd}`);
      if (a.heal && (!a.f || matchF(d, a.f))) out.push(`${nm} 둘레 초당 회복 ${a.heal}`);
    }
  }
  return out;
}
// 이 유닛의 공격이 잘 듣는 상대 · 이 유닛이 아픈 공격(ARM 표에서 1.5 이상 / 0.6 이하)
// 공격 · 방어 타입 칸(12-10 사용자: 워크처럼) — 마우스를 대면 tyTip 이 상세 설명을 띄운다
const TY_DESC = {
  slash: '칼 · 도끼. 갑옷이 얇을수록 잘 벱니다', thrust: '창 · 석궁. 어떤 갑옷에도 고르게 듭니다', crush: '철퇴 · 돌격 · 충각. 무거운 갑옷일수록 잘 듭니다',
  arrow: '활. 맨몸 · 가죽에 강하고 갑옷엔 약합니다', shot: '화승총 · 머스킷. 갑옷을 덜 가립니다', bullet: '소총. 사람 전반에 강합니다',
  auto: '기관총 · 기관포. 가벼운 상대와 항공기에 강합니다', snipe: '저격. 사람은 갑옷째로 잡지만 탈것 · 건물엔 거의 안 듭니다', shell: '대포. 건물 · 탈것에 강하고 사람엔 약합니다',
  blast: '폭탄 · 로켓. 보병에 강합니다', ap: '철갑탄 · 어뢰. 강철과 중갑을 뚫습니다', missile: '유도 미사일. 항공기 · 강철에 강합니다', fire: '불. 맨몸 · 중갑 · 목조를 태웁니다', tower: '타워 공격. 무엇에나 그대로 듭니다',
  none: '갑옷 없음 — 전사 · 궁수 · 절약형', leather: '가죽 갑옷 — 가벼운 보병 · 총병', mail: '사슬 갑옷 — 검병 · 초기 기병', plate: '판금 · 장갑 — 기사 · 근위대 · 장갑차',
  wood: '목조 — 나무 배 · 공성 기계 · 포 · 초기 항공기', steel: '중장갑 — 전차 · 자주포. 소총 · 기관총 · 칼은 고정 감소에 막힙니다', fort: '요새 — 건물 · 타워 · 도시',
  bronze: '청동 갑옷 — 고대 검병 · 창병 · 기병', scale: '비늘 갑옷 — 고대 중보병(군단병)', padded: '누비 갑옷 — 중세 궁수 · 가벼운 보병', uniform: '군복 — 산업 시대 총병', cuirass: '흉갑 — 근위대 · 흉갑기병', helmet: '철모 장구 — 줄 서서 싸우는 산업 시대 보병',
  ironclad: '철갑 — 초기 전차', ironhull: '철갑 선체 — 산업 시대 군함', fatigue: '야전복 — 현대 일반 보병', vest: '방탄복 — 현대 정예 보병. 총 · 파편을 덜 받고 저격 · 불에 약합니다', light: '경장갑 — 장갑차 · 오토바이 · 견인포', hull: '강철 선체 — 현대 군함', airframe: '기체 — 현대 항공기',
};
const tyBox = (kind, key, val, unit) => `<span data-ty="${kind}:${key}:${unit || ''}" style="display:inline-block;border:1px solid #6b5a2e;background:linear-gradient(#2a3448,#141a26);border-radius:3px;padding:1px 8px;margin-right:6px;cursor:help">${kind === 'atk' ? '⚔' : '🛡'} <b>${KO[key]}${val != null ? ' ' + val : ''}</b></span>`;
const pctCol = v => v >= 1.25 ? '#9f9' : v <= 0.75 ? '#f99' : '#ddd';
function tyTip(s) {
  const [kind, key, unit] = s.split(':'), u = unit && U[unit];
  const rows = (kind === 'atk' ? armsFor(u ? u.era : myEra()).map(a => [KO[a], ARM[key][a]]) : ATK_TYPES.map(k => [KO[k], ARM[k][key]]))
    .map(([n, v]) => `<span style="display:inline-block;width:50%;color:${pctCol(v)}">${n} ${Math.round(v * 100)}%</span>`).join('');
  let h = `<b>${kind === 'atk' ? '공격 타입' : '방어 타입'}: ${KO[key]}</b><br>${TY_DESC[key] || ''}<br><br>${kind === 'atk' ? '상대 방어 타입별 피해' : '받는 공격 타입별 피해'}<br>${rows}`;
  if (u && kind === 'atk') {
    const vs = u.vs ? Object.entries(u.vs).map(([k, m]) => `${{ cav: '기병', air: '공중', ship: '배', ranged: '원거리' }[k] || k} ×${m}`).join(' · ') : '';
    h += `<br><br>공격 <b>${u.dmg}</b> · 사거리 <b>${u.rng}</b> · ${u.cd}초마다${u.aoe ? ` · 범위 ${u.aoe}${u.aoeLen ? `(길게 ${u.aoeLen * 2})` : ''}` : ''}<br>공중 공격: <b>${canHitAir(u) ? '가능' : '불가'}</b>${u.minRng ? '<br><b>붙은 적이 있으면 못 쏩니다</b>(둘레 ' + u.minRng + ')' : ''}${vs ? `<br>특효: <b>${vs}</b>` : ''}`;
  }
  if (kind === 'arm' && ARM_FLAT[key]) h += `<br><br>고정 감소 <b>${ARM_FLAT[key]}</b> — 한 발마다 이만큼 먼저 뺍니다(이보다 약한 공격은 0)`;
  if (u && kind === 'arm' && u.ride) h += `<br><br>장갑차를 타고 옵니다: 장갑차 체력 <b>${u.ride.hp}</b>(${KO[u.ride.arm]})이 먼저 깎이고, 다 깎이면 내려서 싸웁니다`;
  if (u && kind === 'arm') h += `<br><br>방어 <b>${u.av}</b> = 받는 피해 <b>-${Math.round(0.06 * u.av / (1 + 0.06 * u.av) * 100)}%</b>`;
  return h;
}
function matchTxt(d) {
  const arms = armsFor(d.era), good = arms.filter(a => ARM[d.atk][a] >= 1.5), bad = arms.filter(a => ARM[d.atk][a] <= 0.6);
  const hurt = ATK_TYPES.filter(k => ARM[k][d.arm] >= 1.5), safe = ATK_TYPES.filter(k => ARM[k][d.arm] <= 0.6);
  const vs = d.vs ? Object.entries(d.vs).map(([k, m]) => `${{ cav: '기병', air: '공중', ship: '배', ranged: '원거리' }[k]} ×${m}`) : [];
  return `<span style="color:#9f9">센 상대: ${[...good.map(a => KO[a]), ...vs].join(' · ') || '-'}</span> · <span style="color:#f99">약한 상대: ${bad.map(a => KO[a]).join(' · ') || '-'}</span><br>` +
    `<span style="color:#f99">아픈 공격: ${hurt.map(k => KO[k]).join(' · ') || '-'}</span> · <span style="color:#9f9">버티는 공격: ${safe.map(k => KO[k]).join(' · ') || '-'}</span> <small>(상성표는 위 단추)</small>`;
}
// 상성표: 공격 타입 × 방어 타입 받는 피해 %
function armTable() {
  const arms = armsFor(myEra()), col = v => v >= 1.5 ? '#7f7' : v >= 1 ? '#ddd' : v > 0.6 ? '#fc6' : '#f77';
  const ex = k => [...new Set(Object.entries(U).filter(([, d]) => d.atk === k).map(([n]) => n))].slice(0, 3).join(' · ');
  const ea = a => [...new Set(Object.entries(U).filter(([, d]) => d.arm === a).map(([n]) => n))].slice(0, 3).join(' · ');
  return `<div style="background:#10141c;border:2px solid #8c7a45;padding:8px 16px;font-size:13px;max-width:1100px;max-height:700px;overflow:auto;box-sizing:border-box" data-a="armclose"><b style="font-size:17px;color:#e8d9a8">공격 · 방어 상성표</b> <small>(받는 피해 %, 누르면 닫힘)</small>
    <table style="border-collapse:collapse;margin-top:8px"><tr><th style="padding:1px 7px">공격 ↓ / 방어 →</th>${arms.map(a => `<th style="padding:1px 7px">${KO[a]}<br><small style="font-weight:normal;color:#999">${a === 'fort' ? '건물 · 타워' : ea(a)}</small></th>`).join('')}</tr>
    ${ATK_TYPES.map(k => `<tr><td style="padding:1px 7px;white-space:nowrap"><b>${KO[k]}</b> <small style="color:#999">${ex(k)}</small></td>${arms.map(a => `<td style="padding:1px 7px;text-align:center;color:${col(ARM[k][a])};font-size:14px">${Math.round(ARM[k][a] * 100)}%</td>`).join('')}</tr>`).join('')}</table>
    <div style="margin-top:8px;color:#bbb;font-size:12px">지금 시대와 다음 시대의 방어 타입만 보입니다 · 피해 = (공격 − 고정 감소) × 이 표 × (1 − 방어 %) — 고정 감소: ${arms.filter(a => ARM_FLAT[a]).map(a => KO[a] + ' ' + ARM_FLAT[a]).join(' · ') || '없음'} · 타워 공격은 무엇에나 100%<br>초록 = 잘 들음(150% 이상) · 빨강 = 거의 안 들음(60% 이하) · 이 밖에 창병은 기병에게 ×2.5, 대공은 공중에게 ×2.5, 기병은 원거리에게 ×1.8</div></div>`;
}
// ── 단축키 · 소리 · 알림 · 적 구성 · 유닛 나무 · 저장(12-09) ──
const HOTKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=']; // 명령 칸 12개(WASD 는 화면 이동이라 숫자 줄)
const foeTxt = types => { const c = {}; for (const t of types) c[t] = (c[t] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v}`).join(' · ') || '-'; };
function saveGame() { try { localStorage.setItem('civwar-save', JSON.stringify({ g: packGame(G), seen: [...seen] })); notify('저장했습니다'); } catch (e) { notify('저장하지 못했습니다', true); } }
function loadGame() {
  let j = null; try { j = localStorage.getItem('civwar-save'); } catch (e) {}
  if (!j) return notify('저장한 판이 없습니다', true);
  const o = JSON.parse(j); G = unpackGame(o.g); for (const s of G.sides) s.bld = s.bld.filter(b => BUILD[b.kind]); for (const k of Object.keys(G.marks)) if (!BUILD[k]) delete G.marks[k]; G.sides.forEach(recalcFx); // 없어진 랜드마크(12-10: 34 → 20) seen.clear(); for (const x of o.seen) seen.add(x);
  sel = null; placing = null; msgs.length = 0; hpWatch.clear(); lastTurn = G.turn; notify('불러왔습니다');
}
let AC = null; // 소리는 첫 클릭 뒤부터(브라우저 규칙)
addEventListener('pointerdown', () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} });
function beep(freq, dur = 0.12, type = 'sine', vol = 0.07, when = 0) {
  if (!AC) return;
  const o = AC.createOscillator(), gn = AC.createGain(), t = AC.currentTime + when;
  o.type = type; o.frequency.value = freq; gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(gn).connect(AC.destination); o.start(t); o.stop(t + dur);
}
// 소리(12-10): 몬스터 오픈월드에서 쓰던 CC0 곡 · 효과음(audio/*.mp3 — 출처는 하는 법 화면). 브라우저 규칙으로 첫 클릭 뒤부터 남
const SND = {}, sndT = {}, VOL = { m: 0.35, s: 0.6 }; try { Object.assign(VOL, JSON.parse(localStorage.getItem('civwar-vol') || '{}')); } catch (e) {}
function sfx(name, vol = 1, gap = 90) { // 같은 소리는 gap(ms) 안에 다시 내지 않음
  const now = performance.now(); if (!AC || !VOL.s || now - (sndT[name] || 0) < gap) return; sndT[name] = now;
  const a = (SND[name] = SND[name] || new Audio('audio/s_' + name + '.mp3')).cloneNode(); a.volume = Math.min(1, vol * VOL.s); a.play().catch(() => {});
}
let music = null, musicKey = '';
function setMusic(key) { // m_ = 되풀이 곡, j_ = 한 번
  if (key === musicKey) return; musicKey = key; if (music) music.pause(); music = null; if (!key) return;
  music = new Audio('audio/' + key + '.mp3'); music.loop = key[0] === 'm'; music.volume = VOL.m; if (AC && VOL.m) music.play().catch(() => {});
}
addEventListener('pointerdown', () => { if (music && music.paused && VOL.m) music.play().catch(() => {}); });
const FX_SND = { explosion: ['boom', 0.5, 160], hit_slash: ['hit', 0.3, 130], hit_normal: ['hit', 0.25, 130], hit_steel: ['shot', 0.3, 130] }; // 화면 안 이펙트에 붙는 소리
const glow = new Map(), bldState = new Map(); // 7) 완료 반응: 건물 id → 빛나기 시작한 때 · 지난 상태
const pings = [], hpWatch = new Map(); let lastTurn = 1, lastHit = 0, lastRaid = 0;
function watchAlerts(now) {
  if (G.turn !== lastTurn) { lastTurn = G.turn; sfx('coin', 0.8); } // 턴 정산: 동전 소리
  setMusic($('title').style.display === 'flex' ? 'm_menu' : G.over ? (G.over.winner === ME ? 'j_win' : 'm_lose') : ['m_ancient', 'm_medieval', 'm_industrial', 'm_modern'][G.sides[ME].era]);
  // 7) 내 건물의 완성 · 업그레이드 · 연구가 끝나면 소리 + 건물 둘레 금빛 고리(12-10: 글 한 줄로만 지나가 놓쳤음)
  const live = new Set();
  for (const b of G.sides[ME].bld) {
    live.add(b.id);
    const cur = [b.done ? 'D' : 'B', b.up ? 'U' : '', b.cur ? b.cur.key : ''].join('|'), prev = bldState.get(b.id); bldState.set(b.id, cur);
    if (!prev || prev === cur) continue;
    const [pd, pu, pc] = prev.split('|'), [cd, cu, cc] = cur.split('|');
    const built = pd === 'B' && cd === 'D', upped = pu === 'U' && !cu, learned = pc && pc !== cc;
    if (!built && !upped && !learned) continue;
    glow.set(b.id, now); sfx('done', 0.9, 250);
    if (built && b.cat !== 'landmark') notify('완성: ' + (BUILD[b.kind].name || b.kind)); // 랜드마크 · 연구는 sim 이 알림
    if (upped) notify('업그레이드 완료: ' + (b.type || BUILD[b.kind].name));
  }
  for (const id of bldState.keys()) if (!live.has(id)) { bldState.delete(id); glow.delete(id); sfx('crumble', 0.8, 400); } // 내 건물이 부서짐
  const mine = [...G.towers.filter(t => piOf(t) === ME).map(t => [t.id, t.hp, towerPos(t)]), ...G.sides[ME].bld.filter(b => b.done).map(b => [b.id, b.hp, { x: b.wx + BS / 2, y: b.wy + BS / 2 }]), ['base', G.sides[ME].baseHp, cityPos(G.sides[ME])]];
  for (const [id, hp, p] of mine) {
    const prev = hpWatch.get(id); hpWatch.set(id, hp);
    if (prev === undefined || hp >= prev - 0.5 || pings.some(q => q.id === id)) continue;
    pings.push({ id, x: p.x, y: p.y, t: now }); // 미니맵에 빨간 고리
    if (now - lastHit > 6000) { lastHit = now; beep(196, 0.15, 'square', 0.05); beep(196, 0.15, 'square', 0.05, 0.2); notify(id === 'base' ? '도시가 공격받고 있습니다' : '우리 건물 · 타워가 공격받고 있습니다', true); }
  }
  while (pings.length && now - pings[0].t > 3000) pings.shift();
  if (now - lastRaid > 12000 && G.units.some(u => u.side === AI && u.free)) { lastRaid = now; for (let i = 0; i < 3; i++) beep(i % 2 ? 330 : 440, 0.2, 'triangle', 0.08, i * 0.22); notify('적이 기지 안으로 들어왔습니다', true); }
}
// 유닛 나무: 갈래(줄) × 단계(칸). 금색 = 내 생산 건물이 뽑는 유닛 · 회색 = 아직 못 올림 · 아래 작은 글씨 = 다음 갈래
let treeTab = '검 · 창', treeUnit = null; // treeUnit: 나무에서 눌러 상세 정보를 띄운 유닛(12-11 사용자)
function showTree(tab) { if (tab) { treeTab = tab; treeUnit = null; } $('armtab').innerHTML = unitTree(); $('armtab').style.display = 'flex'; }
function showUnit(n) { treeUnit = treeUnit === n ? null : n; showTree(); }
// 유닛 상세: 수치 · 공격/방어 타입별 피해 · 같은 단계 상성 · 필요 기술 · 다음 갈래. 이미 있는 설명(tyTip · matchTxt · matchTip · unitTip)을 모아 보여 줌
function unitDetail(n) {
  const d = U[n], s = G.sides[ME], td = 'padding:1px 10px 1px 0', row = (k, v) => `<tr><td style="${td};color:#bbb">${k}</td><td style="${td}"><b>${v}</b></td></tr>`;
  const col = 'flex:1;min-width:0;padding:0 10px;border-left:1px solid #333', lock = unitLock(s, n);
  return `<div onclick="event.stopPropagation()" style="display:flex;margin:6px 0;padding:8px 2px;border:1px solid #8c7a45;background:#161b26;font-size:12px;line-height:1.5">
    <div style="${col};border-left:none"><b style="font-size:15px;color:#ffe36a">${kindIcon(d)} ${n}</b> <small>${(KIND[iconKind(d)] || [])[1] || ''} · ${d.tier}단계 · ${ERAS[d.era]}${d.air ? ' · 공중' : d.ship ? ' · 배' : ''}${d.cheap ? ' · 절약형' : ''}</small>
      <table style="border-collapse:collapse;margin-top:4px">${row('체력', d.hp) + row('방어', `${d.av} <small>(받는 피해 -${Math.round(0.06 * d.av / (1 + 0.06 * d.av) * 100)}%)</small>`) + row('공격', d.dmg) + row('쏘는 간격', d.cd + '초') + row('초당 피해', Math.round(d.dmg / d.cd * 10) / 10) + row('사거리', d.rng) + row('범위', d.aoe ? (d.aoeLen ? `${d.aoeLen * 2}×${d.aoe * 2}` : d.aoe) : '없음') + row('이동', d.spd) + row('공격 대상', TGT_KO[d.tgt]) + row('턴마다', d.n + '기 · 인구 ' + d.pop) + row('총비용', d.total)}</table>
      <div style="margin-top:4px;color:#bbb">${unitTip(n).split('<br>').slice(3).join('<br>')}${d.minRng ? '<br>붙은 적이 있으면 못 쏩니다' : ''}${d.ride ? `<br>장갑차를 타고 옵니다(장갑차 체력 ${d.ride.hp})` : ''}</div>
      <div style="margin-top:4px">${d.req ? `필요 기술: ${d.req.map(r => `<span style="color:${s.techs.includes(r) ? '#7a7' : '#c77'}">${r}</span>`).join(' · ')}<br>` : ''}${d.next ? `다음: ${d.next.map(k => `<span onclick="showUnit('${k}')" style="cursor:pointer;text-decoration:underline;color:#9cf">${k}</span>`).join(' · ')}` : '마지막 단계'}${lock ? `<br><span style="color:#c77">${lock}</span>` : ''}</div></div>
    <div style="${col}">${tyTip('atk:' + d.atk + ':' + n)}</div>
    <div style="${col}">${tyTip('arm:' + d.arm + ':' + n)}<br><br>${matchTxt(d)}<br>${matchTip(n)}</div></div>`;
}
function unitTree() {
  const s = G.sides[ME], mine = new Set(s.bld.filter(b => b.type).map(b => b.type)), LN = { sword: '검', spear: '창', bow: '활', cav: '기병', barb: '절약형', siege: '공성', air: '공중', shipA: '돌격함', shipB: '포격함', shipC: '특수함', shipAir: '모함(공중)' };
  const cell = (ln, t) => Object.entries(U).filter(([, d]) => d.line === ln && d.tier === t).map(([n, d]) => {
    const lock = unitLock(s, n), has = mine.has(n);
    return `<div onclick="event.stopPropagation();showUnit('${n}')" title="누르면 상세 정보" style="cursor:pointer;margin:2px 0;padding:2px 4px;border:${n === treeUnit ? '2px solid #9cf' : '1px solid ' + (has ? '#ffd34a' : '#333')};background:${n === treeUnit ? '#22304a' : '#161b26'}">${kindIcon(d)} <b style="color:${has ? '#ffd34a' : lock ? '#777' : '#eee'}">${n}</b>${d.air ? ' ✈' : ''} <small style="color:#8ab">${KO[d.atk]}/${KO[d.arm]}</small>` +
      (d.req ? `<br><small style="color:${d.req.every(r => s.techs.includes(r)) ? '#7a7' : '#c77'}">[${d.req.join(' · ')}]</small>` : '') + (d.next ? `<br><small style="color:#999">→ ${d.next.join(' · ')}</small>` : '') + '</div>';
  }).join('');
  const T = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], TABS = { '검 · 창': ['sword', 'spear'], '활': ['bow'], '기병 · 절약형': ['cav', 'barb'], '공성 · 공중': ['siege', 'air', 'shipAir'], '배': ['shipA', 'shipB', 'shipC'] };
  const tabs = Object.keys(TABS).map(k => `<span onclick="event.stopPropagation();showTree('${k}')" style="cursor:pointer;margin-right:6px;padding:3px 12px;border:1px solid #8c7a45;border-radius:3px;font-size:13px;color:${k === treeTab ? '#10141c' : '#e8d9a8'};background:${k === treeTab ? '#e8d9a8' : '#1c2438'}">${k}</span>`).join('');
  return `<div style="background:#10141c;border:2px solid #8c7a45;padding:10px 12px;font-size:11px;width:1270px;max-height:710px;overflow:auto;box-sizing:border-box"><b style="font-size:16px;color:#e8d9a8">유닛 나무</b> &nbsp;${tabs} <small>금색 = 지금 내 건물이 뽑는 유닛 · 회색 = 아직 못 올림 · [ ] 필요 기술(빨강 = 아직 없음) · → 다음 갈래 · ✈ 공중 · <b>유닛을 누르면 상세 정보</b> · 바깥을 누르면 닫힘<br>아이콘: ${Object.values(KIND).map(([i, n]) => i + ' ' + n).join(' · ')}</small>
    ${treeUnit && U[treeUnit] ? unitDetail(treeUnit) : ''}
    <table style="border-collapse:collapse;margin-top:6px;width:100%;table-layout:fixed"><tr><th style="width:46px"></th>${T.map(t => `<th style="color:#e8d9a8">${t}단계 <small>(${ERAS[TIER_ERA[t]]})</small></th>`).join('')}</tr>
    ${TABS[treeTab].map(ln => `<tr style="border-top:1px solid #333"><td style="color:#e8d9a8;font-weight:bold">${LN[ln]}</td>${T.map(t => `<td style="vertical-align:top;padding:2px">${cell(ln, t)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
function roundRect(x, y, w, h, r) { cx.beginPath(); cx.roundRect(x, y, w, h, r); }
function ring(x, y, rx, ry) { cx.strokeStyle = '#3f3'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(x, y, rx, ry * 0.5 + 4, 0, 0, 7); cx.stroke(); cx.lineWidth = 1; }
function hpBar(x, y, w, r, h = 3) {
  cx.fillStyle = '#000'; cx.fillRect(x, y, w, h);
  cx.fillStyle = r > 0.5 ? '#3f3' : r > 0.25 ? '#ec3' : '#e53'; cx.fillRect(x, y, w * Math.max(0, r), h);
}

// ── 미니맵 (누르면 그곳으로) ──
const MS = Math.min(230 / W, 156 / H), MOX = (230 - W * MS) / 2, MOY = (156 - H * MS) / 2; // 미니맵 배율(지도 비율 그대로) · 가운데 맞춤(12-10 사용자: 오른쪽에 빈 띠가 땅처럼 보였음)
let fogT = 0, miniT = 0; const fogCam = { x: -1, y: -1 };
function drawMini() {
  if (performance.now() - miniT < 150) return; miniT = performance.now(); // 미니맵은 0.15초마다
  mx.fillStyle = '#000'; mx.fillRect(0, 0, 230, 156); mx.save(); mx.translate(MOX, MOY);
  mx.fillStyle = '#1e3318'; mx.fillRect(0, 0, W * MS, H * MS);
  mx.fillStyle = '#10294d'; mx.fillRect(0, 0, W * MS, COAST * MS);
  for (const n of INLET) { mx.fillStyle = '#2b7a86'; mx.fillRect(n.x0 * MS, n.y0 * MS, (n.x1 - n.x0) * MS, (n.y1 - n.y0) * MS); }
  for (const i of ISLE) { mx.fillStyle = '#3d6a2a'; mx.fillRect(i.x0 * MS, i.y0 * MS, (i.x1 - i.x0) * MS, (i.y1 - i.y0) * MS); }
  for (const r of SHALLOW) { mx.fillStyle = '#2b7a86'; mx.fillRect(r.x0 * MS, r.y0 * MS, (r.x1 - r.x0) * MS, (r.y1 - r.y0) * MS); }
  mx.fillStyle = '#1d4f7a'; mx.fillRect((W / 2 - RIVER) * MS, COAST * MS, RIVER * 2 * MS, (H - COAST) * MS);
  for (const [x0, y0, x1, y1] of REGIONS) { mx.fillStyle = '#8a7350'; mx.fillRect(x0 * MS, y0 * MS, (x1 - x0) * MS, (y1 - y0) * MS); mx.fillStyle = '#3a3a30'; mx.fillRect(x0 * MS + 2, y0 * MS + 2, (x1 - x0) * MS - 4, (y1 - y0) * MS - 4); }
  for (const l of [1, 2]) { mx.fillStyle = '#7a6545'; mx.fillRect(LX0 * MS, (LY[l] - 30) * MS, (LX1 - LX0) * MS, 60 * MS); }
  for (const b of G.beacons) { mx.fillStyle = b.owner < 0 ? '#aaa' : SIDE_COL[b.owner]; mx.fillRect((LX0 + b.x * PX) * MS - 2, LY[b.lane] * MS - 2, 4, 4); }
  for (const s of G.sides) {
    if (s.team !== AI || seen.has('base' + s.i)) { const c = cityPos(s); mx.fillStyle = s.out ? '#666' : SIDE_COL[s.team]; mx.fillRect(c.x * MS - 5, c.y * MS - 5, 10, 10); if (s.i === ME) { mx.strokeStyle = '#fff'; mx.strokeRect(c.x * MS - 6, c.y * MS - 6, 12, 12); } }
    for (const b of s.bld) if (s.team !== AI || seen.has(b.id)) { mx.fillStyle = SIDE_COL[s.team]; mx.fillRect(b.wx * MS, b.wy * MS, 4, 4); }
  }
  for (const u of G.units) { const p = unitWorld(u); if (u.side === ME || visible(p.x, p.y)) { mx.fillStyle = u.side ? '#f66' : '#6cf'; mx.fillRect(p.x * MS - 1, p.y * MS - 1, 2, 2); } }
  for (const w of G.workers) if (piOf(w) === ME) { mx.fillStyle = '#ff0'; mx.fillRect(w.x * MS - 1, w.y * MS - 1, 2, 2); }
  for (const p of pings) if (Math.floor((performance.now() - p.t) / 250) % 2 === 0) { mx.strokeStyle = '#ff3030'; mx.lineWidth = 2; mx.beginPath(); mx.arc(p.x * MS, p.y * MS, 7, 0, 7); mx.stroke(); mx.lineWidth = 1; }
  mx.strokeStyle = '#fff'; mx.strokeRect(cam.x * MS, cam.y * MS, VW * MS, VH * MS); mx.restore();
}
let miniDown = false;
const miniGo = e => { const r = mini.getBoundingClientRect(); cam.x = ((e.clientX - r.left) / r.width * 230 - MOX) / MS - VW / 2; cam.y = ((e.clientY - r.top) / r.height * 156 - MOY) / MS - VH / 2; };
mini.addEventListener('mousedown', e => { miniDown = true; miniGo(e); });
addEventListener('mousemove', e => { if (miniDown) miniGo(e); });
addEventListener('mouseup', () => { miniDown = false; });

// ── 위 메뉴 줄 · 점수판 · 알림 ──
function renderTop() {
  const s = G.sides[ME];
  set('topbar', `<span class="mb" data-a="new">메뉴</span>${[[false, '일꾼', 'F8 · Tab'], [true, '발명가', 'F9']].map(([inv, nm, key]) => { const all = G.workers.filter(w => piOf(w) === ME && !!w.inv === inv).length, n = idleWorkers(inv).length; return `<span class="mb" data-a="${inv ? 'idleinv' : 'idle'}" title="${key} — 쉬는 ${nm}를 차례로 고름(쉬는 ${nm}가 없으면 모두 고름)" style="${n ? 'color:#ffe36a;border-color:#ffd34a' : all ? '' : 'opacity:.45'}">${nm} ${n}/${all}</span>`; }).join('')}<span class="mb" data-a="speed">속도 ×${speed}</span>
    <span class="mb" data-a="pause">${paused ? '계속' : '멈춤'}</span><span class="mb" data-a="arm">상성표</span><span class="mb" data-a="tree">유닛 나무</span><span class="mb" data-a="save">저장</span><span class="mb" data-a="load">불러오기</span><span class="mb" data-a="snd">소리 ${VOL.m ? '전부' : VOL.s ? '효과음' : '끔'}</span><span class="mb" data-a="q" title="누르면 화질을 낮춰 빨라집니다">화질 ${RESCAP === 2 ? "상" : RESCAP === 1.5 ? "중" : "하"}</span><span class="grow"></span>
    <div class="res"><span><i>금</i>${s.gold}</span><span><i>식량</i>${s.food}</span><span style="color:${popUsed(G, s) > popCap(s) ? '#ff4a3a' : 'inherit'}"><i>인구</i>${popUsed(G, s)}/${popCap(s)}</span></div>
    <span class="up">유지비 없음</span>`);
  const left = Math.max(0, Math.ceil(G.turnLen - G.t));
  set('timebox', `<span>Time</span><span style="color:${left <= 5 ? '#ff4a3a' : '#ffcc00'}">00:00:${String(left).padStart(2, '0')}</span>`);
}
function renderBoard() {
  const give = s => s.team === ME && s.i !== ME && !G.over ? ` <span class="give" data-give="${s.i}" title="이 플레이어에게 금 300 지원">+300</span>` : '';
  const row = (s, nm) => `<tr style="${s.out ? 'opacity:.45' : ''}"><td style="color:${SIDE_COL[s.team]}">${nm}${give(s)}</td><td>${s.gold}</td><td>${s.food}</td><td>${s.last ? s.last.gi : 0}</td><td>${s.total}</td><td>${ERAS[s.era]} ${s.techs.length}</td></tr>`;
  const own = [0, 0, 0]; for (const b of G.beacons) if (b.owner === ME) own[b.lane]++;
  const sec = Math.floor((G.turn - 1) * G.turnLen + G.t), hms = `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  set('board', `<div class="ttl">문명대전 시험판 – 서쪽 왕국</div><table>
    <tr><th>플레이어 이름</th><th>금</th><th>식량</th><th>최근수입</th><th>수입총계</th><th>테크</th></tr>
    ${G.sides.length > 2 ? [0, 2, 4, 1, 3, 5].map(i => row(G.sides[i], i === ME ? `나(${SEAT_NAME[G.sides[i].seat]})` : `${pname(G, i)}${G.sides[i].out ? ' ✕' : ''}`)).join('') : row(G.sides[0], '나') + row(G.sides[1], '컴퓨터')}
    <tr class="ex"><td>점령지</td><td colspan="5">해상 ${own[0]} · 중앙 ${own[1]} · 하단 ${own[2]}</td></tr>
    <tr class="ex"><td>총 진행 시간</td><td colspan="2">${hms}</td><td colspan="2">현재 턴</td><td>${G.turn}</td></tr></table>`);
}
$('board').addEventListener('click', e => { const el = e.target.closest('[data-give]'); if (!el) return; const err = giveGold(G, ME, +el.dataset.give, 300); if (err) notify(err, true); else sfx('coin', 0.6); }); // 같은 편에게 금 300
function renderMsgs() {
  const now = performance.now();
  set('msgs', msgs.filter(m => now - m.t < 8000).map(m => `<div class="${m.err ? 'err' : ''}" style="opacity:${now - m.t > 6500 ? 0.3 : 1}">${m.text}</div>`).join(''));
}
function set(id, html) { const e = $(id); if (e._h !== html) { e.innerHTML = html; e._h = html; } }

// ── 콘솔: 선택한 것의 정보 + 명령 카드 ──
const costTxt = c => `${c.g ? `금 ${c.g}` : ''}${c.f ? ` 식 ${c.f}` : ''}${c.pop ? ` 인 ${c.pop}` : ''}`;
// 같은 단계 유닛과의 상성(12-11 사용자: 올리기 전에 같은 단계의 누구에게 강한지 알려 주기) — 1:1 로 붙었을 때 서로를 잡는 빠르기의 비(공격 타입 · 방어 타입 · 장갑 · 특효 · 공중 여부)
// 올리기 전 · 뒤 수치 비교(12-11 사용자: 올리기 전에 범위 · 연사 속도도 보이게) — 오르면 초록, 내리면 빨강(쏘는 간격은 짧을수록 좋음)
const TGT_KO = { ground: '지상만', both: '지상 · 공중', air: '공중만' }; // 한쪽만 치는 유닛이 더 셈(data.js TGT_MULT)
function statDiff(from, to) { // 표로(12-11 사용자: 나열형이라 보기 불편)
  const a = U[from], b = U[to], col = (x, y, lowGood) => x === y ? '#bbb' : (y > x) !== !!lowGood ? '#7dff8a' : '#ff8a7a';
  const td = 'padding:1px 8px;text-align:right', row = (nm, x, y, c) => `<tr><td style="padding:1px 8px 1px 0;color:#bbb">${nm}</td><td style="${td}">${x}</td><td style="${td};color:${c};font-weight:bold">${y}</td></tr>`;
  const num = (nm, x, y, lowGood, unit = '') => row(nm, x + unit, y + unit + (x === y ? '' : ` <small>(${y > x ? '+' : ''}${Math.round((y - x) * 10) / 10})</small>`), col(x, y, lowGood));
  const dps = u => Math.round(u.dmg / u.cd * 10) / 10, ar = u => u.aoe ? (u.aoeLen ? `${u.aoeLen * 2}×${u.aoe * 2}` : u.aoe) : '없음';
  return `<table style="border-collapse:collapse;margin:4px 0;font-size:12px"><tr><th></th><th style="${td};color:#999;font-weight:normal">${kindIcon(a)} ${from}</th><th style="${td};color:#ffe36a">${kindIcon(b)} ${to}</th></tr>`
    + row('종류', kindName(a), kindName(b), kindName(a) === kindName(b) ? '#bbb' : '#ffe36a')
    + num('체력', a.hp, b.hp) + num('공격', a.dmg, b.dmg) + num('쏘는 간격', a.cd, b.cd, true, '초') + num('초당 피해', dps(a), dps(b)) + num('사거리', a.rng, b.rng)
    + row('범위', ar(a), ar(b), col(a.aoeLen || a.aoe || 0, b.aoeLen || b.aoe || 0)) + row('공격 대상', TGT_KO[a.tgt], TGT_KO[b.tgt], a.tgt === b.tgt ? '#bbb' : '#ffe36a') + row('공격 타입', KO[a.atk], KO[b.atk], a.atk === b.atk ? '#bbb' : '#ffe36a') + row('방어 타입', KO[a.arm], KO[b.arm], a.arm === b.arm ? '#bbb' : '#ffe36a') + '</table>';
}
function matchTip(n, tiers = [U[n].tier]) { // tiers: 견줄 단계들 — 올릴 때는 지금 단계와 올린 뒤 단계를 함께(12-11 사용자: 2단계로 올리면 1 · 2단계 상성)
  const a = U[n], kill = (x, y, yn) => (y.air && !canHitAir(x)) || (!y.air && x.airOnly) ? 0 : dmgTo(x, y.arm, y.av, yn) / x.cd / y.hp;
  return [...new Set(tiers)].map(tier => { const out = [];
    for (const [k, b] of Object.entries(U)) { if (k === n || b.tier !== tier || !!b.ship !== !!a.ship) continue;
      const g = kill(a, b, k), t = kill(b, a, n); out.push([k, t ? g / t : g ? 9 : 1]); }
    out.sort((x, y) => y[1] - x[1]);
    const good = out.filter(o => o[1] >= 1.3).slice(0, 4).map(o => o[0]), bad = out.filter(o => o[1] <= 0.77).slice(-4).reverse().map(o => o[0]);
    return `<br><small style="color:#999">${tier}단계 상대</small> <span style="color:#7dff8a">강함: ${good.join(' · ') || '없음'}</span> / <span style="color:#ff8a7a">약함: ${bad.join(' · ') || '없음'}</span>`; }).join('');
}
const unitTip = n => { const d = U[n]; return `공격 ${KO[d.atk]} · 방어 ${KO[d.arm]}<br>체력 ${d.hp} · 공격력 ${d.dmg} · 사거리 ${d.rng}<br>턴마다 ${d.n}기${d.style ? `<br>성격: <b>${d.style}</b>` : ''}${d.aoe ? `<br>범위 ${d.aoe}${d.aoeLen ? `(길게 ${d.aoeLen * 2})` : ''}` : ''}${d.cheap ? '<br>절약형: 약한 대신 올리는 값 25% 할인' : ''}${d.land ? `<br>상륙하면 ${d.land}` : ''}${d.airOnly ? '<br><b>공중만 공격</b>(땅 · 타워 · 건물은 못 때림)' : ''}${d.aoeAir ? '<br>범위 공격이 공중에도 들어감' : ''}${d.carrier ? `<br>모함: 턴마다 <b>${d.carrier}</b> 1기가 함께 나옴` : ''}`; };
const myWorkers = () => sel && sel.k === 'workers' ? sel.ids.map(id => G.workers.find(w => w.id === id)).filter(Boolean) : [];

function commands() {
  const s = G.sides[ME], cmds = [];
  if (!sel) return cmds;
  if (sel.k === 'workers') {
    const w0 = myWorkers()[0], inv = w0?.inv, we = w0 ? w0.era : 0; // 발명가는 그 시대 랜드마크만, 일꾼은 그 시대까지의 건물만
    for (const [k, c] of Object.entries(BUILD)) {
      if ((c.cat === 'landmark') !== !!inv) continue;
      if (inv ? c.era !== we : (c.era || 0) > we) continue;
      if (c.cat === 'lib' && c.libEra < s.era) continue; // 지난 시대 연구 건물은 숨김
      if (c.from) continue; // 은행 · 증권거래소는 새로 못 짓고 금고에서 바꿔 올림
      const need = (c.req || []).filter(t => !s.techs.includes(t)), cost = buildCost(s, k);
      const taken = c.cat === 'landmark' && G.marks[k] != null, building = c.cat === 'landmark' && s.bld.some(b => b.kind === k && !b.done);
      const one = c.cap && s.bld.find(b => BUILD[b.kind].cap); // 이자 건물은 하나만 — 있으면 단추를 끔
      const label = taken || one ? `✖ ${c.name}` : building ? `⌛ ${c.name}` : need.length ? `🔒 ${c.name}` : c.name;
      cmds.push({ icon: c.cat === 'prod' ? 'b_' + U[k].line + '_' + U[k].era : c.cat === 'landmark' ? 'm_' + k : 'b_' + k, label, sub: costTxt({ ...c, ...cost }), ok: !taken && !one && !building && !need.length && s.gold >= cost.g && s.food >= cost.f, act: () => { placing = k; return null; },
        tip: `<b>${c.name}</b>${c.kind ? ` <small>(${c.kind})</small>` : ''}<br>${c.desc}${taken ? `<br><br><b>이미 ${pname(G, G.marks[k])}이 지음</b>` : ''}${one ? `<br><br><b>이자 건물은 하나만 — 이미 ${BUILD[one.kind].name}이 있음(그 건물에서 바꿔 올리기)</b>` : ''}${need.length ? `<br><br><b>기술 필요: ${need.join(' · ')}</b>` : ''}${c.cat === 'prod' ? `<br><br>${unitTip(k)}` : ''}<br><br>` +
          (c.cat === 'landmark' ? `판 전체에 하나뿐 · 짓는 데 ${c.time}초. 상대가 먼저 완성하면 짓던 것은 자원을 돌려받고 취소됩니다` : '자리를 누르면 일꾼이 가서 짓습니다. 다른 일꾼을 오른쪽 클릭으로 붙이면 빨라지지만, 돕는 동안 금이 조금씩 더 나갑니다') });
    }
  } else if (sel.k === 'base' && sel.side === ME) {
    const wk = WORKERS[s.era], iv = INVENTORS[s.era], e = ERA_UP[s.era];
    cmds.push({ icon: 'w_worker_' + s.era, label: wk.name, sub: `금 ${wk.g}`, ok: s.gold >= wk.g, act: () => trainWorker(G, ME), tip: `<b>${wk.name}</b><br>랜드마크 말고 모든 건물을 짓습니다${wk.speed > 1 ? `<br>짓는 속도 ×${wk.speed}` : ''}` });
    cmds.push({ icon: 'w_inventor_' + s.era, label: iv.name, sub: `금 ${iv.g}`, ok: s.gold >= iv.g, act: () => trainWorker(G, ME, true), tip: `<b>${iv.name}</b><br>랜드마크만 짓습니다` });
    for (let o = 0; o < s.era; o++) { // 지난 시대 발명가도 뽑을 수 있음 — 둘째 줄에(그 시대 랜드마크는 그 시대 발명가만 지음)
      const v = INVENTORS[o], top = ERAS[o];
      cmds[4 + o] = { icon: 'w_inventor_' + o, label: v.name, sub: `금 ${v.g}`, ok: s.gold >= v.g, act: () => trainWorker(G, ME, true, o), tip: `<b>${v.name}</b><br>${top} 시대의 랜드마크를 짓습니다` };
    }
    if (e) {
      const err = canEraUp(G, ME);
      cmds[3] = { label: s.eraUp ? `⌛ ${ERAS[s.era + 1]}` : `${ERAS[s.era + 1]} 시대로`, sub: `금 ${e.g} · ${e.turns}턴`, ok: !err, act: () => eraUp(G, ME),
        tip: `<b>${ERAS[s.era + 1]} 시대로</b><br>${ERAS[s.era]} 기술을 ${e.needTechs}개 이상 익혀야 합니다(지금 ${eraTechs(s)}개)<br>${ERAS[s.era + 1]} 일꾼 · 발명가 · 건물 · 유닛이 열리고, 길 타워가 ${TOWER_ERA[s.era + 1].name}(으)로 바뀌며 도시 체력이 오릅니다${err ? `<br><br>${err}` : ''}` };
    }
  } else if (sel.k === 'bld' && sel.side === ME) {
    const list = selBlds(), b = list[0];
    if (!b) { sel = null; return cmds; }
    const xN = list.length > 1 ? ` ×${list.length}` : '';
    if (b.cat === 'prod' && b.done) {
      const ons = list.filter(x => x.on && !x.up), offs = list.filter(x => !x.on);
      if (ons.length) for (const n of U[b.type].next || []) { // 여럿이면 차례로, 돈이 모자라면 되는 만큼만
        const c = upCost(b, n, s), lock = unitLock(s, n);
        cmds.push({ icon: 'u_' + n, label: `${lock ? '🔒' : '→'} ${kindIcon(U[n])}${n}`, sub: `금 ${c}${ons.length > 1 ? ` ×${ons.length}` : ''}`, ok: !lock && s.gold >= c, act: () => applyAll(ons, x => upgrade(G, ME, x.id, n)),
          tip: `<b>${kindIcon(U[n])} ${n}(으)로 업그레이드</b> <small>(${ERAS[U[n].era]})</small>${statDiff(b.type, n)}${matchTip(n, [U[b.type].tier, U[n].tier])}<br>${UP_TIME[U[n].tier]}초 걸림 — 그동안 지금 유닛은 그대로 나옴<br>이미 나간 유닛은 그대로, 다음 턴부터 새 유닛이 나옵니다${ons.length > 1 ? `<br>고른 ${ons.length}채를 차례로 — 금이 모자라면 되는 만큼만` : ''}${U[n].carrier ? `<br>모함: 턴마다 <b>${U[n].carrier}</b> 1기가 함께 나옴` : ''}${U[n].land ? `<br>상륙하면 ${U[n].land}` : ''}${lock ? `<br><br><b>${lock}</b>` : ''}` });
      }
      const r = ons.reduce((a, x) => a + refund(s, x), 0), rc = offs.reduce((a, x) => a + reactivateCost(s, x), 0);
      if (b.kind !== '갤리선') cmds[10] = { label: `길: ${LANES[b.lane]}${xN}`, sub: `→ ${LANES[b.lane === 1 ? 2 : 1]}(으)로`, ok: true, act: () => { const to = b.lane === 1 ? 2 : 1; for (const x of list) x.lane = to; return null; },
        tip: `<b>유닛을 보낼 길</b><br>지금 ${LANES[b.lane]} 길로 보냅니다. 누르면 ${LANES[b.lane === 1 ? 2 : 1]} 길로 바꿉니다(다음 턴에 나오는 유닛부터)` };
      cmds[11] = ons.length
        ? { label: `끄기${ons.length > 1 ? ` ×${ons.length}` : ''}`, sub: `+금 ${r}`, ok: true, red: true, act: () => applyAll(ons, x => toggle(G, ME, x.id)), tip: `<b>건물 끄기</b><br>지은 값의 ${Math.round(s.fx.refund * 100)}%(${r})를 돌려받습니다. 유닛이 더 나오지 않습니다` }
        : !offs.length ? undefined // 올리는 중인 건물만 고른 경우(끄기 · 켜기 없음 — 전에는 여기서 오류가 나 명령 칸이 안 바뀌었음)
        : { label: `켜기${xN}`, sub: `금 ${rc}`, ok: s.gold >= reactivateCost(s, offs[0]), act: () => applyAll(offs, x => toggle(G, ME, x.id)), tip: `<b>건물 켜기</b><br>${rc}을 다시 냅니다${offs.length > 1 ? ' — 금이 모자라면 되는 만큼만' : ''}` };
    }
    const resEra = b.cat === 'lib' ? BUILD[b.kind].libEra : BUILD[b.kind].fx?.research; // 연구 건물 · 연구 랜드마크
    if (resEra != null && b.done) for (const [k, t] of Object.entries(TECH)) { // 누르면 이 건물 줄에 예약(최대 5)
      if (s.techs.includes(k) || t.era !== resEra) continue;
      const err = canResearch(G, ME, k, b.id), queued = researching(s, k);
      const opens = [...(TOWER_TECH.includes(k) ? ['길 타워 한 단계 강화'] : []), ...Object.values(BUILD).filter(c => (c.req || []).includes(k)).map(c => c.name), ...Object.keys(U).filter(n => (U[n].req || []).includes(k))];
      cmds.push({ label: queued ? `⌛ ${k}` : k, sub: `금 ${techCost(s, k)} · ${t.turns}턴`, ok: !err, act: () => research(G, ME, k, b.id),
        tip: `<b>${k} 연구</b> <small>(${t.turns * G.turnLen}초)</small>${t.req.length ? `<br>먼저 익힐 기술: ${t.req.join(' · ')}` : ''}${opens.length ? `<br>여는 것: ${opens.join(' · ')}` : ''}<br>이 건물 예약 ${load(b)}/${RQ_MAX}${err ? `<br><br>${err}` : ''}` });
    }
    if (BUILD[b.kind].into && b.done) { // 이자 건물 바꿔 올리기: 금고 → 은행 → 증권거래소(플레이어마다 하나)
      const to = BUILD[b.kind].into, n = BUILD[to], cost = buildCost(s, to);
      const err = (n.era || 0) > s.era ? `${ERAS[n.era]} 시대가 필요함` : (n.req || []).filter(t => !s.techs.includes(t)).map(t => `기술 필요: ${t}`)[0];
      cmds.push({ label: `${err ? '🔒' : '→'} ${n.name}`, sub: costTxt({ ...n, ...cost }), ok: !err && s.gold >= cost.g, act: () => convertUp(G, ME, b.id),
        tip: `<b>${n.name}(으)로 올리기</b><br>${n.desc}<br>이자 건물은 플레이어마다 하나라, 새로 짓지 않고 바꿔 올립니다${err ? `<br><br>${err}` : ''}` });
    }
    if (BUILD[b.kind].lv && b.done) { // 건물 업그레이드: 한 단계 = 같은 건물 하나 더(자리만 아낌)
      const lv = b.lv || 1, cost = buildCost(s, b.kind), c = BUILD[b.kind], err = lv >= maxLv(s) ? `${ERAS[s.era]} 시대엔 ${maxLv(s)}단계까지` : null;
      cmds.push({ label: `업그레이드 ${lv}→${lv + 1}${xN}`, sub: costTxt({ ...c, ...cost }), ok: !err && s.gold >= cost.g && s.food >= cost.f && (!c.pop || popCap(s) - popUsed(G, s) >= c.pop), act: () => applyAll(list, x => levelUp(G, ME, x.id)),
        tip: `<b>${c.name} 업그레이드</b><br>한 단계 = ${c.name} 하나를 더 지은 것과 같은 효과 · 값 · 인구(자리만 아낌)<br>${c.desc}${err ? `<br><br>${err}` : ''}` });
    }
    { const ups = list.filter(x => x.up); // 올리는 중인 것 취소(12-10 사용자)
      if (ups.length) { const back = ups.reduce((a, x) => a + (x.up.cost ? x.up.cost.g : 0), 0), what = b.up ? (b.up.to || (b.up.lv ? b.up.lv + '단계' : BUILD[b.up.into].name)) : '';
        cmds[9] = { label: `올리기 취소${ups.length > 1 ? ` ×${ups.length}` : ''}`, sub: `+금 ${back}`, ok: true, red: true, act: () => applyAll(ups, x => cancelUp(G, ME, x.id)),
          tip: `<b>올리기 취소</b>${what ? `<br>${what}(으)로 올리던 것을 그만둡니다` : ''}<br>낸 값(금 ${back})을 그대로 돌려받습니다` }; } }
    if (BUILD[b.kind].trade && b.done) {
      const t = ECON.trade, nm = BUILD[b.kind].name;
      if (BUILD[b.kind].trade === 'food') cmds.push({ label: '금→식량', sub: `${t.gold}→${t.food}`, ok: s.gold >= t.gold, act: () => trade(G, ME, 'food'), tip: `<b>${nm} 거래</b><br>금 ${t.gold}으로 식량 ${t.food}` });
      else cmds.push({ label: '식량→금', sub: `${t.food}→${t.back}`, ok: s.food >= t.food, act: () => trade(G, ME, 'gold'), tip: `<b>${nm} 거래</b><br>식량 ${t.food}으로 금 ${t.back}` });
    }
  }
  return cmds;
}
// 고른 건물들(더블클릭하면 같은 건물이 모두 골라짐)
// 연구 줄의 한 칸(누르면 취소 — 워크3 처럼, 12-10 사용자)
const qx = k => `<span data-cq="${k}" title="눌러서 취소(금 ${techCost(G.sides[ME], k)} 돌려받음)" style="display:inline-block;border:1px solid #8c7a45;border-radius:3px;padding:0 5px;margin-right:3px;cursor:pointer;background:#2a2412"><b>${k}</b> <span style="color:#ff7a6a">✕</span></span>`;
const selBlds = () => { const s = G.sides[sel.side]; return (sel.ids || [sel.id]).map(id => s.bld.find(b => b.id === id)).filter(Boolean); };
// 여러 건물에 차례로 명령: 돈이 모자라면 되는 만큼만 하고 몇 채 됐는지 알린다
function applyAll(list, fn) {
  if (list.length === 1) return fn(list[0]);
  let ok = 0, err = null;
  for (const b of list) { const r = fn(b); if (r) err = err || r; else ok++; }
  notify(`${list.length}채 중 ${ok}채 했습니다${err ? ` — 나머지: ${err}` : ''}`, ok < list.length);
  return null;
}
let cmdList = [], page = 0, pageKey = '';
function renderConsole() {
  cmdList = commands();
  const key = JSON.stringify(sel); if (key !== pageKey) { pageKey = key; page = 0; }
  if (cmdList.length > 12) { // 12칸이 넘으면 넘겨 보기(마지막 칸)
    const per = 11, pages = Math.ceil(cmdList.length / per); page %= pages;
    cmdList = cmdList.slice(page * per, page * per + per);
    cmdList[11] = { label: `▶ ${page + 1}/${pages}`, sub: '다음', ok: true, act: () => { page++; return null; }, tip: '<b>다음 목록</b>' };
  }
  let h = '';
  for (let i = 0; i < 12; i++) {
    const c = cmdList[i];
    h += c ? `<div class="c ${c.ok ? '' : 'dis'} ${c.red ? 'red' : ''}" data-i="${i}" style="position:relative"><i style="position:absolute;left:3px;top:1px;font-size:9px;font-style:normal;color:#8c7a45">${HOTKEYS[i]}</i>${c.icon ? `<img class="ci" src="art/sprites/${encodeURIComponent(c.icon)}.webp" alt="" onerror="this.remove()">` : ''}<span class="ct">${c.label}<small>${c.sub}</small></span></div>` : '<div class="c empty"></div>';
  }
  set('cmd', h);
  set('info', infoHtml());
}
function infoHtml() {
  const sideSpr = (n, side) => side ? n + '_r' : n;
  const box = (ch, col, nm, lines, hp, img) => `<div id="portrait" style="background:${img ? 'radial-gradient(#3a4660,#10141c)' : col}">${img ? `<img src="art/sprites/${encodeURIComponent(img)}.webp" style="max-width:96%;max-height:96%" onerror="this.replaceWith('${ch}')">` : ch}</div><div class="body"><div class="nm">${nm}</div>${lines.map(l => `<div class="ln">${l}</div>`).join('')}${hp ? `<div class="hp">${hp}</div>` : ''}</div>`;
  if (placing) return box('+', '#333', `${BUILD[placing].name} 지을 자리`, ['초록 칸을 눌러 짓습니다 · 오른쪽 클릭이나 Esc 로 그만두기', BUILD[placing].desc]);
  if (!sel) return box('?', '#222', '', ['일꾼을 눌러(끌어서 여럿) 고르면 건물을 지을 수 있습니다', '본진을 누르면 일꾼을 뽑습니다', '화면 이동: 방향키 · WASD · 화면 가장자리 · 미니맵 · 가운데 단추로 끌기', '터치: 끌면 화면 이동 · 길게 누르면 일꾼 명령(이동 · 수리) · 두 번 톡 = 같은 건물 모두']);
  if (sel.k === 'workers') {
    const ws = myWorkers();
    const nm = ws[0] ? workerKind(ws[0]).name : '일꾼';
    return box(ws[0]?.inv ? '발' : '일', ws[0]?.inv ? '#7a3a9a' : '#8a7030', `${nm}${ws.length > 1 ? ` 외 ×${ws.length}` : ''}`,
      [ws[0]?.inv ? '랜드마크만 짓습니다 · 오른쪽 클릭: 이동 · 짓는 랜드마크에 붙이기' : '오른쪽 클릭: 이동 · 짓는 건물에 붙이기(돕는 동안 금이 조금씩 나감)', ws[0]?.inv ? '' : `내 타워 · 도시를 오른쪽 클릭: 수리(체력 1당 금 ${REPAIR.gold})`, ws.some(w => w.fix) ? '수리 중' : ws.some(w => w.job) ? '짓는 중' : '쉬는 중'], undefined, ws[0] && sideSpr(`w_${ws[0].inv ? 'inventor' : 'worker'}_${ws[0].era}`, ws[0].side));
  }
  if (sel.k === 'base') {
    const s = G.sides[sel.side];
    return box('本', SIDE_COL[s.team], `${s.out ? '무너진 ' : ERAS[s.era]}도시${sel.side === ME ? '' : G.sides.length > 2 ? ` (${pname(G, sel.side)}${s.team === ME ? ' · 같은 편' : ''})` : ' (컴퓨터)'}`,
      sel.side === ME ? [tyBox('arm', 'fort'), '일꾼 · 발명가를 뽑고 시대를 올립니다', s.eraUp ? `${ERAS[s.era + 1]} 시대로 가는 중 · ${Math.ceil(s.eraUp.left)}초 남음` : ''] : [], `${Math.max(0, Math.round(s.baseHp))} / ${s.baseMax}`, sideSpr('b_city_' + s.era, sel.side));
  }
  if (sel.k === 'bld') {
    const list = selBlds(), b = list[0];
    if (!b) return box('?', '#222', '사라진 건물', []);
    const c = BUILD[b.kind], st = G.sides[sel.side].team, who = sel.side === ME ? '' : G.sides.length > 2 ? ` (${pname(G, sel.side)})` : ' (컴퓨터)', hpTxt = `${Math.round(b.hp)} / ${b.max}`, bi = sideSpr(bldSprite(b), st);
    if (list.length > 1) return box((b.type || c.name)[0], SIDE_COL[st], `${b.type ? `${b.type} — ` : ''}${c.name} ×${list.length}`,
      [`같은 건물 ${list.length}채를 함께 골랐습니다(더블클릭)`, b.type ? `켜짐 ${list.filter(x => x.on).length} · 꺼짐 ${list.filter(x => !x.on).length}` : '', '명령은 차례로 — 금이 모자라면 되는 만큼만'], undefined, bi);
    if (!b.done) return box(c.name[0], '#555', `${c.name}${who}`, [`짓는 중 ${Math.floor(b.prog * 100)}%`, `일꾼 ${b.auto ? '-' : b.crew.length}명`], undefined, bi);
    if (resEraOf(b) != null) { // 연구 건물 · 연구 랜드마크(대도서관 등): 진행률 · 예약 줄
      const s = G.sides[sel.side], r = b.cur;
      const bar = r ? `<span style="display:inline-block;width:160px;height:8px;background:#222;vertical-align:middle"><span style="display:block;height:8px;width:${Math.round((1 - r.left / r.total) * 160)}px;background:#ffcc00"></span></span>` : '';
      return box(c.name[0], b.cat === 'landmark' ? '#b8902a' : SIDE_COL[st], `${c.name}${who}`, sel.side === ME
        ? [b.cat === 'landmark' ? `랜드마크 · ${c.kind} — ${c.desc}` : '', r ? `연구 중: ${qx(r.key)} ${bar} ${Math.round((1 - r.left / r.total) * 100)}% · ${Math.ceil(r.left)}초 남음` : '연구 중인 기술 없음',
          `예약: ${(b.rq || []).map(qx).join(' ') || '없음'} (${load(b)}/${RQ_MAX + s.fx.rqAdd}) <small style="color:#999">누르면 취소 · 값 돌려받음</small>`, `익힌 ${ERAS[resEraOf(b)]} 기술: ${s.techs.filter(t => TECH[t].era === resEraOf(b)).join(' · ') || '없음'}`]
        : [c.desc], hpTxt, bi);
    }
    if (b.cat !== 'prod') return box(c.name[0], b.cat === 'landmark' ? '#b8902a' : SIDE_COL[st], `${c.name}${who}${c.lv ? ` · ${b.lv || 1}단계` : ''}`, [tyBox('arm', 'fort'), b.up ? `<b>${b.up.lv ? b.up.lv + '단계' : BUILD[b.up.into].name}</b>(으)로 올리는 중 · ${Math.ceil(b.up.left)}초 남음` : '', c.kind ? `랜드마크 · ${c.kind}` : '', c.desc, c.lv ? `${b.lv || 1}단계 = 이 건물 ${b.lv || 1}채와 같음` : ''], hpTxt, bi);
    const d = U[b.type], up = b.up && `<b>${b.up.to}</b>(으)로 올리는 중 <span style="display:inline-block;width:160px;height:8px;background:#222;vertical-align:middle"><span style="display:block;height:8px;width:${Math.round((1 - b.up.left / b.up.total) * 160)}px;background:#ffcc00"></span></span> ${Math.ceil(b.up.left)}초 남음`;
    return box(b.type[0], b.on ? SIDE_COL[st] : '#444', `${kindIcon(d)} ${b.type} — ${c.name}${who}`, [up || '', `${b.type}: ${tyBox('atk', d.atk, d.dmg, b.type)}${tyBox('arm', d.arm, d.av, b.type)} · 건물: ${tyBox('arm', 'fort')}`, `턴마다 <b>${d.n}기</b> · ${LANES[b.lane]} 길로${d.cheap ? ' · 절약형' : ''}`, b.on ? '켜짐' : '꺼짐 — 유닛이 나오지 않음'], hpTxt, bi);
  }
  if (sel.k === 'unit') {
    const u = G.units.find(u => u.id === sel.id); if (!u) { sel = null; return infoHtml(); }
    const d = U[u.type], bf = buffsOf(u);
    return box(u.type[0], SIDE_COL[u.side], `${kindIcon(d)} ${u.type} <small style="color:#bbb">${kindName(d)}</small>`, [`${tyBox('atk', d.atk, d.dmg, u.type)}${tyBox('arm', d.arm, d.av, u.type)} 사거리 <b>${d.rng}</b> · 이동 <b>${d.spd}</b>`, '<small style="color:#888">타입에 마우스를 대면 상성이 나옵니다</small>',
      piOf(u) === ME ? `버프: ${bf.length ? bf.map(x => `<b style="color:#7fffd0">${x}</b>`).join(' · ') : '없음'}` : ''], `${Math.round(u.hp)} / ${d.hp}`, sideSpr('u_' + u.type, u.side));
  }
  if (sel.k === 'tower') {
    const t = G.towers.find(t => t.id === sel.id); if (!t) { sel = null; return infoHtml(); }
    const nm = t.wall ? '성벽 타워' : t.built ? '망루' : t.lane === 0 ? '포탑' : TOWER_LV[G.sides[piOf(t)].twLv || 0].name;
    return box('塔', SIDE_COL[t.side], nm, [`${tyBox('atk', 'tower', t.dmg * TOWER_DMG_MULT)}${tyBox('arm', 'fort', t.av)} 사거리 <b>${t.rng}</b> · 원거리 유닛을 먼저 노림`, t.built ? '시대가 올라가도 그대로' : '시대를 따라 같은 자리에서 자동으로 강해짐', t.side === ME ? `일꾼을 고르고 오른쪽 클릭하면 수리(체력 1당 금 ${REPAIR.gold})` : ''], `${Math.round(t.hp)} / ${t.max}`);
  }
  return '';
}

// ── 입력 ──
function pick(wp) {
  { let hit = null; // 일꾼 그림(72px) 전체 — 겹쳐 서 있으면 앞(아래)에 그려진 일꾼(12-10: 목록 앞 일꾼이 잡혀 엉뚱한 일꾼이 골라졌음)
    for (const w of G.workers) if (piOf(w) === ME && Math.abs(w.x - wp.x) < 22 && wp.y > w.y - 62 && wp.y < w.y + 18 && (!hit || w.y > hit.y)) hit = w;
    if (hit) return { k: 'workers', ids: [hit.id] }; }
  for (const b of G.sides[ME].bld) if (wp.x >= b.wx && wp.x <= b.wx + BS && wp.y >= b.wy && wp.y <= b.wy + BS) return { k: 'bld', side: ME, id: b.id }; // 내 건물 칸 안이면 건물 먼저(12-10 조작감)
  { // 유닛: 그려진 그림 상자 안이면(12-10 사용자: 고르기 힘듦) — 겹치면 앞(아래)에 그려진 것, 그다음 가까운 것
    let best = null, bd = 1e9;
    for (const u of G.units) { const p = unitPos(u); if (!(u.side === ME || visible(p.x, p.y))) continue;
      const sz = unitSize(U[u.type]), top = u.top != null ? u.top : p.y - sz * 0.7, half = sz * 0.32;
      if (wp.x < p.x - half || wp.x > p.x + half || wp.y < top - 4 || wp.y > p.y + 16) continue;
      const dd = Math.hypot(p.x - wp.x, (p.y + top) / 2 - wp.y) - p.y * 0.01; if (dd < bd) { bd = dd; best = u; } }
    if (best) return { k: 'unit', id: best.id }; }
  { // 건물: 그림은 칸보다 위로 솟음 — 칸 + 위쪽 지붕까지. 겹치면 앞(아래)에 그려진 것
    let hit = null;
    for (const s of G.sides) for (const b of s.bld) { const ft = foot(b.kind, b.wx, b.wy), up = b.cat === 'landmark' ? 10 : 34, side = b.cat === 'landmark' ? 0 : 12;
      if ((s.team !== AI || seen.has(b.id)) && wp.x >= ft.x0 - side && wp.x <= ft.x1 + side && wp.y >= ft.y0 - up && wp.y <= ft.y1 + 6 && (!hit || b.wy > hit.b.wy)) hit = { b, side: s.i }; }
    if (hit) return { k: 'bld', side: hit.side, id: hit.b.id };
  }
  for (const t of G.towers) { const p = towerPos(t); if ((t.side === ME || visible(p.x, p.y)) && Math.abs(p.x - wp.x) < 30 && wp.y > p.y - 64 && wp.y < p.y + 26) return { k: 'tower', id: t.id }; } // 타워 그림(86px)
  for (const s of G.sides) { const p = cityPos(s); if ((s.team !== AI || seen.has('base' + s.i)) && Math.abs(p.x - wp.x) < 135 && wp.y > p.y - 150 && wp.y < p.y + 95) return { k: 'base', side: s.i }; } // 도시 그림(290px)
  return null;
}
const idleWorkers = inv => G.workers.filter(w => piOf(w) === ME && !w.job && !w.fix && w.tx == null && (inv == null || !!w.inv === inv));
let idleI = 0;
function nextIdle(inv = false) { // 다음 쉬는 일꾼(inv: 발명가)을 고르고 화면 가운데로 — 쉬는 이가 없으면 그 종류를 모두 고름(12-11 사용자: 일꾼 고르기가 불편)
  const nm = inv ? '발명가' : '일꾼', ws = idleWorkers(inv), all = G.workers.filter(w => piOf(w) === ME && !!w.inv === inv);
  if (!all.length) return notify(`${nm}가 없습니다 — 도시에서 뽑으세요`, true);
  const w = ws.length ? ws[idleI++ % ws.length] : all[0]; sel = { k: 'workers', ids: ws.length ? [w.id] : all.map(x => x.id) }; placing = null;
  cam.x = Math.max(0, Math.min(W - VW, w.x - VW / 2)); cam.y = Math.max(0, Math.min(H - VH + 120, w.y - VH / 2)); renderConsole();
}
function placeAt(p, keep) { // 자리 정하기: 고른 일꾼 가운데 첫 번째가 가서 짓는다
  const wp = snap(toWorld(p)), w = myWorkers()[0];
  const r = w ? startBuild(G, ME, placing, wp.x, wp.y, w.id) : '일꾼을 먼저 고르세요';
  if (typeof r === 'string') notify(r, true); else if (!keep) placing = null;
  renderConsole();
}
let pan = null; // 화면 끌어 옮기기(마우스 가운데 단추 · 터치)
cv.addEventListener('mousedown', e => {
  const p = toCanvas(e);
  if (e.button === 1) { pan = { x: p.x, y: p.y, cx: cam.x, cy: cam.y }; e.preventDefault(); return; }
  if (e.button !== 0) return;
  if (placing) return placeAt(p, e.shiftKey);
  drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
});
addEventListener('mousemove', e => {
  const r = $('stage').getBoundingClientRect(), p = toCanvas(e);
  mouse.sx = (e.clientX - r.left) / r.width * 1280; mouse.sy = (e.clientY - r.top) / r.height * 720; // 무대 좌표: 가장자리 이동
  mouse.in = mouse.sx >= 0 && mouse.sx <= 1280 && mouse.sy >= 0 && mouse.sy <= 720;
  mouse.x = p.x; mouse.y = p.y;                                                                     // 전장 좌표: 짓기 미리 보기
  if (drag) { drag.x1 = p.x; drag.y1 = p.y; }
  if (pan) { cam.x = pan.cx - (p.x - pan.x); cam.y = pan.cy - (p.y - pan.y); }
});
addEventListener('mouseup', e => {
  pan = null;
  if (!drag) return;
  const d = drag; drag = null;
  if (Math.abs(d.x1 - d.x0) < 14 && Math.abs(d.y1 - d.y0) < 14) sel = pick(toWorld({ x: d.x0, y: d.y0 })); // 누른 자리 기준 · 손이 살짝 움직여도 클릭
  else { // 끌어서 고르기는 일꾼만
    const a = toWorld({ x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1) }), b = toWorld({ x: Math.max(d.x0, d.x1), y: Math.max(d.y0, d.y1) });
    const ids = G.workers.filter(w => piOf(w) === ME && w.x >= a.x && w.x <= b.x && w.y >= a.y && w.y <= b.y).map(w => w.id);
    if (ids.length) sel = { k: 'workers', ids }; // 아무도 안 잡히면 고른 것을 그대로 둠
  }
  renderConsole();
});
// 더블클릭: 내 같은 건물을 모두 고른다(생산 건물은 지금 내는 유닛까지, 마을 건물은 단계까지 같은 것)
cv.addEventListener('dblclick', e => selectSame(toWorld(toCanvas(e))));
function selectSame(wp) {
  const p = pick(wp);
  if (!p || p.k !== 'bld' || p.side !== ME) return;
  const s = G.sides[ME], b = s.bld.find(x => x.id === p.id);
  if (!b || !b.done) return;
  const ids = s.bld.filter(x => x.done && x.kind === b.kind && x.type === b.type && (x.lv || 1) === (b.lv || 1)).map(x => x.id); // 1단계 농장은 1단계끼리(12-10 사용자)
  sel = { k: 'bld', side: ME, id: b.id, ids };
  renderConsole();
}
// ── 터치(12-10): 끌면 화면 이동 · 톡 = 고르기/짓기 · 두 번 톡 = 같은 건물 모두 · 길게 누르기 = 오른쪽 클릭 ──
let touch = null, lastTap = 0;
cv.addEventListener('touchstart', e => {
  e.preventDefault(); if (e.touches.length !== 1) { touch = null; return; }
  const p = toCanvas(e.touches[0]);
  touch = { x: p.x, y: p.y, cx: cam.x, cy: cam.y, moved: false, long: false,
    timer: setTimeout(() => { if (touch && !touch.moved) { touch.long = true; commandAt(toWorld(p)); } }, 450) };
}, { passive: false });
cv.addEventListener('touchmove', e => {
  e.preventDefault(); if (!touch || e.touches.length !== 1) return;
  const p = toCanvas(e.touches[0]);
  if (!touch.moved && Math.hypot(p.x - touch.x, p.y - touch.y) > 10) { touch.moved = true; clearTimeout(touch.timer); }
  if (touch.moved) { cam.x = touch.cx - (p.x - touch.x); cam.y = touch.cy - (p.y - touch.y); mouse.in = false; }
  mouse.x = p.x; mouse.y = p.y;
}, { passive: false });
cv.addEventListener('touchend', e => {
  e.preventDefault(); if (!touch) return;
  const t = touch; touch = null; clearTimeout(t.timer);
  if (t.moved || t.long) return;
  const p = { x: t.x, y: t.y }, now = performance.now();
  if (placing) return placeAt(p, false);
  if (now - lastTap < 320) { lastTap = 0; return selectSame(toWorld(p)); }
  lastTap = now; sel = pick(toWorld(p)); renderConsole();
}, { passive: false });
mini.addEventListener('touchstart', e => { e.preventDefault(); miniGo(e.touches[0]); }, { passive: false });
mini.addEventListener('touchmove', e => { e.preventDefault(); miniGo(e.touches[0]); }, { passive: false });
let order = null; // 방금 내린 명령 자리(잠깐 초록 원으로)
cv.addEventListener('contextmenu', e => { e.preventDefault(); commandAt(toWorld(toCanvas(e))); });
// 수리 대상의 자리 · 이름 · 상태 글 높이
function fixPos(fx) {
  if (fx.k === 'base') { const p = cityPos(G.sides[ME]); return { x: p.x, y: p.y, top: 170 }; }
  if (fx.k === 'tower') { const t = G.towers.find(t => t.id === fx.id); if (!t) return null; const p = towerPos(t); return { x: p.x, y: p.y, top: 84 }; }
  const b = G.sides[ME].bld.find(b => b.id === fx.id); return b ? { x: b.wx + BS / 2, y: b.wy + BS / 2, top: 62 } : null;
}
const fixName = fx => fx.k === 'base' ? '도시' : fx.k === 'tower' ? '타워' : (b => b ? BUILD[b.kind].name || b.kind : '건물')(G.sides[ME].bld.find(b => b.id === fx.id));
function commandAt(wp) { // 오른쪽 클릭 · 길게 누르기: 짓기 그만두기 / 일꾼 이동 · 돕기 · 수리
  if (placing) { placing = null; renderConsole(); return; }
  const ws = myWorkers(); if (!ws.length) return;
  order = { x: wp.x, y: wp.y, t: performance.now() }; sfx('select', 0.7, 60);
  const b = G.sides[ME].bld.find(b => !b.done && wp.x >= b.wx && wp.x <= b.wx + BS && wp.y >= b.wy && wp.y <= b.wy + BS);
  // 내 타워 · 다 지은 건물 · 도시를 오른쪽 클릭하면 수리
  const t = G.towers.find(t => { const p = towerPos(t); return piOf(t) === ME && Math.abs(p.x - wp.x) < 18 && Math.abs(p.y - wp.y) < 30; });
  const db = G.sides[ME].bld.find(x => x.done && x.hp < x.max && wp.x >= x.wx && wp.x <= x.wx + BS && wp.y >= x.wy && wp.y <= x.wy + BS);
  const bp = cityPos(G.sides[ME]), fix = t ? { k: 'tower', id: t.id } : db ? { k: 'bld', id: db.id } : Math.abs(bp.x - wp.x) < 80 && Math.abs(bp.y - wp.y) < 80 ? { k: 'base' } : null;
  if (fix) { order.fix = true; const p = fixPos(fix); if (p) { order.x = p.x; order.y = p.y; } } // 수리 명령은 대상 위에 노란 표시
  let fixOk = 0, fixErr = null;
  ws.forEach((w, i) => {
    if (fix) { const err = repair(G, ME, w.id, fix); if (err) fixErr = err; else fixOk++; }
    else if (b) { const err = helpBuild(G, ME, w.id, b.id); if (err) notify(err, true); }
    else moveWorker(G, ME, w.id, wp.x + (i % 3) * 20, wp.y + Math.floor(i / 3) * 20);
  });
  if (fix) { if (fixOk) { notify(`${fixName(fix)} 수리 명령 — 일꾼 ${fixOk}명`); sfx('done', 0.5); } else if (fixErr) notify(`수리 안 됨: ${fixErr}`, true); }
  renderConsole();
}
addEventListener('keydown', e => { const hk = HOTKEYS.indexOf(e.key); if (hk >= 0) $('cmd').querySelector(`[data-i="${hk}"]`)?.click(); if (e.key === ' ') { paused = !paused; e.preventDefault(); } keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key); if (e.key === 'Escape') { placing = null; renderConsole(); } if (e.key === 'F8' || e.key === 'Tab') { e.preventDefault(); nextIdle(); } if (e.key === 'F9') { e.preventDefault(); nextIdle(true); } });
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
$('stage').addEventListener('mouseleave', () => { mouse.in = false; });
$('cmd').addEventListener('click', e => {
  const el = e.target.closest('[data-i]'); if (!el) return;
  const c = cmdList[+el.dataset.i]; if (!c) return;
  if (!c.ok) return notify(c.label.startsWith('🔒') ? '먼저 필요한 기술 · 시대를 갖춰야 합니다' : c.label.startsWith('✖') ? '이미 있습니다' : c.label.startsWith('⌛') ? '진행 중입니다' : '금 · 식량 · 인구가 모자라거나 지금은 할 수 없습니다', true);
  sfx('select', 0.6, 40);
  const err = c.act(); if (err) notify(err, true);
  renderConsole();
});
$('cmd').addEventListener('mouseover', e => {
  const el = e.target.closest('[data-i]'), c = el && cmdList[+el.dataset.i];
  $('tip').style.display = c ? 'block' : 'none'; if (c) $('tip').innerHTML = `${c.tip}<br><br>${c.sub}`;
});
$('cmd').addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
$('info').addEventListener('mouseover', e => { const el = e.target.closest('[data-ty]'); $('tip').style.display = el ? 'block' : 'none'; if (el) $('tip').innerHTML = tyTip(el.dataset.ty); });
$('info').addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
// 연구 줄 칸을 누르면 취소(정보 칸이 매초 다시 그려져 click 은 놓칠 수 있어 pointerdown 으로)
$('info').addEventListener('pointerdown', e => { const el = e.target.closest('[data-cq]'); if (!el || !sel || sel.k !== 'bld' || sel.side !== ME) return; e.stopPropagation();
  const err = cancelResearch(G, ME, sel.id ?? sel.ids[0], el.dataset.cq); if (err) notify(err, true); else { notify(`연구 취소: ${el.dataset.cq} — 금을 돌려받았습니다`); sfx('cancel', 0.6); } renderConsole(); });
$('topbar').addEventListener('click', e => {
  const a = e.target.closest('[data-a]'); if (!a) return;
  if (a.dataset.a === 'speed') speed = speed === 4 ? 1 : speed * 2;
  if (a.dataset.a === 'pause') paused = !paused;
  if (a.dataset.a === 'tree') showTree();
  if (a.dataset.a === 'idle') nextIdle(); if (a.dataset.a === 'idleinv') nextIdle(true);
  if (a.dataset.a === 'snd') { if (VOL.m) VOL.m = 0; else if (VOL.s) VOL.s = 0; else { VOL.m = 0.35; VOL.s = 0.6; } try { localStorage.setItem('civwar-vol', JSON.stringify(VOL)); } catch (e) {} if (music) { music.volume = VOL.m; VOL.m ? music.play().catch(() => {}) : music.pause(); } }
  if (a.dataset.a === 'q') { RESCAP = RESCAP === 2 ? 1.5 : RESCAP === 1.5 ? 1 : 2; try { localStorage.setItem('civwar-res', RESCAP); } catch (e) {} fit(); }
  if (a.dataset.a === 'save') saveGame();
  if (a.dataset.a === 'load') loadGame();
  if (a.dataset.a === 'arm') { $('armtab').innerHTML = armTable(); $('armtab').style.display = 'flex'; }
  if (a.dataset.a === 'new') showTitle(true);
});

// 하는 법(12-10): 시작 화면의 단추 — 처음 하는 사람이 뭘 해야 할지 알게
function helpHtml() {
  const h = (t, ls) => `<div style="margin:0 0 10px"><b style="color:#ffe8a8;font-size:15px">${t}</b>${ls.map(l => `<div style="margin:3px 0 0 10px">· ${l}</div>`).join('')}</div>`;
  return `<div style="background:#10141c;border:2px solid #8c7a45;padding:16px 22px;width:900px;max-height:660px;overflow:auto;box-sizing:border-box;font-size:13px;line-height:1.45">
    <b style="font-size:20px;color:#ffe8a8">하는 법</b> <small style="color:#888">아무 데나 누르면 닫힘</small><div style="height:10px"></div><div style="columns:2;column-gap:26px">
    ${h('이기는 법', ['상대 도시를 부수면 이깁니다. 내 도시가 부서지면 집니다', '3:3: 편마다 도시 셋(위 · 중앙 · 아래). 나는 서쪽 중앙. 상대 도시 셋을 모두 부수면 이깁니다. 무너진 도시의 건물은 남아 계속 유닛을 냅니다', '점수판의 +300 으로 같은 편에게 금을 보냅니다. 도시는 둘레의 적에게 미사일을 쏘고, 시대가 오를수록 세집니다', '길은 셋: 해상(위) · 중앙 · 하단. 유닛은 길을 따라 알아서 걸어가 싸웁니다'])}
    ${h('턴', ['30초마다 한 턴. 턴이 끝나는 순간 금 · 식량이 들어오고 <b>켜져 있는 생산 건물마다 유닛이 공짜로</b> 나옵니다', '돈은 유닛이 아니라 건물과 업그레이드에 씁니다'])}
    ${h('일꾼', ['조종하는 것은 일꾼뿐입니다. 일꾼을 고르고 건물 단추 → 땅을 눌러 짓습니다', '오른쪽 클릭(터치는 길게 누르기): 이동 · 짓는 건물 돕기 · 타워/도시 수리', '수리: 다친 내 타워 · 건물 · 도시를 오른쪽 클릭 — 노란 고리와 「수리 중」 글이 뜹니다. 맞은 뒤 3초 동안은 수리가 안 됩니다', '위 막대의 「일꾼」(F8 · Tab) · 「발명가」(F9) 단추로 노는 일꾼을 찾습니다', '랜드마크는 발명가만 짓습니다(본진에서 뽑음)'])}
    ${h('생산 건물', ['전사 양성소 · 노포 공방 · 부두 · 비행장(산업 시대부터)', '건물을 눌러 <b>업그레이드</b>하면 그 건물에서 나오는 유닛이 바뀝니다. 갈림길마다 공격 타입이 다릅니다', '올리는 중에는 「올리기 취소」, 연구는 줄의 칸을 눌러 취소 — 낸 값은 돌려받습니다', '건물이 길보다 위에 있으면 유닛이 윗줄로, 아래면 아랫줄로 걷습니다', '절약형 유닛은 싸지만 약합니다'])}
    ${h('비콘', ['길마다 셋. 내 유닛만 곁에 있으면 내 것이 됩니다', '해상 비콘 = 금 · 중앙 비콘 = 인구 한도 · 하단 비콘 = 식량. 가운데 비콘은 두 배', '무역항 · 관청 · 곡창을 지으면 쥔 비콘 수만큼 금이 더 들어옵니다'])}
    ${h('경제', ['농장 = 인구 한도 +2. 금고(→ 은행 → 증권거래소) = 가진 금에 이자', '도서관에서 기술을 연구하고, 기술을 모아 본진에서 시대를 올립니다(고대 → 중세 → 산업 → 현대)', '길 타워는 연구로 강해집니다(8단계): 석공 · 축성 · 화약 · 강철 · 소총 · 기관총 · 유도무기를 익힐 때마다 한 단계'])}
    ${h('상성', ['유닛 · 건물을 누르면 공격 · 방어 타입이 나오고, 마우스를 대면 상성이 보입니다', '기병 > 검 > 창 > 기병. 활은 갑옷에 약하고, 포는 건물 · 탈것에 강합니다', '공중은 총 · 연사 · 미사일 · 대공 유닛과 타워만 때릴 수 있습니다', '포병은 타워보다 멀리 쏘지만, 앞에서 봐 주는 아군이 있어야 합니다'])}
    ${h('단축키', ['숫자 줄 1~0 · - · = : 명령 단추 / Space: 멈춤 / Esc: 짓기 그만두기', '화면 이동: 방향키 · WASD · 가장자리 · 미니맵 · 가운데 단추로 끌기(터치는 끌기)', '건물 더블클릭(두 번 톡): 같은 건물 모두 고르기'])}
    </div><div style="color:#888;font-size:11px;margin-top:6px">음악 · 효과음: OpenGameArt 의 CC0 자료 — Wolfgang_ · Spring Spring · yd · Ogrebane · Eldritch Grim · nene(배경 음악), cynicmusic 「Victory Theme」, Kenney · 80 CC0 RPG SFX. 고맙습니다.</div></div>`;
}
// 시작 화면(12-10): 처음 켜면 여기서 시작 — 뒤의 판은 멈춘 채 둠. inGame 이면 '돌아가기'로 하던 판을 계속
// 난이도(12-10 사용자: 너무 쉽게 깸): 상대 편 컴퓨터만 금 수입 배율 + 판단 속도. 같은 편 컴퓨터는 그대로
const DIFFS = [['보통', 1], ['어려움', 1.3], ['매우 어려움', 1.6], ['지옥', 2]];
let DIFF = 0; try { DIFF = Math.min(DIFFS.length - 1, +localStorage.getItem('civwar-diff') || 0); } catch (e) {}
const showDiff = () => { const el = $('title').querySelector('[data-t="diff"]'); if (el) el.textContent = `난이도: ${DIFFS[DIFF][0]}${DIFF ? ` (상대 수입 ×${DIFFS[DIFF][1]})` : ''}`; };
function newMatch(mode) { G = newGame(mode); G.diff = DIFF; for (const s of teamPl(G, AI)) s.bonus = DIFFS[DIFF][1]; TILES.clear(); cam.x = 0; cam.y = BASE_POS[ME].y - 256; sel = null; placing = null; msgs.length = 0; seen.clear(); hpPrev.clear(); $('over').dataset.w = ''; }
function showTitle(inGame) {
  paused = true; $('title').style.display = 'flex';
  let has = false; try { has = !!localStorage.getItem('civwar-save'); } catch (e) {}
  $('title').querySelector('[data-t="load"]').classList.toggle('dis', !has); showDiff();
  $('title').querySelector('[data-t="back"]').style.display = inGame && !G.over ? '' : 'none';
}
const hideTitle = () => { $('title').style.display = 'none'; paused = false; };
$('title').addEventListener('click', e => {
  const t = e.target.closest('[data-t]'); if (!t || t.classList.contains('dis')) return;
  const k = t.dataset.t;
  if (k === 'new' || k === 'new3') { newMatch(k === 'new3' ? '3v3' : '1v1'); hideTitle(); }
  if (k === 'load') { loadGame(); hideTitle(); }
  if (k === 'back') hideTitle();
  if (k === 'diff') { DIFF = (DIFF + 1) % DIFFS.length; try { localStorage.setItem('civwar-diff', DIFF); } catch (e) {} showDiff(); }
  if (k === 'arm') { $('armtab').innerHTML = armTable(); $('armtab').style.display = 'flex'; }
  if (k === 'tree') showTree();
  if (k === 'help') { $('armtab').innerHTML = helpHtml(); $('armtab').style.display = 'flex'; }
});

// 확인용: ?demo=N 양쪽 다 컴퓨터로 N턴 미리 · &cam=x,y 화면 위치 · &sel=w 일꾼 고르기(u: 버프 많은 내 유닛) · &place=전사 짓기 자리 보기 · &arm=1 상성표
const q = new URLSearchParams(location.search), demo = +q.get('demo');
if (q.get('mode') === '3v3') G = newGame('3v3'); // 확인용: ?mode=3v3
for (let i = 0; i < demo * 600 && !G.over; i++) { step(G, 0.05); if (i % 40 === 0) for (const s of G.sides) aiThink(G, s.i); }
// 부하 시험(12-10 사용자): ?stress=1 — 양쪽 현대 시대 · 길마다 생산 건물 6 · 랜드마크 6 · 관청 6 · 농장 6 으로 시작해 8턴 돌림
if (q.get('stress')) {
  const GROUND_IMG = ['주력전차', '강습보병', '자주포', '보병전투차', '공격헬기', '미사일보병'], SEA = ['전함', '항공모함', '상륙함', '전함', '항공모함', '상륙함'];
  const marks = LANDMARKS.filter(k => !BUILD[k].wall);
  for (const s of G.sides) {
    while (s.era < 3) finishEra(G, s);
    s.techs = Object.keys(TECH); s.gold = 1e6; s.food = 1e5; s.beaconCap = 500;
    const put = (kind, y0, y1, sea) => { // 격자를 훑어 처음 되는 자리에 짓고 바로 완성
      for (let y = y0; y <= y1; y += GRID * 2) for (let x = sea ? SHALLOW[s.i].x0 : s.i ? LX1 : 0; x <= (sea ? SHALLOW[s.i].x1 : s.i ? W : LX0) - BS; x += GRID * 2) {
        const id = startBuild(G, s.i, kind, x, y);
        if (typeof id === 'number') { const b = s.bld.find(b => b.id === id); b.prog = 1; b.hp = b.max; finish(G, s, b); return b; }
      }
    };
    const mid = (LY[1] + LY[2]) / 2;
    for (let i = 0; i < 6; i++) { const b = put('전사', COAST + 40, mid - BS - 40); if (b) b.type = GROUND_IMG[i]; }          // 중앙 길
    for (let i = 0; i < 6; i++) { const b = put('전사', mid + 40, H - 20 - BS); if (b) b.type = GROUND_IMG[i]; }               // 하단 길
    for (let i = 0; i < 6; i++) { const b = put('갤리선', SHALLOW[s.i].y0, SHALLOW[s.i].y1 - BS, true); if (b) b.type = SEA[i]; } // 해상 길
    for (let i = 0; i < 6; i++) { put(marks[s.i * 6 + i], COAST + 40, H - 20 - BS); put('관청', COAST + 40, H - 20 - BS); put('농장', COAST + 40, H - 20 - BS); }
    s.gold = 5000; s.food = 100; s.town.농장 += 60; // 인구 한도에 막혀 생산이 멈추지 않게(시험용)
    s.baseMax = s.baseHp = s.baseMax * 100; // 부하를 재는 동안 판이 끝나지 않게(끝나면 계산이 멈춰 0ms 로 보임)
  }
  for (let i = 0; i < 8 * 600 && !G.over; i++) step(G, 0.05);
  for (const s of teamPl(G, AI)) { seen.add('base' + s.i); for (const b of s.bld) seen.add(b.id); }
}
if (q.get('cam')) [cam.x, cam.y] = q.get('cam').split(',').map(Number);
if (q.get('sel') === 'b') sel = { k: 'base', side: ME };
if (q.get('sel') === 'w') sel = { k: 'workers', ids: G.workers.filter(w => piOf(w) === ME).map(w => w.id) };
if (q.get('place')) { placing = q.get('place'); mouse.in = true; mouse.x = 300; mouse.y = 300; }
if (q.get('tip')) setInterval(() => { const el = $('info').querySelectorAll('[data-ty]')[+q.get('tip') - 1]; if (el) { $('tip').style.display = 'block'; $('tip').innerHTML = tyTip(el.dataset.ty); } }, 200); // 캡처용: ?tip=1 이면 첫 타입 칸의 말풍선을 띄움
if (q.get('sel') === 'u') { const u = G.units.filter(u => u.side === ME).sort((a, b) => buffsOf(b).length - buffsOf(a).length)[0]; if (u) { sel = { k: 'unit', id: u.id }; const p = unitPos(u); cam.x = Math.max(0, p.x - 640); cam.y = Math.max(0, p.y - 256); } }
if (q.get('tree')) { showTree(q.get('tree') && q.get('tree') !== '1' ? q.get('tree') : null); }
if (q.get('help')) { $('armtab').innerHTML = helpHtml(); $('armtab').style.display = 'flex'; }
if (q.get('arm')) { $('armtab').innerHTML = armTable(); $('armtab').style.display = 'flex'; }
setInterval(renderConsole, 250);
renderConsole();
if (!demo && !q.get('nomenu') && !q.get('stress')) showTitle(false); // 확인용 주소(?demo)는 메뉴 없이
requestAnimationFrame(loop);
