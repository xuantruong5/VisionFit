"""Train pose_unified_v2_candidate: ResNet18 (ImageNet-pretrained) transfer learning on data/pose_unified_v2.npz.

* Split = by person group (see build_unified_v2_dataset.py): val groups never appear in train.
* Flip / affine / photometric augmentation is applied to TRAIN only, on-device, keypoints transformed consistently.
* Loss = Wing(coords, visible joints) + bone-length consistency + knee/elbow angle + BCE(visibility).
* Best checkpoint is selected on val NME and written to models/pose_unified_v2_candidate.pt.
  It never overwrites pose_unified_v1.pt / pose_custom.pt.
* Runs fully local in PyTorch. MediaPipe was used only to create the labels (offline).

Usage: python training/train_unified_v2.py [--epochs 30] [--samples 10000] [--smoke]
"""
import argparse, hashlib, json, math, sys, time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core.pose_model import ResNetPoseNet  # noqa: E402

DATA = ROOT / "data" / "pose_unified_v2.npz"
OUT = ROOT / "models" / "pose_unified_v2_candidate.pt"
REPORT = ROOT / "reports" / "benchmarks" / "pose_unified_v2_candidate_train.json"
S = 128

FLIP = list(range(33))
for a, b in [(1, 4), (2, 5), (3, 6), (7, 8), (9, 10), (11, 12), (13, 14), (15, 16), (17, 18), (19, 20),
             (21, 22), (23, 24), (25, 26), (27, 28), (29, 30), (31, 32)]:
    FLIP[a], FLIP[b] = b, a
FLIP_T = torch.tensor(FLIP)
BONES = [(11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24),
         (23, 25), (25, 27), (24, 26), (26, 28), (27, 29), (29, 31), (28, 30), (30, 32)]
ANGLES = [(23, 25, 27), (24, 26, 28), (11, 13, 15), (12, 14, 16)]  # knees, elbows
BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]


def angle(p, a, b, c):
    v1, v2 = p[:, a] - p[:, b], p[:, c] - p[:, b]
    cross = v1[..., 0] * v2[..., 1] - v1[..., 1] * v2[..., 0]
    dot = (v1 * v2).sum(-1)
    return torch.atan2(cross.abs(), dot)  # [0, pi]


def augment(x, kp, dev, scale_rng=(0.7, 1.35)):
    """x: (B,3,S,S) float [0,1]; kp: (B,33,3) canvas-normalised (x,y,vis)."""
    B = x.shape[0]
    flip = torch.rand(B, device=dev) < 0.5
    kf = kp.clone(); kf[:, :, 0] = 1 - kf[:, :, 0]; kf = kf[:, FLIP_T.to(dev)]
    kp = torch.where(flip[:, None, None], kf, kp)
    x = torch.where(flip[:, None, None, None], x.flip(3), x)

    u = lambda lo, hi: torch.empty(B, device=dev).uniform_(lo, hi)
    s = torch.exp(u(math.log(scale_rng[0]), math.log(scale_rng[1])))
    asp = torch.exp(u(math.log(0.8), math.log(1.25)))
    sx, sy = s * asp.sqrt(), s / asp.sqrt()
    th = u(-12, 12) * math.pi / 180
    t = torch.stack([u(-0.18, 0.18), u(-0.18, 0.18)], 1)
    c, sn = torch.cos(th), torch.sin(th)
    # forward map (centered coords): q = R @ diag(sx,sy) @ p + t
    A = torch.stack([torch.stack([c * sx, -sn * sy], 1), torch.stack([sn * sx, c * sy], 1)], 1)  # (B,2,2)
    Ainv = torch.linalg.inv(A)
    theta = torch.cat([Ainv, -(Ainv @ (2 * t).unsqueeze(-1))], 2)
    grid = F.affine_grid(theta, x.shape, align_corners=False)
    x = F.grid_sample(x, grid, mode="bilinear", padding_mode="zeros", align_corners=False)
    xy = (kp[:, :, :2] - 0.5) @ A.transpose(1, 2) + 0.5 + t[:, None, :]
    inside = ((xy >= 0) & (xy <= 1)).all(-1)
    kp = torch.cat([xy, (kp[:, :, 2] * inside.float()).unsqueeze(-1)], -1)

    content = (x.sum(1, keepdim=True) > 0).float()          # keep letterbox / border black
    mean = x.mean((1, 2, 3), keepdim=True)
    cst = u(0.6, 1.5).view(B, 1, 1, 1)
    x = (x - mean) * cst + mean + u(-0.2, 0.2).view(B, 1, 1, 1)
    x = x * (1 + u(-0.1, 0.1).view(B, 1, 1, 1) * torch.tensor([1., 0., -1.], device=dev).view(1, 3, 1, 1))
    gray = x.mean(1, keepdim=True)
    sat = u(0.5, 1.5).view(B, 1, 1, 1)
    x = gray + (x - gray) * sat
    g = torch.rand(B, device=dev) < 0.08
    x = torch.where(g[:, None, None, None], gray.expand_as(x), x)
    x = x.clamp(1e-3, 1) ** u(0.7, 1.4).view(B, 1, 1, 1)
    blur = torch.rand(B, device=dev) < 0.2
    x = torch.where(blur[:, None, None, None], F.avg_pool2d(x, 3, 1, 1), x)
    x = x + torch.randn_like(x) * u(0, 0.04).view(B, 1, 1, 1)
    # random erasing (occlusion), keypoint targets kept
    er = torch.rand(B, device=dev) < 0.25
    for i in torch.nonzero(er).flatten().tolist():
        h, w = np.random.randint(12, 40, 2); y0, x0 = np.random.randint(0, S - h), np.random.randint(0, S - w)
        x[i, :, y0:y0 + h, x0:x0 + w] = torch.rand(3, 1, 1, device=dev)
    return (x * content).clamp(0, 1), kp


def losses(pred, vis_logit, kp, lam_bone, lam_ang, lam_vis):
    p = pred.view(-1, 33, 2); gt = kp[:, :, :2]; v = (kp[:, :, 2] > 0.5).float()
    err = (p - gt).norm(dim=-1) * S                                   # pixels
    w, eps = 10.0, 2.0
    C = w - w * math.log(1 + w / eps)
    wing = torch.where(err < w, w * torch.log(1 + err / eps), err - C)
    l_coord = (wing * v).sum() / v.sum().clamp(min=1)
    bl = lambda q: torch.stack([(q[:, a] - q[:, b]).norm(dim=-1) for a, b in BONES], 1) * S
    bv = torch.stack([v[:, a] * v[:, b] for a, b in BONES], 1)
    l_bone = ((bl(p) - bl(gt)).abs() * bv).sum() / bv.sum().clamp(min=1) / 10.0
    av = torch.stack([v[:, a] * v[:, b] * v[:, c] for a, b, c in ANGLES], 1)
    ap = torch.stack([angle(p * S, a, b, c) for a, b, c in ANGLES], 1)
    ag = torch.stack([angle(gt * S, a, b, c) for a, b, c in ANGLES], 1)
    l_ang = (F.smooth_l1_loss(ap, ag, reduction="none") * av).sum() / av.sum().clamp(min=1)
    l_vis = F.binary_cross_entropy_with_logits(vis_logit, (kp[:, :, 2] > 0.5).float())
    return l_coord + lam_bone * l_bone + lam_ang * l_ang + lam_vis * l_vis, dict(coord=l_coord.item(), bone=l_bone.item(), ang=l_ang.item(), vis=l_vis.item())


@torch.no_grad()
def evaluate(model, X, K, groups, dev, bs=256):
    model.eval(); preds = []
    for i in range(0, len(X), bs):
        xb = X[i:i + bs].to(dev).permute(0, 3, 1, 2).float() / 255
        preds.append(model(xb)[0].view(-1, 33, 2).cpu())
    P = torch.cat(preds); gt = K[:, :, :2]; vis = K[:, :, 2] > 0.5
    torso = ((gt[:, 11] + gt[:, 12]) / 2 - (gt[:, 23] + gt[:, 24]) / 2).norm(dim=-1).clamp(min=0.05)
    d = (P - gt).norm(dim=-1) / torso[:, None]
    m = torch.zeros(33, dtype=torch.bool); m[BODY] = True
    mv = vis & m[None]
    nme_f = (d * mv).sum(1) / mv.sum(1).clamp(min=1); ok = mv.sum(1) >= 6
    out = dict(nme=float(nme_f[ok].mean()), pck20=float(((d < 0.2) & mv).sum() / mv.sum()) * 100)
    for name, (a, b, c) in {"knee": (25 - 2, 25, 25 + 2), "elbow": (13, 15, 17)}.items():
        pass
    errs = {}
    for nm, trip in {"knee": [(23, 25, 27), (24, 26, 28)], "elbow": [(11, 13, 15), (12, 14, 16)]}.items():
        e = []
        for a, b, c in trip:
            ok3 = vis[:, a] & vis[:, b] & vis[:, c]
            if ok3.any():
                e.append((torch.rad2deg(angle(P, a, b, c)) - torch.rad2deg(angle(gt, a, b, c))).abs()[ok3])
        errs[nm] = float(torch.cat(e).mean()) if e else None
    out.update(knee_mae=errs["knee"], elbow_mae=errs["elbow"])
    out["per_group_nme"] = {g: round(float(nme_f[(groups == g) & ok.numpy()].mean()), 3) for g in sorted(set(groups))}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=30); ap.add_argument("--samples", type=int, default=10000)
    ap.add_argument("--bs", type=int, default=64); ap.add_argument("--lr", type=float, default=4e-4)
    ap.add_argument("--seed", type=int, default=42); ap.add_argument("--smoke", action="store_true")
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args()
    torch.manual_seed(a.seed); np.random.seed(a.seed)
    dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    d = np.load(DATA, allow_pickle=True)
    imgs, kps = d["images"], d["keypoints"]; groups = d["groups"].astype(str); ex = d["exercises"].astype(str); is_val = d["is_val"]
    tr, va = np.where(~is_val)[0], np.where(is_val)[0]
    assert not (set(groups[tr]) & set(groups[va]))
    Xtr = torch.from_numpy(imgs[tr]).to(dev); Ktr = torch.from_numpy(kps[tr]).to(dev)
    Xva, Kva, Gva = torch.from_numpy(imgs[va]), torch.from_numpy(kps[va]), groups[va]
    # sampling: down-weight long clips (1/sqrt(group size)) and balance squat vs push-up
    gcount = {g: (groups[tr] == g).sum() for g in set(groups[tr])}
    w = np.array([1 / math.sqrt(gcount[g]) for g in groups[tr]])
    for e in set(ex[tr]):
        m = ex[tr] == e; w[m] *= (1.0 if e in ("squat", "push_up") else 0.35) / w[m].sum()
    w = torch.tensor(w / w.sum())
    print(f"device={dev} train={len(tr)} val={len(va)} groups train={len(gcount)} val={len(set(Gva))}", flush=True)

    model = ResNetPoseNet(pretrained=True).to(dev)
    bb = list(model.backbone.parameters()); hd = [p for n, p in model.named_parameters() if not n.startswith("backbone")]
    opt = torch.optim.AdamW([{"params": bb, "lr": a.lr}, {"params": hd, "lr": a.lr * 3}], weight_decay=1e-4)
    steps_ep = a.samples // a.bs; total = a.epochs * steps_ep; warm = steps_ep
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: (s + 1) / warm if s < warm else 0.5 * (1 + math.cos(math.pi * (s - warm) / max(1, total - warm))) * 0.98 + 0.02)
    hist, best, best_state = [], 9e9, None
    t0 = time.time()
    for ep in range(1, a.epochs + 1):
        model.train(); agg = {"loss": 0, "coord": 0, "bone": 0, "ang": 0, "vis": 0}
        for _ in range(steps_ep):
            idx = torch.multinomial(w, a.bs, replacement=True).to(dev)
            xb = Xtr[idx].permute(0, 3, 1, 2).float() / 255; kb = Ktr[idx]
            xb, kb = augment(xb, kb, dev)
            c, vl = model(xb)
            loss, parts = losses(c, vl, kb, 0.5, 2.0, 0.5)
            opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(model.parameters(), 5.0); opt.step(); sched.step()
            agg["loss"] += loss.item()
            for k_, v_ in parts.items(): agg[k_] += v_
        agg = {k_: round(v_ / steps_ep, 4) for k_, v_ in agg.items()}
        val = evaluate(model, Xva, Kva, Gva, dev)
        rec = dict(epoch=ep, train=agg, val=dict(nme=round(val["nme"], 4), pck20=round(val["pck20"], 2), knee_mae=val["knee_mae"], elbow_mae=val["elbow_mae"]), sec=round(time.time() - t0))
        hist.append(rec)
        print(json.dumps(rec), flush=True)
        if val["nme"] < best:
            best = val["nme"]; best_val = val; best_ep = ep
            best_state = {k_: v_.detach().cpu().clone() for k_, v_ in model.state_dict().items()}
            # save on every improvement so an interrupted run never loses the best checkpoint
            torch.save({"state": best_state, "model_name": "VisionFit PoseNet Unified v2 candidate", "architecture": "ResNetPoseNet (torchvision ResNet18 backbone + DualHead)",
                        "version": "2.0.0-candidate", "best_epoch": ep, "note": "IN-PROGRESS snapshot; final metadata written at end of run",
                        "val_metrics": dict(nme=round(val["nme"], 4), pck20_pct=round(val["pck20"], 2), knee_mae_deg=val["knee_mae"], elbow_mae_deg=val["elbow_mae"])}, a.out)
        if a.smoke: break
    if a.smoke:
        print("smoke OK"); return

    meta = dict(
        model_name="VisionFit PoseNet Unified v2 candidate", version="2.0.0-candidate",
        architecture="ResNetPoseNet (torchvision ResNet18 backbone + DualHead)", pretrained_init="torchvision ResNet18_Weights.IMAGENET1K_V1",
        input_resolution=[128, 128, 3], output_heads={"coords": 66, "visibility": 33},
        preprocessing="letterbox 128x128, black bars, RGB [0,1]; ImageNet mean/std applied inside the model",
        dataset=dict(path=str(DATA.relative_to(ROOT)), sha256=hashlib.sha256(DATA.read_bytes()).hexdigest(),
                     labels="MediaPipe pose_landmarker_full (offline reference proxy)", frames_train=int(len(tr)), frames_val=int(len(va)),
                     train_groups=sorted(set(groups[tr])), val_groups=sorted(set(groups[va]))),
        hyperparameters=dict(epochs=a.epochs, samples_per_epoch=a.samples, batch=a.bs, lr_backbone=a.lr, lr_head=a.lr * 3, weight_decay=1e-4, seed=a.seed,
                             loss="Wing + 0.5*bone + 2.0*angle(knee,elbow) + 0.5*BCE(vis)"),
        augmentation="flip(L/R swap), scale 0.7-1.35, aspect 0.8-1.25, rot +-12deg, shift +-18%, brightness/contrast/saturation/gamma, noise, blur, erasing (train only)",
        selection="lowest val NME (val = held-out person groups)", best_epoch=best_ep,
        val_metrics=dict(nme=round(best_val["nme"], 4), pck20_pct=round(best_val["pck20"], 2), knee_mae_deg=best_val["knee_mae"], elbow_mae_deg=best_val["elbow_mae"], per_group_nme=best_val["per_group_nme"]),
        train_sec=round(time.time() - t0), timestamp=time.strftime("%Y-%m-%d %H:%M:%S"),
        note="CANDIDATE. Not promoted. val set was used for checkpoint selection (no separate test set).")
    torch.save({"state": best_state, **meta}, a.out)
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps({"meta": meta, "history": hist}, indent=1, ensure_ascii=False, default=str))
    print("saved", a.out, "best epoch", best_ep, json.dumps(meta["val_metrics"], ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
