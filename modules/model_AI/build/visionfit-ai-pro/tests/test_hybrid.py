"""Tests for the Hybrid pipeline: pose-engine abstraction + honest labels, Vietnamese HUD text, ActionNet / FormNet runtime,
Live session reset on loop, and ActionNet-driven auto exercise selection."""
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

A_MP4 = ROOT / "videos" / "holdout" / "a.mp4"
CACHE_A = ROOT / "data" / "mp_cache" / "a.npz"


def test_default_engine_is_mediapipe_and_labels_are_honest():
    from core.pose_engines import DEFAULT_ENGINE, ENGINE_LABELS, normalize_engine, engine_label
    assert DEFAULT_ENGINE == "mediapipe"
    assert normalize_engine(None) == "mediapipe" and normalize_engine("garbage") == "mediapipe" and normalize_engine("PoseNet") == "posenet"
    assert "MediaPipe" in engine_label("mediapipe") and "PoseNet" not in engine_label("mediapipe")
    assert "PoseNet" in engine_label("posenet") and "Research" in engine_label("posenet")
    assert set(ENGINE_LABELS) == {"mediapipe", "posenet", "yolo_pose"}
    assert normalize_engine("YOLO_Pose") == "yolo_pose" and "YOLOv8" in engine_label("yolo_pose")


def test_coco17_to_mp33_mapping_and_synthesis():
    from core.pose_engines import coco17_to_mp33
    xy = np.arange(34, dtype=np.float32).reshape(17, 2) * 10
    conf = np.linspace(0.1, 0.9, 17).astype(np.float32)
    p = coco17_to_mp33(xy, conf)
    assert p.shape == (33, 4) and p.dtype == np.float32
    for c, m in {5: 11, 6: 12, 7: 13, 9: 15, 11: 23, 13: 25, 15: 27, 16: 28}.items():
        assert np.allclose(p[m, :2], xy[c]) and np.isclose(p[m, 3], conf[c])     # native joints are copied verbatim
    assert np.allclose(p[29], p[27]) and np.allclose(p[32], p[28]) and np.allclose(p[19], p[15])   # synthesised from ankle / wrist


def test_analyzers_default_to_mediapipe():
    import inspect
    from analyzers.visionfit import analyze_squat_video
    from analyzers.push_up_analyzer import analyze_push_up_video
    assert inspect.signature(analyze_squat_video).parameters["engine"].default == "mediapipe"
    assert inspect.signature(analyze_push_up_video).parameters["engine"].default == "mediapipe"


def test_vietnamese_hud_text_renders_diacritics():
    from core.hud import put_text, ascii_vi
    img = np.zeros((80, 600, 3), np.uint8)
    put_text(img, "Hạ ngực chưa đủ sâu (128° > 95°)", (10, 50), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    assert img.sum() > 0
    ref = np.zeros_like(img)
    cv2.putText(ref, "Ha nguc chua du sau", (10, 50), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    assert not np.array_equal(img, ref)                    # not the old '?'-garbled / stripped Hershey rendering
    assert ascii_vi("Lỗi chưa đủ sâu 90°") == "Loi chua du sau 90 deg"


def test_frame_features_shape_and_invariance():
    from core.ai_models import frame_features, ACTION_IN
    rng = np.random.default_rng(0)
    pts = np.zeros((33, 4), np.float32); pts[:, :2] = rng.uniform(100, 500, (33, 2)); pts[:, 3] = 1.0
    f = frame_features(pts)
    assert f.shape == (ACTION_IN,) and np.isfinite(f).all()
    shifted = pts.copy(); shifted[:, :2] = shifted[:, :2] * 2.0 + 300.0          # translation + scale invariance
    assert np.allclose(f, frame_features(shifted), atol=1e-4)
    assert frame_features(None) is None


@pytest.mark.skipif(not CACHE_A.is_file() or not (ROOT / "models" / "action_visionfit.pt").is_file(), reason="needs cached a.mp4 keypoints + ActionNet")
def test_actionnet_recognises_squat_on_holdout_clip():
    from core.ai_models import get_action_ai
    d = np.load(CACHE_A, allow_pickle=True); fps = float(d["fps"]); pts = d["pts"]
    ai = get_action_ai()
    pred = ai.predict([(i / fps, pts[i]) for i in range(60, 130)])
    assert pred is not None and pred["label"] == "squat" and pred["confidence"] > 0.6
    assert pytest.approx(sum(pred["probs"].values()), abs=1e-4) == 1.0
    assert ai.predict([(i / fps, pts[i]) for i in range(5)]) is None               # too few frames -> safe fallback


@pytest.mark.skipif(not (ROOT / "models" / "form_visionfit.pt").is_file(), reason="needs FormNet")
def test_repscorer_scores_each_rep_in_0_100():
    from analyzers.visionfit import BiomechanicalSquatAnalyzer
    from core.ai_models import RepScorer
    d = np.load(CACHE_A, allow_pickle=True); fps = float(d["fps"]); pts = d["pts"]
    an, sc = BiomechanicalSquatAnalyzer(), RepScorer("squat")
    for i, p in enumerate(pts):
        if np.isfinite(p[:, :2]).all():
            sc.observe(i / fps, p); an.process_frame(p, sec=i / fps); sc.update(an)
    an.finalize(sec=len(pts) / fps); sc.update(an)
    assert an.completed_reps >= 1 and len(sc.scores) == len(an.reps_data)
    assert all(r["ai_form_score"] is not None and 0 <= r["ai_form_score"] <= 100 for r in an.reps_data)


@pytest.mark.skipif(not A_MP4.is_file(), reason="needs videos/holdout/a.mp4")
def test_live_session_resets_on_loop_and_auto_resolves_exercise():
    from web_server import LiveWorkoutManager
    cap = cv2.VideoCapture(str(A_MP4)); fps = cap.get(5) or 30.0; frames = []
    while len(frames) < 150:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
    cap.release()
    mgr = LiveWorkoutManager()
    for i, f in enumerate(frames):
        _, snap, _ = mgr.process_image("t", "auto", "mediapipe", f, i / fps)
    assert snap["exercise_requested"] == "auto" and snap["exercise"] == "squat"      # ActionNet resolved it
    assert snap["action"] and snap["action"]["label"] == "squat"
    first = mgr.sessions["t"]
    _, snap2, _ = mgr.process_image("t", "auto", "mediapipe", frames[0], 0.0)           # clock jumps back = loop
    assert mgr.sessions["t"] is not first                                            # new session, new detector, new FSM
    assert snap2["completed_reps"] == 0 and snap2["exercise"] == "pending"
    mgr.reset("t", "squat", "mediapipe")
    assert mgr.sessions["t"].exercise == "squat"
    _, snap3, _ = mgr.process_image("t", "squat", "posenet", frames[0], 0.0)           # engine switch = new session
    assert snap3["engine"] == "posenet"


def test_status_exposes_ai_models_and_engines():
    import web_server
    st = web_server._ai_status()
    assert "ActionNet" in st and "FormNet" in st
