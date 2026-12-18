#!/usr/bin/env python3
"""faces_onnx.py <video> <out_dir> [samples_per_second=5]
The face tracker for computers without Apple Vision (Windows): the same job and the same output as faces_track.swift, so
faces.py track works unchanged. Finds every face with a small onnxruntime face detector (UltraFace RFB-320, MIT, shipped in
Clyp's runtime as models/face-rfb320.onnx, or FACE_MODEL=<file>), links detections into tracks, groups tracks into people, and
writes <out_dir>/faces_raw.json plus one thumbnail per person (<out_dir>/faces/p<N>.jpg).
Boxes are normalised 0-1 with the origin at the TOP-left of the upright picture (ffmpeg applies a phone video's rotation).
Needs numpy, Pillow and onnxruntime (all in Clyp's runtime Python) and ffmpeg/ffprobe on PATH."""
import json, os, subprocess, sys

def fail(msg): sys.stderr.write(msg + "\n"); sys.exit(1)
if len(sys.argv) < 3: fail("usage: faces_onnx <video> <out_dir> [sps]")
SRC, OUT = sys.argv[1], sys.argv[2]; SPS = float(sys.argv[3]) if len(sys.argv) > 3 else 5.0
try:
    import numpy as np
    import onnxruntime as ort
    from PIL import Image
except ImportError as e: fail(f"missing a Python part face tracking needs: {e.name}")

def model_path():
    cands = [os.environ.get("FACE_MODEL") or ""]
    if os.environ.get("CLYP_RUNTIME"): cands.append(os.path.join(os.environ["CLYP_RUNTIME"], "models", "face-rfb320.onnx"))
    here = os.path.dirname(os.path.abspath(__file__))
    cands += [os.path.join(here, "face-rfb320.onnx"), os.path.join(os.path.dirname(sys.executable), "..", "models", "face-rfb320.onnx")]
    for c in cands:
        if c and os.path.isfile(c): return c
    fail("the face detector model (face-rfb320.onnx) isn't in Clyp's runtime")

os.makedirs(os.path.join(OUT, "faces"), exist_ok=True)
pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration",
                     "-of", "json", SRC], capture_output=True, text=True)
try:
    j = json.loads(pr.stdout or "{}"); st = j["streams"][0]; W0, H0 = int(st["width"]), int(st["height"])
    rot = any(abs(int(sd.get("rotation", 0))) % 180 == 90 for sd in st.get("side_data_list") or [])
    if rot: W0, H0 = H0, W0
    DUR = float((j.get("format") or {}).get("duration") or 0)
except (KeyError, IndexError, ValueError): fail("cannot read video")
# decode upright frames at SPS, at most 960 px wide (thumbnails come from these; detection runs on a 320x240 copy)
FW = min(960, W0) // 2 * 2; FH = int(round(H0 * FW / W0)) // 2 * 2
cmd = ["ffmpeg", "-nostdin", "-v", "error", "-i", SRC, "-an", "-vf", f"fps={SPS},scale={FW}:{FH}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

so = ort.SessionOptions(); so.log_severity_level = 3; so.intra_op_num_threads = max(1, min(4, os.cpu_count() or 2))
sess = ort.InferenceSession(model_path(), so, providers=["CPUExecutionProvider"])
INP = sess.get_inputs()[0].name

def detect(img):
    x = np.asarray(img.resize((320, 240), Image.BILINEAR), dtype=np.float32)
    x = ((x - 127.0) / 128.0).transpose(2, 0, 1)[None]
    scores, boxes = sess.run(None, {INP: x})
    p = scores[0][:, 1]; keep = p > 0.7
    b, p = boxes[0][keep], p[keep]
    order = np.argsort(-p); out = []
    while order.size:                                               # hard NMS, IoU 0.3 (the detector's own demo settings)
        i = order[0]; out.append(i)
        if order.size == 1: break
        r = order[1:]
        x1 = np.maximum(b[i, 0], b[r, 0]); y1 = np.maximum(b[i, 1], b[r, 1]); x2 = np.minimum(b[i, 2], b[r, 2]); y2 = np.minimum(b[i, 3], b[r, 3])
        inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
        a = (b[i, 2] - b[i, 0]) * (b[i, 3] - b[i, 1]); ar = (b[r, 2] - b[r, 0]) * (b[r, 3] - b[r, 1])
        order = r[inter / (a + ar - inter + 1e-9) <= 0.3]
    dets = []
    for i in out:
        x1, y1, x2, y2 = [float(min(1, max(0, v))) for v in b[i]]
        if x2 - x1 > 0.025 and y2 > y1: dets.append((x1, y1, x2 - x1, y2 - y1))
    return dets

def iou(a, b):
    x1, y1 = max(a[1], b[1]), max(a[2], b[2]); x2, y2 = min(a[1] + a[3], b[1] + b[3]), min(a[2] + a[4], b[2] + b[4])
    i = max(0, x2 - x1) * max(0, y2 - y1); return i / (a[3] * a[4] + b[3] * b[4] - i + 1e-9)

class Track:
    def __init__(self): self.dets, self.best, self.area, self.sig = [], None, 0.0, None

tracks, open_, n, frame_bytes = [], [], 0, FW * FH * 3
while True:
    buf = proc.stdout.read(frame_bytes)
    if len(buf) < frame_bytes: break
    t = n / SPS; n += 1
    img = Image.frombuffer("RGB", (FW, FH), buf, "raw", "RGB", 0, 1)
    found = [(t,) + d for d in detect(img)]
    open_ = [tr for tr in open_ if t - tr.dets[-1][0] < 1.2]       # a track survives a 1.2 s gap (turned head, B-roll)
    used = set()
    for d in found:
        best_k, best_v = -1, 0.15
        for k, tr in enumerate(open_):
            if k in used: continue
            v = iou(tr.dets[-1], d)
            if v > best_v: best_v, best_k = v, k
        if best_k >= 0: tr = open_[best_k]; used.add(best_k)
        else: tr = Track(); tracks.append(tr); open_.append(tr); used.add(len(open_) - 1)
        tr.dets.append(d)
        area = d[3] * d[4]
        if area > tr.area:                                          # the biggest view of this face: thumbnail + look
            cx, cy = (d[1] + d[3] / 2) * FW, (d[2] + d[4] / 2) * FH; s = max(d[3] * FW, d[4] * FH) * 1.45
            box = (int(max(0, cx - s / 2)), int(max(0, cy - s / 2)), int(min(FW, cx + s / 2)), int(min(FH, cy + s / 2)))
            if box[2] - box[0] > 4 and box[3] - box[1] > 4: tr.best = img.crop(box).copy(); tr.area = area
proc.stdout.close(); proc.wait()
samples = n
if samples == 0: fail("cannot read video (no frames decoded)")

tracks = [tr for tr in tracks if len(tr.dets) >= max(3, SPS * 0.6)]   # drop flickers (under ~0.6 s)
for tr in tracks:                                                     # a small look signature: 24x24 grey, normalised
    if tr.best is not None:
        g = np.asarray(tr.best.convert("L").resize((24, 24), Image.BILINEAR), dtype=np.float32).ravel()
        g -= g.mean(); nn = np.linalg.norm(g); tr.sig = g / nn if nn else None

def look(a, b): return float(np.dot(a.sig, b.sig)) if a.sig is not None and b.sig is not None else -1.0
def mean_box(tr): return (0,) + tuple(sum(d[k] for d in tr.dets) / len(tr.dets) for k in (1, 2, 3, 4))
def overlap(a, b): return a.dets[0][0] <= b.dets[-1][0] and b.dets[0][0] <= a.dets[-1][0]

people = []                                                           # similar look, or the same spot at different times
for tr in sorted(tracks, key=lambda x: -len(x.dets)):
    home = -1
    for k, grp in enumerate(people):
        if any(overlap(o, tr) for o in grp): continue                # two faces on screen at once are two people
        if any(look(o, tr) > 0.8 or iou(mean_box(o), mean_box(tr)) > 0.35 for o in grp): home = k; break
    if home < 0: people.append([tr])
    else: people[home].append(tr)

plist = []
for k, grp in enumerate(people):
    pid = f"p{k + 1}"; dets = sorted((d for tr in grp for d in tr.dets), key=lambda d: d[0])
    best = max(grp, key=lambda tr: tr.area).best
    if best is not None: best.save(os.path.join(OUT, "faces", pid + ".jpg"), "JPEG", quality=85)
    plist.append({"id": pid, "thumb": f"faces/{pid}.jpg", "detections": len(dets), "first": dets[0][0] if dets else 0,
                  "last": dets[-1][0] if dets else 0, "share": len(dets) / max(1, samples),
                  "boxes": [[round(d[0], 3), round(d[1], 4), round(d[2], 4), round(d[3], 4), round(d[4], 4)] for d in dets]})
plist.sort(key=lambda p: -p["detections"])
json.dump({"video": SRC, "width": float(W0), "height": float(H0), "duration": DUR or samples / SPS, "sps": SPS, "samples": samples,
           "people": plist}, open(os.path.join(OUT, "faces_raw.json"), "w"))
print(f"faces: {samples} frames sampled, {len(tracks)} tracks, {len(people)} people")
