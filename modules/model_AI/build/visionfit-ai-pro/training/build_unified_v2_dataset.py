"""Build data/pose_unified_v2.npz from EVERY video under videos/ (offline annotation with MediaPipe).

* Preprocessing is identical to inference: letterbox into 128x128 (aspect kept, black bars); keypoints are stored
  in CANVAS-normalised coordinates (0..1) + MediaPipe visibility (0 if the landmark is outside the frame).
* Byte-identical videos are de-duplicated by MD5 (several copies exist) so a clip can never sit in train AND val.
* `groups` = person identity (several clips of the same person share one group) -> split is by group, never by frame.
* MediaPipe is used ONLY here (offline labelling). It is a reference proxy, not absolute ground truth.

Usage: python training/build_unified_v2_dataset.py
"""
import hashlib
import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "pose_unified_v2.npz"
CACHE = ROOT / "data" / "v2_cache"
TASK = ROOT / "models" / "mediapipe" / "pose_landmarker_full.task"
S = 128

# person-identity groups (clips known/likely to show the same person). Everything else = its own group.
GROUP_OF = {
    "pushup_nam_dung_chuan_1": "person_push_nam", "pushup_nam_dung_chuan_2": "person_push_nam",
    "pushup_nam_dung_chuan_3": "person_push_nam", "hit đất": "person_push_nam",
    "pushup_sai_vong_lung_2": "person_push_vonglung", "pushup_sai_vong_lung_preview": "person_push_vonglung",
    "pushup_sai_vong_lung_user_2": "person_push_vonglung", "hít đất sai": "person_push_vonglung",
    "hít đất sai 2": "person_push_vonglung",
    "pushup_sai_nho_mong": "person_push_nhomong", "pushup_sai_nho_mong_2": "person_push_nhomong",
    "pushup_sai_nho_mong_huongdan": "person_push_nhomong",
}
# held-out validation groups (chosen to cover squat + push-up, strangers and new scenes). User-requested
# training videos (squat_dung_nu_chuan_2, squat_dung_nu_45do_chuan, pushup_dung_nu_chuan_10reps) are NOT here.
VAL_GROUPS = {"person11_squat", "person12_squat", "person13_squat", "person14_squat",
              "person_push_nam", "pushup_nu_dung_chuan", "pushup_sai_ha_nong"}


def exercise_of(p: Path):
    s = str(p)
    return "push_up" if "/push_up/" in s else "squat" if "/squat/" in s else "incline_press" if "incline" in s else "standing"


def process(args):
    vid, name = args
    import mediapipe as mp
    cache = CACHE / (hashlib.md5(str(vid).encode()).hexdigest()[:10] + ".npz")
    if cache.exists():
        d = np.load(cache, allow_pickle=True)
        return name, d["images"], d["keypoints"], d["frame_idx"]
    det = mp.tasks.vision.PoseLandmarker.create_from_options(mp.tasks.vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(TASK)),
        running_mode=mp.tasks.vision.RunningMode.VIDEO, num_poses=1))
    cap = cv2.VideoCapture(str(vid)); fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    imgs, kps, idx, i = [], [], [], 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        h, w = f.shape[:2]; rgb = cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
        r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(round(i * 1000 / fps)))
        if r.pose_landmarks:
            s = min(S / h, S / w); nh, nw = max(1, int(h * s)), max(1, int(w * s))
            canvas = np.zeros((S, S, 3), np.uint8); top = (S - nh) // 2; left = (S - nw) // 2
            canvas[top:top + nh, left:left + nw] = cv2.resize(rgb, (nw, nh), interpolation=cv2.INTER_AREA)
            k = np.zeros((33, 3), np.float32)
            for j, q in enumerate(r.pose_landmarks[0]):
                inside = (0.0 <= q.x <= 1.0) and (0.0 <= q.y <= 1.0)
                k[j] = [(q.x * nw + left) / S, (q.y * nh + top) / S, (q.visibility if q.visibility is not None else 1.0) * (1.0 if inside else 0.0)]
            imgs.append(canvas); kps.append(k); idx.append(i)
        i += 1
    cap.release()
    imgs = np.stack(imgs) if imgs else np.zeros((0, S, S, 3), np.uint8)
    kps = np.stack(kps) if kps else np.zeros((0, 33, 3), np.float32)
    CACHE.mkdir(exist_ok=True)
    np.savez_compressed(cache, images=imgs, keypoints=kps, frame_idx=np.array(idx), name=name)
    print(f"  {name}: {len(imgs)}/{i} frames labelled", flush=True)
    return name, imgs, kps, np.array(idx)


def main():
    vids = sorted(p for p in (ROOT / "videos").rglob("*") if p.suffix.lower() in (".mp4", ".mov") and not ({"uploads", "holdout"} & set(p.parts)))   # holdout/ = test-only clips, never trained on
    by_hash = {}
    for p in vids:
        by_hash.setdefault(hashlib.md5(p.read_bytes()).hexdigest(), []).append(p)
    uniq, dropped = [], []
    for ps in by_hash.values():
        # canonical copy = the one in squat|push_up/{dung,sai}/ (named by the team), not stock/general copies
        ps = sorted(ps, key=lambda q: (0 if ("/dung/" in str(q) or "/sai/" in str(q)) else 1, str(q)))
        uniq.append(ps[0]); dropped += [(str(q.relative_to(ROOT)), str(ps[0].relative_to(ROOT))) for q in ps[1:]]
    uniq.sort()
    print(f"{len(vids)} videos, {len(uniq)} unique, dropped duplicates:", *dropped, sep="\n  ")
    t0 = time.time()
    with Pool(4) as pool:
        res = pool.map(process, [(p, p.stem) for p in uniq], chunksize=1)
    images, kps, groups, videos, exs, fidx = [], [], [], [], [], []
    for (name, im, kp, ix), p in zip(res, uniq):
        g = GROUP_OF.get(name, name)
        images.append(im); kps.append(kp); groups += [g] * len(im); videos += [name] * len(im)
        exs += [exercise_of(p)] * len(im); fidx.append(ix)
    images = np.concatenate(images); kps = np.concatenate(kps)
    groups = np.array(groups); videos = np.array(videos); exs = np.array(exs); fidx = np.concatenate(fidx)
    is_val = np.isin(groups, list(VAL_GROUPS))
    # sanity: no group in both splits
    assert not (set(groups[is_val]) & set(groups[~is_val]))
    np.savez_compressed(OUT, images=images, keypoints=kps, groups=groups, videos=videos, exercises=exs, frame_idx=fidx, is_val=is_val)
    meta = dict(frames=int(len(images)), val_frames=int(is_val.sum()), val_pct=round(100 * float(is_val.mean()), 1),
                train_groups=sorted(set(groups[~is_val])), val_groups=sorted(set(groups[is_val])),
                duplicates_dropped=dropped, per_exercise={e: int((exs == e).sum()) for e in set(exs)},
                preprocessing="letterbox 128x128 (black bars), canvas-normalised keypoints, MediaPipe pose_landmarker_full labels",
                built_sec=round(time.time() - t0, 1), sha256=hashlib.sha256(OUT.read_bytes()).hexdigest())
    (ROOT / "data" / "pose_unified_v2_meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    print(json.dumps({k: v for k, v in meta.items() if k not in ("duplicates_dropped",)}, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
