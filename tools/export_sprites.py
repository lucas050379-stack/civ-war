# 생성 그림(_source/civ-war) → 게임용 art/sprites (12-10)
# 투명 여백을 잘라 줄이고 WebP 로. 파랑 팀 색을 빨강으로 돌린 동쪽판 *_r.webp 도 미리 만든다
# (file:// 에서는 캔버스로 픽셀을 바꿀 수 없음). 좌우 뒤집기는 코드에서.
# 실행: C:/dev/_tools/sprite-gen/.venv/Scripts/python.exe tools/export_sprites.py
import colorsys, glob, os
import numpy as np
from PIL import Image

SRC, OUT = 'C:/dev/_source/civ-war', 'C:/dev/civ-war/art/sprites'
JOBS = [('units', 'u', 288), ('units/worker', 'w', 192), ('buildings/prod', 'b', 320), ('buildings/landmark', 'm', 384),  # 12-10: 화면 배율 2배까지 또렷하게
        ('buildings/town', 'b', 280), ('buildings/lib', 'b', 280), ('buildings/tower', 'b', 240), ('buildings/city', 'b', 640)]

def to_red(im):
    a = np.asarray(im.convert('RGBA')).astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a[..., :3].max(-1), a[..., :3].min(-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    blue = (b >= mx - 1e-6) & (b > r + 0.12) & (b > g + 0.06) & (sat > 0.35)  # 팀 파랑만
    out = a.copy()
    # 파랑 → 빨강: 채널을 맞바꿔 밝기 · 명암을 그대로 둔다
    out[..., 0] = np.where(blue, b, r)
    out[..., 2] = np.where(blue, r, b)
    out[..., 1] = np.where(blue, g * 0.8, g)
    return Image.fromarray((out * 255).astype(np.uint8), 'RGBA'), int(blue.sum())

def save(im, path):
    im.save(path, 'WEBP', quality=88, method=4)

def cropped(p):
    im = Image.open(p).convert('RGBA'); bb = im.getbbox()
    return im.crop(bb) if bb else None

# 색만 바꿔 다시 그린 그림(12-10): 옛 그림과 같은 키로 보이게 — 게임은 긴 변을 크기에 맞추므로,
# 새 그림의 긴 변을 "옛 비율이면 됐을 길이"까지 투명 여백으로 늘린다(가로는 가운데, 세로는 위에 — 발밑 기준)
OLD_SAME_DESIGN = f'{SRC}/_old_gear_1210'
def match_old(im, old):
    wo, ho = old.size; wn, hn = im.size
    m = round(hn * max(wo, ho) / ho)           # 이 긴 변이면 키가 옛 그림과 같아짐
    if m <= max(wn, hn): return im             # 새 그림이 더 넓으면 여백으로는 못 맞춤(조금 작게 보임)
    c = Image.new('RGBA', (m, hn), (0, 0, 0, 0))  # m > wn · m >= hn 이므로 가로만 늘리면 긴 변 = m
    c.alpha_composite(im, ((m - wn) // 2, 0))
    return c
# 검사: 맞춘 그림의 "긴 변에 맞췄을 때 키"가 옛 그림과 같다
_o, _n = Image.new('RGBA', (192, 128)), Image.new('RGBA', (142, 192))
_m = match_old(_n, _o)
assert abs(_n.height / max(_m.size) - _o.height / max(_o.size)) < 0.01, '키 맞추기 계산'

# 전차 · 장갑차 차체 색(12-10 사용자: 배처럼 더 다양하게) — 팀 파랑 · 불꽃만 두고 차체 전체를 명암은 살려 새 색으로 칠함.
# 닮은 것끼리(주력/경/구축 · 자주포 셋 · 장갑차들) 색이 갈리게. 승무원 피부도 조금 물듦(보병전투차 · 화염전차는 원래 색 그대로라 괜찮음)
PAL = {'사막': (186, 160, 112), '진초록': (56, 82, 50), '어두운 회색': (70, 74, 78), '밝은 회색': (160, 164, 166), '검정': (42, 42, 44), '흙갈색': (110, 82, 56), '국방': (96, 104, 62)}
REPAINT = {'주력전차': '사막', '경전차': '흙갈색', '구축전차': '진초록', '기계화기병': '국방', '정찰장갑차': '밝은 회색', '로켓장갑차': '어두운 회색',
           '대공장갑차': '사막', '자주포': '어두운 회색', '자주다연장': '흙갈색', '자주대공포': '밝은 회색',
           '대전차헬기': '사막', '수송헬기공수대': '어두운 회색'}   # 헬기 셋이 모두 올리브였음(12-10)
def repaint(im, name):
    a = np.asarray(im).astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; mx, mn = a[..., :3].max(-1), a[..., :3].min(-1); d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60; s = (mx - mn) / np.maximum(mx, 1e-6)
    keep = ((h > 190) & (h < 260) & (s > 0.35)) | ((h < 55) & (s > 0.6) & (mx > 0.75))   # 팀 파랑 · 불꽃
    m = (a[..., 3] > 0) & ~keep
    lum = (0.3 * r + 0.59 * g + 0.11 * b)[..., None]; t = np.array(PAL[REPAINT[name]], np.float32) / 255
    a[..., :3] = np.where(m[..., None], np.clip(t * lum / 0.42 * 0.9, 0, 1), a[..., :3])   # 평균 밝기 0.42 쯤을 기준색으로
    return Image.fromarray((a * 255).astype(np.uint8), 'RGBA')

# 배 선체 색(12-10 사용자: 배도 더 다양하게 · 빨간 배는 튐) — 나무 배는 갈색 · 붉은 나무만, 흰 돛 · 팀 파랑은 둠.
# 현대 배는 회색(채도 낮은 곳)에 빛깔을 입힘. 같은 시대의 닮은 배끼리 색이 갈리게
WOOD = {'검은 타르': (46, 44, 44), '짙은 호두': (78, 52, 36), '회색 고목': (120, 114, 104), '꿀빛 티크': (170, 120, 58), '밝은 참나무': (196, 170, 128)}
SHIP_WOOD = {'전투갤리': '짙은 호두', '궁수갤리': '꿀빛 티크', '화공뗏목': '검은 타르', '3단노선': '밝은 참나무', '노포선': '회색 고목', '화공갤리': '검은 타르',
             '롱쉽': '검은 타르', '무장상선': '꿀빛 티크', '그리스의불': '짙은 호두', '카라벨': '밝은 참나무', '갤리어스': '회색 고목',
             '프리깃': '짙은 호두', '사략선': '검은 타르'}
SHIP_GREY = {'방호순양함': (1.25, (1, 1, 1)), '순양함': (1.25, (1, 1, 1)), '장갑포함': (1, (1, 1.08, 0.85)), '상륙정': (1, (1.12, 1, 0.82)), '상륙함': (1, (1.12, 1, 0.82)),
             '어뢰정': (0.55, (1, 1, 1.05)), '잠수함': (0.55, (1, 1, 1.05)), '항공모함': (0.7, (1, 1, 1))}   # (밝기 배율, 빛깔)
def _hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; mx, mn = a[..., :3].max(-1), a[..., :3].min(-1); d = mx - mn + 1e-6
    return np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60, (mx - mn) / np.maximum(mx, 1e-6), mx
def ship_paint(im, name):
    a = np.asarray(im).astype(np.float32) / 255; h, s, v = _hsv(a)
    lum = (0.3 * a[..., 0] + 0.59 * a[..., 1] + 0.11 * a[..., 2])[..., None]
    if name in SHIP_WOOD:
        m = (((h <= 50) | (h >= 340)) & (s > 0.18)) & (a[..., 3] > 0) & ~((v > 0.78) & (s < 0.4)) & ~((s > 0.6) & (v > 0.75))   # 갈색 · 붉은 나무 — 흰 돛 · 밝은 불꽃은 빼고
        new = np.clip(np.array(WOOD[SHIP_WOOD[name]], np.float32) / 255 * lum / 0.38 * 0.9, 0, 1)
    else:
        k, tint = SHIP_GREY[name]
        m = ((a[..., :3].max(-1) - a[..., :3].min(-1)) < 0.12) & (a[..., 3] > 0)                   # 회색 철판
        new = np.clip(lum * k * np.array(tint, np.float32), 0, 1) if k <= 1 else np.clip(0.3 + lum * 0.75, 0, 1) * np.ones(3, np.float32)
    a[..., :3] = np.where(m[..., None], np.broadcast_to(new, a[..., :3].shape), a[..., :3])
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA')

# 보병 장비 색(12-10): 이미지 생성이 막힌 현대 보병 11종 — 어두운 갈색 · 국방(장비 · 철모)만 칠하고, 밝은 갈색(피부)은 둠. 무기도 조금 물듦
GEAR_PIX = {'대공사수': (160, 164, 166), '박격포병': (96, 104, 62), '로켓병': (186, 160, 112), '대전차보병': (56, 82, 50), '화염방사보병': (42, 42, 44), '유탄병': (170, 150, 110),
            '돌격보병': (70, 90, 55), '공수부대': (70, 74, 78), '특수부대': (42, 42, 44), '미사일보병': (186, 160, 112), '강습보병': (120, 124, 128),
            # 12-10 닮은 것 가르기: 가죽 · 말 색(말도 어두운 갈색이라 같이 칠해짐)
            '근위검사': (42, 42, 44), '강궁수': (56, 82, 50), '기마창병': (165, 165, 160)}  # 경기병 검은 말은 밝은 갈색이 남아 얼룩짐(12-10 사용자) — 원래 갈색 말  # 경장창병은 맨살 그림자까지 물들어서 뺌
def gear_paint(im, name):
    a = np.asarray(im).astype(np.float32) / 255; h, s, v = _hsv(a)
    m = (h >= 15) & (h <= 70) & (s > 0.2) & (v < 0.62) & (a[..., 3] > 0)
    lum = (0.3 * a[..., 0] + 0.59 * a[..., 1] + 0.11 * a[..., 2])[..., None]
    a[..., :3] = np.where(m[..., None], np.clip(np.array(GEAR_PIX[name], np.float32) / 255 * lum / 0.32 * 0.9, 0, 1), a[..., :3])
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA')

blue_ratio = lambda im: to_red(im)[1] / max(1, int((np.asarray(im)[..., 3] > 0).sum()))

# 12-10: 랜드마크 34 → 24 — 뺀 10개는 원본만 남기고 게임에는 내보내지 않음
CUT_LANDMARKS = '신전 아카데미아 병기창 대조선소 왕립학회 제철소 해안요새 준비은행 군수공장단지 항모전단사령부'.split()
os.makedirs(OUT, exist_ok=True)
n = 0
for sub, pre, size in JOBS:
    for p in sorted(glob.glob(f'{SRC}/{sub}/*.png')):
        if p.endswith('.raw.png'): continue
        im = cropped(p)
        if im is None: continue
        op = f'{OLD_SAME_DESIGN}/{os.path.basename(p)}'
        if sub == 'units' and os.path.exists(op):
            old = cropped(op)
            im = match_old(im, old)
            bo, bn = blue_ratio(old), blue_ratio(im)
            # 예비군: 파란 모자 → 카키 모자, 웃옷은 파랑이라 괜찮음(12-10 사용자 확인)
            if bo - bn > 0.05 and os.path.basename(p)[:-4] not in ('예비군',): print(f'경고: {os.path.basename(p)[:-4]} 팀 파랑 {bo:.0%} → {bn:.0%} (동쪽 빨강이 덜 보임)')
        im.thumbnail((size, size), Image.LANCZOS)
        nm = os.path.basename(p)[:-4]
        if sub == 'units' and nm in REPAINT: im = repaint(im, nm)
        if sub == 'units' and (nm in SHIP_WOOD or nm in SHIP_GREY): im = ship_paint(im, nm)
        if sub == 'units' and nm in GEAR_PIX: im = gear_paint(im, nm)
        if sub == 'buildings/landmark' and os.path.basename(p)[:-4] in CUT_LANDMARKS: continue
        name = f'{pre}_{os.path.basename(p)[:-4]}'
        save(im, f'{OUT}/{name}.webp')
        red, k = to_red(im)
        save(red, f'{OUT}/{name}_r.webp')
        n += 1
# 비콘: 흰 깃발 → 파랑 · 빨강은 코드 대신 미리 칠함(흰 천 = 밝고 채도 낮은 곳)
bp = f'{SRC}/buildings/town/비콘.png'
if os.path.exists(bp):
    im = Image.open(bp).convert('RGBA'); im = im.crop(im.getbbox()); im.thumbnail((160, 160), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    mx, mn = a[..., :3].max(-1), a[..., :3].min(-1)
    white = (mn > 170) & (mx - mn < 40) & (a[..., 3] > 0)
    for tag, col in (('n', (205, 205, 205)), ('0', (59, 110, 230)), ('1', (225, 60, 45))):
        o = a.copy(); sh = a[..., :3].mean(-1, keepdims=True) / 255
        o[..., :3] = np.where(white[..., None], np.array(col) * (0.55 + 0.45 * sh), a[..., :3])
        save(Image.fromarray(o.astype(np.uint8), 'RGBA'), f'{OUT}/beacon_{tag}.webp')
import sys; sys.stdout.reconfigure(encoding='utf-8'); print('내보냄', n, '장(+빨강판) →', OUT)

# ── 다른 게임에서 빌려 온 것(12-10): 몬스터 오픈월드의 바닥 장식 · 8칸 이펙트 줄 ──
MO = 'C:/dev/monster-openworld/art'
os.makedirs('C:/dev/civ-war/art/fx', exist_ok=True)
for n, size in (('oak', 240), ('pine', 240), ('hedge', 140), ('cut_tree', 160), ('rocks', 200), ('crag_0', 260), ('crag_3', 260)):
    im = Image.open(f'{MO}/props/{n}.png').convert('RGBA'); im = im.crop(im.getbbox()); im.thumbnail((size, size), Image.LANCZOS)
    save(im, f'{OUT}/d_{n}.webp')
for n in ('explosion', 'hit_slash', 'hit_normal', 'hit_fire', 'hit_rock', 'hit_steel', 'hit_smog'):
    save(Image.open(f'{MO}/fx/{n}.png').convert('RGBA'), f'C:/dev/civ-war/art/fx/{n}.webp')

# 비행장(공중 갈래, 12-10): 그림이 아직 없어서 같은 시대 공방 그림을 빌려 씀 — shortcut: 비행장 그림을 뽑으면 _source/civ-war/buildings/prod/air_2 · air_3 으로 넣고 이 줄을 지움
import shutil
for e in (2, 3):
    for s in ('', '_r'):
        if not os.path.exists(f'{SRC}/buildings/prod/air_{e}.png'): shutil.copyfile(f'{OUT}/b_siege_{e}{s}.webp', f'{OUT}/b_air_{e}{s}.webp')
