"""VisionFit self-trained AI that runs at runtime on top of the 33 keypoints (any pose sensor):

  ActionNet  - which exercise is being performed (squat | push_up | general) from a ~2 s window of normalised skeleton
               features (hip-centred, torso-scaled, + joint angles + body orientation => independent of background,
               position and camera distance). Architecture = the existing 1D temporal CNN `ActionNet` with a wider input.
  FormNet    - AI Form Confidence (0-100 %) for ONE repetition from its joint-angle / trajectory sequence.

The NASM / PT Truong Thai Luu rule engine (analyzers/*) stays the standard that explains each error; FormNet only
adds a learned confidence next to it. Both nets are tiny PyTorch models trained by training/train_action_form.py.
"""
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "models"
ACTION_LABELS = ["squat", "push_up", "general"]
T_STEPS = 32               # time steps fed to the nets
WIN_SECONDS = 2.0          # ActionNet window
N_JOINT_CH = 99            # 33 x (x, y, visibility), hip-centred / torso-scaled
N_ANGLE_CH = 11
ACTION_IN = N_JOINT_CH + N_ANGLE_CH
FORM_IN = 10               # see rep_features()
L_SH, R_SH, L_EL, R_EL, L_WR, R_WR, L_HIP, R_HIP, L_KN, R_KN, L_AN, R_AN = 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28


def _ang(a, b, c):
    v1, v2 = a - b, c - b
    n = float(np.linalg.norm(v1) * np.linalg.norm(v2))
    if n < 1e-6:
        return 180.0
    return float(np.degrees(np.arccos(np.clip(float(v1 @ v2) / n, -1.0, 1.0))))


def frame_features(pts):
    """pts: (33,4) pixels [x,y,z,vis]. Returns float32 (ACTION_IN,) or None if the frame has no usable pose."""
    if pts is None or not np.isfinite(pts[:, :2]).all():
        return None
    xy, vis = pts[:, :2].astype(np.float64), np.clip(pts[:, 3], 0, 1)
    hip = (xy[L_HIP] + xy[R_HIP]) / 2
    sh = (xy[L_SH] + xy[R_SH]) / 2
    scale = max(float(np.linalg.norm(sh - hip)), float(np.linalg.norm(xy[L_SH] - xy[R_SH])), 5.0)
    n = np.clip((xy - hip) / scale, -8, 8) * (vis[:, None] >= 0.35)
    ank = (xy[L_AN] + xy[R_AN]) / 2
    up = sh - hip
    orient = np.arctan2(up[0], -up[1])                                   # 0 = upright, +-90deg = horizontal
    ang = [_ang(xy[L_HIP], xy[L_KN], xy[L_AN]), _ang(xy[R_HIP], xy[R_KN], xy[R_AN]),
           _ang(xy[L_SH], xy[L_HIP], xy[L_KN]), _ang(xy[R_SH], xy[R_HIP], xy[R_KN]),
           _ang(xy[L_SH], xy[L_EL], xy[L_WR]), _ang(xy[R_SH], xy[R_EL], xy[R_WR]),
           _ang(xy[L_HIP], xy[L_SH], xy[L_EL]), _ang(xy[R_HIP], xy[R_SH], xy[R_EL]),
           _ang(sh, hip, ank)]
    f = np.concatenate([n[:, 0], n[:, 1], vis, np.array(ang) / 180.0, [abs(np.sin(orient)), np.cos(orient)]])
    return f.astype(np.float32)


def resample_rows(rows, length=T_STEPS):
    rows = np.asarray(rows, dtype=np.float32)
    if len(rows) == 1:
        return np.repeat(rows, length, axis=0)
    old, new = np.linspace(0, 1, len(rows)), np.linspace(0, 1, length)
    return np.stack([np.interp(new, old, rows[:, j]) for j in range(rows.shape[1])], axis=1).astype(np.float32)


def window_features(frames):
    """frames: list of (sec, pts). Returns (T_STEPS, ACTION_IN) or None."""
    rows = [f for f in (frame_features(p) for _, p in frames) if f is not None]
    if len(rows) < 8:
        return None
    return resample_rows(rows)


def rep_features(frames, exercise):
    """frames: list of (sec, pts) covering ONE repetition. Returns (T_STEPS, FORM_IN) or None.
    Channels: knee, hip, elbow of the better-visible side, spine, trunk lean, shoulder-y & hip-y relative to rep start
    (in torso lengths), rep duration, exercise one-hot (squat, push_up)."""
    use = [(s, p) for s, p in frames if p is not None and np.isfinite(p[:, :2]).all()]
    if len(use) < 6:
        return None
    vl = np.mean([p[[L_SH, L_HIP, L_KN, L_AN], 3].mean() for _, p in use]); vr = np.mean([p[[R_SH, R_HIP, R_KN, R_AN], 3].mean() for _, p in use])
    sd = (L_SH, L_EL, L_WR, L_HIP, L_KN, L_AN) if vl >= vr else (R_SH, R_EL, R_WR, R_HIP, R_KN, R_AN)
    rows = []
    p0 = use[0][1]
    torso0 = max(float(np.linalg.norm((p0[L_SH, :2] + p0[R_SH, :2]) / 2 - (p0[L_HIP, :2] + p0[R_HIP, :2]) / 2)), 5.0)
    sh0, hp0 = (p0[L_SH, 1] + p0[R_SH, 1]) / 2, (p0[L_HIP, 1] + p0[R_HIP, 1]) / 2
    for _, p in use:
        xy = p[:, :2].astype(np.float64)
        sh, hip = (xy[L_SH] + xy[R_SH]) / 2, (xy[L_HIP] + xy[R_HIP]) / 2
        up = sh - hip
        lean = np.degrees(np.arctan2(abs(up[0]), max(-up[1], 1e-6) if exercise == "squat" else abs(up[1]) + 1e-6))
        s_, e_, w_, h_, k_, a_ = sd
        rows.append([_ang(xy[h_], xy[k_], xy[a_]) / 180.0, _ang(xy[s_], xy[h_], xy[k_]) / 180.0, _ang(xy[s_], xy[e_], xy[w_]) / 180.0,
                     _ang(sh, hip, (xy[L_AN] + xy[R_AN]) / 2) / 180.0, min(lean, 90.0) / 90.0,
                     float(np.clip((sh[1] - sh0) / torso0, -3, 3)), float(np.clip((hip[1] - hp0) / torso0, -3, 3))])
    seq = resample_rows(rows)
    dur = min((use[-1][0] - use[0][0]) / 5.0, 1.5)
    ex = np.array([1.0, 0.0] if exercise == "squat" else [0.0, 1.0], dtype=np.float32)
    return np.concatenate([seq, np.full((T_STEPS, 1), dur, np.float32), np.tile(ex, (T_STEPS, 1))], axis=1).astype(np.float32)


class ActionNetFeat(nn.Module):
    """The existing ActionNet encoder (1D temporal CNN) with an input of hip-centred skeleton + angle features."""
    def __init__(self, n_classes=len(ACTION_LABELS), in_ch=ACTION_IN):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Conv1d(in_ch, 128, kernel_size=5, padding=2), nn.BatchNorm1d(128), nn.ReLU(),
            nn.Conv1d(128, 128, kernel_size=5, padding=2), nn.BatchNorm1d(128), nn.ReLU(), nn.MaxPool1d(2),
            nn.Conv1d(128, 256, kernel_size=3, padding=1), nn.BatchNorm1d(256), nn.ReLU(),
            nn.AdaptiveAvgPool1d(1), nn.Flatten(), nn.Dropout(0.3), nn.Linear(256, n_classes))

    def forward(self, x):                      # (B,T,C)
        return self.encoder(x.transpose(1, 2))


class FormNetCNN(nn.Module):
    """Light 1D-CNN over one repetition (T,FORM_IN) -> logit of 'good form'."""
    def __init__(self, in_ch=FORM_IN):
        super().__init__()
        self.conv = nn.Sequential(
            nn.Conv1d(in_ch, 32, 5, padding=2), nn.BatchNorm1d(32), nn.ReLU(),
            nn.Conv1d(32, 48, 5, padding=2), nn.BatchNorm1d(48), nn.ReLU(), nn.MaxPool1d(2),
            nn.Conv1d(48, 48, 3, padding=1), nn.BatchNorm1d(48), nn.ReLU())
        self.head = nn.Sequential(nn.Dropout(0.35), nn.Linear(48 * 2 + in_ch * 2, 48), nn.ReLU(), nn.Dropout(0.25), nn.Linear(48, 1))

    def forward(self, x):                      # (B,T,C)
        h = self.conv(x.transpose(1, 2))
        feats = torch.cat([h.mean(-1), h.amax(-1), x.amin(1), x.amax(1)], dim=1)   # + per-channel extremes (min depth, max lean ...)
        return self.head(feats).squeeze(-1)


def _load(path, builder):
    ck = torch.load(str(path), map_location="cpu", weights_only=False)
    m = builder(ck)
    m.load_state_dict(ck["state"]); m.eval()
    return m, ck


class ActionAI:
    """Runtime wrapper. Window = last WIN_SECONDS of (sec, pts) frames."""
    path = MODELS_DIR / "action_visionfit.pt"

    def __init__(self):
        self.available = self.path.is_file()
        if self.available:
            self.model, self.meta = _load(self.path, lambda ck: ActionNetFeat(len(ck["labels"]), ck["in_ch"]))
            self.labels = self.meta["labels"]

    def predict(self, frames, min_frames=20, min_seconds=1.0):
        """frames: list of (sec, pts). Returns dict(probs, label, confidence) or None if not enough data."""
        if not self.available or not frames:
            return None
        t1 = frames[-1][0]
        win = [(s, p) for s, p in frames if s >= t1 - WIN_SECONDS]
        if len(win) < min_frames or (win[-1][0] - win[0][0]) < min_seconds:
            return None
        x = window_features(win)
        if x is None:
            return None
        with torch.no_grad():
            pr = torch.softmax(self.model(torch.from_numpy(x)[None]), dim=-1)[0].numpy()
        i = int(pr.argmax())
        return {"probs": {l: float(pr[k]) for k, l in enumerate(self.labels)}, "label": self.labels[i], "confidence": float(pr[i])}


class FormAI:
    path = MODELS_DIR / "form_visionfit.pt"

    def __init__(self):
        self.available = self.path.is_file()
        if self.available:
            self.model, self.meta = _load(self.path, lambda ck: FormNetCNN(ck["in_ch"]))

    def score(self, frames, exercise):
        """frames: (sec, pts) of ONE rep. Returns dict(score_pct, label) or None."""
        if not self.available:
            return None
        x = rep_features(frames, exercise)
        if x is None:
            return None
        with torch.no_grad():
            p = float(torch.sigmoid(self.model(torch.from_numpy(x)[None]))[0])
        return {"score_pct": round(100 * p, 1), "label": "GOOD" if p >= 0.5 else "BAD"}


_ACTION, _FORM = None, None


def get_action_ai():
    global _ACTION
    if _ACTION is None:
        _ACTION = ActionAI()
    return _ACTION


def get_form_ai():
    global _FORM
    if _FORM is None:
        _FORM = FormAI()
    return _FORM


class RepScorer:
    """Collects per-frame keypoints next to an analyzer and scores each completed rep with FormNet.
    Works identically in Live (process_image) and offline (analyze_*_video loops)."""
    def __init__(self, exercise, keep_seconds=30.0):
        self.exercise, self.keep, self.frames, self.n_scored = exercise, keep_seconds, [], 0
        self.scores = []                    # one dict per scored rep

    def observe(self, sec, pts):
        if pts is not None:
            self.frames.append((float(sec), pts))
        if self.frames and self.frames[-1][0] - self.frames[0][0] > self.keep:
            cut = self.frames[-1][0] - self.keep
            self.frames = [f for f in self.frames if f[0] >= cut]

    def update(self, analyzer):
        """Call after analyzer.process_frame / finalize. Returns the list of newly scored reps."""
        new = []
        fa = get_form_ai()
        while self.n_scored < len(analyzer.reps_data):
            rep = analyzer.reps_data[self.n_scored]
            self.n_scored += 1
            t0, t1 = rep.get("start_time"), rep.get("end_time")
            res = None
            if fa.available and t0 is not None and t1 is not None and t1 > t0:
                res = fa.score([(s, p) for s, p in self.frames if t0 - 0.1 <= s <= t1 + 0.1], self.exercise)
            rep["ai_form_score"] = None if res is None else res["score_pct"]
            rep["ai_form_label"] = None if res is None else res["label"]
            self.scores.append({"rep_number": rep.get("rep_number"), "ai_form_score": rep["ai_form_score"], "ai_form_label": rep["ai_form_label"]})
            new.append(rep)
        return new

    def summary(self):
        v = [s["ai_form_score"] for s in self.scores if s["ai_form_score"] is not None]
        return {"model": "FormNet (VisionFit self-trained)", "available": get_form_ai().available, "reps_scored": len(v),
                "mean_score_pct": round(float(np.mean(v)), 1) if v else None, "per_rep": self.scores}
