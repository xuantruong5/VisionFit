"""How far does the REAL browser feed (480px wide JPEG q70, auto exercise) drift from offline analysis of the original file?
Usage: python tests/live_webfeed_gap.py [--engine mediapipe] [--jobs 4]  -> reports/live_webfeed_gap_<engine>.json"""
import argparse, json, sys
from multiprocessing import Pool
from pathlib import Path
import cv2
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tests"))
from parity_live_vs_offline import BASELINE, exercise_of  # noqa: E402
VAL = ["squat/dung/person11_squat.mp4", "squat/dung/person12_squat.mp4", "squat/sai/person13_squat.mp4", "squat/sai/person14_squat.mp4",
       "push_up/dung/pushup_nam_dung_chuan_1.mp4", "push_up/dung/pushup_nam_dung_chuan_2.mp4", "push_up/dung/pushup_nam_dung_chuan_3.mp4",
       "push_up/dung/pushup_nu_dung_chuan.mp4", "push_up/sai/pushup_sai_ha_nong.mp4"]


def work(args):
    rel, engine = args
    ex = exercise_of(rel); path = ROOT / "videos" / rel
    if ex == "squat":
        from analyzers.visionfit import analyze_squat_video as fn
    else:
        from analyzers.push_up_analyzer import analyze_push_up_video as fn
    r = fn(str(path), engine=engine)
    from web_server import LiveWorkoutManager
    mgr = LiveWorkoutManager(); cap = cv2.VideoCapture(str(path)); fps = cap.get(5) or 30.0; i = 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        h, w = f.shape[:2]; f = cv2.resize(f, (480, round(480 * h / w)))
        f = cv2.imdecode(cv2.imencode(".jpg", f, [cv2.IMWRITE_JPEG_QUALITY, 70])[1], cv2.IMREAD_COLOR)
        mgr.process_image("web", "auto", engine, cv2.cvtColor(f, cv2.COLOR_BGR2RGB), i / fps); i += 1
    cap.release(); last = mgr.finalize("web")
    off = [r["total_reps_counted"], r["good_reps_count"], r["bad_reps_count"]]
    live = [last["completed_reps"], last["good_reps"], last["bad_reps"]]
    return dict(video=rel, offline=off, live_web=live, resolved=last["exercise"], reps_equal=off[0] == live[0], verdicts_equal=off == live,
                ai_form_offline=(r.get("ai_form") or {}).get("mean_score_pct"), ai_form_live=(last.get("ai_form") or {}).get("mean_score_pct"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--engine", default="mediapipe"); ap.add_argument("--jobs", type=int, default=4)
    a = ap.parse_args()
    vids = [v for v in BASELINE + VAL if (ROOT / "videos" / v).is_file()]
    with Pool(a.jobs) as p:
        rows = p.map(work, [(v, a.engine) for v in vids], chunksize=1)
    for r in rows:
        print(f"{r['video']:50s} offline={r['offline']} live_web={r['live_web']} ({r['resolved']}) reps {'=' if r['reps_equal'] else '≠'} verdicts {'=' if r['verdicts_equal'] else '≠'} aiForm {r['ai_form_offline']}/{r['ai_form_live']}")
    print(f"\nrep count equal {sum(r['reps_equal'] for r in rows)}/{len(rows)} | GOOD/BAD verdicts equal {sum(r['verdicts_equal'] for r in rows)}/{len(rows)}")
    (ROOT / "reports" / f"live_webfeed_gap_{a.engine}.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
