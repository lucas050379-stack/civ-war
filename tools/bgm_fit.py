"""배경 음악 자리마다 후보 곡이 얼마나 맞는지 earshot 으로 점수(z)를 매긴다(12-10, 개발 때만).
  C:\dev\_tools\earshot\.venv\Scripts\python.exe tools/bgm_fit.py
후보 = _source/civ-war/audio/oga(CC0) + 몬스터 어드벤처가 받아 둔 CC0 곡 + 지금 쓰는 곡(audio/m_*.mp3) + 작곡한 곡(_source/civ-war/audio/orch/*.wav)
결과: _source/civ-war/audio/bgm_fit.json (자리마다 지금 곡 점수 · 상위 5). 3.0 미만인 자리는 작곡(사용자 12-10).
"""
import glob, hashlib, json, os, sys
sys.path.insert(0, r"C:\dev\monster-adventure\tools")
from bgm_fit import clip
from earshot import search

SRC = r"C:\dev\_source\civ-war\audio"
MON = r"C:\dev\_source\monster-adventure\audio"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENES = {  # 자리: (지금 곡, 요청 글)
    "m_menu": ("m_menu", "majestic orchestral main title theme of a civilization strategy game, noble brass and strings, grand and hopeful"),
    "m_ancient": ("m_early", "ancient world music with tribal drums, lyre and flute, dawn of civilization, calm city building strategy game"),
    "m_medieval": ("m_early", "medieval music with lute, recorder and drums, knights and castles, kingdom strategy game"),
    "m_industrial": ("m_late", "nineteenth century military march with snare drums and brass band, industrial age, musket war strategy game"),
    "m_modern": ("m_late", "modern military orchestral music, tense driving percussion with strings and brass, world war strategy game"),
    "m_lose": ("", "sad slow orchestral music, defeat, mournful strings, the fallen city"),
}


def pool() -> dict:
    p = {"cur:" + os.path.basename(f)[:-4]: f for f in glob.glob(os.path.join(ROOT, "audio", "m_*.mp3"))}
    for tag, d in (("civ", os.path.join(SRC, "oga")), ("mon", os.path.join(MON, "oga"))):
        mp = os.path.join(d, "meta.json")
        for m in (json.load(open(mp, encoding="utf-8")) if os.path.exists(mp) else []):
            if m["license"] == "CC0":
                p[f"{tag}:{m['file']}"] = os.path.join(d, m["file"])
    p.update({"rpg2:" + os.path.splitext(os.path.basename(f))[0]: f for f in glob.glob(os.path.join(MON, "monster_rpg2", "**", "*.flac"), recursive=True)})
    p.update({"orch:" + os.path.basename(f)[:-4]: f for f in glob.glob(os.path.join(SRC, "orch", "*.wav")) if not os.path.basename(f).startswith("_")})
    return p


def main() -> None:
    P, cd, clips, name_of = pool(), os.path.join(SRC, "_fit_clip"), [], {}
    os.makedirs(cd, exist_ok=True)
    for n, f in sorted(P.items()):
        c = os.path.join(cd, hashlib.md5((n + str(os.path.getmtime(f))).encode("utf-8")).hexdigest()[:12] + ".wav")
        if not os.path.exists(c):
            try:
                clip(f, c)
            except Exception:
                print("  자르기 실패", n); continue
        clips.append(c); name_of[os.path.basename(c)] = n
    titles = {}
    for tag, d in (("civ", os.path.join(SRC, "oga")), ("mon", os.path.join(MON, "oga"))):
        mp = os.path.join(d, "meta.json")
        for m in (json.load(open(mp, encoding="utf-8")) if os.path.exists(mp) else []):
            titles[f"{tag}:{m['file']}"] = f"{m['title']} / {m['author']}"
    out = []
    print(f"후보 {len(clips)}곡")
    for key, (cur, prompt) in SCENES.items():
        rk = search.rank(clips, prompt)["results"]
        z = {name_of[r["name"]]: r["z"] for r in rk}
        top = sorted(z, key=z.get, reverse=True)[:5]
        row = {"key": key, "prompt": prompt, "cur": cur, "cur_z": z.get("cur:" + cur), "orch_z": z.get("orch:" + key),
               "top": [{"song": s, "z": z[s], "title": titles.get(s, s), "file": P[s]} for s in top]}
        out.append(row)
        print(f"{key:<13} 지금 {cur or '-':<8} z{row['cur_z'] if row['cur_z'] is not None else '   ?'}"
              + (f" · 작곡 z{row['orch_z']:+.1f}" if row["orch_z"] is not None else "") + " | "
              + " · ".join(f"{t['title'][:30]} {t['z']:+.1f}" for t in row["top"][:3]))
    json.dump(out, open(os.path.join(SRC, "bgm_fit.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
