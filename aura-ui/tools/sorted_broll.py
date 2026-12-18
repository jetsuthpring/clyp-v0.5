#!/usr/bin/env python3
"""sorted_broll.py <library/broll-sorted> <list.json> — adds the B-roll a "Sort my footage" run just wrote into the creator's
own B-roll library, then refreshes the asset search index, so Visuals can offer it in their edits.

<list.json> is {"clips": [{"path": <relative to the library folder>, "what", "tags", "duration", "frame": <a jpg>,
"drive_id"?: a clip from a Drive link, remembered but not downloaded, "w"/"h"?}]} from
sort-api.js. The library keeps the AURAi describer format (<folder>/.broll/library.json, clips{key: {...}}), which
library/brain/brain/ingest.py broll_items() already reads. Nothing outside the given library folder (library/broll-sorted or library/broll-linked) is written."""
import hashlib, json, os, shutil, subprocess, sys

lib, listfile = os.path.abspath(sys.argv[1]), sys.argv[2]
meta = os.path.join(lib, ".broll"); os.makedirs(os.path.join(meta, "thumbs"), exist_ok=True)
jf = os.path.join(meta, "library.json")
data = json.load(open(jf)) if os.path.exists(jf) else {"clips": {}}
H = os.path.expanduser("~")
FFPROBE = next((x for x in [f"{H}/.local/bin/ffprobe", "/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"] if os.path.exists(x)), "ffprobe")


def size(p):
    try:
        out = subprocess.run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation",
                              "-of", "json", p], capture_output=True, text=True, timeout=30).stdout
        s = json.loads(out)["streams"][0]; w, h = s.get("width"), s.get("height")
        rot = abs(int(next((d.get("rotation", 0) for d in s.get("side_data_list", []) if "rotation" in d), 0)))
        return (h, w) if rot in (90, 270) else (w, h)
    except Exception:
        return None, None


added = 0
for c in json.load(open(listfile))["clips"]:
    p = os.path.join(lib, c["path"])
    drive = c.get("drive_id")
    if not os.path.exists(p) and not drive:           # a linked clip lives on Drive until an edit uses it (brain/remote.py)
        continue
    key = "s" + hashlib.sha1(c["path"].encode()).hexdigest()[:11]
    thumb = None
    if c.get("frame") and os.path.exists(c["frame"]):
        thumb = os.path.join(meta, "thumbs", key + ".jpg"); shutil.copyfile(c["frame"], thumb)
    w, h = size(p) if os.path.exists(p) else (c.get("w"), c.get("h"))
    if key not in data["clips"]:
        added += 1
    data["clips"][key] = {"path": c["path"], "what": c.get("what", ""), "tags": c.get("tags", []), "mood": (c.get("look") or {}).get("mood", ""),
                          "motion": (c.get("look") or {}).get("motion", ""), "energy": (c.get("look") or {}).get("energy") or 3,
                          "shot": (c.get("look") or {}).get("shot", ""), "w": w, "h": h, "duration": c.get("duration"), "sheet": thumb,
                          "folder_words": [x.lower() for x in os.path.dirname(c["path"]).replace("–", " ").replace("/", " ").split() if len(x) > 2],
                          "source": "aurai-link" if drive else "aurai-sort"}
    if drive:
        data["clips"][key]["drive_id"] = drive
    if c.get("unusable"):                              # the creator removed it on Sort footage: kept out of the asset search
        data["clips"][key]["unusable"] = True
json.dump(data, open(jf, "w"), indent=1, ensure_ascii=False)
print(f"added {added} clips ({len(data['clips'])} in the sorted B-roll library)")
AS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".claude/skills/asset-search/scripts/asset_search.sh")
r = subprocess.run(["bash", AS, "index"], capture_output=True, text=True, timeout=3000)
print((r.stdout + r.stderr).strip().splitlines()[-3:] if (r.stdout or r.stderr) else "")
sys.exit(r.returncode)
