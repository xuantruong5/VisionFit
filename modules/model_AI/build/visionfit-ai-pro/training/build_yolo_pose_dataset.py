"""Build a YOLO-Pose (17 COCO keypoints) dataset from data/mp_cache/ -> data/yolo_pose_gym/   (zero data leakage).

Split is by PERSON group (same rule as Phase B, never by frame):
  TEST (never exported, never trained/validated): holdout/a, person14_squat, pushup_nu_dung_chuan, pushup_sai_ha_nong
  VAL : person11_squat, person13_squat, person_push_nam (+ hit dat), person_push_nhomong
  TRAIN: every other squat / push-up person group (incline_press + standing demo are not part of this task)
MediaPipe 33 joints (offline pseudo-labels) -> COCO-17 + person bbox (10% padding).

Usage: python training/build_yolo_pose_dataset.py [--train-frames 2600] [--val-frames 500]
"""
import argparse, json, shutil, sys
from pathlib import Path
import cv2, numpy as np

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data" / "mp_cache"
OUT = ROOT / "data" / "yolo_pose_gym"
# COCO-17 index -> MediaPipe-33 index
COCO_FROM_MP = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
FLIP_IDX = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]
MAXSIDE = 640

GROUP_OF = {
    "pushup_nam_dung_chuan_1": "person_push_nam", "pushup_nam_dung_chuan_2": "person_push_nam",
    "pushup_nam_dung_chuan_3": "person_push_nam",
    "pushup_sai_vong_lung_2": "person_push_vonglung", "pushup_sai_vong_lung_preview": "person_push_vonglung",
    "pushup_sai_vong_lung_user_2": "person_push_vonglung",
    "pushup_sai_nho_mong": "person_push_nhomong", "pushup_sai_nho_mong_2": "person_push_nhomong",
    "pushup_sai_nho_mong_huongdan": "person_push_nhomong",
}
TEST = {"a", "person14_squat", "pushup_nu_dung_chuan", "pushup_sai_ha_nong"}
VAL_GROUPS = {"person11_squat", "person13_squat", "person_push_nam", "person_push_nhomong"}


def exercise_of(folder):
    return "push_up" if folder.startswith("push_up") else "squat" if folder.startswith("squat") else None


def label_line(p, W, H):
    """p (33,4) px -> YOLO-pose label line or None."""
    k = p[COCO_FROM_MP]
    if not np.isfinite(k[:, :2]).all():
        return None
    vis = k[:, 3]
    ok = vis >= 0.35
    if ok.sum() < 8:
        return None
    pts = k[ok, :2]
    x0, y0 = pts.min(0); x1, y1 = pts.max(0)
    bw, bh = x1 - x0, y1 - y0
    if bw < 8 or bh < 8:
        return None
    x0, x1 = max(0, x0 - 0.10 * bw), min(W, x1 + 0.10 * bw)
    y0, y1 = max(0, y0 - 0.10 * bh), min(H, y1 + 0.10 * bh)
    cols = [f"0 {(x0 + x1) / 2 / W:.6f} {(y0 + y1) / 2 / H:.6f} {(x1 - x0) / W:.6f} {(y1 - y0) / H:.6f}"]
    for (x, y, _, v) in k:
        inside = 0 <= x < W and 0 <= y < H
        flag = 2 if (v >= 0.5 and inside) else 1 if (v >= 0.2 and inside) else 0
        cols.append(f"{min(max(x / W, 0), 1):.6f} {min(max(y / H, 0), 1):.6f} {flag}" if flag else "0 0 0")
    return " ".join(cols)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--train-frames", type=int, default=2600)
    ap.add_argument("--val-frames", type=int, default=500)
    a = ap.parse_args()
    index = json.loads((CACHE / "index.json").read_text())
    clips = []
    for it in index:
        n = it["name"]; ex = exercise_of(it["folder"])
        if n in TEST or ex is None:
            continue
        g = GROUP_OF.get(n, n)
        clips.append(dict(name=n, rel=it["rel"], group=g, ex=ex, split="val" if g in VAL_GROUPS else "train"))
    assert not ({c["name"] for c in clips} & TEST)
    gs = {s: {c["group"] for c in clips if c["split"] == s} for s in ("train", "val")}
    assert not (gs["train"] & gs["val"]), "person leakage"
    if OUT.exists():
        shutil.rmtree(OUT)
    for s in ("train", "val"):
        (OUT / "images" / s).mkdir(parents=True); (OUT / "labels" / s).mkdir(parents=True)

    # frame budget: balanced squat / push-up, spread evenly over clips of that exercise
    stats = {}
    for split, total in (("train", a.train_frames), ("val", a.val_frames)):
        for ex in ("squat", "push_up"):
            cs = [c for c in clips if c["split"] == split and c["ex"] == ex]
            for c in cs:
                c["budget"] = total // 2 // max(len(cs), 1)
    for c in clips:
        d = np.load(CACHE / f"{c['name']}.npz", allow_pickle=True)
        pts = d["pts"]; W, H = int(d["W"]), int(d["H"])
        good = [i for i in range(len(pts)) if label_line(pts[i], W, H)]
        pick = set(np.linspace(0, len(good) - 1, min(c["budget"], len(good))).astype(int).tolist()) if good else set()
        want = {good[j] for j in pick}
        cap = cv2.VideoCapture(str(ROOT / "videos" / c["rel"]))
        i = n = 0
        s = min(1.0, MAXSIDE / max(W, H))
        while want:
            ok, fr = cap.read()
            if not ok:
                break
            if i in want:
                want.discard(i)
                if s < 1.0:
                    fr = cv2.resize(fr, (int(W * s), int(H * s)), interpolation=cv2.INTER_AREA)
                stem = f"{c['name']}_{i:05d}"
                cv2.imwrite(str(OUT / "images" / c["split"] / f"{stem}.jpg"), fr, [cv2.IMWRITE_JPEG_QUALITY, 92])
                (OUT / "labels" / c["split"] / f"{stem}.txt").write_text(label_line(pts[i], W, H) + "\n")
                n += 1
            i += 1
        cap.release()
        stats[c["name"]] = dict(split=c["split"], group=c["group"], ex=c["ex"], frames=n)
        print(f"{c['split']:5s} {c['ex']:7s} {c['name']:34s} {n}", flush=True)
    (OUT / "data.yaml").write_text(
        f"path: {OUT}\ntrain: images/train\nval: images/val\nkpt_shape: [17, 3]\nflip_idx: {FLIP_IDX}\nnames:\n  0: person\n")
    meta = dict(test_excluded=sorted(TEST), val_groups=sorted(gs["val"]), train_groups=sorted(gs["train"]), clips=stats,
                counts={s: {e: sum(v["frames"] for v in stats.values() if v["split"] == s and v["ex"] == e)
                            for e in ("squat", "push_up")} for s in ("train", "val")})
    (OUT / "split_meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    print(json.dumps(meta["counts"]))


if __name__ == "__main__":
    main()
