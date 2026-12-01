"""Single source of truth for which PoseNet checkpoint an exercise uses (Live Workout AND offline analysis).

Preference order = the one the analyzers already used, so behaviour is unchanged; it is only centralised so Live and
offline can never load different weights. Not a promotion decision: change the lists only from benchmark results.
Override per run:  VISIONFIT_POSE_CKPT=/path/model.pt   or   VISIONFIT_POSE_CKPT_<SQUAT|PUSH_UP>=/path/model.pt
"""
import hashlib
import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "models"
PREFERENCE = {
    "squat": ["pose_unified_v1.pt", "pose_squat_v1.pt", "pose_custom.pt"],
    "push_up": ["pose_unified_v1.pt", "pose_pushup.pt", "pose_custom.pt"],
    "incline_press": ["pose_unified_v1.pt", "pose_squat_v1.pt", "pose_custom.pt"],
}
DEFAULT = ["pose_unified_v1.pt", "pose_squat_v1.pt", "pose_custom.pt", "pose_v2.pt", "pose_debug.pt", "pose_debug_91.pt"]
_SHA = {}


def sha256_short(path, n=16):
    path = Path(path)
    key = (str(path), path.stat().st_mtime_ns)
    if key not in _SHA:
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        _SHA[key] = h.hexdigest()
    return _SHA[key][:n]


def resolve_pose_checkpoint(exercise=None):
    """Returns (Path, source)."""
    ex = (exercise or "").lower()
    for var in ((f"VISIONFIT_POSE_CKPT_{ex.upper()}" if ex else None), "VISIONFIT_POSE_CKPT"):
        if var and os.environ.get(var) and Path(os.environ[var]).is_file():
            return Path(os.environ[var]), f"env:{var}"
    for name in PREFERENCE.get(ex, DEFAULT):
        if (MODELS_DIR / name).is_file():
            return MODELS_DIR / name, f"config:{ex or 'default'}"
    raise FileNotFoundError(f"No PoseNet checkpoint for '{exercise}' in {MODELS_DIR}")


def describe_checkpoint(exercise=None):
    p, src = resolve_pose_checkpoint(exercise)
    return {"path": str(p), "name": p.name, "sha256": sha256_short(p), "source": src}
