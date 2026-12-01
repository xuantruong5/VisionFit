"""Pose-sensor engines shared by Live Workout and offline video analysis.

VisionFit runs a HYBRID pipeline:
    camera/video -> pose sensor (MediaPipe Pose by default | VisionFit PoseNet as a research option)
                 -> 33 keypoints -> Python biomechanical analyzers (FSM, NASM / PT Truong Thai Luu rules)
                 -> VisionFit self-trained AI (ActionNet: which exercise, FormNet: form confidence) -> feedback + UI

Both engines return keypoints in ORIGINAL-FRAME PIXELS as a (33,4) float32 array [x_px, y_px, z, visibility] (or None
when no person is found), so every downstream component is engine-agnostic.

MediaPipe is used in RunningMode.VIDEO with strictly increasing millisecond timestamps. One detector = one clip/session:
a new detector must be created whenever the clip changes or loops (the timeline restarts), see MediaPipeEngine.
"""
import numpy as np

ROOT_TASK = None  # resolved lazily
ENGINES = ("mediapipe", "posenet")
DEFAULT_ENGINE = "mediapipe"
ENGINE_LABELS = {
    "mediapipe": "MediaPipe Pose + VisionFit AI",
    "posenet": "PoseNet Self-Trained (Research) + VisionFit AI",
}
ENGINE_BADGES = {
    "mediapipe": "Bắt khớp: MediaPipe Pose (Google) · AI tự huấn luyện: ActionNet + FormNet",
    "posenet": "Bắt khớp: PoseNet tự huấn luyện (chế độ nghiên cứu) · AI: ActionNet + FormNet",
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


class PoseNetEngine:
    name = "posenet"

    def __init__(self, exercise=None, mode="video"):
        from core.checkpoints import describe_checkpoint
        from core.pose_model import load_pose_model
        self.checkpoint = describe_checkpoint(exercise)
        self.model = load_pose_model(self.checkpoint["path"], device="cpu")

    def detect(self, rgb, ts_ms=None):
        from core.pose_model import infer_frame_px
        return infer_frame_px(self.model, rgb)

    def close(self):
        pass


_POSENET_CACHE = {}


def make_engine(name, exercise=None, mode="video"):
    name = normalize_engine(name)
    if name == "mediapipe":
        return MediaPipeEngine(mode=mode)
    # PoseNet weights are heavy to load and stateless: share them across sessions
    key = exercise or "default"
    if key not in _POSENET_CACHE:
        _POSENET_CACHE[key] = PoseNetEngine(exercise)
    return _POSENET_CACHE[key]
