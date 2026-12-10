# civ-war (가제) — 문명대전식 전략 게임

> 사용자에게 하는 설명 · 보고 · 질문은 언제나 한국어로.

워크3 유즈맵 「문명 4.7FIX8」을 참고한 기획(12-09 시작). 웹(HTML + JS, 빌드 없음) · 화면은 위에서 본 큰 지도(12-09 A안에서 바꿈). 이름은 미정.
원작을 그대로 옮기지 않는다: 이름 · 그림 · 지도는 우리 것으로.

## 파일 지도

| 파일 | 무엇 |
|---|---|
| `docs/rules.md` | 핵심 규칙: 턴 정산 · 비콘 · 건물 끄기/켜기 · 수입 건물 · 공격/방어 표 |
| `docs/units.md` | 유닛 테크 전체(전사 양성소 · 노포 공방 · 부두 · 절약형 · 상륙) |
| `docs/tech.md` | 기술 연구 · 건물 테크 · 랜드마크 |

사용자가 정한 것은 문서에 그대로 두고, Claude 제안은 "제안"이라 적어 구분한다.

## 시험판 (웹, 12-09)

| 파일 | 무엇 |
|---|---|
| `index.html` | 화면 틀(그냥 브라우저로 열면 됨, 빌드 없음) |
| `data.js` | 유닛 161종 · 단계 9개(0 기본 · 시대마다 2단계, 12-09)(갈래 NEXT · 상륙 LAND · 필요 기술 REQ) · 건물 · 랜드마크 34개(fx) · 기술 35개 · 시대 · 경제 숫자 (수치 임시) |
| `sim.js` | 규칙: 지도 좌표 · 일꾼 짓기(자유 배치 · 돕기 10%) · 턴 정산 · 자동 생산 · 전투(길마다 1차원) · 비콘 · 상륙 · 끄기/켜기 · 컴퓨터(aiThink: 성향 물량 · 테크 · 이자 중 하나, 일꾼 · 발명가로 지음(aiWorker). 적 공중이 뜨면 대공 수단부터 · 랜드마크는 시대마다 하나쯤. 순서: 경제 건물(곡창 · 무역항 · 관청 · 이자) → 뒤처진 유닛 올리기 → 연구 → 시대 → 생산 늘리기) · 저장 `packGame` / `unpackGame` |
| `ui.js` | 워크3 짜임: 위에서 본 큰 지도 · 화면 이동(방향키 · WASD · 가장자리 · 미니맵) · 일꾼 고르기(끌기)/짓기/오른쪽 클릭 · 전장의 안개 · 점수판 · 콘솔. 위 막대: 상성표 · 유닛 나무 · 저장 · 불러오기. 명령 칸 단축키 1~9 · 0 · - · = , 스페이스 = 멈춤. 소리 · 미니맵 알림은 `watchAlerts`. 그림 뽑기 전 임시 그림은 `shape`(유닛) · `bldArt`(건물) · `cityArt`(도시). 확인용 `?demo=N&cam=x,y&sel=w&place=전사&arm=1&tree=1` |
| `tools/check.js` | `node tools/check.js` — 규칙 검사 + 컴퓨터끼리 10판 |
| `manifest.webmanifest` · `sw.js` · `art/icon-*.png` | PWA(12-10): 뼈대는 네트워크 우선 · 그림은 저장본 우선 · 깔리면 files.txt(Actions 가 만듦)로 그림 전부 받아 둠. 배포는 `.github/workflows/pages.yml`(main 푸시 → check.js → Pages) |
| 시작 화면 | index.html `#title` · ui.js `showTitle` · `newMatch`. 확인용 주소(?demo · ?nomenu)는 메뉴 없이 시작 |
| `audio/*.mp3` | 음악 6(m_menu · m_ancient · m_medieval · m_industrial · m_modern · m_lose — OpenGameArt CC0, earshot 적합도 4.1~5.6 으로 고름 12-10, 출처 · 점수는 docs/bgm.md, 다시 고르기는 tools/bgm_fetch.py → bgm_fit.py) · 승리 징글 · 효과음 8(몬스터 오픈월드 CC0). ui.js `sfx` · `setMusic`, 위 막대 소리 단추 |
| 조작 점검 | 스크래치패드의 mousetest.js · touchtest.js 가 크롬에 진짜 입력을 넣어 고르기 · 짓기 · 명령 · 끌기 · 단축키를 확인(12-10, 18 + 5가지) |
| `art/tex_*.png` | 땅 텍스처 8종(풀 · 흙 · 바위 · 돌 · 물 · 모래 · 자갈길 · 동굴 바위) — 몬스터 오픈월드에서 복사(12-09). 비교 그림은 `_source/civ-war/art/_compare` |
| `art/sprites/*.webp` | 생성 그림 게임판(12-10): u_유닛 · w_일꾼 · b_건물(생산은 b_<갈래>_<시대>) · m_랜드마크 · beacon_n/0/1. `*_r` = 동쪽 빨강판. 원본은 `_source/civ-war`, 만들기는 `tools/export_sprites.py`(sprite-gen 가상환경 파이썬). 그리기는 ui.js `spr` · `drawSpr`, 없으면 임시 도형 |
| `art/fx/*.webp` · `art/sprites/d_*.webp` | 몬스터 오픈월드에서 빌려 온 8칸 이펙트 줄(폭발 · 베기 · 타격 · 불 · 먼지 · 불꽃 · 연기)과 바닥 장식(나무 · 바위) — export_sprites.py 끝부분. 이펙트는 ui.js `fxAdd` · `drawFx`, 장식 자리는 `DECO`, 유닛 움직임은 `drawUnit` |
