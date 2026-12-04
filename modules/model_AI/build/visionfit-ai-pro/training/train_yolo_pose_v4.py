"""Fine-tune YOLOv8n-pose on data/yolo_pose_gym (MediaPipe pseudo-labels, COCO-17). Baseline (pretrained) val metrics first.
Usage: python training/train_yolo_pose_v4.py [--epochs 20] [--imgsz 416] [--device mps]"""
import argparse, json, shutil, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
from ultralytics import YOLO

ap = argparse.ArgumentParser()
ap.add_argument("--epochs", type=int, default=20); ap.add_argument("--imgsz", type=int, default=416)
ap.add_argument("--device", default="mps"); ap.add_argument("--batch", type=int, default=16)
a = ap.parse_args()
data = str(ROOT / "data/yolo_pose_gym/data.yaml"); base = ROOT / "models/_dl/yolov8n-pose.pt"
out = ROOT / "reports/ab_yolo_v4"; out.mkdir(parents=True, exist_ok=True)

def vals(m, dev):
    r = m.val(data=data, imgsz=a.imgsz, device=dev, plots=False, verbose=False, project=str(ROOT / "runs"), name="val_tmp", exist_ok=True)
    return dict(pose_mAP50=float(r.pose.map50), pose_mAP50_95=float(r.pose.map), box_mAP50=float(r.box.map50))
res = {"pretrained_val": vals(YOLO(str(base)), "cpu")}
print(res, flush=True)
dev = a.device
try:
    m = YOLO(str(base))
    m.train(data=data, epochs=a.epochs, imgsz=a.imgsz, batch=a.batch, device=dev, workers=4, degrees=0, project=str(ROOT / "runs"),
            name="v4", exist_ok=True, patience=20, plots=False, seed=0, close_mosaic=5)
except Exception as e:
    print("MPS train failed -> CPU fallback:", repr(e)[:300], flush=True)
    dev = "cpu"
    m = YOLO(str(base))
    m.train(data=data, epochs=a.epochs, imgsz=a.imgsz, batch=a.batch, device=dev, workers=4, degrees=0, project=str(ROOT / "runs"),
            name="v4", exist_ok=True, patience=20, plots=False, seed=0, close_mosaic=5)
best = ROOT / "runs/v4/weights/best.pt"
shutil.copy(best, ROOT / "models/pose_yolo_v4_candidate.pt")
res["train_device"] = dev; res["imgsz"] = a.imgsz; res["epochs"] = a.epochs
res["finetuned_val"] = vals(YOLO(str(ROOT / "models/pose_yolo_v4_candidate.pt")), "cpu")
(out / "yolo_train_val_metrics.json").write_text(json.dumps(res, indent=1)); print(res)
