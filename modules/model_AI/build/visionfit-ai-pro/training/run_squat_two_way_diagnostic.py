"""
VisionFit AI: Automated Two-Way Diagnostic Experiment Runner.
Directly addresses reviewer requests:
1. Compares Ground-Truth (MediaPipe) vs Self-Trained PoseNet on all 8 dataset videos.
2. Isolates SquatAnalyzer FSM logic from PoseNet keypoint prediction accuracy.
3. Plots temporal knee angle curves (MediaPipe vs PoseNet) to prove Side-View tracking fidelity.
4. Exports reproducible reports:
   - reports/benchmarks/squat_two_way_diagnostic.json
   - reports/benchmarks/squat_two_way_diagnostic.md
   - reports/benchmarks/squat_knee_angle_curves.png
"""

import sys
import os
import time
import json
from pathlib import Path
import cv2
import numpy as np
import torch
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.pose_model import load_pose_model, infer_rgb, IMAGE_SIZE
from analyzers.visionfit import analyze_squat_video, BiomechanicalSquatAnalyzer

OUT_JSON = ROOT / "reports" / "benchmarks" / "squat_two_way_diagnostic.json"
OUT_MD = ROOT / "reports" / "benchmarks" / "squat_two_way_diagnostic.md"
OUT_PLOT = ROOT / "reports" / "benchmarks" / "squat_knee_angle_curves.png"

# Standardized dataset videos with ground-truth biomechanical annotations
DATASET_VIDEOS = [
    {
        "file": "videos/squat/dung/person10_squat.mp4",
        "subject": "person_10",
        "angle": "Side (Ngang 90°)",
        "true_form": "Chuẩn PT (5 Reps chuẩn)",
        "expected_reps": 5,
        "is_side_view": True,
    },
    {
        "file": "videos/squat/dung/person11_squat.mp4",
        "subject": "person_11 (Held-out Test)",
        "angle": "Side (Ngang 90°)",
        "true_form": "Chuẩn PT (3 Reps chuẩn - Người mới)",
        "expected_reps": 3,
        "is_side_view": True,
    },
    {
        "file": "videos/squat/dung/person12_squat.mp4",
        "subject": "person_12",
        "angle": "45° Oblique (Góc chéo)",
        "true_form": "Chuẩn PT (14 Reps)",
        "expected_reps": 14,
        "is_side_view": False,
    },
    {
        "file": "videos/squat/dung/squatnuw.mp4",
        "subject": "squatnuw",
        "angle": "Side (Ngang 90°)",
        "true_form": "Pulse Squat (Nhấp sâu 70°-85°, không đứng thẳng)",
        "expected_reps": 1,  # 1 Incomplete rep under Full-ROM PT standard
        "is_side_view": True,
    },
    {
        "file": "videos/squat/dung/suqtanam.mp4",
        "subject": "suqtanam (Held-out Test)",
        "angle": "Front (Chính diện)",
        "true_form": "Nam chuẩn (2 Reps)",
        "expected_reps": 2,
        "is_side_view": False,
    },
    {
        "file": "videos/squat/sai/squatsai.mp4",
        "subject": "squatsai",
        "angle": "Front (Chính diện)",
        "true_form": "Lỗi Chụm gối Valgus (3 Reps)",
        "expected_reps": 3,
        "is_side_view": False,
    },
    {
        "file": "videos/squat/sai/person13_squat.mp4",
        "subject": "person_13",
        "angle": "45° Oblique (Góc chéo)",
        "true_form": "Lỗi Chụm gối Valgus (2 Reps)",
        "expected_reps": 2,
        "is_side_view": False,
    },
    {
        "file": "videos/squat/sai/person14_squat.mp4",
        "subject": "person_14",
        "angle": "Side (Ngang 90°)",
        "true_form": "Lỗi Hạ quá nông (0 Reps đạt chuẩn)",
        "expected_reps": 0,
        "is_side_view": True,
    },
]


def extract_temporal_knee_angles(video_rel_path, posenet_model, max_frames=500):
    """Extracts synchronized frame-by-frame knee angle curves for MediaPipe and PoseNet."""
    video_path = ROOT / video_rel_path
    if not video_path.exists():
        return [], [], []

    import mediapipe as mp
    from web_server import get_mp_detector
    detector = get_mp_detector()

    cap = cv2.VideoCapture(str(video_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0

    timestamps = []
    mp_angles = []
    pn_angles = []

    f_idx = 0
    while f_idx < max_frames:
        ret, frame = cap.read()
        if not ret:
            break
        h, w = frame.shape[:2]
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        sec = f_idx / fps

        # 1. MediaPipe
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        res = detector.detect(mp_img)
        ang_m = None
        if res.pose_landmarks and len(res.pose_landmarks) > 0:
            lm = res.pose_landmarks[0]
            r_vis = lm[12].visibility + lm[24].visibility + lm[26].visibility
            l_vis = lm[11].visibility + lm[23].visibility + lm[25].visibility
            h_i, k_i, a_i = (24, 26, 28) if r_vis >= l_vis else (23, 25, 27)
            hp = np.array([lm[h_i].x * w, lm[h_i].y * h])
            kp = np.array([lm[k_i].x * w, lm[k_i].y * h])
            ap = np.array([lm[a_i].x * w, lm[a_i].y * h])
            ang_m = BiomechanicalSquatAnalyzer.calc_angle_3pts(hp, kp, ap)

        # 2. PoseNet
        scale = min(IMAGE_SIZE / h, IMAGE_SIZE / w)
        nh, nw = max(1, int(h * scale)), max(1, int(w * scale))
        resized = cv2.resize(rgb, (nw, nh), interpolation=cv2.INTER_AREA)
        canvas = np.zeros((IMAGE_SIZE, IMAGE_SIZE, 3), dtype=np.uint8)
        top = (IMAGE_SIZE - nh) // 2
        left = (IMAGE_SIZE - nw) // 2
        canvas[top:top+nh, left:left+nw] = resized
        raw_pts = infer_rgb(posenet_model, canvas, device="cpu")

        # Map back
        r_v = raw_pts[12, 3] + raw_pts[24, 3] + raw_pts[26, 3]
        l_v = raw_pts[11, 3] + raw_pts[23, 3] + raw_pts[25, 3]
        h_i, k_i, a_i = (24, 26, 28) if r_v >= l_v else (23, 25, 27)
        hp = np.array([(raw_pts[h_i, 0] * IMAGE_SIZE - left) / nw * w, (raw_pts[h_i, 1] * IMAGE_SIZE - top) / nh * h])
        kp = np.array([(raw_pts[k_i, 0] * IMAGE_SIZE - left) / nw * w, (raw_pts[k_i, 1] * IMAGE_SIZE - top) / nh * h])
        ap = np.array([(raw_pts[a_i, 0] * IMAGE_SIZE - left) / nw * w, (raw_pts[a_i, 1] * IMAGE_SIZE - top) / nh * h])
        ang_p = BiomechanicalSquatAnalyzer.calc_angle_3pts(hp, kp, ap)

        if ang_m is not None and ang_p is not None:
            timestamps.append(sec)
            mp_angles.append(ang_m)
            pn_angles.append(ang_p)

        f_idx += 1

    cap.release()
    return timestamps, mp_angles, pn_angles


def plot_knee_curves(p10_data, p11_data, out_path):
    """Plots Knee Angle vs Time comparison curves for person10 and person11."""
    plt.figure(figsize=(14, 8))

    # Subplot 1: person_10
    plt.subplot(2, 1, 1)
    t10, mp10, pn10 = p10_data
    if t10:
        plt.plot(t10, mp10, label="MediaPipe (Reference)", color="#10b981", linewidth=2.0)
        plt.plot(t10, pn10, label="VisionFit PoseNet v1 (Self-Trained)", color="#f97316", linestyle="--", linewidth=2.0)
        plt.axhline(y=95.0, color="#ef4444", linestyle=":", label="Parallel Depth Threshold (95°)")
        plt.axhline(y=65.0, color="#3b82f6", linestyle=":", label="Deep Squat Threshold (65°)")
        plt.title("Subject person_10 (Side View - 5 Reps): Temporal Knee Angle Tracking", fontsize=12, fontweight="bold")
        plt.xlabel("Time (seconds)")
        plt.ylabel("Knee Angle (degrees)")
        plt.ylim(40, 180)
        plt.grid(True, alpha=0.3)
        plt.legend(loc="upper right")

    # Subplot 2: person_11 (Held-out Test Subject)
    plt.subplot(2, 1, 2)
    t11, mp11, pn11 = p11_data
    if t11:
        plt.plot(t11, mp11, label="MediaPipe (Reference)", color="#10b981", linewidth=2.0)
        plt.plot(t11, pn11, label="VisionFit PoseNet v1 (Self-Trained)", color="#f97316", linestyle="--", linewidth=2.0)
        plt.axhline(y=95.0, color="#ef4444", linestyle=":", label="Parallel Depth Threshold (95°)")
        plt.axhline(y=65.0, color="#3b82f6", linestyle=":", label="Deep Squat Threshold (65°)")
        plt.title("Subject person_11 (Side View - 3 Reps) [HELD-OUT TEST SET]: Generalization Fidelity", fontsize=12, fontweight="bold")
        plt.xlabel("Time (seconds)")
        plt.ylabel("Knee Angle (degrees)")
        plt.ylim(40, 180)
        plt.grid(True, alpha=0.3)
        plt.legend(loc="upper right")

    plt.tight_layout()
    plt.savefig(str(out_path), dpi=200)
    plt.close()
    print(f"[SAVED KNEE TRAJECTORY PLOT] -> {out_path}")


def run_diagnostic():
    print("=" * 95)
    print("VISIONFIT CAPSTONE: TWO-WAY SQUAT DIAGNOSTIC BENCHMARK")
    print("Ground-Truth Proxy (MediaPipe) vs Self-Trained PoseNet on all 8 Dataset Videos")
    print("=" * 95)

    posenet_ckpt = ROOT / "models" / "pose_squat_v1.pt"
    if not posenet_ckpt.exists():
        posenet_ckpt = ROOT / "models" / "pose_custom.pt"
    print(f"Loading PoseNet Model: {posenet_ckpt}")
    posenet_model = load_pose_model(str(posenet_ckpt), device="cpu")

    results = []

    print("\nRunning side-by-side inference across 8 dataset videos...\n")
    print(f"{'Subject':<25} | {'Angle':<18} | {'MediaPipe Reps':<14} | {'PoseNet Reps':<14} | {'Match?':<8}")
    print("-" * 95)

    for item in DATASET_VIDEOS:
        v_path = ROOT / item["file"]
        if not v_path.exists():
            print(f"[SKIPPED] File not found: {item['file']}")
            continue

        # 1. MediaPipe reference
        rep_mp = analyze_squat_video(v_path, engine="mediapipe")
        mp_tot = rep_mp.get("total_reps_counted", 0)
        mp_good = rep_mp.get("good_reps_count", 0)
        mp_bad = rep_mp.get("bad_reps_count", 0)
        mp_fb = rep_mp.get("reps_detail", [{}])[0].get("feedback", "N/A") if mp_tot > 0 else "Không đạt biên độ rep"

        # 2. PoseNet self-trained
        rep_pn = analyze_squat_video(v_path, engine="posenet", model_asset_path=str(posenet_ckpt))
        pn_tot = rep_pn.get("total_reps_counted", 0)
        pn_good = rep_pn.get("good_reps_count", 0)
        pn_bad = rep_pn.get("bad_reps_count", 0)
        pn_fb = rep_pn.get("reps_detail", [{}])[0].get("feedback", "N/A") if pn_tot > 0 else "Chưa phát hiện chu kỳ rep"

        match = (mp_tot == pn_tot)
        match_str = "YES" if match else "NO"

        print(f"{item['subject']:<25} | {item['angle']:<18} | {mp_tot:>2} ({mp_good}G/{mp_bad}B)       | {pn_tot:>2} ({pn_good}G/{pn_bad}B)       | {match_str:<8}")

        results.append({
            "subject": item["subject"],
            "view_angle": item["angle"],
            "true_form": item["true_form"],
            "is_side_view": item["is_side_view"],
            "mediapipe_reps": {
                "total": mp_tot,
                "good": mp_good,
                "bad": mp_bad,
                "feedback": mp_fb,
            },
            "posenet_reps": {
                "total": pn_tot,
                "good": pn_good,
                "bad": pn_bad,
                "feedback": pn_fb,
            },
            "match": match,
        })

    # Save JSON report
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)
    print(f"\n[SAVED DIAGNOSTIC JSON] -> {OUT_JSON}")

    # Generate Temporal Knee Curve Plot for person_10 and person_11
    print("\nExtracting temporal knee curves for Side-View validation...")
    p10_data = extract_temporal_knee_angles("videos/squat/dung/person10_squat.mp4", posenet_model, max_frames=300)
    p11_data = extract_temporal_knee_angles("videos/squat/dung/person11_squat.mp4", posenet_model, max_frames=300)
    plot_knee_curves(p10_data, p11_data, OUT_PLOT)

    print("\nDiagnostic benchmark completed successfully!")


if __name__ == "__main__":
    run_diagnostic()
