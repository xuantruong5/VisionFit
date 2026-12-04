"""
VisionFit AI: Unified PoseNet Trainer (Squat + Push-up).
Directly satisfies reviewer master requirements:
1. One unified 2.3M-param BodyPoseNet trained jointly on Squat + Push-up.
2. Subject-independent Train / Val / Test split before augmentation.
3. Flips applied exclusively to the Train set; Validation and Test contain strictly real camera frames.
4. WingLoss + BoneConsistencyLoss (arms, torso, legs) + BCEWithLogitsLoss.
5. Balanced weighted sampler between Squat and Push-up.
6. Safe checkpoint management: outputs to models/pose_unified_v1.pt; --promote flag required to update production.
7. Evaluates both Squat (person_11) and Push-up (pushup_nu_dung_chuan) held-out test subjects independently.
8. Clean metadata logging with zero raw tensors in report JSON.
"""

import sys
import os
import time
import json
import argparse
import hashlib
from pathlib import Path
import numpy as np
import cv2
import torch
import torch.nn as nn
from torch.utils.data import TensorDataset, DataLoader

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.pose_model import BodyPoseNet, IMAGE_SIZE, JOINTS

DATA_PATH = ROOT / "data" / "pose_multi_exercise.npz"
OUT_MODEL = ROOT / "models" / "pose_unified_v1.pt"
OUT_REPORT = ROOT / "reports" / "benchmarks" / "pose_unified_v1_eval.json"
OUT_PREVIEW = ROOT / "reports" / "benchmarks" / "pose_unified_v1_preview.jpg"
PROD_MODEL = ROOT / "models" / "pose_custom.pt"

# Full 33-joint skeleton bones for Bone Consistency Loss
FULL_BONES = [
    # Upper Body (Arms & Shoulders)
    (11, 12),
    (11, 13), (13, 15),
    (12, 14), (14, 16),
    # Torso (Spine & Hips)
    (11, 23), (12, 24),
    (23, 24),
    # Lower Body (Legs & Feet)
    (23, 25), (25, 27),
    (24, 26), (26, 28),
    (27, 29), (29, 31),
    (28, 30), (30, 32),
]


class WingLoss(nn.Module):
    """Wing Loss for robust keypoint regression, sensitive to small errors."""
    def __init__(self, omega=10.0, epsilon=2.0):
        super().__init__()
        self.omega = omega
        self.epsilon = epsilon
        self.c = omega - omega * np.log(1.0 + omega / epsilon)

    def forward(self, pred, target, weight=None):
        delta = (pred - target).abs()
        loss = torch.where(
            delta < self.omega,
            self.omega * torch.log(1.0 + delta / self.epsilon),
            delta - self.c
        )
        if weight is not None:
            loss = loss * weight
        return loss.mean()


class BoneConsistencyLoss(nn.Module):
    """Penalizes deviations in anatomical bone lengths to ensure realistic skeletons."""
    def __init__(self, bones=FULL_BONES):
        super().__init__()
        self.bones = bones

    def forward(self, pred_pts, gt_pts):
        loss = torch.tensor(0.0, device=pred_pts.device)
        for j1, j2 in self.bones:
            p_len = torch.norm(pred_pts[:, j1, :2] - pred_pts[:, j2, :2], dim=-1)
            g_len = torch.norm(gt_pts[:, j1, :2] - gt_pts[:, j2, :2], dim=-1)
            loss = loss + torch.mean(torch.abs(p_len - g_len))
        return loss / max(1, len(self.bones))


def compute_angle_3pts_batch(a, b, c):
    """Calculates angle ABC in degrees for batch of points (N, 2)."""
    v1 = a - b
    v2 = c - b
    dot = np.sum(v1 * v2, axis=-1)
    norm = np.linalg.norm(v1, axis=-1) * np.linalg.norm(v2, axis=-1) + 1e-7
    cos_ang = np.clip(dot / norm, -1.0, 1.0)
    return np.degrees(np.arccos(cos_ang))


def train_unified_posenet(mode="scratch", weights_path=None, use_bone_loss=True,
                          epochs=30, batch_size=32, lr=7e-4, seed=42, promote=False):
    print("=" * 80)
    print("VISIONFIT AI: TRAINING UNIFIED POSENET (SQUAT + PUSH-UP)")
    print(f"Mode: {mode.upper()} | BoneLoss: {use_bone_loss} | Epochs: {epochs} | Seed: {seed}")
    print("=" * 80)

    # Determinism
    torch.manual_seed(seed)
    np.random.seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)

    device = torch.device("mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu"))
    print(f"Device: {device}")

    # 1. Load multi-exercise dataset
    print(f"Loading multi-exercise dataset from: {DATA_PATH}")
    with np.load(DATA_PATH, allow_pickle=True) as data:
        images = data["images"]          # (N, 128, 128, 3) uint8
        keypoints = data["keypoints"]    # (N, 33, 3) float32 (x, y, vis)
        subjects = np.array([str(s) for s in data["subjects"]])

    N = len(images)
    print(f"Total dataset frames: {N} across {len(np.unique(subjects))} subject/variation tags")

    # 2. Prevent Data Leakage: Standardize base subjects & enforce strict split
    base_subjects = np.array([s.replace("_flip", "") for s in subjects])
    is_flip = np.array([s.endswith("_flip") for s in subjects])

    # Held-out Test subjects (never seen in training or validation)
    # Squat Test: person_11 (Held-out Test, 351 frames)
    # Push-up Test: pushup_nu_dung_chuan (Held-out Test, 188 frames)
    TEST_BASE_SUBS = {"person_11", "pushup_nu_dung_chuan"}

    # Validation subjects (used solely for early stopping / checkpoint selection)
    VAL_BASE_SUBS = {"person_14", "pushup_nam_dung_chuan_3"}

    test_mask = np.isin(base_subjects, list(TEST_BASE_SUBS)) & (~is_flip)
    val_mask = np.isin(base_subjects, list(VAL_BASE_SUBS)) & (~is_flip)
    train_mask = (~np.isin(base_subjects, list(TEST_BASE_SUBS | VAL_BASE_SUBS)))

    # Leakage assertions
    train_subs_set = set(base_subjects[train_mask])
    val_subs_set = set(base_subjects[val_mask])
    test_subs_set = set(base_subjects[test_mask])

    assert len(train_subs_set & val_subs_set) == 0, f"LEAKAGE: Train & Val share {train_subs_set & val_subs_set}"
    assert len(train_subs_set & test_subs_set) == 0, f"LEAKAGE: Train & Test share {train_subs_set & test_subs_set}"
    assert len(val_subs_set & test_subs_set) == 0, f"LEAKAGE: Val & Test share {val_subs_set & test_subs_set}"

    print(f"\n[SUBJECT-INDEPENDENT SPLIT VERIFIED]")
    print(f"  Train Frames : {np.sum(train_mask):>5d} (Base Subjects: {sorted(list(train_subs_set))})")
    print(f"  Val Frames   : {np.sum(val_mask):>5d} (Base Subjects: {sorted(list(val_subs_set))}) [Zero flips]")
    print(f"  Test Frames  : {np.sum(test_mask):>5d} (Base Subjects: {sorted(list(test_subs_set))}) [Zero flips]")

    coords = keypoints[:, :, :2].reshape(N, 66).astype(np.float32)
    vis = keypoints[:, :, 2].astype(np.float32)

    # 3. Balanced sampler between Squat and Push-up
    train_base = base_subjects[train_mask]
    is_pushup_train = np.array(["push" in s for s in train_base])
    n_pu = np.sum(is_pushup_train)
    n_sq = len(train_base) - n_pu
    w_pu = 1.0 / max(1, n_pu)
    w_sq = 1.0 / max(1, n_sq)
    sample_weights = torch.tensor([w_pu if p else w_sq for p in is_pushup_train], dtype=torch.double)
    sampler = torch.utils.data.WeightedRandomSampler(sample_weights, num_samples=len(train_base), replacement=True)

    x_train = torch.from_numpy(images[train_mask]).permute(0, 3, 1, 2).float() / 255.0
    y_coord_train = torch.from_numpy(coords[train_mask])
    y_vis_train = torch.from_numpy(vis[train_mask])

    x_val = torch.from_numpy(images[val_mask]).permute(0, 3, 1, 2).float() / 255.0
    y_coord_val = torch.from_numpy(coords[val_mask])
    y_vis_val = torch.from_numpy(vis[val_mask])

    train_loader = DataLoader(TensorDataset(x_train, y_coord_train, y_vis_train), batch_size=batch_size, sampler=sampler)
    val_loader = DataLoader(TensorDataset(x_val, y_coord_val, y_vis_val), batch_size=batch_size, shuffle=False)

    # 4. Model Architecture & Initialization
    model = BodyPoseNet().to(device)

    if mode == "scratch":
        print("[Model Initialization] Pure Kaiming Normal (Scratch - Zero Pretrained Weights)")
        for m in model.modules():
            if isinstance(m, (nn.Conv2d, nn.Linear)):
                nn.init.kaiming_normal_(m.weight, mode="fan_out", nonlinearity="relu")
                if m.bias is not None:
                    nn.init.constant_(m.bias, 0.0)
    elif mode == "finetune":
        w_path = weights_path or (ROOT / "models" / "pose_custom.pt")
        print(f"[Model Initialization] Fine-tune warm-start from {w_path}")
        if Path(w_path).is_file():
            ckpt = torch.load(w_path, map_location="cpu")
            st = ckpt.get("state_dict", ckpt.get("state", ckpt))
            model.load_state_dict(st, strict=False)
        else:
            print(f"Warning: {w_path} not found. Starting from scratch.")

    criterion_coord = WingLoss(omega=10.0, epsilon=2.0)
    criterion_vis = nn.BCEWithLogitsLoss()
    criterion_bone = BoneConsistencyLoss(FULL_BONES) if use_bone_loss else None

    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs, eta_min=1e-5)

    lambda_vis = 0.50
    lambda_bone = 0.30 if use_bone_loss else 0.0

    print(f"\nTraining for {epochs} epochs on {device} (Batch size {batch_size}, LR {lr})...")
    print(f"{'Epoch':^7} | {'Train Loss':^12} | {'Val Px Err':^12} | {'Val Bone Err':^14} | {'LR':^10} | {'Time':^8}")
    print("-" * 75)

    best_val_px = float("inf")
    best_state = None

    for epoch in range(1, epochs + 1):
        t0 = time.time()
        model.train()
        running_loss = 0.0

        for bx, b_coord, b_vis in train_loader:
            bx = bx.to(device)
            b_coord = b_coord.to(device)
            b_vis = b_vis.to(device)

            optimizer.zero_grad()
            pred_coord, pred_vis_logits = model(bx)

            loss_c = criterion_coord(pred_coord, b_coord)
            loss_v = criterion_vis(pred_vis_logits, b_vis)

            total_loss = loss_c + lambda_vis * loss_v

            if criterion_bone is not None:
                pred_pts_t = pred_coord.view(-1, 33, 2)
                gt_pts_t = b_coord.view(-1, 33, 2)
                loss_b = criterion_bone(pred_pts_t, gt_pts_t)
                total_loss = total_loss + lambda_bone * loss_b

            total_loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
            optimizer.step()

            running_loss += total_loss.item() * len(bx)

        scheduler.step()
        train_loss = running_loss / len(train_loader.dataset)

        # Validation
        model.eval()
        val_px_sum = 0.0
        val_bone_sum = 0.0
        with torch.no_grad():
            for bx, b_coord, b_vis in val_loader:
                bx = bx.to(device)
                b_coord = b_coord.to(device)
                pred_coord, _ = model(bx)

                pred_pts = pred_coord.view(-1, 33, 2)
                gt_pts = b_coord.view(-1, 33, 2)

                px_diff = torch.norm(pred_pts - gt_pts, dim=-1) * IMAGE_SIZE
                val_px_sum += px_diff.mean().item() * len(bx)

                if criterion_bone is not None:
                    val_bone_sum += criterion_bone(pred_pts, gt_pts).item() * len(bx)

        val_px = val_px_sum / len(val_loader.dataset)
        val_bone = val_bone_sum / len(val_loader.dataset) if criterion_bone else 0.0
        elapsed = time.time() - t0
        cur_lr = scheduler.get_last_lr()[0]

        is_best = val_px < best_val_px
        if is_best:
            best_val_px = val_px
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

        best_marker = " ★ (Best)" if is_best else ""
        print(f"{epoch:^7d} | {train_loss:^12.4f} | {val_px:^11.2f}px | {val_bone*IMAGE_SIZE:^12.2f}px | {cur_lr:^10.6f} | {elapsed:^6.1f}s{best_marker}")

    # 5. Final Independent Test Set Evaluation (Unseen Subjects)
    print("\n" + "=" * 80)
    print("FINAL INDEPENDENT EVALUATION ON UNSEEN HELD-OUT TEST SUBJECTS")
    print(f"Test Subjects: Squat -> person_11 | Push-up -> pushup_nu_dung_chuan")
    print("=" * 80)

    model.load_state_dict(best_state)
    model.eval()

    test_imgs = images[test_mask]
    test_kps = keypoints[test_mask]
    test_subs = base_subjects[test_mask]

    x_test = torch.from_numpy(test_imgs).permute(0, 3, 1, 2).float() / 255.0
    y_test_coords = coords[test_mask]
    y_test_vis = vis[test_mask]

    with torch.no_grad():
        pred_coords, pred_vis_logits = model(x_test.to(device))
        pred_pts = pred_coords.view(-1, 33, 2).cpu().numpy()
        gt_pts = y_test_coords.reshape(-1, 33, 2)
        pred_v = torch.sigmoid(pred_vis_logits).cpu().numpy()
        gt_v = y_test_vis

    # Compute metrics by exercise
    is_sq_test = np.array([s == "person_11" for s in test_subs])
    is_pu_test = np.array([s == "pushup_nu_dung_chuan" for s in test_subs])

    def eval_subset(mask):
        sub_pred = pred_pts[mask]
        sub_gt = gt_pts[mask]
        sub_pv = pred_v[mask]
        sub_gv = gt_v[mask]

        diffs = np.linalg.norm(sub_pred - sub_gt, axis=-1)
        px_err = float(np.mean(diffs * IMAGE_SIZE))

        # Torso normalization for PCK
        ls, rs = sub_gt[:, 11], sub_gt[:, 12]
        lh, rh = sub_gt[:, 23], sub_gt[:, 24]
        torso = np.linalg.norm((ls + rs) / 2.0 - (lh + rh) / 2.0, axis=-1)
        torso = np.maximum(0.05, torso)

        vis_mask = sub_gv >= 0.5
        pck05 = float(np.mean((diffs[vis_mask] <= 0.05 * torso[:, None])) * 100.0) if np.sum(vis_mask) > 0 else 0.0
        pck10 = float(np.mean((diffs[vis_mask] <= 0.10 * torso[:, None])) * 100.0) if np.sum(vis_mask) > 0 else 0.0
        pck20 = float(np.mean((diffs[vis_mask] <= 0.20 * torso[:, None])) * 100.0) if np.sum(vis_mask) > 0 else 0.0

        return px_err, pck05, pck10, pck20

    sq_px, sq_pck05, sq_pck10, sq_pck20 = eval_subset(is_sq_test)
    pu_px, pu_pck05, pu_pck10, pu_pck20 = eval_subset(is_pu_test)
    all_px, all_pck05, all_pck10, all_pck20 = eval_subset(np.ones(len(test_subs), dtype=bool))

    # Knee Angle MAE on person_11
    sq_gt_pts = gt_pts[is_sq_test]
    sq_pr_pts = pred_pts[is_sq_test]
    gt_knee_r = compute_angle_3pts_batch(sq_gt_pts[:, 24], sq_gt_pts[:, 26], sq_gt_pts[:, 28])
    pr_knee_r = compute_angle_3pts_batch(sq_pr_pts[:, 24], sq_pr_pts[:, 26], sq_pr_pts[:, 28])
    knee_mae = float(np.mean(np.abs(gt_knee_r - pr_knee_r)))

    # Elbow Angle MAE on pushup_nu_dung_chuan
    pu_gt_pts = gt_pts[is_pu_test]
    pu_pr_pts = pred_pts[is_pu_test]
    gt_elbow_r = compute_angle_3pts_batch(pu_gt_pts[:, 12], pu_gt_pts[:, 14], pu_gt_pts[:, 16])
    pr_elbow_r = compute_angle_3pts_batch(pu_pr_pts[:, 12], pu_pr_pts[:, 14], pu_pr_pts[:, 16])
    elbow_mae = float(np.mean(np.abs(gt_elbow_r - pr_elbow_r)))

    # Visibility metrics
    pv_bin = (pred_v >= 0.5)
    gv_bin = (gt_v >= 0.5)
    tp = np.sum((pv_bin == 1) & (gv_bin == 1))
    fp = np.sum((pv_bin == 1) & (gv_bin == 0))
    fn = np.sum((pv_bin == 0) & (gv_bin == 1))
    prec = float(tp / (tp + fp + 1e-6))
    rec = float(tp / (tp + fn + 1e-6))
    f1 = float(2 * prec * rec / (prec + rec + 1e-6))

    print(f"Overall Test (539 frames)  | PCK@0.20: {all_pck20:5.2f}% | Pixel Err: {all_px:4.2f} px | Vis F1: {f1*100:5.2f}%")
    print(f"Squat Test (person_11)     | PCK@0.20: {sq_pck20:5.2f}% | Pixel Err: {sq_px:4.2f} px | Knee Angle MAE : {knee_mae:5.2f}°")
    print(f"Push-up Test (nu_chuan)    | PCK@0.20: {pu_pck20:5.2f}% | Pixel Err: {pu_px:4.2f} px | Elbow Angle MAE: {elbow_mae:5.2f}°")

    # 6. Save Model Checkpoint
    OUT_MODEL.parent.mkdir(parents=True, exist_ok=True)
    checkpoint_payload = {
        "model_name": "VisionFit PoseNet Unified v1",
        "version": "1.0.0",
        "architecture": "BodyPoseNet (DualHead_ResBlock_CNN)",
        "state_dict": best_state,
        "input_resolution": [128, 128, 3],
        "output_heads": {"coords": 66, "visibility": 33},
        "hyperparameters": {
            "mode": mode,
            "epochs": epochs,
            "batch_size": batch_size,
            "learning_rate": lr,
            "seed": seed,
            "bone_loss_enabled": use_bone_loss,
            "lambda_bone": lambda_bone,
            "lambda_vis": lambda_vis,
        },
        "dataset_split": {
            "train_subjects": sorted(list(train_subs_set)),
            "val_subjects": sorted(list(val_subs_set)),
            "test_subjects": sorted(list(test_subs_set)),
            "train_frames": int(np.sum(train_mask)),
            "val_frames": int(np.sum(val_mask)),
            "test_frames": int(np.sum(test_mask)),
        },
        "evaluation_metrics": {
            "overall_test_pck20": round(all_pck20, 2),
            "overall_pixel_error": round(all_px, 2),
            "squat_test_pck20": round(sq_pck20, 2),
            "squat_knee_mae": round(knee_mae, 2),
            "pushup_test_pck20": round(pu_pck20, 2),
            "pushup_elbow_mae": round(elbow_mae, 2),
            "visibility_f1": round(f1 * 100.0, 2),
        },
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
    }

    torch.save(checkpoint_payload, OUT_MODEL)
    ckpt_size_mb = OUT_MODEL.stat().st_size / (1024 * 1024)
    ckpt_sha = hashlib.sha256(OUT_MODEL.read_bytes()).hexdigest()[:16]
    print(f"\n[SAVED CHECKPOINT] -> {OUT_MODEL} ({ckpt_size_mb:.2f} MB, SHA256: {ckpt_sha})")

    if promote:
        torch.save(checkpoint_payload, PROD_MODEL)
        print(f"[PROMOTED TO PRODUCTION] -> {PROD_MODEL}")

    # 7. Clean JSON Report
    report_dict = {
        "model_name": checkpoint_payload["model_name"],
        "checkpoint_file": str(OUT_MODEL),
        "checkpoint_sha256": ckpt_sha,
        "hyperparameters": checkpoint_payload["hyperparameters"],
        "dataset_split": checkpoint_payload["dataset_split"],
        "evaluation_metrics": checkpoint_payload["evaluation_metrics"],
        "timestamp": checkpoint_payload["timestamp"],
    }
    OUT_REPORT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_REPORT, "w", encoding="utf-8") as f:
        json.dump(report_dict, f, indent=2, ensure_ascii=False)
    print(f"[SAVED BENCHMARK JSON] -> {OUT_REPORT}")

    # 8. Visual Preview of Test Generalization
    preview_imgs = []
    for s_idx in [10, 50, 100, 200, 300, 450]:
        if s_idx >= len(test_imgs):
            continue
        vis_frame = test_imgs[s_idx].copy()
        pr_pt = (pred_pts[s_idx] * IMAGE_SIZE).astype(int)
        gt_pt = (gt_pts[s_idx] * IMAGE_SIZE).astype(int)

        # Draw bones
        for j1, j2 in FULL_BONES:
            cv2.line(vis_frame, tuple(pr_pt[j1]), tuple(pr_pt[j2]), (0, 165, 255), 2)  # Orange: PoseNet
            cv2.line(vis_frame, tuple(gt_pt[j1]), tuple(gt_pt[j2]), (0, 255, 0), 1)    # Green: Ground Truth

        sub_label = test_subs[s_idx]
        ex_label = "Squat" if "person" in sub_label else "Push-up"
        cv2.putText(vis_frame, f"{ex_label}: {sub_label}", (5, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 1)
        preview_imgs.append(vis_frame)

    if preview_imgs:
        grid = np.hstack(preview_imgs)
        cv2.imwrite(str(OUT_PREVIEW), grid)
        print(f"[SAVED VISUAL PREVIEW] -> {OUT_PREVIEW}")

    return checkpoint_payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train VisionFit Unified PoseNet (Squat + Push-up)")
    parser.add_argument("--mode", choices=["scratch", "finetune"], default="scratch",
                        help="scratch: Clean Kaiming initialization (Default); finetune: Warm-start from weights")
    parser.add_argument("--weights", type=str, default=None, help="Weights path for finetune mode")
    parser.add_argument("--no_bone_loss", action="store_true", help="Disable BoneConsistencyLoss")
    parser.add_argument("--epochs", type=int, default=30, help="Number of training epochs")
    parser.add_argument("--batch_size", type=int, default=32, help="Batch size")
    parser.add_argument("--lr", type=float, default=7e-4, help="Learning rate")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--promote", action="store_true", help="Promote best model to production pose_custom.pt")
    args = parser.parse_args()

    train_unified_posenet(
        mode=args.mode,
        weights_path=args.weights,
        use_bone_loss=not args.no_bone_loss,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        seed=args.seed,
        promote=args.promote,
    )
