"""Cache MediaPipe keypoints (offline annotation) for every unique video -> data/mp_cache/<name>.npz

Each file: pts (T,33,4) float32 in ORIGINAL-FRAME pixels [x,y,z,vis] (NaN rows = no person), fps, W, H, folder, md5.
Byte-identical videos are de-duplicated (canonical copy = the one under squat|push_up/{dung,sai}/).
MediaPipe is used here only as the offline sensor for building training data (RunningMode.VIDEO, fresh detector per clip).

Usage: python training/build_mp_cache.py [--jobs 4]
"""
import argparse
import hashlib
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
CACHE = ROOT / "data" / "mp_cache"


def folder_label(rel):
    parts = Path(rel).parts
    return "/".join(parts[:-1])           # e.g. squat/dung, push_up/sai, holdout, incline_press


def collect():
    by_hash = {}
    for p in sorted((ROOT / "videos").rglob("*.mp4")):
        if "uploads" in p.parts:
            continue
        by_hash.setdefault(hashlib.md5(p.read_bytes()).hexdigest(), []).append(p)
    out = []
    for h, ps in by_hash.items():
        ps = sorted(ps, key=lambda q: (0 if ("/dung/" in str(q) or "/sai/" in str(q)) else 1, str(q)))
        out.append((h, ps[0], [str(q.relative_to(ROOT / "videos")) for q in ps[1:]]))
    return sorted(out, key=lambda t: str(t[1]))


def work(item):
    h, path, dups = item
    from core.pose_engines import MediaPipeEngine
    rel = str(path.relative_to(ROOT / "videos"))
    out = CACHE / (path.stem + ".npz")
    cap = cv2.VideoCapture(str(path)); fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    W, H = int(cap.get(3)), int(cap.get(4))
    eng = MediaPipeEngine(mode="video"); pts, i = [], 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        p = eng.detect(cv2.cvtColor(f, cv2.COLOR_BGR2RGB), int(round(i * 1000.0 / fps)))
        pts.append(np.full((33, 4), np.nan, np.float32) if p is None else p); i += 1
    cap.release(); eng.close()
    np.savez_compressed(out, pts=np.stack(pts), fps=fps, W=W, H=H, folder=folder_label(rel), rel=rel, md5=h)
    return dict(name=path.stem, rel=rel, frames=i, fps=round(fps, 2), size=[W, H], folder=folder_label(rel), duplicates=dups)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--jobs", type=int, default=4)
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    items = collect()
    with Pool(a.jobs) as pool:
        meta = pool.map(work, items, chunksize=1)
    (CACHE / "index.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    print(len(meta), "unique videos cached;", sum(m["frames"] for m in meta), "frames")
    for m in meta:
        print(f"  {m['folder']:16s} {m['name']:42s} {m['frames']:5d}f {m['fps']}fps")


if __name__ == "__main__":
    main()
