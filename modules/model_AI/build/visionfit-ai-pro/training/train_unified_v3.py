"""Train pose_unified_v3_candidate: ResNet18 + FPN neck + heatmap / spatial soft-argmax (HeatmapPoseNet).

Differences from v2 (regression head, overfit after epoch 2):
  * spatial heatmap head + soft-argmax instead of one FC layer that regresses 66 numbers
  * auxiliary Gaussian-heatmap (KL) loss to give every joint dense spatial supervision
  * backbone frozen for the first epochs, then fine-tuned with a lower LR
  * EMA of the weights (evaluated + saved) to remove the epoch-to-epoch noise seen in v2
  * explicit sampling 45% squat / 45% push-up / 10% other, stronger zoom-out augmentation (small subjects)
Same split as v2 (data/pose_unified_v2.npz, person-group split, flip/affine/photometric aug on train only).
Writes models/pose_unified_v3_candidate.pt (saved on every val improvement). Never overwrites v1/v2.

Usage: python training/train_unified_v3.py [--epochs 30] [--freeze 2] [--smoke]
"""
import argparse, copy, hashlib, json, math, sys, time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "training"))
from core.pose_model import HeatmapPoseNet  # noqa: E402
import train_unified_v2 as T  # noqa: E402  (augment / losses / evaluate are shared)

OUT = ROOT / "models" / "pose_unified_v3_candidate.pt"
REPORT = ROOT / "reports" / "benchmarks" / "pose_unified_v3_candidate_train.json"
HM = HeatmapPoseNet.HM


def heatmap_kl(h, kp, sigma_cells=1.5):
    """KL(gaussian target || softmax(heatmap logits)) on visible joints."""
    B = h.shape[0]
    g = (torch.arange(HM, device=h.device, dtype=torch.float32) + 0.5) / HM
    gx, gy = g.view(1, 1, 1, HM), g.view(1, 1, HM, 1)
    x, y = kp[:, :, 0].view(B, 33, 1, 1), kp[:, :, 1].view(B, 33, 1, 1)
    sg = sigma_cells / HM
    tgt = torch.exp(-((gx - x) ** 2 + (gy - y) ** 2) / (2 * sg * sg))
    tgt = tgt / tgt.sum((2, 3), keepdim=True).clamp(min=1e-8)
    logp = F.log_softmax(h.flatten(2), dim=-1).view_as(h)
    kl = (tgt * (torch.log(tgt.clamp(min=1e-8)) - logp)).sum((2, 3))      # (B,33)
    v = (kp[:, :, 2] > 0.5).float()
    return (kl * v).sum() / v.sum().clamp(min=1)


@torch.no_grad()
def ema_update(ema, model, decay):
    for pe, p in zip(ema.parameters(), model.parameters()):
        pe.mul_(decay).add_(p.detach(), alpha=1 - decay)
    for be, b in zip(ema.buffers(), model.buffers()):
        be.copy_(b)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=30); ap.add_argument("--freeze", type=int, default=2)
    ap.add_argument("--samples", type=int, default=10000); ap.add_argument("--bs", type=int, default=64)
    ap.add_argument("--lr", type=float, default=3e-4); ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--smoke", action="store_true"); ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args()
    torch.manual_seed(a.seed); np.random.seed(a.seed)
    dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    d = np.load(T.DATA, allow_pickle=True)
    imgs, kps = d["images"], d["keypoints"]; groups = d["groups"].astype(str); ex = d["exercises"].astype(str); is_val = d["is_val"]
    tr, va = np.where(~is_val)[0], np.where(is_val)[0]
    assert not (set(groups[tr]) & set(groups[va]))
    Xtr = torch.from_numpy(imgs[tr]).to(dev); Ktr = torch.from_numpy(kps[tr]).to(dev)
    Xva, Kva, Gva = torch.from_numpy(imgs[va]), torch.from_numpy(kps[va]), groups[va]

    gcount = {g: (groups[tr] == g).sum() for g in set(groups[tr])}
    w = np.array([1 / math.sqrt(gcount[g]) for g in groups[tr]], dtype=np.float64)
    share = {"squat": 0.45, "push_up": 0.45}
    for e in set(ex[tr]):
        m = ex[tr] == e; w[m] *= share.get(e, 0.10 / max(1, len(set(ex[tr]) - set(share)))) / w[m].sum()
    w = torch.tensor(w / w.sum())
    print(f"device={dev} train={len(tr)} val={len(va)} sampling={ {e: round(float(w[torch.tensor(ex[tr] == e)].sum()), 2) for e in sorted(set(ex[tr]))} }", flush=True)

    model = HeatmapPoseNet(pretrained=True).to(dev)
    ema = copy.deepcopy(model).eval()
    for p in ema.parameters(): p.requires_grad_(False)
    bb_ids = {id(p) for p in model.backbone_params()}
    bb = [p for p in model.parameters() if id(p) in bb_ids]; hd = [p for p in model.parameters() if id(p) not in bb_ids]
    opt = torch.optim.AdamW([{"params": bb, "lr": a.lr}, {"params": hd, "lr": a.lr * 4}], weight_decay=1e-4)
    steps_ep = a.samples // a.bs; total = a.epochs * steps_ep; fz = a.freeze * steps_ep

    def cos(s, start):  # cosine from 1 -> 0.02 between `start` and `total`
        return 0.5 * (1 + math.cos(math.pi * min(1.0, (s - start) / max(1, total - start)))) * 0.98 + 0.02
    sched = torch.optim.lr_scheduler.LambdaLR(opt, [
        lambda s: 0.0 if s < fz else min(1.0, (s - fz + 1) / steps_ep) * cos(s, fz),     # backbone: frozen, then warm-up
        lambda s: min(1.0, (s + 1) / steps_ep) * cos(s, 0)])                             # neck / heads
    best, best_val, best_ep, hist, step, t0 = 9e9, None, 0, [], 0, time.time()
    for ep in range(1, a.epochs + 1):
        model.train()
        if ep <= a.freeze:                                   # frozen backbone keeps its BN statistics
            for m_ in (model.stem, model.layer1, model.layer2, model.layer3, model.layer4): m_.eval()
        agg = {k: 0.0 for k in ("loss", "coord", "bone", "ang", "vis", "hm")}
        for _ in range(steps_ep):
            idx = torch.multinomial(w, a.bs, replacement=True).to(dev)
            xb = Xtr[idx].permute(0, 3, 1, 2).float() / 255; kb = Ktr[idx]
            xb, kb = T.augment(xb, kb, dev, scale_rng=(0.55, 1.35))
            c, vl, h = model(xb, return_heatmaps=True)
            loss, parts = T.losses(c, vl, kb, 0.5, 2.0, 0.5)
            l_hm = heatmap_kl(h, kb); loss = loss + 1.0 * l_hm
            opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(model.parameters(), 5.0); opt.step(); sched.step()
            step += 1; ema_update(ema, model, min(0.998, (1 + step) / (10 + step)))
            agg["loss"] += loss.item(); agg["hm"] += l_hm.item()
            for k_, v_ in parts.items(): agg[k_] += v_
        agg = {k_: round(v_ / steps_ep, 4) for k_, v_ in agg.items()}
        val = T.evaluate(ema, Xva, Kva, Gva, dev)                      # EMA weights are what we select and ship
        rec = dict(epoch=ep, train=agg, val=dict(nme=round(val["nme"], 4), pck20=round(val["pck20"], 2), knee_mae=round(val["knee_mae"], 1), elbow_mae=round(val["elbow_mae"], 1)), sec=round(time.time() - t0))
        hist.append(rec); print(json.dumps(rec), flush=True)
        if val["nme"] < best:
            best, best_val, best_ep = val["nme"], val, ep
            best_state = {k_: v_.detach().cpu().clone() for k_, v_ in ema.state_dict().items()}
            torch.save({"state": best_state, "model_name": "VisionFit PoseNet Unified v3 candidate", "architecture": "HeatmapPoseNet (ResNet18 + FPN + soft-argmax)",
                        "version": "3.0.0-candidate", "best_epoch": ep, "note": "IN-PROGRESS snapshot; final metadata written at end of run",
                        "val_metrics": dict(nme=round(val["nme"], 4), pck20_pct=round(val["pck20"], 2), knee_mae_deg=val["knee_mae"], elbow_mae_deg=val["elbow_mae"])}, a.out)
        if a.smoke: break
    if a.smoke:
        print("smoke OK"); return
    meta = dict(
        model_name="VisionFit PoseNet Unified v3 candidate", version="3.0.0-candidate",
        architecture="HeatmapPoseNet (torchvision ResNet18 + top-down FPN + 32x32 heatmaps + spatial soft-argmax)", pretrained_init="torchvision ResNet18_Weights.IMAGENET1K_V1",
        input_resolution=[128, 128, 3], output_heads={"coords": 66, "visibility": 33}, weights="EMA of training weights",
        preprocessing="letterbox 128x128, black bars, RGB [0,1]; ImageNet mean/std applied inside the model",
        dataset=dict(path=str(T.DATA.relative_to(ROOT)), sha256=hashlib.sha256(T.DATA.read_bytes()).hexdigest(), labels="MediaPipe pose_landmarker_full (offline reference proxy)",
                     frames_train=int(len(tr)), frames_val=int(len(va)), train_groups=sorted(set(groups[tr])), val_groups=sorted(set(groups[va])),
                     excluded="videos/holdout/ (test-only, never trained on)"),
        hyperparameters=dict(epochs=a.epochs, freeze_backbone_epochs=a.freeze, samples_per_epoch=a.samples, batch=a.bs, lr_backbone=a.lr, lr_head=a.lr * 4, weight_decay=1e-4, seed=a.seed,
                             loss="Wing + 0.5*bone + 2.0*angle(knee,elbow) + 0.5*BCE(vis) + 1.0*KL(gaussian heatmap)", sampling="45% squat / 45% push-up / 10% other, 1/sqrt(group size)"),
        augmentation="flip(L/R swap), scale 0.55-1.35, aspect 0.8-1.25, rot +-12deg, shift +-18%, brightness/contrast/saturation/gamma, noise, blur, erasing (train only)",
        selection="lowest val NME of the EMA model (val = held-out person groups)", best_epoch=best_ep,
        val_metrics=dict(nme=round(best_val["nme"], 4), pck20_pct=round(best_val["pck20"], 2), knee_mae_deg=best_val["knee_mae"], elbow_mae_deg=best_val["elbow_mae"], per_group_nme=best_val["per_group_nme"]),
        train_sec=round(time.time() - t0), timestamp=time.strftime("%Y-%m-%d %H:%M:%S"),
        note="CANDIDATE. Not promoted. val set was used for checkpoint selection; the real unseen test is videos/holdout/.")
    torch.save({"state": best_state, **meta}, a.out)
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps({"meta": meta, "history": hist}, indent=1, ensure_ascii=False, default=str))
    print("saved", a.out, "best epoch", best_ep, json.dumps(meta["val_metrics"], ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
