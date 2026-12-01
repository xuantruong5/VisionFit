"""v4b: controlled fine-tune of YOLOv8n-pose (frozen backbone, low LR, short) to avoid forgetting person detection on strangers / portrait video.
Same data/yolo_pose_gym split as v4 (a.mp4 + 3 other test clips are NOT in it). Usage: python training/train_yolo_pose_v4b.py"""
import json, shutil
from pathlib import Path
from ultralytics import YOLO
ROOT = Path(__file__).resolve().parent.parent
data = str(ROOT / "data/yolo_pose_gym/data.yaml"); base = ROOT / "models/_dl/yolov8n-pose.pt"
kw = dict(data=data, epochs=10, imgsz=416, batch=16, workers=4, degrees=0, project=str(ROOT / "runs"), name="v4b", exist_ok=True,
          plots=False, seed=0, freeze=10, optimizer="AdamW", lr0=0.0005, lrf=0.1, warmup_epochs=1, close_mosaic=3, patience=20)
try:
    YOLO(str(base)).train(device="mps", **kw)
except Exception as e:
    print("MPS failed -> CPU:", repr(e)[:200], flush=True)
    YOLO(str(base)).train(device="cpu", **kw)
shutil.copy(ROOT / "runs/v4b/weights/best.pt", ROOT / "models/pose_yolo_v4b_candidate.pt")
r = YOLO(str(ROOT / "models/pose_yolo_v4b_candidate.pt")).val(data=data, imgsz=416, device="cpu", plots=False, verbose=False,
                                                              project=str(ROOT / "runs"), name="val_tmp", exist_ok=True)
out = dict(v4b_val=dict(pose_mAP50=float(r.pose.map50), pose_mAP50_95=float(r.pose.map), box_mAP50_95=float(r.box.map)), hyper={k: kw[k] for k in ("epochs", "imgsz", "freeze", "optimizer", "lr0", "lrf")})
(ROOT / "reports/ab_yolo_v4/yolo_v4b_train_val_metrics.json").write_text(json.dumps(out, indent=1))
shutil.copy(ROOT / "runs/v4b/results.csv", ROOT / "reports/ab_yolo_v4/yolo_v4b_train_curve.csv")
print("V4B_DONE", out, flush=True)
