"""Live-vs-offline parity + loop-reset gate, per pose engine.

(A) offline : analyze_squat_video / analyze_push_up_video(engine=E) -> also writes the annotated video (timed)
(B) live    : LiveWorkoutManager.process_image() on the same full-res frames with the video clock as timestamp,
              then finalize() (what the browser does on `ended`). Must equal A exactly.
(C) loop    : the same clip fed again with the clock restarting at 0 (a loop). The manager must reset itself
              (new detector + new FSM), so pass 2 must reproduce pass 1 (not accumulate).

Usage: python tests/parity_live_vs_offline.py [--engine mediapipe|posenet] [--all] [--jobs 4] [video ...]
Exit code 1 on any mismatch. Writes reports/parity_<engine>.json
"""
import argparse
import hashlib
import json
import sys
import tempfile
import time
from multiprocessing import Pool
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

BASELINE = ["squat/dung/person10_squat.mp4", "squat/dung/squat_dung_nu_chuan_2.mp4", "squat/dung/squat_dung_nu_45do_chuan.mp4",
            "squat/sai/squat_sai_ha_nong_doc_1080p.mp4", "push_up/dung/pushup_dung_nu_chuan_10reps.mp4", "holdout/a.mp4"]


def exercise_of(rel):
    return "push_up" if rel.startswith("push_up") or "push" in Path(rel).name.lower() else "squat"


def all_videos():
    seen, out = set(), []
    for p in sorted((ROOT / "videos").rglob("*.mp4")):
        rel = str(p.relative_to(ROOT / "videos"))
        if not (rel.startswith("squat/") or rel.startswith("push_up/") or rel.startswith("holdout/")):
            continue
        h = hashlib.md5(p.read_bytes()).hexdigest()
        if h in seen:
            continue
        seen.add(h); out.append(rel)
    return out


def run_one(args):
    rel, engine = args
    ex = exercise_of(rel)
    path = ROOT / "videos" / rel
    row = {"video": rel, "exercise": ex, "engine": engine}
    try:
        if ex == "squat":
            from analyzers.visionfit import analyze_squat_video as fn
        else:
            from analyzers.push_up_analyzer import analyze_push_up_video as fn
        tmp = Path(tempfile.mkdtemp()) / "out.mp4"
        t0 = time.perf_counter()
        r = fn(str(path), out_video_path=str(tmp), report_path=None, engine=engine)
        row["export_sec"] = round(time.perf_counter() - t0, 1)
        row["offline"] = [r["total_reps_counted"], r["good_reps_count"], r["bad_reps_count"], r.get("unknown_reps_count", 0)]

        from web_server import LiveWorkoutManager
        mgr = LiveWorkoutManager()
        cap = cv2.VideoCapture(str(path)); fps = cap.get(5) or 30.0; frames = []
        while True:
            ok, f = cap.read()
            if not ok:
                break
            frames.append(cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
        cap.release()
        passes = []
        for _ in range(2):                         # pass 2 = loop (clock restarts at 0)
            for i, f in enumerate(frames):
                mgr.process_image("parity", ex, engine, f, i / fps)
            last = mgr.finalize("parity")
            passes.append([last["completed_reps"], last["good_reps"], last["bad_reps"], last["unknown_reps"]])
        # (D) AUTO mode: ActionNet picks the exercise, buffered frames are replayed through the FSM -> must equal offline
        mgr.reset("parity_auto", "auto", engine)
        for i, f in enumerate(frames):
            snap_pts, snap, _ = mgr.process_image("parity_auto", "auto", engine, f, i / fps)
        last = mgr.finalize("parity_auto")
        row["live_auto"] = [last["completed_reps"], last["good_reps"], last["bad_reps"], last["unknown_reps"]]
        row["auto_exercise"] = last["exercise"]
        ai = last.get("ai_form") or {}
        row["ai_form_mean_pct"] = ai.get("mean_score_pct")
        mgr.reset("parity", ex, engine)
        row["live"], row["live_after_loop"] = passes[0], passes[1]
        row["match"] = (row["offline"] == passes[0]) and (passes[0] == passes[1])
        row["auto_match"] = (row["auto_exercise"] == ex) and (row["live_auto"] == row["offline"])
    except Exception as e:  # noqa: BLE001
        row["error"] = repr(e)[:200]; row["match"] = False
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default="mediapipe", choices=["mediapipe", "posenet", "yolo_pose"])
    ap.add_argument("--all", action="store_true"); ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("videos", nargs="*")
    a = ap.parse_args()
    vids = a.videos or (all_videos() if a.all else BASELINE)
    vids = [v for v in vids if (ROOT / "videos" / v).is_file()]
    with Pool(a.jobs) as pool:
        rows = pool.map(run_one, [(v, a.engine) for v in vids], chunksize=1)
    for r in rows:
        print(f"{r['video']:50s} offline={r.get('offline')} live={r.get('live')} loop={r.get('live_after_loop')} auto={r.get('live_auto')}({r.get('auto_exercise')}) "
              f"aiForm={r.get('ai_form_mean_pct')} export={r.get('export_sec')}s {'OK' if r['match'] else 'MISMATCH ' + r.get('error', '')} {'AUTO-OK' if r.get('auto_match') else 'AUTO-DIFF'}", flush=True)
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / f"parity_{a.engine}.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    ok = all(r["match"] for r in rows)
    print(f"\nPARITY ({a.engine}): offline==live==loop {sum(r['match'] for r in rows)}/{len(rows)} | auto-mode==offline {sum(bool(r.get('auto_match')) for r in rows)}/{len(rows)}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
