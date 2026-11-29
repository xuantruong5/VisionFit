"""VisionFit AI: Dedicated High-Accuracy PoseNet Training for Squat (v1).
Complies with rigorous scientific evaluation standards:
1. Strict 3-Way Disjoint Subject Split:
   - Train Pool: person_10, person_12, person_13, squatnuw (2,225 frames -> 4,450 augmented)
   - Validation Set: person_14, squatsai (355 frames, model selection / early stopping)
   - Held-out Unseen Test Set: person_11 (side), suqtanam (front) (479 frames, final independent benchmark only)
2. Training Modes:
   - 'scratch': Clean Kaiming Normal initialization, 100% zero weight contamination.
   - 'finetune': Explicit warm-start with tracked lineage.
3. Loss:
   - Multi-component: WingLoss (coords) + BCEWithLogitsLoss (vis) + Anatomical BoneConsistencyLoss
4. Model Versioning & Safety:
   - Saves dedicated models/pose_squat_v1.pt.
   - Requires --promote flag to deploy to production pose_custom.pt.
"""

import sys
import os
import time
import json
import argparse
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

DATA_PATH = ROOT / "data" / "pose_multiview_squat.npz"
OUT_MODEL_SQUAT = ROOT / "models" / "pose_squat_v1.pt"
OUT_MODEL_PROD = ROOT / "models" / "pose_custom.pt"
OUT_REPORT = ROOT / "reports" / "benchmarks" / "pose_squat_v1_eval.json"
OUT_PREVIEW = ROOT / "reports" / "benchmarks" / "pose_squat_v1_preview.jpg"

FLIP_PAIRS = [
    (1, 4), (2, 5), (3, 6), (7, 8), (9, 10),
    (11, 12), (13, 14), (15, 16), (17, 18), (19, 20), (21, 22),
    (23, 24), (25, 26), (27, 28), (29, 30), (31, 32)
]

BONE_PAIRS = [
    (11, 12),           # Shoulders
    (11, 23), (12, 24), # Torso sides
    (23, 24),           # Hips
    (23, 25), (24, 26), # Femur (Thigh)
    (25, 27), (26, 28), # Tibia (Calf)
    (27, 29), (28, 30), # Ankle-Heel
]


class WingLoss(nn.Module):
    def __init__(self, omega=10.0, epsilon=2.0):
        super().__init__()
        self.omega = omega
        self.epsilon = epsilon
        self.c = omega - omega * np.log(1.0 + omega / epsilon)

    def forward(self, pred, target, weight=None):
        delta = (pred - target).abs()
        loss = torch.where(delta < self.omega,
                           self.omega * torch.log(1.0 + delta / self.epsilon),
                           delta - self.c)
        if weight is not None:
            loss = loss * weight
        return loss.mean()


class BoneConsistencyLoss(nn.Module):
    """Penalizes anatomically impossible bone length distortions during deep knee flexion."""
    def __init__(self, bone_pairs):
        super().__init__()
        self.bone_pairs = bone_pairs

    def forward(self, pred_pts, gt_pts):
        total_loss = 0.0
        for a, b in self.bone_pairs:
            pred_bone = torch.norm(pred_pts[:, a] - pred_pts[:, b], dim=-1)
            gt_bone = torch.norm(gt_pts[:, a] - gt_pts[:, b], dim=-1)
            total_loss += torch.mean((pred_bone - gt_bone) ** 2)
        return total_loss / len(self.bone_pairs)


def init_weights_scratch(m):
    """Kaiming normal initialization for convolutional layers, Xavier for linear."""
    if isinstance(m, (nn.Conv2d, nn.ConvTranspose2d)):
        nn.init.kaiming_normal_(m.weight, mode='fan_out', nonlinearity='relu')
        if m.bias is not None:
            nn.init.constant_(m.bias, 0.0)
    elif isinstance(m, (nn.BatchNorm2d, nn.GroupNorm)):
        nn.init.constant_(m.weight, 1.0)
        nn.init.constant_(m.bias, 0.0)
    elif isinstance(m, nn.Linear):
        nn.init.xavier_normal_(m.weight)
        if m.bias is not None:
            nn.init.constant_(m.bias, 0.0)


def compute_angle_np(a, b, c):
    v1 = a - b
    v2 = c - b
    n1 = np.linalg.norm(v1)
    n2 = np.linalg.norm(v2)
    if n1 < 1e-6 or n2 < 1e-6:
        return 180.0
    cos_val = np.dot(v1, v2) / (n1 * n2)
    return float(np.degrees(np.arccos(np.clip(cos_val, -1.0, 1.0))))


def augment_training_set(images_np, coords_np, vis_np):
    """Augments training split only with horizontal flips and joint index swaps."""
    N = len(images_np)
    flipped_imgs = np.zeros_like(images_np)
    for i in range(N):
        flipped_imgs[i] = cv2.flip(images_np[i], 1)

    c_reshaped = coords_np.reshape(N, 33, 2).copy()
    c_reshaped[:, :, 0] = 1.0 - c_reshaped[:, :, 0]
    v_reshaped = vis_np.copy()

    for a, b in FLIP_PAIRS:
        tmp_c = c_reshaped[:, a].copy()
        c_reshaped[:, a] = c_reshaped[:, b]
        c_reshaped[:, b] = tmp_c

        tmp_v = v_reshaped[:, a].copy()
        v_reshaped[:, a] = v_reshaped[:, b]
        v_reshaped[:, b] = tmp_v

    all_imgs = np.concatenate([images_np, flipped_imgs], axis=0)
    all_coords = np.concatenate([coords_np, c_reshaped.reshape(N, 66)], axis=0)
    all_vis = np.concatenate([vis_np, v_reshaped], axis=0)
    return all_imgs, all_coords, all_vis


def evaluate_loader(model, loader, device, image_size=IMAGE_SIZE):
    """Computes Mean Pixel Error, Knee MAE, PCK@0.20 and Bone Loss on a DataLoader."""
    model.eval()
    px_errors = []
    knee_maes = []
    pck20_hits = 0
    total_eval_points = 0
    bone_errors = []

    with torch.no_grad():
        for bx, bc, bv in loader:
            bx, bc, bv = bx.to(device), bc.to(device), bv.to(device)
            pred_c, pred_v = model(bx)

            p_pts = pred_c.view(-1, 33, 2).cpu().numpy()
            g_pts = bc.view(-1, 33, 2).cpu().numpy()
            g_vis = bv.cpu().numpy()

            for i in range(len(p_pts)):
                diff_px = np.linalg.norm(p_pts[i] - g_pts[i], axis=-1) * image_size
                px_errors.append(diff_px.mean())

                # Torso normalization for PCK@0.20
                ls, rs = g_pts[i, 11], g_pts[i, 12]
                lh, rh = g_pts[i, 23], g_pts[i, 24]
                torso_len = np.linalg.norm((ls + rs)/2.0 - (lh + rh)/2.0)
                if torso_len < 0.05:
                    torso_len = 0.25

                vis_mask = g_vis[i] >= 0.5
                pck20_hits += (diff_px[vis_mask] <= 0.20 * torso_len * image_size).sum()
                total_eval_points += vis_mask.sum()

                # Knee Angle MAE (dominant / visible side)
                gt_r_knee = compute_angle_np(g_pts[i, 24], g_pts[i, 26], g_pts[i, 28])
                pred_r_knee = compute_angle_np(p_pts[i, 24], p_pts[i, 26], p_pts[i, 28])
                knee_maes.append(abs(pred_r_knee - gt_r_knee))

                # Bone length error
                b_err = 0.0
                for a, b in BONE_PAIRS:
                    p_len = np.linalg.norm(p_pts[i, a] - p_pts[i, b]) * image_size
                    g_len = np.linalg.norm(g_pts[i, a] - g_pts[i, b]) * image_size
                    b_err += abs(p_len - g_len)
                bone_errors.append(b_err / len(BONE_PAIRS))

    mean_px_err = float(np.mean(px_errors)) if px_errors else 0.0
    mean_knee_mae = float(np.mean(knee_maes)) if knee_maes else 0.0
    pck20_pct = float(pck20_hits / max(1, total_eval_points) * 100.0)
    mean_bone_err = float(np.mean(bone_errors)) if bone_errors else 0.0

    return {
        "pixel_error_px": round(mean_px_err, 2),
        "knee_angle_mae_deg": round(mean_knee_mae, 2),
        "pck_020_pct": round(pck20_pct, 2),
        "bone_length_error_px": round(mean_bone_err, 2),
    }


def train_squat_posenet(mode="scratch", weights_path=None, use_bone_loss=True,
                        epochs=35, batch_size=32, lr=7e-4, seed=42, promote=False):
    print("=" * 80)
    print("VISIONFIT AI: SQUAT POSENET V1 TRAINING & SCIENTIFIC EVALUATION")
    print("=" * 80)

    torch.manual_seed(seed)
    np.random.seed(seed)

    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    print(f"-> Compute Device: {device.type.upper()}")
    print(f"-> Training Mode: {mode.upper()} | Seed: {seed} | BoneLoss: {use_bone_loss}")

    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found at {DATA_PATH}")

    z = np.load(DATA_PATH, allow_pickle=True)
    images = z["images"]        # (N, 128, 128, 3) uint8 RGB
    keypoints = z["keypoints"]  # (N, 33, 3) float32
    subjects = np.array([str(s) for s in z["subjects"]])
    N = len(images)

    coords = keypoints[:, :, :2].reshape(N, 66).astype(np.float32)
    vis = keypoints[:, :, 2].astype(np.float32)

    # ---------------------------------------------------------
    # 3-WAY DISJOINT SUBJECT SPLIT (Strictly Subject-Level)
    # ---------------------------------------------------------
    test_subjects = ["person_11", "suqtanam"]     # Held-out Unseen Test (Side + Front)
    val_subjects = ["person_14", "squatsai"]       # Validation for Model Selection
    train_subjects = ["person_10", "person_12", "person_13", "squatnuw"]  # Training Pool

    test_mask = np.isin(subjects, test_subjects)
    val_mask = np.isin(subjects, val_subjects)
    train_mask = np.isin(subjects, train_subjects)

    print(f"\nDataset Distribution (Total: {N} frames):")
    print(f"  [1] Train Pool: {train_subjects} ({train_mask.sum()} raw frames)")
    print(f"  [2] Validation Set: {val_subjects} ({val_mask.sum()} frames) [Used for Early Stopping]")
    print(f"  [3] Held-Out Test Set: {test_subjects} ({test_mask.sum()} frames) [NEVER seen during training]")

    # Validation tensors
    x_val_np = images[val_mask]
    t_x_val = torch.from_numpy(x_val_np).permute(0, 3, 1, 2).float() / 255.0
    t_c_val = torch.from_numpy(coords[val_mask])
    t_v_val = torch.from_numpy(vis[val_mask])
    val_loader = DataLoader(TensorDataset(t_x_val, t_c_val, t_v_val), batch_size=batch_size, shuffle=False)

    # Test tensors
    x_test_np = images[test_mask]
    t_x_test = torch.from_numpy(x_test_np).permute(0, 3, 1, 2).float() / 255.0
    t_c_test = torch.from_numpy(coords[test_mask])
    t_v_test = torch.from_numpy(vis[test_mask])
    test_loader = DataLoader(TensorDataset(t_x_test, t_c_test, t_v_test), batch_size=batch_size, shuffle=False)

    # Training tensors (with augmentation)
    x_tr_raw = images[train_mask]
    y_c_tr_raw = coords[train_mask]
    y_v_tr_raw = vis[train_mask]
    x_tr_aug, y_c_tr_aug, y_v_tr_aug = augment_training_set(x_tr_raw, y_c_tr_raw, y_v_tr_raw)
    print(f"  -> Training set after horizontal flip augmentation: {len(x_tr_aug)} frames")

    t_x_train = torch.from_numpy(x_tr_aug).permute(0, 3, 1, 2).float() / 255.0
    t_c_train = torch.from_numpy(y_c_tr_aug)
    t_v_train = torch.from_numpy(y_v_tr_aug)
    train_loader = DataLoader(TensorDataset(t_x_train, t_c_train, t_v_train), batch_size=batch_size, shuffle=True)

    # Initialize Model
    model = BodyPoseNet().to(device)

    if mode == "scratch":
        model.apply(init_weights_scratch)
        print("-> [MODE: SCRATCH] Initialized weights from scratch (Kaiming Normal). ZERO leakage from prior models.")
    elif mode == "finetune":
        if not weights_path or not Path(weights_path).exists():
            raise ValueError(f"Finetune mode requires valid --weights path (given: {weights_path})")
        ckpt = torch.load(weights_path, map_location=device, weights_only=False)
        st = ckpt.get("state", ckpt.get("state_dict", {}))
        model.load_state_dict(st, strict=False)
        print(f"-> [MODE: FINETUNE] Warm-started weights from {weights_path}")

    criterion_wing = WingLoss(omega=10.0, epsilon=2.0)
    criterion_vis = nn.BCEWithLogitsLoss()
    criterion_bone = BoneConsistencyLoss(BONE_PAIRS) if use_bone_loss else None

    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs, eta_min=1e-5)

    lambda_vis = 0.5
    lambda_bone = 4.0 if use_bone_loss else 0.0

    best_val_knee_mae = float("inf")
    best_state = None
    best_val_stats = {}

    print(f"\n{'Epoch':^7} | {'Train Loss':^12} | {'Val Px Err':^12} | {'Val Knee MAE':^14} | {'Val PCK@0.20':^12} | {'Time':^7}")
    print("-" * 80)

    for epoch in range(1, epochs + 1):
        t0 = time.time()
        model.train()
        train_loss = 0.0

        for bx, bc, bv in train_loader:
            bx, bc, bv = bx.to(device), bc.to(device), bv.to(device)
            optimizer.zero_grad()

            pred_c, pred_v = model(bx)
            w = torch.clamp(torch.repeat_interleave(bv, 2, dim=-1), min=0.2, max=1.0)

            l_wing = criterion_wing(pred_c, bc, weight=w)
            l_vis = criterion_vis(pred_v, bv)

            if use_bone_loss and criterion_bone is not None:
                l_bone = criterion_bone(pred_c.view(-1, 33, 2), bc.view(-1, 33, 2))
                loss = l_wing + lambda_vis * l_vis + lambda_bone * l_bone
            else:
                loss = l_wing + lambda_vis * l_vis

            loss.backward()
            optimizer.step()
            train_loss += loss.item() * len(bx)

        scheduler.step()
        train_loss /= len(t_x_train)

        # Validation on Val Set
        val_res = evaluate_loader(model, val_loader, device, IMAGE_SIZE)
        dt = time.time() - t0

        is_best = val_res["knee_angle_mae_deg"] < best_val_knee_mae
        if is_best:
            best_val_knee_mae = val_res["knee_angle_mae_deg"]
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            best_val_stats = {
                "epoch": int(epoch),
                "train_loss": float(round(train_loss, 4)),
                "val_pixel_error_px": float(val_res["pixel_error_px"]),
                "val_knee_angle_mae_deg": float(val_res["knee_angle_mae_deg"]),
                "val_pck_020_pct": float(val_res["pck_020_pct"]),
                "val_bone_length_error_px": float(val_res["bone_length_error_px"]),
            }

        marker = " ★ (Best Val)" if is_best else ""
        print(f"{epoch:^7d} | {train_loss:^12.4f} | {val_res['pixel_error_px']:^10.2f}px | {val_res['knee_angle_mae_deg']:^12.2f}° | {val_res['pck_020_pct']:^11.1f}% | {dt:^5.1f}s{marker}")

    # ---------------------------------------------------------
    # FINAL EVALUATION ON HELD-OUT UNSEEN TEST SET
    # ---------------------------------------------------------
    print("\n" + "=" * 80)
    print("INDEPENDENT FINAL EVALUATION ON HELD-OUT UNSEEN TEST SET (person_11 & suqtanam)")
    print("=" * 80)
    model.load_state_dict(best_state)
    model.eval()

    test_res = evaluate_loader(model, test_loader, device, IMAGE_SIZE)

    # Per-subject breakdown on test set
    p11_mask = subjects[test_mask] == "person_11"
    sqt_mask = subjects[test_mask] == "suqtanam"

    p11_loader = DataLoader(TensorDataset(t_x_test[p11_mask], t_c_test[p11_mask], t_v_test[p11_mask]), batch_size=batch_size, shuffle=False)
    sqt_loader = DataLoader(TensorDataset(t_x_test[sqt_mask], t_c_test[sqt_mask], t_v_test[sqt_mask]), batch_size=batch_size, shuffle=False)

    p11_res = evaluate_loader(model, p11_loader, device, IMAGE_SIZE)
    sqt_res = evaluate_loader(model, sqt_loader, device, IMAGE_SIZE)

    print(f"-> Overal Test Knee Angle MAE : {test_res['knee_angle_mae_deg']}°")
    print(f"-> Overal Test PCK@0.20       : {test_res['pck_020_pct']}%")
    print(f"-> Overal Test Pixel Error    : {test_res['pixel_error_px']} px")
    print(f"-> Overal Test Bone Error     : {test_res['bone_length_error_px']} px")
    print(f"   * person_11 (Side View)    : Knee MAE = {p11_res['knee_angle_mae_deg']}° | PCK@0.20 = {p11_res['pck_020_pct']}% | Px Err = {p11_res['pixel_error_px']}px")
    print(f"   * suqtanam  (Front View)   : Knee MAE = {sqt_res['knee_angle_mae_deg']}° | PCK@0.20 = {sqt_res['pck_020_pct']}% | Px Err = {sqt_res['pixel_error_px']}px")
    print("=" * 80)

    # Save dedicated Squat Checkpoint
    checkpoint_payload = {
        "model_name": "VisionFit PoseNet Squat v1",
        "state": best_state,
        "image_size": IMAGE_SIZE,
        "architecture": "BodyPoseNet",
        "type": "ResBlock_CNN_DualHead_BoneLoss" if use_bone_loss else "ResBlock_CNN_DualHead_Baseline",
        "num_joints": 33,
        "hyperparameters": {
            "epochs": epochs,
            "batch_size": batch_size,
            "learning_rate": lr,
            "seed": seed,
            "bone_loss_enabled": use_bone_loss,
        },
        "training_lineage": {
            "mode": mode,
            "parent_checkpoint": str(weights_path) if mode == "finetune" else None,
            "random_seed": seed,
            "use_bone_consistency_loss": use_bone_loss,
            "train_subjects": train_subjects,
            "val_subjects": val_subjects,
            "test_subjects": test_subjects,
        },
        "dataset_splits": {
            "train_raw_frames": int(train_mask.sum()),
            "train_augmented_frames": len(x_tr_aug),
            "val_frames": int(val_mask.sum()),
            "test_frames": int(test_mask.sum()),
        },
        "validation_metrics_best_epoch": best_val_stats,
        "held_out_unseen_test_metrics": {
            "overall": test_res,
            "person_11_side_view": p11_res,
            "suqtanam_front_view": sqt_res,
        },
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "note": "VisionFit Dedicated Squat PoseNet v1 with 3-way subject-level split",
    }

    OUT_MODEL_SQUAT.parent.mkdir(parents=True, exist_ok=True)
    torch.save(checkpoint_payload, OUT_MODEL_SQUAT)
    print(f"\n[SAVED CHECKPOINT] -> {OUT_MODEL_SQUAT} ({OUT_MODEL_SQUAT.stat().st_size / (1024*1024):.2f} MB)")

    if promote:
        torch.save(checkpoint_payload, OUT_MODEL_PROD)
        print(f"[PROMOTED TO PROD] -> Updated {OUT_MODEL_PROD}")
    else:
        print(f"[PROTECTED] Production model pose_custom.pt is NOT overwritten (pass --promote to deploy).")

    # Save Benchmark JSON (Metrics, splits and lineage ONLY - NEVER dump raw weight tensors into JSON)
    clean_report = {
        "model_name": checkpoint_payload["model_name"],
        "architecture": checkpoint_payload["architecture"],
        "training_lineage": checkpoint_payload["training_lineage"],
        "dataset_splits": checkpoint_payload["dataset_splits"],
        "hyperparameters": checkpoint_payload["hyperparameters"],
        "validation_metrics_best_epoch": best_val_stats,
        "held_out_unseen_test_metrics": checkpoint_payload["held_out_unseen_test_metrics"],
    }
    OUT_REPORT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_REPORT, "w", encoding="utf-8") as f:
        json.dump(clean_report, f, indent=2, ensure_ascii=False)
    print(f"[SAVED BENCHMARK REPORT] -> {OUT_REPORT}")

    # Generate Visual Preview Grid on Test Subjects
    model.to("cpu")
    preview_imgs = []
    sample_indices = np.linspace(0, len(x_test_np) - 1, 4, dtype=int)
    for s_idx in sample_indices:
        raw_bgr = cv2.cvtColor(x_test_np[s_idx], cv2.COLOR_RGB2BGR)
        t_in = torch.from_numpy(x_test_np[s_idx]).permute(2, 0, 1)[None].float() / 255.0
        with torch.no_grad():
            p_c, _ = model(t_in)
            pts = p_c.view(33, 2).numpy() * IMAGE_SIZE

        raw_kpt = keypoints[test_mask][s_idx].reshape(33, -1)[:, :2]
        gt_pts = raw_kpt * IMAGE_SIZE
        vis_frame = cv2.resize(raw_bgr, (256, 256), interpolation=cv2.INTER_NEAREST)
        scale = 256.0 / IMAGE_SIZE

        # Draw Ground Truth in Green
        for a, b in BONE_PAIRS:
            p1 = (int(gt_pts[a, 0] * scale), int(gt_pts[a, 1] * scale))
            p2 = (int(gt_pts[b, 0] * scale), int(gt_pts[b, 1] * scale))
            cv2.line(vis_frame, p1, p2, (0, 220, 0), 2, cv2.LINE_AA)

        # Draw Predicted in Cyan
        for a, b in BONE_PAIRS:
            p1 = (int(pts[a, 0] * scale), int(pts[a, 1] * scale))
            p2 = (int(pts[b, 0] * scale), int(pts[b, 1] * scale))
            cv2.line(vis_frame, p1, p2, (0, 220, 255), 2, cv2.LINE_AA)

        # Draw Knee joint circles
        cv2.circle(vis_frame, (int(pts[26, 0] * scale), int(pts[26, 1] * scale)), 5, (0, 0, 255), -1)
        sub_label = subjects[test_mask][s_idx]
        cv2.putText(vis_frame, f"Test Subj: {sub_label}", (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 2)
        preview_imgs.append(vis_frame)

    preview_grid = np.hstack(preview_imgs)
    cv2.imwrite(str(OUT_PREVIEW), preview_grid)
    print(f"[SAVED VISUAL PREVIEW] -> {OUT_PREVIEW}")

    return checkpoint_payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train Squat PoseNet v1")
    parser.add_argument("--mode", choices=["scratch", "finetune"], default="scratch",
                        help="scratch: Clean Kaiming initialization (Default); finetune: Warm-start from weights")
    parser.add_argument("--weights", type=str, default=None, help="Weights path for finetune mode")
    parser.add_argument("--no_bone_loss", action="store_true", help="Disable BoneConsistencyLoss for ablation baseline")
    parser.add_argument("--epochs", type=int, default=35, help="Number of training epochs")
    parser.add_argument("--batch_size", type=int, default=32, help="Batch size")
    parser.add_argument("--lr", type=float, default=7e-4, help="Learning rate")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--promote", action="store_true", help="Promote best model to production pose_custom.pt")
    args = parser.parse_args()

    train_squat_posenet(
        mode=args.mode,
        weights_path=args.weights,
        use_bone_loss=not args.no_bone_loss,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        seed=args.seed,
        promote=args.promote,
    )
