"""Train + evaluate VisionFit's runtime AI on cached MediaPipe keypoints (data/mp_cache, see build_mp_cache.py):

  models/action_visionfit.pt  ActionNet  squat | push_up | general   (windows of 2 s, 32 steps)
  models/form_visionfit.pt    FormNet    AI Form Confidence for one repetition (GOOD vs BAD)

Splits are by PERSON (same-person clips share a group); no group is ever in two splits.
  test  (never trained / never used for selection): holdout/a.mp4 + person14_squat + pushup_nu_dung_chuan + pushup_sai_ha_nong
  val   (checkpoint selection / hyper-parameters): person11_squat, person13_squat, person_push_nam, pushup_sai_nho_mong group
  train : everything else
Labels
  ActionNet : window label = exercise of the folder if the window contains real motion, else `general` (standing / rest);
              incline_press clips -> `general` (an exercise VisionFit does not score). Ambiguous windows are dropped.
  FormNet   : repetitions are cut by the rule-based FSM; label = folder (dung => GOOD, sai => BAD). This is a WEAK label
              (a 'sai' clip can contain good reps and vice versa) - reported together with agreement vs the rule verdict.
Usage: python training/train_action_form.py [--seed 42]
"""
import argparse, json, sys, time, hashlib
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "training"))
from build_unified_v2_dataset import GROUP_OF  # noqa: E402  same-person grouping
from core.ai_models import (ACTION_LABELS, ACTION_IN, FORM_IN, T_STEPS, WIN_SECONDS, ActionNetFeat, FormNetCNN,  # noqa: E402
                            frame_features, rep_features, resample_rows)
from analyzers.visionfit import BiomechanicalSquatAnalyzer  # noqa: E402
from analyzers.push_up_analyzer import BiomechanicalPushUpAnalyzer  # noqa: E402

CACHE = ROOT / "data" / "mp_cache"
TEST_GROUPS = {"a", "person14_squat", "pushup_nu_dung_chuan", "pushup_sai_ha_nong"}
VAL_GROUPS = {"person11_squat", "person13_squat", "person_push_nam", "person_push_nhomong"}
SWAP = list(range(33))
for a_, b_ in [(1, 4), (2, 5), (3, 6), (7, 8), (9, 10), (11, 12), (13, 14), (15, 16), (17, 18), (19, 20), (21, 22), (23, 24), (25, 26), (27, 28), (29, 30), (31, 32)]:
    SWAP[a_], SWAP[b_] = b_, a_


def split_of(g):
    return "test" if g in TEST_GROUPS else "val" if g in VAL_GROUPS else "train"


def load_videos():
    vids = []
    for m in json.loads((CACHE / "index.json").read_text()):
        d = np.load(CACHE / (m["name"] + ".npz"), allow_pickle=True)
        folder = str(d["folder"]); ex = "squat" if folder.startswith("squat") else "push_up" if folder.startswith("push_up") else ("squat" if m["name"] == "a" else "other")
        vids.append(dict(name=m["name"], group=GROUP_OF.get(m["name"], m["name"]), folder=folder, ex=ex, fps=float(d["fps"]), pts=d["pts"], W=int(d["W"])))
    return vids


def flip_pts(pts, W):
    q = pts[:, SWAP].copy(); q[:, :, 0] = W - q[:, :, 0]
    return q


def per_frame_feats(pts):
    return np.stack([(lambda f: np.full(ACTION_IN, np.nan, np.float32) if f is None else f)(frame_features(p)) for p in pts])


def run_fsm(v):
    an = BiomechanicalSquatAnalyzer() if v["ex"] == "squat" else BiomechanicalPushUpAnalyzer()
    for i, p in enumerate(v["pts"]):
        if np.isfinite(p[:, :2]).all():
            an.process_frame(p, sec=i / v["fps"])
    an.finalize(sec=len(v["pts"]) / v["fps"])
    return an.reps_data


def activity(v, a, b):
    """True / False / None(ambiguous) for the frame range [a,b) using angle & vertical motion of the clip's exercise."""
    P = v["pts"][a:b]; P = P[np.isfinite(P[:, :2]).all((1, 2))]
    if len(P) < 8:
        return None
    from core.ai_models import _ang, L_SH, R_SH, L_EL, R_EL, L_WR, R_WR, L_HIP, R_HIP, L_KN, R_KN, L_AN, R_AN
    if v["ex"] == "squat":
        r = max(np.ptp([_ang(p[L_HIP, :2], p[L_KN, :2], p[L_AN, :2]) for p in P]), np.ptp([_ang(p[R_HIP, :2], p[R_KN, :2], p[R_AN, :2]) for p in P]))
        torso = np.median([np.linalg.norm((p[L_SH, :2] + p[R_SH, :2]) / 2 - (p[L_HIP, :2] + p[R_HIP, :2]) / 2) for p in P]) + 1e-6
        h = np.ptp([(p[L_HIP, 1] + p[R_HIP, 1]) / 2 for p in P]) / torso
        return True if (r >= 28 or h >= 0.25) else False if (r < 12 and h < 0.10) else None
    r = max(np.ptp([_ang(p[L_SH, :2], p[L_EL, :2], p[L_WR, :2]) for p in P]), np.ptp([_ang(p[R_SH, :2], p[R_EL, :2], p[R_WR, :2]) for p in P]))
    return True if r >= 28 else False if r < 12 else None


# ------------------------------------------------------------------ ActionNet
def action_windows(vids, split):
    out = []
    for vi, v in enumerate(vids):
        if split_of(v["group"]) != split:
            continue
        W = int(round(WIN_SECONDS * v["fps"])); step = max(1, int(round(0.5 * v["fps"])))
        for s in range(0, max(1, len(v["pts"]) - W + 1), step):
            if v["ex"] == "other":
                lab = ACTION_LABELS.index("general")
            else:
                act = activity(v, s, s + W)
                if act is None:
                    continue
                lab = ACTION_LABELS.index(v["ex"]) if act else ACTION_LABELS.index("general")
            out.append((vi, s, s + W, lab))
    return out


def window_tensor(feat, s, e, rng=None):
    """Rows s:e of precomputed per-frame features -> (T_STEPS, ACTION_IN); optional time-scale / jitter augmentation."""
    n = len(feat)
    if rng is not None:
        span = (e - s) * rng.uniform(0.75, 1.35); c = (s + e) / 2 + rng.uniform(-0.15, 0.15) * (e - s)
        s, e = int(max(0, c - span / 2)), int(min(n, c + span / 2))
    rows = feat[s:e]; rows = rows[np.isfinite(rows).all(1)]
    if len(rows) < 8:
        return None
    x = resample_rows(rows)
    if rng is not None:
        x = x + rng.normal(0, 0.01, x.shape).astype(np.float32)
    return x


def metrics(y, p, labels):
    n = len(labels); cm = np.zeros((n, n), int)
    for a_, b_ in zip(y, p):
        cm[a_, b_] += 1
    f1s, per = [], {}
    for k, l in enumerate(labels):
        tp = cm[k, k]; fp = cm[:, k].sum() - tp; fn = cm[k, :].sum() - tp
        pr = tp / (tp + fp) if tp + fp else 0.0; rc = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * pr * rc / (pr + rc) if pr + rc else 0.0
        per[l] = dict(precision=round(pr, 3), recall=round(rc, 3), f1=round(f1, 3), support=int(cm[k].sum()))
        if cm[k].sum():
            f1s.append(f1)
    return dict(accuracy=round(float((np.array(y) == np.array(p)).mean()), 3) if len(y) else None, macro_f1=round(float(np.mean(f1s)), 3) if f1s else None,
                confusion_matrix=cm.tolist(), labels=labels, per_class=per, n=int(len(y)))


def train_action(vids, feats, flips, seed, epochs=60):
    rng = np.random.default_rng(seed); torch.manual_seed(seed)
    tr, va, te = (action_windows(vids, s) for s in ("train", "val", "test"))
    print("action windows train/val/test:", len(tr), len(va), len(te), "| train class counts", dict(Counter(ACTION_LABELS[w[3]] for w in tr)), flush=True)
    cnt = Counter(w[3] for w in tr); cw = torch.tensor([len(tr) / (len(ACTION_LABELS) * max(1, cnt[k])) for k in range(len(ACTION_LABELS))], dtype=torch.float32)
    model = ActionNetFeat(); opt = torch.optim.AdamW(model.parameters(), 1e-3, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, epochs)

    def predict(ws, bs=128):
        model.eval(); P = []
        with torch.no_grad():
            for i in range(0, len(ws), bs):
                xs = [window_tensor(feats[vi], s, e) for vi, s, e, _ in ws[i:i + bs]]
                xs = [x if x is not None else np.zeros((T_STEPS, ACTION_IN), np.float32) for x in xs]
                P.append(torch.softmax(model(torch.from_numpy(np.stack(xs))), -1).numpy())
        return np.concatenate(P) if P else np.zeros((0, len(ACTION_LABELS)))

    best, best_state, best_ep = -1, None, 0
    for ep in range(1, epochs + 1):
        model.train(); order = rng.permutation(len(tr)); tot = 0
        for i in range(0, len(order), 32):
            xs, ys = [], []
            for j in order[i:i + 32]:
                vi, s, e, lab = tr[j]
                src = flips[vi] if rng.random() < 0.5 else feats[vi]
                x = window_tensor(src, s, e, rng)
                if x is not None:
                    xs.append(x); ys.append(lab)
            if len(xs) < 4:
                continue
            logits = model(torch.from_numpy(np.stack(xs)))
            loss = F.cross_entropy(logits, torch.tensor(ys), weight=cw, label_smoothing=0.05)
            opt.zero_grad(); loss.backward(); opt.step(); tot += loss.item()
        sched.step()
        pv = predict(va); mv = metrics([w[3] for w in va], pv.argmax(1), ACTION_LABELS) if len(va) else dict(macro_f1=0)
        if mv["macro_f1"] is not None and mv["macro_f1"] >= best:
            best, best_ep = mv["macro_f1"], ep; best_state = {k: v.clone() for k, v in model.state_dict().items()}
        if ep % 10 == 0:
            print(f"  action ep{ep:02d} loss {tot / max(1, len(order) / 32):.3f} val macroF1 {mv['macro_f1']} acc {mv.get('accuracy')}", flush=True)
    model.load_state_dict(best_state)
    res = dict(best_epoch=best_ep, val=metrics([w[3] for w in va], predict(va).argmax(1), ACTION_LABELS), n_train=len(tr))
    pt = predict(te); res["test_windows"] = metrics([w[3] for w in te], pt.argmax(1), ACTION_LABELS)
    # video level: mean window probability per test clip vs clip exercise
    per_vid = defaultdict(list)
    for w, p in zip(te, pt):
        per_vid[w[0]].append(p)
    vlevel = []
    for vi, ps in per_vid.items():
        m = np.mean(ps, 0); exp = vids[vi]["ex"] if vids[vi]["ex"] != "other" else "general"
        vlevel.append(dict(video=vids[vi]["name"], expected=exp, predicted=ACTION_LABELS[int(m.argmax())], probs={l: round(float(m[k]), 3) for k, l in enumerate(ACTION_LABELS)}))
    res["test_videos"] = vlevel
    return model, res


# ------------------------------------------------------------------ FormNet
def build_reps(vids, rng, variants=6):
    reps = []
    for vi, v in enumerate(vids):
        if v["ex"] not in ("squat", "push_up"):
            continue
        folder_good = "/dung" in v["folder"]; labeled = v["folder"] != "holdout"
        for r in run_fsm(v):
            t0, t1 = r.get("start_time"), r.get("end_time")
            if t0 is None or t1 is None or t1 <= t0 or r.get("status") not in ("GOOD_FORM", "BAD_FORM", "UNKNOWN_FORM"):
                continue
            fr = [(i / v["fps"], v["pts"][i]) for i in range(len(v["pts"])) if t0 - 0.1 <= i / v["fps"] <= t1 + 0.1]
            base = rep_features(fr, v["ex"])
            if base is None:
                continue
            vs = [base]
            for _ in range(variants):                                   # train-time augmentation: trim / extend the rep window
                a = int(rng.integers(0, max(1, len(fr) // 10))); b = len(fr) - int(rng.integers(0, max(1, len(fr) // 10)))
                x = rep_features(fr[a:b], v["ex"]); vs.append(x if x is not None else base)
            reps.append(dict(video=v["name"], group=v["group"], ex=v["ex"], x=base, variants=vs, label=int(folder_good) if labeled else None,
                             rule=1 if r["status"] == "GOOD_FORM" else 0, rule_status=r["status"], rep=r.get("rep_number")))
    return reps


def fit_form(train, rng, epochs=120, seed=0):
    torch.manual_seed(seed)
    m = FormNetCNN(); opt = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=2e-3)
    y = np.array([r["label"] for r in train]); pos = max(1, int((y == 1).sum())); neg = max(1, int((y == 0).sum()))
    pw = torch.tensor(neg / pos)
    for _ in range(epochs):
        m.train(); idx = rng.permutation(len(train))
        for i in range(0, len(idx), 16):
            b = [train[j] for j in idx[i:i + 16]]
            if len(b) < 2:
                continue
            x = np.stack([r["variants"][int(rng.integers(0, len(r["variants"])))] for r in b]) + rng.normal(0, 0.01, (len(b), T_STEPS, FORM_IN)).astype(np.float32)
            loss = F.binary_cross_entropy_with_logits(m(torch.from_numpy(x)), torch.tensor([r["label"] for r in b], dtype=torch.float32), pos_weight=pw)
            opt.zero_grad(); loss.backward(); opt.step()
    m.eval()
    return m


def form_probs(m, reps):
    with torch.no_grad():
        return torch.sigmoid(m(torch.from_numpy(np.stack([r["x"] for r in reps])))).numpy() if reps else np.zeros(0)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()
    t0 = time.time(); rng = np.random.default_rng(a.seed); torch.manual_seed(a.seed)
    vids = load_videos()
    print(len(vids), "videos | split:", {s: sorted({v["group"] for v in vids if split_of(v["group"]) == s}) for s in ("train", "val", "test")}, flush=True)
    feats = [per_frame_feats(v["pts"]) for v in vids]
    flips = [per_frame_feats(flip_pts(v["pts"], v["W"])) for v in vids]
    EV = ROOT / "reports" / "benchmarks"; EV.mkdir(parents=True, exist_ok=True)

    # ---- ActionNet
    amodel, ares = train_action(vids, feats, flips, a.seed)
    torch.save({"state": amodel.state_dict(), "labels": ACTION_LABELS, "in_ch": ACTION_IN, "t_steps": T_STEPS, "win_seconds": WIN_SECONDS,
                "meta": dict(model="ActionNet (1D temporal CNN, hip-centred skeleton + angles)", sensor_for_training="MediaPipe Pose (offline keypoints)",
                             split=dict(test=sorted(TEST_GROUPS), val=sorted(VAL_GROUPS)), best_epoch=ares["best_epoch"], val=ares["val"], test_windows=ares["test_windows"],
                             test_videos=ares["test_videos"], timestamp=time.strftime("%Y-%m-%d %H:%M:%S"),
                             note="general = standing/rest windows + incline_press clips; windows with ambiguous motion are dropped")}, ROOT / "models" / "action_visionfit.pt")

    # ---- FormNet
    reps = build_reps(vids, rng)
    labeled = [r for r in reps if r["label"] is not None]
    trainval = [r for r in labeled if split_of(r["group"]) != "test"]; test = [r for r in labeled if split_of(r["group"]) == "test"]
    unl = [r for r in reps if r["label"] is None]
    print(f"form reps: total {len(reps)} labelled {len(labeled)} (train+val {len(trainval)}, test {len(test)}), unlabeled(a.mp4) {len(unl)}", flush=True)
    agree = float(np.mean([r["label"] == r["rule"] for r in trainval]))
    # Two label strategies are evaluated with leave-one-person-out CV (train+val only):
    #   folder : label = dung/sai folder (weak, video-level)           <- requested first
    #   rule   : label = rule-engine verdict of the rep (distillation)  <- shipped (see note)
    strategies = {"folder": lambda r: r["label"], "rule": lambda r: r["rule"]}
    fres = dict(folder_label_vs_rule_verdict_agreement=round(agree, 3), strategies={})
    finals = {}
    groups = sorted({r["group"] for r in trainval})
    for name, tgt in strategies.items():
        reps_t = [dict(r, label=tgt(r)) for r in trainval]
        cv = []
        for g in groups:
            trn = [r for r in reps_t if r["group"] != g]; tst = [r for r in trainval if r["group"] == g]
            if len({r["label"] for r in trn}) < 2 or not tst:
                continue
            m = fit_form(trn, np.random.default_rng(a.seed), seed=a.seed)
            cv += list(zip(tst, form_probs(m, tst)))
        pred = np.array([int(p >= 0.5) for _, p in cv])
        sres = dict(loo_person_cv=dict(
            n=len(cv), n_groups=len(groups),
            acc_vs_folder_label=round(float(np.mean([r["label"] == q for (r, _), q in zip(cv, pred)])), 3),
            agreement_with_rule_verdict=round(float(np.mean([r["rule"] == q for (r, _), q in zip(cv, pred)])), 3),
            metrics_vs_folder_label=metrics([r["label"] for r, _ in cv], pred, ["BAD", "GOOD"])))
        final = fit_form(reps_t, np.random.default_rng(a.seed), seed=a.seed); finals[name] = final
        if test:
            pt = form_probs(final, test); q = (pt >= 0.5).astype(int)
            sres["test_reps"] = dict(n=len(test), acc_vs_folder_label=round(float(np.mean([r["label"] == x for r, x in zip(test, q)])), 3),
                                     agreement_with_rule_verdict=round(float(np.mean([r["rule"] == x for r, x in zip(test, q)])), 3),
                                     details=[dict(video=r["video"], rep=r["rep"], folder_label="GOOD" if r["label"] else "BAD", rule=r["rule_status"], ai_form_pct=round(100 * float(p), 1)) for r, p in zip(test, pt)])
        fres["strategies"][name] = sres
    fres["baselines"] = dict(rule_engine_vs_folder_label_loo=round(agree, 3), majority_class=round(float(max(np.mean([r["label"] for r in trainval]), 1 - np.mean([r["label"] for r in trainval]))), 3),
                             rule_engine_vs_folder_label_test=round(float(np.mean([r["label"] == r["rule"] for r in test])), 3) if test else None)
    ship = finals["rule"]
    if unl:
        pu = form_probs(ship, unl)
        fres["holdout_a_mp4_unlabeled"] = [dict(rep=r["rep"], rule=r["rule_status"], ai_form_pct=round(100 * float(p), 1)) for r, p in zip(unl, pu)]
    torch.save({"state": ship.state_dict(), "in_ch": FORM_IN, "t_steps": T_STEPS,
                "meta": dict(model="FormNet (1D-CNN over one rep)", sensor_for_training="MediaPipe Pose (offline keypoints)", n_reps_train_val=len(trainval),
                             label_source="rule-engine verdict (NASM / PT Truong Thai Luu) = knowledge distillation. Folder (dung/sai) labels were tried and FAILED leave-one-person-out validation.",
                             what_it_means="probability that the rep meets the VisionFit NASM standard, NOT an independent accuracy of form judgement",
                             strategies=fres["strategies"], baselines=fres["baselines"], folder_label_vs_rule_verdict_agreement=fres["folder_label_vs_rule_verdict_agreement"],
                             split=dict(test=sorted(TEST_GROUPS), val=sorted(VAL_GROUPS)), timestamp=time.strftime("%Y-%m-%d %H:%M:%S"))}, ROOT / "models" / "form_visionfit.pt")
    out = dict(action=ares, form=fres, seed=a.seed, sec=round(time.time() - t0),
               data=dict(cache_index=str(CACHE / "index.json"), sha256_index=hashlib.sha256((CACHE / "index.json").read_bytes()).hexdigest()[:16]))
    (EV / "action_form_eval.json").write_text(json.dumps(out, indent=1, ensure_ascii=False, default=str))
    print("\n=== ActionNet test windows:", json.dumps({k: ares["test_windows"][k] for k in ("accuracy", "macro_f1", "confusion_matrix", "labels")}))
    print("=== ActionNet test videos:", json.dumps(ares["test_videos"], ensure_ascii=False))
    for k, v in fres["strategies"].items():
        print(f"=== FormNet[{k}] LOO-person: acc vs folder {v['loo_person_cv']['acc_vs_folder_label']} | agreement with rule {v['loo_person_cv']['agreement_with_rule_verdict']} | TEST n={v['test_reps']['n']}: vs folder {v['test_reps']['acc_vs_folder_label']} vs rule {v['test_reps']['agreement_with_rule_verdict']}")
    print("=== baselines:", json.dumps(fres["baselines"]))
    print("=== a.mp4 (no labels):", json.dumps(fres.get("holdout_a_mp4_unlabeled")))


if __name__ == "__main__":
    main()
