"""Pose-sensor engines shared by Live Workout and offline video analysis.

VisionFit runs a HYBRID pipeline:
    camera/video -> pose sensor (MediaPipe Pose by default | VisionFit PoseNet / YOLOv8-Pose v4 as research options)
                 -> 33 keypoints -> Python biomechanical analyzers (FSM, NASM / PT Truong Thai Luu rules)
                 -> VisionFit self-trained AI (ActionNet: which exercise, FormNet: form confidence) -> feedback + UI

Both engines return keypoints in ORIGINAL-FRAME PIXELS as a (33,4) float32 array [x_px, y_px, z, visibility] (or None
when no person is found), so every downstream component is engine-agnostic.

MediaPipe is used in RunningMode.VIDEO with strictly increasing millisecond timestamps. One detector = one clip/session:
a new detector must be created whenever the clip changes or loops (the timeline restarts), see MediaPipeEngine.
"""
import numpy as np

ROOT_TASK = None  # resolved lazily
ENGINES = ("mediapipe", "posenet", "yolo_pose")
DEFAULT_ENGINE = "mediapipe"
ENGINE_LABELS = {
    "mediapipe": "MediaPipe Pose + VisionFit AI",
    "posenet": "PoseNet Self-Trained (Research) + VisionFit AI",
    "yolo_pose": "YOLOv8-Pose VisionFit (v4 Fine-tuned, PyTorch) + VisionFit AI",
}
ENGINE_BADGES = {
    "mediapipe": "Bắt khớp: MediaPipe Pose (Google) · AI tự huấn luyện: ActionNet + FormNet",
    "posenet": "Bắt khớp: PoseNet tự huấn luyện (chế độ nghiên cứu) · AI: ActionNet + FormNet",
    "yolo_pose": "Bắt khớp: YOLOv8-Pose VisionFit v4 (PyTorch, fine-tune từ dữ liệu gym · nghiên cứu) · AI: ActionNet + FormNet",
}


def normalize_engine(name):
    name = (name or DEFAULT_ENGINE).strip().lower()
    return name if name in ENGINES else DEFAULT_ENGINE


def engine_label(name):
    return ENGINE_LABELS[normalize_engine(name)]


def _task_path():
    from pathlib import Path
    return Path(__file__).resolve().parent.parent / "models" / "mediapipe" / "pose_landmarker_full.task"


class MediaPipeEngine:
    name = "mediapipe"

    def __init__(self, mode="video"):
        import mediapipe as mp
        self._mp = mp
        self.mode = mode
        running = mp.tasks.vision.RunningMode.VIDEO if mode == "video" else mp.tasks.vision.RunningMode.IMAGE
        opts = mp.tasks.vision.PoseLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_path=str(_task_path())), running_mode=running, num_poses=1)
        self.det = mp.tasks.vision.PoseLandmarker.create_from_options(opts)
        self.last_ms = -1
        self.checkpoint = {"name": "pose_landmarker_full.task", "sha256": "mediapipe", "source": "google"}

    def detect(self, rgb, ts_ms=None):
        mp = self._mp
        h, w = rgb.shape[:2]
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        if self.mode == "video":
            ts = int(round(ts_ms)) if ts_ms is not None else self.last_ms + 33
            ts = max(ts, self.last_ms + 1)                       # MediaPipe requires strictly increasing timestamps
            self.last_ms = ts
            res = self.det.detect_for_video(img, ts)
        else:
            res = self.det.detect(img)
        if not res.pose_landmarks:
            return None
        pts = np.zeros((33, 4), dtype=np.float32)
        for i, p in enumerate(res.pose_landmarks[0]):
            vis = float(p.visibility) if p.visibility is not None else 1.0
            pts[i] = [p.x * w, p.y * h, (p.z * w) if p.z is not None else 0.0, vis]
        return pts

    def close(self):
        try:
            self.det.close()
        except Exception:
            pass


def _is_non_person_synthetic_frame(rgb):
    """Reject empty, near-uniform, low-noise, or synthetic geometric patterns (e.g., checkerboards)
    so PoseNet fallback does not hallucinate 33 keypoints when no person is present."""
    if rgb is None or rgb.size == 0 or rgb.ndim < 2:
        return True
    h, w = rgb.shape[:2]
    if h < 16 or w < 16:
        return True
    if rgb.ndim == 3 and rgb.shape[2] >= 3:
        gray = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]).astype(np.float32)
    else:
        gray = rgb.astype(np.float32)
    # 1. Uniform, solid color, or low-noise frames (e.g. black/gray/white/channel 125-129)
    if float(np.std(gray)) < 6.0:
        return True
    p1, p99 = np.percentile(gray, [1.0, 99.0])
    if float(p99 - p1) < 12.0:
        return True
    # 2. Discrete synthetic patterns (e.g. black-and-white / bi-level checkerboards or stripes)
    # Real camera/video frames have continuous tonal gradients; checkerboards concentrate >92% of pixels in <= 4 bins.
    hist, _ = np.histogram(gray, bins=32, range=(0.0, 256.0))
    top4_ratio = float(np.sort(hist)[-4:].sum()) / max(float(gray.size), 1.0)
    if top4_ratio >= 0.92:
        # Confirm sharp axis-aligned / bi-level synthetic edges (not a real dark/high-contrast photo)
        non_empty_bins = int(np.sum(hist > (gray.size * 0.005)))
        if non_empty_bins <= 4:
            return True
    return False


class PoseNetEngine:
    name = "posenet"

    def __init__(self, exercise=None, mode="video"):
        from core.checkpoints import describe_checkpoint
        from core.pose_model import load_pose_model
        self.checkpoint = describe_checkpoint(exercise)
        self.model = load_pose_model(self.checkpoint["path"], device="cpu")

    def detect(self, rgb, ts_ms=None):
        if _is_non_person_synthetic_frame(rgb):
            return None
        from core.pose_model import infer_frame_px
        return infer_frame_px(self.model, rgb)

    def close(self):
        pass


# COCO-17 -> MediaPipe-33 slot. Joints COCO does not have are SYNTHESISED from the nearest COCO joint (same pixel, same
# confidence) so the (33,4) contract and ActionNet's feature layout stay intact. NASM / PT thresholds read only
# shoulders, elbows, wrists, hips, knees, ankles (11-16, 23-28), all native COCO joints; 17-22 / 29-32 are display-only.
COCO_TO_MP = {0: 0, 1: 2, 2: 5, 3: 7, 4: 8, 5: 11, 6: 12, 7: 13, 8: 14, 9: 15, 10: 16, 11: 23, 12: 24, 13: 25, 14: 26,
              15: 27, 16: 28}
MP_SYNTH_FROM = {1: 2, 3: 2, 4: 5, 6: 5, 9: 0, 10: 0,                      # inner/outer eyes <- eye, mouth <- nose
                 17: 15, 19: 15, 21: 15, 18: 16, 20: 16, 22: 16,           # pinky/index/thumb <- wrist
                 29: 27, 31: 27, 30: 28, 32: 28}                            # heel / foot-index <- ankle
_YOLO_DEFAULT = "pose_yolo_v4b_candidate.pt"


def coco17_to_mp33(xy, conf):
    """xy (17,2) px, conf (17,) -> (33,4) float32 [x,y,z=0,vis]."""
    pts = np.zeros((33, 4), dtype=np.float32)
    for c, m in COCO_TO_MP.items():
        pts[m] = [xy[c, 0], xy[c, 1], 0.0, conf[c]]
    for m, src in MP_SYNTH_FROM.items():
        pts[m] = pts[src]
    return pts


class YoloPoseEngine:
    """YOLOv8n-pose fine-tuned on VisionFit gym data. 100% PyTorch (ultralytics), no MediaPipe at runtime.
    Stateless per frame (no timeline), so it is safe across clips / loops. weights: path | None -> models/pose_yolo_v4b_candidate.pt
    (env VISIONFIT_YOLO_WEIGHTS overrides; used by the A/B to evaluate the original pretrained yolov8n-pose.pt)."""
    name = "yolo_pose"

    def __init__(self, weights=None, imgsz=416, conf=0.25, device="cpu"):
        import os
        from pathlib import Path
        from threading import Lock
        from ultralytics import YOLO
        from core.checkpoints import MODELS_DIR, sha256_short
        w = Path(weights or os.environ.get("VISIONFIT_YOLO_WEIGHTS") or (MODELS_DIR / _YOLO_DEFAULT))
        if not w.is_file():
            raise FileNotFoundError(f"YOLO-Pose weights not found: {w}")
        self.model, self.imgsz, self.conf, self.device, self._lock = YOLO(str(w)), imgsz, conf, device, Lock()
        self.checkpoint = {"path": str(w), "name": w.name, "sha256": sha256_short(w), "source": "yolo_pose"}

    def detect(self, rgb, ts_ms=None):
        bgr = np.ascontiguousarray(rgb[:, :, ::-1])                       # ultralytics expects BGR for ndarray input
        with self._lock:
            r = self.model.predict(bgr, imgsz=self.imgsz, conf=self.conf, device=self.device, verbose=False)[0]
        if r.keypoints is None or r.boxes is None or len(r.boxes) == 0:
            return None
        b = r.boxes.xywh.cpu().numpy()
        i = int(np.argmax(b[:, 2] * b[:, 3] * r.boxes.conf.cpu().numpy()))   # main subject = biggest confident person
        return coco17_to_mp33(r.keypoints.xy[i].cpu().numpy(), r.keypoints.conf[i].cpu().numpy())

    def close(self):
        pass


_YOLO_CACHE = {}
_POSENET_CACHE = {}


def make_engine(name, exercise=None, mode="video"):
    name = normalize_engine(name)
    if name == "mediapipe":
        try:
            return MediaPipeEngine(mode=mode)
        except Exception:
            # Graceful fallback when MediaPipe is unavailable: prefer fine-tuned YOLO-Pose, else PoseNet
            try:
                if "w" not in _YOLO_CACHE:
                    _YOLO_CACHE["w"] = YoloPoseEngine()
                return _YOLO_CACHE["w"]
            except Exception:
                name = "posenet"
    if name == "yolo_pose":
        if "w" not in _YOLO_CACHE:                   # weights are heavy and stateless: share across sessions
            _YOLO_CACHE["w"] = YoloPoseEngine()
        return _YOLO_CACHE["w"]
    # PoseNet weights are heavy to load and stateless: share them across sessions
    key = exercise or "default"
    if key not in _POSENET_CACHE:
        _POSENET_CACHE[key] = PoseNetEngine(exercise)
    return _POSENET_CACHE[key]
