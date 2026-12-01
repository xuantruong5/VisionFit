"""A/B: PoseNet v1 | v3 (Heatmap) | YOLOv8n-pose pretrained | YOLOv8n-pose v4 fine-tuned | MediaPipe.

  test     : 4 strangers never used to train/val YOLO v4  (holdout/a=5 reps GT, person14_squat, pushup_nu_dung_chuan, pushup_sai_ha_nong)
  baseline : 5 videos of the usual baseline set (in YOLO-v4 TRAIN split -> optimistic for v4, shown for continuity)
Per video / sensor: joint error vs MediaPipe (trunk-normalised, 12 body joints), knee|elbow angle MAE, reps GOOD/BAD from the PRODUCTION
analyzers, export time, CPU ms/frame. Overlays -> reports/ab_yolo_v4/<video>.jpg, numbers -> ab_yolo_v4_results.json
Usage: python training/ab_yolo_v4.py"""
import json, sys, time, hashlib, os
from pathlib import Path
import cv2, numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core.pose_model import infer_rgb, load_pose_model, IMAGE_SIZE
from core.pose_engines import YoloPoseEngine
from analyzers.visionfit import analyze_squat_video, BiomechanicalSquatAnalyzer, FULL_SKELETON_CONNECTIONS as EDGES
from analyzers.push_up_analyzer import analyze_push_up_video, BiomechanicalPushUpAnalyzer
import mediapipe as mp

OUT = ROOT / "reports" / os.environ.get("AB_OUT", "ab_yolo_v4"); OUT.mkdir(parents=True, exist_ok=True)
TMP = Path(os.environ.get("AB_TMP", "/tmp/ab_yolo_tmp")); TMP.mkdir(parents=True, exist_ok=True)
M = ROOT / "models"
POSE = {"posenet_v1": M / "pose_unified_v1.pt", "posenet_v3": M / "pose_unified_v3_candidate.pt"}
YOLO = {"yolo_pretrained": M / "_dl/yolov8n-pose.pt", "yolo_v4": M / "pose_yolo_v4_candidate.pt", "yolo_v4b": M / "pose_yolo_v4b_candidate.pt"}
_SEL = os.environ.get("AB_SENSORS")                      # e.g. "yolo_pretrained,yolo_v4,yolo_v4b,mediapipe"
SENSORS = _SEL.split(",") if _SEL else list(POSE) + ["yolo_pretrained", "yolo_v4", "mediapipe"]
POSE = {k: v for k, v in POSE.items() if k in SENSORS}; YOLO = {k: v for k, v in YOLO.items() if k in SENSORS}
POSEM = {k: load_pose_model(str(v), device="cpu") for k, v in POSE.items()}
YOLOM = {k: YoloPoseEngine(weights=str(v)) for k, v in YOLO.items()}
GT = {"a": 5}
TEST = [("squat", "holdout/a.mp4"), ("squat", "squat/sai/person14_squat.mp4"),
        ("push_up", "push_up/dung/pushup_nu_dung_chuan.mp4"), ("push_up", "push_up/sai/pushup_sai_ha_nong.mp4")]
BASE = [("squat", "squat/dung/person10_squat.mp4"), ("squat", "squat/dung/squat_dung_nu_chuan_2.mp4"),
        ("squat", "squat/dung/squat_dung_nu_45do_chuan.mp4"), ("squat", "squat/sai/squat_sai_ha_nong_doc_1080p.mp4"),
        ("push_up", "push_up/dung/pushup_dung_nu_chuan_10reps.mp4")]
GROUPS = {"head": [0, 2, 5, 7, 8], "shoulder": [11, 12], "elbow": [13, 14], "hip": [23, 24], "knee": [25, 26], "ankle": [27, 28]}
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


def per_video(ex, rel, split):
    path = ROOT / "videos" / rel; name = path.stem
    cap = cv2.VideoCapture(str(path)); fps = cap.get(5) or 30.0; W, H = int(cap.get(3)), int(cap.get(4)); frames = []
    while True:
        ok, f = cap.read()
        if not ok: break
        frames.append(f)
    cap.release()
    det = mp.tasks.vision.PoseLandmarker.create_from_options(mp.tasks.vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(M / "mediapipe/pose_landmarker_full.task")),
        running_mode=mp.tasks.vision.RunningMode.VIDEO, num_poses=1))
    P = {k: [] for k in SENSORS}; ms = {k: [] for k in SENSORS}
    for i, f in enumerate(frames):
        rgb = cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
        for k in SENSORS:
            t0 = time.perf_counter()
            if k in POSEM: q = lb(POSEM[k], rgb)
            elif k in YOLOM: q = YOLOM[k].detect(rgb)
            else:
                r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(round(i * 1000 / fps)))
                q = np.array([[p.x * W, p.y * H, 0, p.visibility if p.visibility is not None else 1.0] for p in r.pose_landmarks[0]], np.float32) if r.pose_landmarks else None
            ms[k].append((time.perf_counter() - t0) * 1000); P[k].append(q)
    Mref = P["mediapipe"]
    valid = [m for m in Mref if m is not None]
    side = "L" if np.mean([m[[23, 25, 27], 3].min() for m in valid]) >= np.mean([m[[24, 26, 28], 3].min() for m in valid]) else "R"
    J = {("squat", "L"): (23, 25, 27), ("squat", "R"): (24, 26, 28), ("push_up", "L"): (11, 13, 15), ("push_up", "R"): (12, 14, 16)}[(ex, side)]
    res = {"video": rel, "split": split, "exercise": ex, "frames": len(frames), "size": [W, H], "gt_reps": GT.get(name)}
    for k in SENSORS:
        errs, grp, ea, eb = [], {g: [] for g in GROUPS}, [], []
        miss = sum(q is None for q in P[k])
        for pn, m in zip(P[k], Mref):
            if pn is None or m is None or k == "mediapipe": continue
            trunk = max(10.0, float(np.linalg.norm((m[11, :2] + m[12, :2]) / 2 - (m[23, :2] + m[24, :2]) / 2)))
            d = np.linalg.norm(pn[:, :2] - m[:, :2], axis=1) / trunk
            errs.append(float(d[BODY].mean()))
            for g, ix in GROUPS.items(): grp[g].append(float(d[ix].mean()))
            if min(m[list(J), 3]) >= 0.5:
                ea.append(ang(*[pn[j, :2] for j in J])); eb.append(ang(*[m[j, :2] for j in J]))
        fn = analyze_squat_video if ex == "squat" else analyze_push_up_video
        kw = dict(engine="mediapipe") if k == "mediapipe" else dict(engine="yolo_pose", model_asset_path=str(YOLO[k])) if k in YOLO \
            else dict(engine="posenet", model_asset_path=str(POSE[k]))
        t0 = time.perf_counter(); rep = fn(str(path), out_video_path=str(TMP / f"{name}_{k}.mp4"), report_path=None, **kw)
        t_exp = time.perf_counter() - t0
        res[k] = dict(nme=round(float(np.mean(errs)), 3) if errs else None,
                      nme_group={g: round(float(np.mean(v)), 3) for g, v in grp.items()} if errs else None,
                      angle_mae=round(float(np.mean(np.abs(np.array(ea) - np.array(eb)))), 1) if ea else None,
                      no_pose_frames=miss, reps=rep.get("total_reps_counted"), good=rep.get("good_reps_count"), bad=rep.get("bad_reps_count"),
                      export_sec=round(t_exp, 1), cpu_ms_per_frame=round(float(np.mean(ms[k])), 1))
    ia = int(np.argmin([ang(*[m[j, :2] for j in J]) if m is not None else 999 for m in Mref]))
    rows = []
    for k_ in sorted({len(frames) // 8, ia}):
        row = []
        for k in SENSORS:
            o = frames[k_].copy(); Q = P[k][k_]
            if Q is not None:
                for a, b in EDGES:
                    if Q[a, 3] > .4 and Q[b, 3] > .4: cv2.line(o, tuple(map(int, Q[a, :2])), tuple(map(int, Q[b, :2])), (0, 220, 255), max(2, W // 250))
                for j in range(33):
                    if Q[j, 3] > .4: cv2.circle(o, tuple(map(int, Q[j, :2])), max(3, W // 140), (0, 0, 255), -1)
            cv2.putText(o, f"{k} f{k_}", (10, 40), cv2.FONT_HERSHEY_SIMPLEX, max(0.8, W / 900), (0, 255, 0), 2); row.append(o)
        rows.append(np.hstack(row))
    sheet = np.vstack(rows); sc = 2400.0 / sheet.shape[1]
    cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.resize(sheet, None, fx=sc, fy=sc), [cv2.IMWRITE_JPEG_QUALITY, 85])
    det.close()
    return res


def main():
    out = {"checkpoints": {k: {"path": str(v), "sha256_16": hashlib.sha256(v.read_bytes()).hexdigest()[:16]} for k, v in {**POSE, **YOLO}.items()}, "videos": []}
    for split, plan in (("test", TEST), ("baseline", BASE)):
        for ex, rel in plan:
            out["videos"].append(per_video(ex, rel, split)); print(json.dumps(out["videos"][-1], ensure_ascii=False), flush=True)
            (OUT / "ab_results.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
