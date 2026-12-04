"""A/B/C: pose_unified_v1 vs v2_candidate vs v3_candidate on 3 sets of videos.

  baseline  : 5 videos that were in the v2/v3 TRAIN split (optimistic for v2/v3)
  val       : 9 videos in the v2/v3 val split (selection was done on val-frames -> mildly optimistic)
  holdout   : videos/holdout/*.mp4 - never trained on anywhere: the only fully unseen test

Per video / model: joint error vs MediaPipe (reference proxy, trunk-normalised), knee|elbow angle MAE and range,
reps (GOOD/BAD) from the PRODUCTION analyzers (analyze_*_video with model_asset_path), export time, CPU ms/frame.
`ref_fsm_mp` = reps the same FSM counts when fed MediaPipe keypoints (what is achievable with correct keypoints).
Usage: AB_TMP=/tmp/x python training/ab_compare.py
"""
import json, os, sys, time, hashlib
from pathlib import Path
import cv2, numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "training"))
from core.pose_model import infer_rgb, load_pose_model, IMAGE_SIZE  # noqa: E402
from analyzers.visionfit import analyze_squat_video, BiomechanicalSquatAnalyzer, FULL_SKELETON_CONNECTIONS as EDGES  # noqa: E402
from analyzers.push_up_analyzer import analyze_push_up_video, BiomechanicalPushUpAnalyzer  # noqa: E402
import mediapipe as mp  # noqa: E402  (offline reference only)

OUT = ROOT / "reports" / "ab_compare"; OUT.mkdir(parents=True, exist_ok=True)
TMP = Path(os.environ.get("AB_TMP", "/tmp/ab_tmp")); TMP.mkdir(parents=True, exist_ok=True)
CK = {"v1": "pose_unified_v1.pt", "v2": "pose_unified_v2_candidate.pt", "v3": "pose_unified_v3_candidate.pt"}
CK = {k: ROOT / "models" / v for k, v in CK.items() if (ROOT / "models" / v).is_file()}
MODELS = {k: load_pose_model(str(v), device="cpu") for k, v in CK.items()}

BASE = [("squat", "squat/dung/person10_squat.mp4"), ("squat", "squat/dung/squat_dung_nu_chuan_2.mp4"),
        ("squat", "squat/dung/squat_dung_nu_45do_chuan.mp4"), ("squat", "squat/sai/squat_sai_ha_nong_doc_1080p.mp4"),
        ("push_up", "push_up/dung/pushup_dung_nu_chuan_10reps.mp4")]
VAL = [("squat", "squat/dung/person11_squat.mp4"), ("squat", "squat/dung/person12_squat.mp4"), ("squat", "squat/sai/person13_squat.mp4"),
       ("squat", "squat/sai/person14_squat.mp4"), ("push_up", "push_up/dung/pushup_nam_dung_chuan_1.mp4"),
       ("push_up", "push_up/dung/pushup_nam_dung_chuan_2.mp4"), ("push_up", "push_up/dung/pushup_nam_dung_chuan_3.mp4"),
       ("push_up", "push_up/dung/pushup_nu_dung_chuan.mp4"), ("push_up", "push_up/sai/pushup_sai_ha_nong.mp4")]
HOLD = [("push_up" if "push" in p.name.lower() else "squat", f"holdout/{p.name}") for p in sorted((ROOT / "videos" / "holdout").glob("*.mp4"))]
GROUPS = {"head": list(range(0, 11)), "shoulder": [11, 12], "elbow": [13, 14], "hip": [23, 24], "knee": [25, 26], "ankle": [27, 28]}
BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]


def lb(model, rgb):
    h, w = rgb.shape[:2]; s = min(IMAGE_SIZE / h, IMAGE_SIZE / w); nh, nw = max(1, int(h * s)), max(1, int(w * s))
    c = np.zeros((IMAGE_SIZE, IMAGE_SIZE, 3), np.uint8); t = (IMAGE_SIZE - nh) // 2; l = (IMAGE_SIZE - nw) // 2
    c[t:t + nh, l:l + nw] = cv2.resize(rgb, (nw, nh), interpolation=cv2.INTER_AREA)
    r = infer_rgb(model, c); p = np.zeros((33, 4), np.float32)
    p[:, 0] = (r[:, 0] * IMAGE_SIZE - l) / nw * w; p[:, 1] = (r[:, 1] * IMAGE_SIZE - t) / nh * h; p[:, 3] = r[:, 3]
    return p


def ang(a, b, c):
    v1, v2 = a - b, c - b; n = np.linalg.norm(v1) * np.linalg.norm(v2)
    return 180.0 if n < 1e-6 else float(np.degrees(np.arccos(np.clip(v1 @ v2 / n, -1, 1))))


def fsm_reps(ex, series, fps):
    an = BiomechanicalSquatAnalyzer() if ex == "squat" else BiomechanicalPushUpAnalyzer()
    for i, p in enumerate(series):
        if p is not None: an.process_frame(p, sec=i / fps)
    an.finalize(sec=len(series) / fps)
    return an.completed_reps


def per_video(ex, rel, overlay, split):
    path = ROOT / "videos" / rel; name = path.stem
    cap = cv2.VideoCapture(str(path)); fps = cap.get(5) or 30.0; W, H = int(cap.get(3)), int(cap.get(4)); frames = []
    while True:
        ok, f = cap.read()
        if not ok: break
        frames.append(f)
    cap.release()
    det = mp.tasks.vision.PoseLandmarker.create_from_options(mp.tasks.vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(ROOT / "models/mediapipe/pose_landmarker_full.task")),
        running_mode=mp.tasks.vision.RunningMode.VIDEO, num_poses=1))
    P = {k: [] for k in MODELS}; M = []; ms = {k: [] for k in MODELS}
    for i, f in enumerate(frames):
        rgb = cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
        for k in P:
            t0 = time.perf_counter(); P[k].append(lb(MODELS[k], rgb)); ms[k].append((time.perf_counter() - t0) * 1000)
        r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(round(i * 1000 / fps)))
        M.append(np.array([[q.x * W, q.y * H, 0, q.visibility if q.visibility is not None else 1.0] for q in r.pose_landmarks[0]], np.float32) if r.pose_landmarks else None)
    valid = [m for m in M if m is not None]
    side = "L" if np.mean([m[[23, 25, 27], 3].min() for m in valid]) >= np.mean([m[[24, 26, 28], 3].min() for m in valid]) else "R"
    J = {("squat", "L"): (23, 25, 27), ("squat", "R"): (24, 26, 28), ("push_up", "L"): (11, 13, 15), ("push_up", "R"): (12, 14, 16)}[(ex, side)]
    res = {"video": rel, "split": split, "exercise": ex, "frames": len(frames), "size": [W, H], "ref_fsm_mp": fsm_reps(ex, M, fps),
           "ref_angle_p5_p95": None}
    ea0 = [ang(*[m[j, :2] for j in J]) for m in M if m is not None and min(m[list(J), 3]) >= 0.5]
    if ea0: res["ref_angle_p5_p95"] = [round(float(np.percentile(ea0, 5))), round(float(np.percentile(ea0, 95)))]
    for k in MODELS:
        errs, grp, ea, eb, allang = [], {g: [] for g in GROUPS}, [], [], []
        for pn, m in zip(P[k], M):
            allang.append(ang(*[pn[j, :2] for j in J]))
            if m is None: continue
            trunk = max(10.0, float(np.linalg.norm((m[11, :2] + m[12, :2]) / 2 - (m[23, :2] + m[24, :2]) / 2)))
            d = np.linalg.norm(pn[:, :2] - m[:, :2], axis=1) / trunk
            errs.append(float(d[BODY].mean()))
            for g, ix in GROUPS.items(): grp[g].append(float(d[ix].mean()))
            if min(m[list(J), 3]) >= 0.5:
                ea.append(ang(*[pn[j, :2] for j in J])); eb.append(ang(*[m[j, :2] for j in J]))
        fn = analyze_squat_video if ex == "squat" else analyze_push_up_video
        t0 = time.perf_counter(); rep = fn(str(path), out_video_path=str(TMP / f"{name}_{k}.mp4"), report_path=None, engine="posenet", model_asset_path=str(CK[k]))
        t_exp = time.perf_counter() - t0
        res[k] = dict(nme=round(float(np.mean(errs)), 3), nme_group={g: round(float(np.mean(v)), 3) for g, v in grp.items()},
                      angle_mae=round(float(np.mean(np.abs(np.array(ea) - np.array(eb)))), 1) if ea else None,
                      angle_p5_p95=[round(float(np.percentile(allang, 5))), round(float(np.percentile(allang, 95)))],
                      reps=rep.get("total_reps_counted"), good=rep.get("good_reps_count"), bad=rep.get("bad_reps_count"),
                      export_sec=round(t_exp, 1), cpu_ms_per_frame=round(float(np.mean(ms[k])), 1), sha=rep.get("model_sha256"))
    if overlay:
        ia = int(np.argmin([ang(*[m[j, :2] for j in J]) if m is not None else 999 for m in M]))
        rows = []
        for k_ in sorted({len(frames) // 8, ia}):
            row = []
            for nm, Q in [(k, P[k][k_]) for k in MODELS] + [("MediaPipe", M[k_])]:
                o = frames[k_].copy()
                if Q is not None:
                    for a, b in EDGES:
                        if Q[a, 3] > .4 and Q[b, 3] > .4: cv2.line(o, tuple(map(int, Q[a, :2])), tuple(map(int, Q[b, :2])), (0, 220, 255), max(2, W // 250))
                    for j in range(33):
                        if Q[j, 3] > .4: cv2.circle(o, tuple(map(int, Q[j, :2])), max(3, W // 140), (0, 0, 255), -1)
                cv2.putText(o, f"{nm} f{k_}", (10, 40), cv2.FONT_HERSHEY_SIMPLEX, max(0.8, W / 900), (0, 255, 0), 2); row.append(o)
            rows.append(np.hstack(row))
        sheet = np.vstack(rows); sc = 1800.0 / sheet.shape[1]
        cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.resize(sheet, None, fx=sc, fy=sc))
    return res


def main():
    out = {"checkpoints": {k: {"path": str(v), "sha256_16": hashlib.sha256(v.read_bytes()).hexdigest()[:16]} for k, v in CK.items()}, "videos": []}
    plan = [(ex, rel, True, "holdout") for ex, rel in HOLD] + [(ex, rel, True, "baseline") for ex, rel in BASE] + \
           [(ex, rel, rel.endswith(("person11_squat.mp4", "pushup_nu_dung_chuan.mp4")), "val") for ex, rel in VAL]
    for ex, rel, ov, split in plan:
        out["videos"].append(per_video(ex, rel, ov, split)); print(json.dumps(out["videos"][-1], ensure_ascii=False), flush=True)
        (OUT / "ab_results.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
