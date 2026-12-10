"""OpenGameArt 에서 배경 음악 후보를 받는다(12-10, 개발 때만) — 몬스터 어드벤처의 받기 도구를 그대로 쓰고 검색어 · 폴더만 바꿈.
CC0 만 받는다(출처 표기 화면이 없어서). 받은 것: C:/dev/_source/civ-war/audio/oga + meta.json. 고르기는 tools/bgm_fit.py.
  python tools/bgm_fetch.py [검색어당 쪽 수=1]
"""
import sys
sys.path.insert(0, r"C:\dev\monster-adventure\tools")
import bgm_oga_fetch as f

f.OUT = r"C:\dev\_source\civ-war\audio\oga"
f.LIC = {"4": "CC0"}
f.KEYS = ["orchestral", "epic", "war", "march", "strategy", "ancient", "medieval", "tavern", "lute", "kingdom", "empire",
          "heroic", "fanfare", "military", "industrial", "steampunk", "modern war", "army", "cinematic", "title theme",
          "main menu", "defeat", "game over", "sad", "tribal", "roman", "civilization"]
if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    f.main(int(sys.argv[1]) if len(sys.argv) > 1 else 1)
