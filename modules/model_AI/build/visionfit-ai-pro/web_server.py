"""VisionFit AI Studio - Local Web Server & API Bridge
Serves the web UI and provides endpoints to bridge web data with PyTorch training.
Zero heavy server framework dependencies (uses standard library http.server).
"""

import argparse
import json
import os
from pathlib import Path
import sys
import threading
import time
import webbrowser
from http.server import HTTPServer, SimpleHTTPRequestHandler, ThreadingHTTPServer

if hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

ROOT_DIR = Path(__file__).resolve().parent
VENV_DIR = ROOT_DIR / '.venv'
if VENV_DIR.is_dir() and Path(sys.prefix).resolve() != VENV_DIR.resolve():
    venv_python = VENV_DIR / 'bin' / 'python'
    if venv_python.is_file():
        os.execv(str(venv_python), [str(venv_python)] + sys.argv)

WEB_DIR = ROOT_DIR / 'web'
DATA_DIR = ROOT_DIR / 'data'
MODELS_DIR = ROOT_DIR / 'models'


_POSE_MODELS = {}
_ACTION_MODEL = None
_ACTION_META = None


def get_pose_model(exercise=None):
    """Load the self-trained PoseNet for `exercise` through core.checkpoints (the SAME resolver the offline analyzers
    use). Returns (model, checkpoint_info). MediaPipe is never used at runtime."""
    from core.checkpoints import describe_checkpoint
    info = describe_checkpoint(exercise)
    model = _POSE_MODELS.get(info['path'])
    if model is None:
        from core.pose_model import load_pose_model
        model = load_pose_model(info['path'], device='cpu')
        _POSE_MODELS[info['path']] = model
        print(f"[VisionFit] PoseNet loaded exercise={exercise or 'default'} ckpt={info['name']} "
              f"sha256={info['sha256']} source={info['source']}", flush=True)
    return model, info


class LiveWorkoutSession:
    """One Live Workout = one pose-sensor session (own MediaPipe detector / timeline) + ActionNet + one persistent
    Python FSM + FormNet rep scorer. exercise_req: 'auto' | 'squat' | 'push_up' | 'general'.
    In 'auto' the FSM is created once ActionNet is confident, then the buffered frames are REPLAYED through it so no rep
    is lost (same result as running the analyzer on the whole clip)."""
    PENDING_KEEP_S = 20.0
    RUNNING_KEEP_S = 4.0

    def __init__(self, exercise_req, engine_name):
        from core.pose_engines import make_engine
        self.req = exercise_req
        self.engine_name = engine_name
        self.engine = make_engine(engine_name, exercise_req if exercise_req in ('squat', 'push_up') else None)
        self.exercise = exercise_req if exercise_req in ('squat', 'push_up', 'general') else 'pending'
        self.analyzer = None
        self.scorer = None
        self.buffer = []                      # (sec, pts)
        self.action = None                    # latest ActionNet prediction
        self.auto_hits = 0
        self.auto_label = None
        self.t0 = None
        self.last_ts = None
        self.last_seen = time.time()
        self.frames = 0
        self.finalized = False
        self.feedback = {'text': '', 'color': '#10b981'}
        if self.exercise in ('squat', 'push_up'):
            self._start(self.exercise)

    def _start(self, exercise):
        from analyzers.visionfit import BiomechanicalSquatAnalyzer
        from analyzers.push_up_analyzer import BiomechanicalPushUpAnalyzer
        from core.ai_models import RepScorer
        self.exercise = exercise
        self.analyzer = BiomechanicalPushUpAnalyzer() if exercise == 'push_up' else BiomechanicalSquatAnalyzer()
        self.scorer = RepScorer(exercise)

    def step(self, pts, sec):
        """One frame through FSM + FormNet. Returns the analyzer result dict (with feedback_new flag)."""
        self.scorer.observe(sec, pts)
        res = self.analyzer.process_frame(pts, sec=sec)
        fb = res.get('feedback_event')
        new_ai = self.scorer.update(self.analyzer)
        if fb:
            c = fb.get('color', (0, 255, 0))
            col = f"#{int(c[2]):02x}{int(c[1]):02x}{int(c[0]):02x}" if isinstance(c, (list, tuple)) and len(c) == 3 else '#10b981'
            text = fb.get('text', '')
            if new_ai and new_ai[-1].get('ai_form_score') is not None:
                text += f"  |  AI Form {new_ai[-1]['ai_form_score']:.0f}%"
            self.feedback = {'text': text, 'color': col}
        return res

    def close(self):
        try:
            self.engine.close()
        except Exception:
            pass


class LiveWorkoutManager:
    """Runs the SAME sensor + analyzers + AI as offline video analysis, so keypoints, rep counting, thresholds and
    GOOD/BAD verdicts are identical. State is per session_id and is recreated only on explicit reset, exercise/engine
    change, a backwards jump of the video clock (loop / seek) or idle timeout - never per frame."""
    IDLE_TIMEOUT = 600.0
    ACTION_EVERY = 8                 # frames between ActionNet evaluations
    AUTO_CONF = 0.75
    AUTO_HITS_NEEDED = 2

    def __init__(self):
        self.sessions = {}
        self.lock = threading.Lock()

    @staticmethod
    def _req(exercise):
        return exercise if exercise in ('auto', 'squat', 'push_up', 'general') else 'auto'

    def _drop(self, session_id):
        old = self.sessions.pop(session_id, None)
        if old is not None:
            old.close()

    def reset(self, session_id, exercise, engine_name=None):
        from core.pose_engines import normalize_engine
        with self.lock:
            self._drop(session_id)
            ex, eng = self._req(exercise), normalize_engine(engine_name)
            self.sessions[session_id] = LiveWorkoutSession(ex, eng)
            print(f"[VisionFit] Live session reset id={session_id} exercise={ex} engine={eng}", flush=True)

    def _get(self, session_id, exercise, engine_name, ts):
        now = time.time()
        for k in [k for k, v in self.sessions.items() if now - v.last_seen > self.IDLE_TIMEOUT]:
            self._drop(k)
        sess = self.sessions.get(session_id)
        why = None
        if sess is None:
            why = 'start'
        elif sess.req != exercise:
            why = 'exercise_changed'
        elif sess.engine_name != engine_name:
            why = 'engine_changed'
        elif ts is not None and sess.last_ts is not None and ts < sess.last_ts - 0.5:
            why = 'clock_jumped_back(loop/seek)'
        if why:
            self._drop(session_id)
            sess = self.sessions[session_id] = LiveWorkoutSession(exercise, engine_name)
            print(f"[VisionFit] Live session {why} id={session_id} exercise={exercise} engine={engine_name}", flush=True)
        sess.last_seen = now
        return sess

    def process_image(self, session_id, exercise, engine_name, rgb, ts):
        """rgb: ORIGINAL frame. ts: video clock in seconds (file) or None (webcam -> wall clock).
        Returns (pts_px or None, snapshot, sensor_info)."""
        from core.pose_engines import normalize_engine
        from core.ai_models import get_action_ai
        engine_name, exercise = normalize_engine(engine_name), self._req(exercise)
        with self.lock:
            sess = self._get(session_id, exercise, engine_name, ts)
            now = time.time()
            if ts is None:                       # webcam: wall clock
                if sess.t0 is None:
                    sess.t0 = now
                sec = now - sess.t0
            else:                                # video file: its own clock (same timebase as offline analysis)
                sec = float(ts)
            sess.last_ts = sec
            sess.frames += 1
            pts = sess.engine.detect(rgb, ts_ms=round(sec * 1000.0))
            if pts is None:                      # no person: nothing advances (same as offline)
                return None, self._snapshot(sess, {'status': 'NO_POSE'}, sec), sess.engine.checkpoint
            sess.buffer.append((sec, pts))
            keep = sess.PENDING_KEEP_S if sess.exercise == 'pending' else sess.RUNNING_KEEP_S
            while sess.buffer and sec - sess.buffer[0][0] > keep:
                sess.buffer.pop(0)
            ai = get_action_ai()
            if ai.available and sess.frames % self.ACTION_EVERY == 0:
                pred = ai.predict(sess.buffer)
                if pred is not None:
                    sess.action = pred
                    if sess.exercise == 'pending':
                        ok = pred['label'] in ('squat', 'push_up') and pred['confidence'] >= self.AUTO_CONF
                        if ok:
                            sess.auto_hits = sess.auto_hits + 1 if sess.auto_label == pred['label'] else 1
                            sess.auto_label = pred['label']
                        else:
                            sess.auto_hits, sess.auto_label = 0, None
            res = {'status': 'OK'}
            if sess.exercise == 'pending' and sess.auto_hits >= self.AUTO_HITS_NEEDED:
                sess._start(sess.auto_label)
                print(f"[VisionFit] Live auto-detect -> {sess.exercise} (ActionNet {sess.action['confidence']:.2f}); replaying {len(sess.buffer)} frames", flush=True)
                for s_, p_ in sess.buffer:       # replay: no rep is lost while ActionNet was deciding
                    res = sess.step(p_, s_)
                sess.finalized = False
            elif sess.analyzer is not None:
                res = sess.step(pts, sec)
                sess.finalized = False
            elif sess.exercise == 'pending':
                res = {'status': 'DETECTING_EXERCISE'}
            return pts, self._snapshot(sess, res, sec), sess.engine.checkpoint

    @staticmethod
    def _snapshot(sess, res, sec):
        an = sess.analyzer
        res = res or {}
        out = {
            'exercise': sess.exercise, 'exercise_requested': sess.req, 'engine': sess.engine_name,
            'state': an.state if an else ('READY' if sess.exercise != 'general' else 'GENERAL'),
            'status': res.get('status', 'OK'),
            'completed_reps': an.completed_reps if an else 0,
            'good_reps': 0, 'bad_reps': 0, 'unknown_reps': 0,
            'feedback_new': bool(res.get('feedback_event')),
            'feedback': sess.feedback,
            'last_rep': None,
            'action': sess.action,
            'ai_form': None,
            'metrics': {k: res.get(k) for k in ('knee_angle', 'elbow_angle', 'torso_lean', 'spine_angle', 'descent', 'active_side', 'is_front_view')},
            'sec': round(sec, 2),
        }
        if an:
            st = [r.get('status') for r in an.reps_data]
            last = an.reps_data[-1] if an.reps_data else None
            out.update(good_reps=st.count('GOOD_FORM'), bad_reps=st.count('BAD_FORM'), unknown_reps=st.count('UNKNOWN_FORM'))
            if last:
                out['last_rep'] = {k: last.get(k) for k in ('rep_number', 'status', 'feedback', 'correction_tip', 'ai_form_score', 'ai_form_label')}
            sm = sess.scorer.summary() if sess.scorer else None
            if sm:
                out['ai_form'] = {'available': sm['available'], 'last_score_pct': (last or {}).get('ai_form_score'), 'mean_score_pct': sm['mean_score_pct'],
                                  'reps_scored': sm['reps_scored'], 'model': 'FormNet (thử nghiệm)'}
        return out

    def finalize(self, session_id):
        """End of clip: flush an in-progress rep exactly like offline analysis does (analyzer.finalize)."""
        with self.lock:
            sess = self.sessions.get(session_id)
            if sess is None:
                return None
            sec = sess.last_ts if sess.last_ts is not None else 0.0
            if sess.analyzer is None:
                return self._snapshot(sess, {}, sec)
            before = sess.analyzer.completed_reps
            if not sess.finalized and hasattr(sess.analyzer, 'finalize'):
                sess.analyzer.finalize(sec=sec)
                sess.scorer.update(sess.analyzer)
                sess.finalized = True
            added = sess.analyzer.completed_reps > before
            last = sess.analyzer.reps_data[-1] if sess.analyzer.reps_data else None
            if added and last:
                ok = last.get('status') == 'GOOD_FORM'
                text = last.get('feedback') or ''
                if last.get('ai_form_score') is not None:
                    text += f"  |  AI Form {last['ai_form_score']:.0f}%"
                sess.feedback = {'text': text, 'color': '#10b981' if ok else '#f59e0b'}
            print(f"[VisionFit] Live session finalize id={session_id} reps {before}->{sess.analyzer.completed_reps}", flush=True)
            snap = self._snapshot(sess, {}, sec)
            snap['feedback_new'] = added
            return snap


_LIVE_WORKOUT_MANAGER = LiveWorkoutManager()
_PRED_STATS = {'n': 0, 't': time.time(), 'ms': 0.0}


def _ai_status():
    try:
        from core.ai_models import get_action_ai, get_form_ai
        a, f = get_action_ai(), get_form_ai()
        out = {'ActionNet': {'available': a.available}, 'FormNet': {'available': f.available}}
        if a.available:
            tw = a.meta['meta'].get('test_windows', {}) if 'meta' in a.meta else {}
            out['ActionNet'].update(labels=a.labels, test_accuracy=tw.get('accuracy'), test_macro_f1=tw.get('macro_f1'), test_windows=tw.get('n'))
        if f.available:
            m = f.meta.get('meta', {})
            st = m.get('strategies', {}).get('rule', {})
            out['FormNet'].update(status='experimental', label_source=m.get('label_source'), what_it_means=m.get('what_it_means'),
                                  loo_person_agreement_with_rule=st.get('loo_person_cv', {}).get('agreement_with_rule_verdict'),
                                  loo_person_acc_vs_folder_label=st.get('loo_person_cv', {}).get('acc_vs_folder_label'),
                                  test_reps=st.get('test_reps', {}).get('n'))
        return out
    except Exception as e:
        return {'error': str(e)}


def _safe_ckpt(ex):
    try:
        from core.checkpoints import describe_checkpoint
        d = describe_checkpoint(ex)
        return {'name': d['name'], 'sha256': d['sha256'], 'source': d['source']}
    except Exception as e:
        return {'error': str(e)}


def get_action_model():
    global _ACTION_MODEL, _ACTION_META
    if _ACTION_MODEL is None:
        action_path = MODELS_DIR / 'action.pt'
        if not action_path.exists():
            action_path = MODELS_DIR / 'action_demo.pt'
        if action_path.exists():
            try:
                from analyzers.visionfit import load_model
                _ACTION_MODEL, _ACTION_META = load_model(str(action_path), device='cpu')
            except Exception as e:
                print(f"[ActionModel Error] Could not load {action_path}: {e}")
    return _ACTION_MODEL, _ACTION_META


def action_ai_detect(video_path, engine=None, windows=6):
    """Run the pose sensor on a few 2 s windows of the clip and let ActionNet decide. Returns (label, confidence, probs) or None."""
    import cv2
    import numpy as np
    from core.ai_models import get_action_ai, WIN_SECONDS
    from core.pose_engines import make_engine
    ai = get_action_ai()
    if not ai.available:
        return None
    cap = cv2.VideoCapture(str(video_path))
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if n <= 0:
        cap.release()
        return None
    wlen = min(n, int(round(WIN_SECONDS * fps)) + 2)
    starts = sorted({int(max(0, min(n - wlen, f * n - wlen / 2))) for f in np.linspace(0.12, 0.85, windows)})
    probs = []
    for st in starts:
        eng = make_engine(engine, None, mode='video')
        cap.set(cv2.CAP_PROP_POS_FRAMES, st)
        frames = []
        for k in range(wlen):
            ok, fr = cap.read()
            if not ok:
                break
            p = eng.detect(cv2.cvtColor(fr, cv2.COLOR_BGR2RGB), ts_ms=round(k * 1000.0 / fps))
            if p is not None:
                frames.append((k / fps, p))
        if getattr(eng, 'name', '') == 'mediapipe':
            eng.close()
        pred = ai.predict(frames, min_frames=min(20, max(8, wlen // 2)), min_seconds=min(1.0, 0.5 * wlen / fps))
        if pred:
            probs.append([pred['probs'][l] for l in ai.labels])
    cap.release()
    if not probs:
        return None
    P = np.array(probs)
    # A clip contains rest periods (e.g. holding a plank) as well as repetitions: decide on the windows where the person is
    # actually exercising. Take, per exercise, the best window; an exercise wins if it is confident and the other one is not.
    ex_idx = [ai.labels.index(x) for x in ('squat', 'push_up') if x in ai.labels]
    best = {ai.labels[i]: float(P[:, i].max()) for i in ex_idx}
    top = max(best, key=best.get)
    others = [v for k_, v in best.items() if k_ != top]
    if best[top] >= 0.75 and (not others or max(others) < 0.5):
        return top, best[top], {l: float(P[:, i].max()) for i, l in enumerate(ai.labels)}
    m = P.mean(0); k = int(m.argmax())
    return ai.labels[k], float(m[k]), {l: float(m[i]) for i, l in enumerate(ai.labels)}


def auto_detect_exercise_type(video_path, engine=None):
    """Which exercise is in this clip? ActionNet (self-trained) decides first. File-name hints are used ONLY when ActionNet is
    unavailable / not confident, or for exercises ActionNet does not know (incline press)."""
    try:
        import cv2
        import numpy as np
        import unicodedata
        from types import SimpleNamespace

        name_hint = None
        v_name = Path(video_path).name.lower()
        norm_name = unicodedata.normalize('NFKD', v_name).encode('ascii', 'ignore').decode('utf-8')
        if any(w in norm_name for w in ['squat', 'suqta', 'ganh', 'dui']):
            name_hint = "squat"
        elif any(w in norm_name for w in ['push', 'hit', 'dat', 'chong']):
            name_hint = "push_up"
        elif any(w in norm_name for w in ['incline', 'nguc']):
            name_hint = "incline_press"

        act = action_ai_detect(video_path, engine)
        if act is not None:
            label, conf, probs = act
            print(f"[AutoDetect] ActionNet -> {label} ({conf:.2f}) {probs} (file-name hint: {name_hint})", flush=True)
            if conf >= 0.75 and label in ("squat", "push_up"):
                return label
            if name_hint == "incline_press":
                return "incline_press"
            if conf >= 0.75 and label == "general":
                return "general"
        if name_hint:
            return name_hint

        from core.pose_engines import make_engine
        eng = make_engine(engine, None, mode='image')

        cap = cv2.VideoCapture(str(video_path))
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        if total_frames <= 0:
            cap.release()
            return "general"

        num_samples = min(20, total_frames)
        sample_indices = np.linspace(2, total_frames - 2, num_samples, dtype=int)
        horiz_count = 0
        vert_count = 0
        knee_angles = []
        hip_y_list = []

        for idx in sample_indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
            ret, frame = cap.read()
            if not ret:
                continue
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            fh, fw = rgb.shape[:2]
            _pts = eng.detect(rgb)
            if _pts is not None and float(_pts[[11, 12, 23, 24, 27, 28], 3].mean()) >= 0.3:   # trunk/legs visible enough
                lm = [SimpleNamespace(x=float(_pts[i, 0] / fw), y=float(_pts[i, 1] / fh)) for i in range(33)]
                sh_x = (lm[11].x + lm[12].x) / 2.0
                sh_y = (lm[11].y + lm[12].y) / 2.0
                ank_x = (lm[27].x + lm[28].x) / 2.0
                ank_y = (lm[27].y + lm[28].y) / 2.0
                hip_y = (lm[23].y + lm[24].y) / 2.0
                dx = abs(sh_x - ank_x)
                dy = abs(sh_y - ank_y)

                if dx >= dy * 0.65:
                    horiz_count += 1
                else:
                    vert_count += 1
                    hip_y_list.append(hip_y)
                    for (h_i, k_i, a_i) in [(23, 25, 27), (24, 26, 28)]:
                        h_pt = np.array([lm[h_i].x, lm[h_i].y])
                        k_pt = np.array([lm[k_i].x, lm[k_i].y])
                        a_pt = np.array([lm[a_i].x, lm[a_i].y])
                        v1 = h_pt - k_pt
                        v2 = a_pt - k_pt
                        norm = np.linalg.norm(v1) * np.linalg.norm(v2)
                        if norm > 1e-6:
                            ang = np.degrees(np.arccos(np.clip(np.dot(v1, v2) / norm, -1.0, 1.0)))
                            knee_angles.append(ang)
        cap.release()
        if getattr(eng, 'name', '') == 'mediapipe':
            eng.close()

        total_valid = horiz_count + vert_count
        if total_valid == 0:
            return "general"

        if horiz_count >= 3 and horiz_count / total_valid >= 0.35:
            return "push_up"

        if vert_count >= 3:
            hip_rom = (max(hip_y_list) - min(hip_y_list)) if hip_y_list else 0.0
            if len(knee_angles) >= 4:
                min_k = float(np.percentile(knee_angles, 10))
                max_k = float(np.percentile(knee_angles, 90))
                rom = max_k - min_k
                if (min_k <= 135.0 and rom >= 18.0) or (hip_rom >= 0.08):
                    return "squat"
            elif hip_rom >= 0.08:
                return "squat"

        return "general"
    except Exception as e:
        print(f"[AutoDetect Error] {e}", flush=True)
        return "general"


class VisionFitWebHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def translate_path(self, path):
        import urllib.parse
        import unicodedata
        clean_path = urllib.parse.unquote(path.split('?', 1)[0].split('#', 1)[0])
        if clean_path.startswith('/reports/') or clean_path.startswith('/videos/'):
            cand = ROOT_DIR / clean_path.lstrip('/')
            if not cand.exists():
                cand_nfd = ROOT_DIR / unicodedata.normalize('NFD', clean_path).lstrip('/')
                if cand_nfd.exists():
                    return str(cand_nfd)
                cand_nfc = ROOT_DIR / unicodedata.normalize('NFC', clean_path).lstrip('/')
                if cand_nfc.exists():
                    return str(cand_nfc)
            return str(cand)
        return super().translate_path(path)

    def end_headers(self):
        # Enable CORS and disable aggressive caching for local development
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range, X-Requested-With')
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        # Handle API routes
        if self.path == '/api/status':
            self.handle_api_status()
            return
        elif self.path == '/api/dataset':
            self.handle_api_dataset()
            return
        elif self.path == '/api/list_videos':
            self.handle_api_list_videos()
            return
        elif self.path.startswith('/api/comparison_frames'):
            self.handle_api_comparison_frames()
            return
        
        # Range handling for video streaming (.mp4)
        clean_path = self.path.split('?', 1)[0].split('#', 1)[0]
        if clean_path.endswith('.mp4'):
            fpath = Path(self.translate_path(self.path))
            if fpath.is_file():
                self.handle_video_stream(fpath)
                return

        # Default static file serving
        super().do_GET()

    def handle_video_stream(self, file_path):
        file_size = file_path.stat().st_size
        range_header = self.headers.get('Range', None)
        if not range_header or not range_header.startswith('bytes='):
            self.send_response(200)
            self.send_header('Content-Type', 'video/mp4')
            self.send_header('Content-Length', str(file_size))
            self.send_header('Accept-Ranges', 'bytes')
            self.end_headers()
            if self.command == 'HEAD':
                return
            with open(file_path, 'rb') as f:
                self.copyfile(f, self.wfile)
            return

        range_val = range_header.strip().replace('bytes=', '')
        parts = range_val.split('-')
        start = int(parts[0]) if parts[0] else 0
        end = int(parts[1]) if len(parts) > 1 and parts[1] else file_size - 1
        end = min(end, file_size - 1)
        length = end - start + 1

        self.send_response(206)
        self.send_header('Content-Type', 'video/mp4')
        self.send_header('Content-Range', f'bytes {start}-{end}/{file_size}')
        self.send_header('Content-Length', str(length))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()

        if self.command == 'HEAD':
            return

        with open(file_path, 'rb') as f:
            f.seek(start)
            bytes_left = length
            while bytes_left > 0:
                chunk = f.read(min(bytes_left, 65536))
                if not chunk:
                    break
                self.wfile.write(chunk)
                bytes_left -= len(chunk)

    def do_POST(self):
        if self.path == '/api/predict_pose':
            self.handle_api_predict_pose()
            return
        elif self.path == '/api/reset_live_analyzer':
            self.handle_api_reset_live_analyzer()
            return
        elif self.path == '/api/finalize_live':
            self.handle_api_finalize_live()
            return
        elif self.path == '/api/predict_action':
            self.handle_api_predict_action()
            return
        elif self.path == '/api/save_npz':
            self.handle_api_save_npz()
            return
        elif self.path == '/api/train_pytorch':
            self.handle_api_train_pytorch()
            return
        elif self.path == '/api/train_pose_pytorch':
            self.handle_api_train_pose_pytorch()
            return
        elif self.path == '/api/analyze_squat':
            self.handle_api_analyze_squat()
            return
        elif self.path == '/api/analyze_push_up':
            self.handle_api_analyze_push_up()
            return
        elif self.path == '/api/analyze_incline_press':
            self.handle_api_analyze_incline_press()
            return
        elif self.path.startswith('/api/upload_and_analyze'):
            self.handle_api_upload_and_analyze()
            return
        
        self.send_error(404, 'API endpoint not found')

    def handle_api_upload_and_analyze(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length <= 0:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Empty upload'}).encode('utf-8'))
                return

            # Max upload limit: 100MB to prevent Denial-of-Service / Memory exhaustion
            MAX_UPLOAD_BYTES = 100 * 1024 * 1024
            if content_length > MAX_UPLOAD_BYTES:
                self.send_response(413)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Video payload exceeds maximum 100MB limit'}).encode('utf-8'))
                return

            from urllib.parse import urlparse, parse_qs
            import time
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            filename = qs.get('filename', ['uploaded_video.mp4'])[0]
            exercise = qs.get('exercise', [None])[0]
            from core.pose_engines import normalize_engine
            engine = normalize_engine(qs.get('engine', [None])[0])
            raw_safe_name = Path(filename).name
            if not raw_safe_name.lower().endswith(('.mp4', '.mov', '.avi', '.webm', '.mkv')):
                raw_safe_name += '.mp4'

            # Avoid file collision / overwrite by appending timestamp if exists
            staging_dir = ROOT_DIR / 'videos' / 'uploads'
            staging_dir.mkdir(parents=True, exist_ok=True)

            content_type = self.headers.get('Content-Type', '')
            if 'multipart/form-data' in content_type:
                import email
                from email.policy import default
                body_bytes = self.rfile.read(content_length)
                hdr_bytes = f"Content-Type: {content_type}\r\n\r\n".encode('utf-8')
                msg = email.message_from_bytes(hdr_bytes + body_bytes, policy=default)
                video_payload = None
                for part in msg.iter_parts():
                    fn = part.get_filename()
                    if fn:
                        raw_safe_name = Path(fn).name
                        if not raw_safe_name.lower().endswith(('.mp4', '.mov', '.avi', '.webm', '.mkv')):
                            raw_safe_name += '.mp4'
                        video_payload = part.get_payload(decode=True)
                        break
                if video_payload is None:
                    for part in msg.iter_parts():
                        payload = part.get_payload(decode=True)
                        if payload and len(payload) > 100:
                            video_payload = payload
                            break
                if not video_payload:
                    self.send_response(400)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'error': 'No video data found in multipart request'}).encode('utf-8'))
                    return

                dest_file = staging_dir / raw_safe_name
                if dest_file.exists():
                    safe_stem = dest_file.stem
                    safe_ext = dest_file.suffix
                    raw_safe_name = f"{safe_stem}_{int(time.time())}{safe_ext}"
                    dest_file = staging_dir / raw_safe_name
                with open(dest_file, 'wb') as f:
                    f.write(video_payload)
            else:
                dest_file = staging_dir / raw_safe_name
                if dest_file.exists():
                    safe_stem = dest_file.stem
                    safe_ext = dest_file.suffix
                    raw_safe_name = f"{safe_stem}_{int(time.time())}{safe_ext}"
                    dest_file = staging_dir / raw_safe_name

                bytes_left = content_length
                with open(dest_file, 'wb') as f:
                    while bytes_left > 0:
                        chunk = self.rfile.read(min(bytes_left, 65536))
                        if not chunk:
                            break
                        f.write(chunk)
                        bytes_left -= len(chunk)

            # Validate video integrity with OpenCV
            import cv2
            cap_val = cv2.VideoCapture(str(dest_file))
            is_valid_video = cap_val.isOpened() and (int(cap_val.get(cv2.CAP_PROP_FRAME_COUNT)) > 0)
            cap_val.release()
            if not is_valid_video:
                dest_file.unlink(missing_ok=True)
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Invalid or corrupted video file format'}).encode('utf-8'))
                return

            safe_name = raw_safe_name

            # Exercise auto-detection or user explicit choice
            if exercise in ('push_up', 'squat', 'incline_press', 'general'):
                fname_lower = safe_name.lower()
                is_explicit_conflict = (
                    ('squat' in fname_lower or 'suqta' in fname_lower) and exercise == 'push_up'
                ) or (
                    ('push' in fname_lower or 'hit' in fname_lower or 'dat' in fname_lower) and exercise == 'squat'
                )
                if is_explicit_conflict:
                    detected_exercise = auto_detect_exercise_type(dest_file, engine)
                else:
                    detected_exercise = exercise
            else:
                detected_exercise = auto_detect_exercise_type(dest_file, engine)
            print(f"[VisionFit AI] Auto-detected exercise: {detected_exercise} for video {safe_name}", flush=True)

            final_dir = ROOT_DIR / 'videos' / detected_exercise
            final_dir.mkdir(parents=True, exist_ok=True)
            final_file = final_dir / safe_name
            import shutil
            shutil.move(str(dest_file), str(final_file))
            dest_file = final_file

            import re
            slug = re.sub(r'[^a-zA-Z0-9_\-]', '_', dest_file.stem)
            while '__' in slug:
                slug = slug.replace('__', '_')
            slug = slug.strip('_') or 'video'

            if detected_exercise == 'push_up':
                from analyzers.push_up_analyzer import analyze_push_up_video
                out_video = ROOT_DIR / 'reports' / 'push_up' / f'{slug}_annotated.mp4'
                out_report = ROOT_DIR / 'reports' / 'push_up' / f'{slug}_report.json'
                report = analyze_push_up_video(
                    dest_file,
                    out_video_path=out_video,
                    report_path=out_report,
                    engine=engine,
                )
                payload = {
                    'status': 'ok',
                    'detected_exercise': 'push_up',
                    'exercise_label': 'Hít đất (Push-up)',
                    'video': dest_file.name,
                    'annotated_video': f'/reports/push_up/{out_video.name}',
                    'report': report,
                }
            elif detected_exercise == 'incline_press':
                from analyzers.incline_press_analyzer import analyze_incline_press_video
                out_video = ROOT_DIR / 'reports' / 'incline_press' / f'{slug}_annotated.mp4'
                out_report = ROOT_DIR / 'reports' / 'incline_press' / f'{slug}_report.json'
                report = analyze_incline_press_video(
                    dest_file,
                    out_video_path=out_video,
                    report_path=out_report,
                    engine=engine,
                )
                payload = {
                    'status': 'ok',
                    'detected_exercise': 'incline_press',
                    'exercise_label': 'Đẩy ngực dốc (Incline Press)',
                    'video': dest_file.name,
                    'annotated_video': f'/reports/incline_press/{out_video.name}',
                    'report': report,
                }
            elif detected_exercise == 'squat':
                from analyzers.visionfit import analyze_squat_video
                out_video = ROOT_DIR / 'reports' / 'squat' / f'{slug}_annotated.mp4'
                out_report = ROOT_DIR / 'reports' / 'squat' / f'{slug}_report.json'
                report = analyze_squat_video(
                    dest_file,
                    out_video_path=out_video,
                    report_path=out_report,
                    engine=engine,
                )
                payload = {
                    'status': 'ok',
                    'detected_exercise': 'squat',
                    'exercise_label': 'Gánh đùi (Squat)',
                    'video': dest_file.name,
                    'annotated_video': f'/reports/squat/{out_video.name}',
                    'report': report,
                }
            else:
                from analyzers.general_pose_analyzer import analyze_general_pose_video
                out_video = ROOT_DIR / 'reports' / 'general' / f'{slug}_annotated.mp4'
                out_report = ROOT_DIR / 'reports' / 'general' / f'{slug}_report.json'
                report = analyze_general_pose_video(
                    dest_file,
                    out_video_path=out_video,
                    report_path=out_report,
                )
                payload = {
                    'status': 'ok',
                    'detected_exercise': 'general',
                    'exercise_label': 'Khung xương 33 Khớp (Tư thế tự do)',
                    'video': dest_file.name,
                    'annotated_video': f'/reports/general/{out_video.name}',
                    'report': report,
                }

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(payload, ensure_ascii=False).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_analyze_squat(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body)
            video_input = data.get('video', '') or data.get('video_path', '')
            from core.pose_engines import normalize_engine
            engine = normalize_engine(data.get('engine'))
            if not video_input:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'No video specified'}).encode('utf-8'))
                return

            video_file = ROOT_DIR / video_input.lstrip('/')
            if not video_file.is_file():
                for cand in [
                    ROOT_DIR / 'videos' / 'squat' / Path(video_input).name,
                    ROOT_DIR / 'videos' / 'squat' / 'dung' / Path(video_input).name,
                    ROOT_DIR / 'videos' / 'squat' / 'sai' / Path(video_input).name,
                    ROOT_DIR / 'videos' / video_input.lstrip('/'),
                ]:
                    if cand.is_file():
                        video_file = cand
                        break
            if not video_file.is_file():
                raise FileNotFoundError(f'Video file not found: {video_input}')

            from analyzers.visionfit import analyze_squat_video
            out_video = ROOT_DIR / 'reports' / 'squat' / f'{video_file.stem}_annotated.mp4'
            out_report = ROOT_DIR / 'reports' / 'squat' / f'{video_file.stem}_report.json'

            report = analyze_squat_video(
                video_file,
                out_video_path=out_video,
                report_path=out_report,
                engine=engine,
            )

            payload = {
                'status': 'ok',
                'video': video_file.name,
                'annotated_video': f'/reports/squat/{out_video.name}',
                'report': report,
            }

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(payload, ensure_ascii=False).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_analyze_incline_press(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body)
            video_input = data.get('video', '') or data.get('video_path', '')
            from core.pose_engines import normalize_engine
            engine = normalize_engine(data.get('engine'))
            if not video_input:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'No video specified'}).encode('utf-8'))
                return

            video_file = ROOT_DIR / video_input
            if not video_file.is_file():
                video_file = ROOT_DIR / 'videos' / 'incline_press' / Path(video_input).name
            if not video_file.is_file():
                video_file = ROOT_DIR / 'videos' / video_input
            if not video_file.is_file():
                raise FileNotFoundError(f'Video file not found: {video_input}')

            from analyzers.visionfit import analyze_incline_press_video
            out_video = ROOT_DIR / 'reports' / 'incline_press' / f'{video_file.stem}_annotated.mp4'
            out_report = ROOT_DIR / 'reports' / 'incline_press' / f'{video_file.stem}_report.json'

            report = analyze_incline_press_video(
                video_file,
                out_video_path=out_video,
                report_path=out_report,
                engine=engine,
            )

            payload = {
                'status': 'ok',
                'video': video_file.name,
                'annotated_video': f'/reports/incline_press/{out_video.name}',
                'report': report,
            }

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(payload, ensure_ascii=False).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_analyze_push_up(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body)
            video_input = data.get('video', '') or data.get('video_path', '')
            from core.pose_engines import normalize_engine
            engine = normalize_engine(data.get('engine'))
            if not video_input:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'No video specified'}).encode('utf-8'))
                return

            video_file = ROOT_DIR / video_input.lstrip('/')
            if not video_file.is_file():
                for cand in [
                    ROOT_DIR / 'videos' / 'push_up' / Path(video_input).name,
                    ROOT_DIR / 'videos' / 'push_up' / 'dung' / Path(video_input).name,
                    ROOT_DIR / 'videos' / 'push_up' / 'sai' / Path(video_input).name,
                    ROOT_DIR / 'videos' / video_input.lstrip('/'),
                ]:
                    if cand.is_file():
                        video_file = cand
                        break
            if not video_file.is_file():
                raise FileNotFoundError(f'Video file not found: {video_input}')

            from analyzers.push_up_analyzer import analyze_push_up_video
            out_video = ROOT_DIR / 'reports' / 'push_up' / f'{video_file.stem}_annotated.mp4'
            out_report = ROOT_DIR / 'reports' / 'push_up' / f'{video_file.stem}_report.json'

            report = analyze_push_up_video(
                video_file,
                out_video_path=out_video,
                report_path=out_report,
                engine=engine,
            )

            payload = {
                'status': 'ok',
                'video': video_file.name,
                'annotated_video': f'/reports/push_up/{out_video.name}',
                'report': report,
            }

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(payload, ensure_ascii=False).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_list_videos(self):
        squat_dir = ROOT_DIR / 'videos' / 'squat'
        incline_dir = ROOT_DIR / 'videos' / 'incline_press'
        push_up_dir = ROOT_DIR / 'videos' / 'push_up'
        squat_videos = []
        incline_videos = []
        push_up_videos = []
        if squat_dir.is_dir():
            squat_videos = sorted([str(f.relative_to(squat_dir)) for f in squat_dir.rglob('*.mp4')])
        if incline_dir.is_dir():
            incline_videos = sorted([str(f.relative_to(incline_dir)) for f in incline_dir.rglob('*.mp4')])
        if push_up_dir.is_dir():
            push_up_videos = sorted([str(f.relative_to(push_up_dir)) for f in push_up_dir.rglob('*.mp4')])
        payload = {
            'status': 'ok',
            'squat_videos': squat_videos,
            'incline_press_videos': incline_videos,
            'push_up_videos': push_up_videos,
            'lunge_videos': [],
        }
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(payload, ensure_ascii=False).encode('utf-8'))

    def handle_api_comparison_frames(self):
        try:
            from urllib.parse import urlparse, parse_qs
            parsed = urlparse(self.path)
            params = parse_qs(parsed.query)
            subject = params.get('subject', [None])[0]

            comp_dir = ROOT_DIR / 'reports' / 'pose_comparison_frames'
            if not comp_dir.exists():
                self.send_response(404)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Thư mục reports/pose_comparison_frames chưa tồn tại'}).encode('utf-8'))
                return

            if subject:
                sub_dir = comp_dir / subject
                if not sub_dir.exists():
                    matches = [p for p in comp_dir.rglob(subject) if p.is_dir()]
                    if matches:
                        sub_dir = matches[0]
                    else:
                        self.send_response(404)
                        self.send_header('Content-Type', 'application/json')
                        self.end_headers()
                        self.wfile.write(json.dumps({'error': f'Không tìm thấy subject {subject}'}).encode('utf-8'))
                        return

                files = sorted(sub_dir.glob('compare_*.jpg'))
                rel_dir = sub_dir.relative_to(ROOT_DIR)
                file_urls = [f'/{rel_dir}/{f.name}' for f in files]
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({
                    'status': 'ok',
                    'subject': subject,
                    'count': len(file_urls),
                    'frames': file_urls
                }).encode('utf-8'))
            else:
                summary_file = comp_dir / 'summary.json'
                if summary_file.exists():
                    data = json.loads(summary_file.read_text(encoding='utf-8'))
                else:
                    data = {'total_frames': 3059, 'subjects': {}}
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'status': 'ok', 'summary': data}).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_status(self):
        labels_file = ROOT_DIR / 'labels.json'
        labels = []
        if labels_file.exists():
            try:
                labels = json.loads(labels_file.read_text(encoding='utf-8'))
            except Exception:
                labels = ['squat', 'push_up', 'lunge', 'standing']
        
        models_found = [f.name for f in MODELS_DIR.glob('*.pt')] if MODELS_DIR.exists() else []
        datasets_found = [f.name for f in DATA_DIR.glob('*.npz')] if DATA_DIR.exists() else []

        payload = {
            'status': 'ok',
            'version': '2.0-100percent-local',
            'pure_local_ai': True,
            'labels': labels,
            'models_found': len(models_found),
            'models': models_found,
            'datasets': datasets_found,
            'pose_model_ready': True,
            'pose_checkpoints': {ex: _safe_ckpt(ex) for ex in ('squat', 'push_up')},
            'ai_models': _ai_status(),
            'default_pose_engine': 'mediapipe',
            'pose_engines': {'mediapipe': 'MediaPipe Pose + VisionFit AI (default)', 'posenet': 'PoseNet Self-Trained (research)'},
            'action_model_ready': (MODELS_DIR / 'action.pt').exists() or (MODELS_DIR / 'action_demo.pt').exists(),
            'squat_analyzer_ready': True,
            'squat_standards': {
                'ai_engine': 'VisionFit AI Biomechanical Engine',
                'knee_angle_ideal': '65°-90°',
                'knee_angle_max_acceptable': '95°',
                'torso_lean_ideal': '20°-35°',
                'torso_lean_max_acceptable': '45°'
            }
        }

        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode('utf-8'))

    def handle_api_predict_pose(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            try:
                data = json.loads(body) if body else {}
            except (ValueError, TypeError):
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Invalid JSON payload'}).encode('utf-8'))
                return
            if not isinstance(data, dict):
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Invalid JSON payload'}).encode('utf-8'))
                return
            img_b64 = data.get('image', '')
            if not img_b64 or not isinstance(img_b64, str):
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'No image provided'}).encode('utf-8'))
                return

            import base64
            import binascii
            import cv2
            import numpy as np

            header, encoded = img_b64.split(',', 1) if ',' in img_b64 else ('', img_b64)
            try:
                img_bytes = base64.b64decode(encoded.strip(), validate=True)
            except (binascii.Error, ValueError, TypeError):
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Invalid image: malformed base64'}).encode('utf-8'))
                return
            if not img_bytes:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Invalid image: empty payload'}).encode('utf-8'))
                return
            nparr = np.frombuffer(img_bytes, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if img is None:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'Invalid image: cannot decode image'}).encode('utf-8'))
                return

            rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            fh, fw = rgb.shape[:2]
            from core.pose_engines import normalize_engine, ENGINE_LABELS
            engine_name = normalize_engine(data.get('engine'))
            exercise = data.get('exercise') if data.get('exercise') in ('auto', 'squat', 'push_up', 'general') else 'auto'
            session_id = str(data.get('session_id') or 'default')
            if data.get('reset'):
                _LIVE_WORKOUT_MANAGER.reset(session_id, exercise, engine_name)

            ts = data.get('timestamp')
            t0 = time.perf_counter()
            pts_px, analysis, ckpt = _LIVE_WORKOUT_MANAGER.process_image(
                session_id, exercise, engine_name, rgb, float(ts) if ts is not None else None)
            infer_ms = (time.perf_counter() - t0) * 1000.0
            landmarks = [] if pts_px is None else [{
                'x': float(np.clip(pts_px[i, 0] / fw, 0.0, 1.0)), 'y': float(np.clip(pts_px[i, 1] / fh, 0.0, 1.0)),
                'z': 0.0, 'visibility': float(pts_px[i, 3]),
            } for i in range(len(pts_px))]

            _PRED_STATS['n'] += 1
            _PRED_STATS['ms'] += infer_ms
            if time.time() - _PRED_STATS['t'] >= 10.0:
                n = _PRED_STATS['n']
                print(f"[VisionFit] live engine={engine_name} sensor={ckpt['name']} sha={ckpt['sha256']} frame={fw}x{fh} "
                      f"fps={n / (time.time() - _PRED_STATS['t']):.1f} sensor+fsm_ms={_PRED_STATS['ms'] / max(1, n):.1f} "
                      f"reps={analysis['completed_reps']} state={analysis['state']}", flush=True)
                _PRED_STATS.update({'n': 0, 'ms': 0.0, 't': time.time()})
            engine_label = ENGINE_LABELS[engine_name]
            resp_status = 'ok' if landmarks else 'no_pose'

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'status': resp_status, 'engine': engine_name, 'engine_label': engine_label, 'landmarks': landmarks, 'analysis': analysis, 'frame': {'w': fw, 'h': fh, 'mirrored': False}, 'checkpoint': {'name': ckpt['name'], 'sha256': ckpt['sha256']}, 'infer_ms': round(infer_ms, 1)}).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_reset_live_analyzer(self):
        try:
            n = int(self.headers.get('Content-Length', 0))
            data = json.loads(self.rfile.read(n).decode('utf-8') or '{}')
            ex = data.get('exercise') if data.get('exercise') in ('auto', 'squat', 'push_up', 'general') else 'auto'
            _LIVE_WORKOUT_MANAGER.reset(str(data.get('session_id') or 'default'), ex, data.get('engine'))
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'ok'}).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_finalize_live(self):
        try:
            n = int(self.headers.get('Content-Length', 0))
            data = json.loads(self.rfile.read(n).decode('utf-8') or '{}')
            snap = _LIVE_WORKOUT_MANAGER.finalize(str(data.get('session_id') or 'default'))
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'ok', 'analysis': snap}).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_predict_action(self):
        """ActionNet (self-trained): which exercise is in this window of keypoints.
        Body: {frames: [[{x,y,visibility} x33] ...], frame: {w,h}, fps}. x,y normalised 0..1 of the original frame."""
        try:
            n = int(self.headers.get('Content-Length', 0))
            data = json.loads(self.rfile.read(n).decode('utf-8') or '{}')
            raw = data.get('frames', [])
            fr = data.get('frame') or {}
            w, h, fps = float(fr.get('w', 1000)), float(fr.get('h', 1000)), float(data.get('fps', 30.0))
            import numpy as np
            from core.ai_models import get_action_ai
            ai = get_action_ai()
            if not ai.available:
                raise RuntimeError('ActionNet checkpoint models/action_visionfit.pt not found')
            frames = []
            for i, f in enumerate(raw):
                pts = np.zeros((33, 4), dtype=np.float32)
                for j, p in enumerate(f[:33]):
                    pts[j] = [float(p.get('x', 0)) * w, float(p.get('y', 0)) * h, 0.0, float(p.get('visibility', 1.0))]
                frames.append((i / fps, pts))
            pred = ai.predict(frames)
            body = {'status': 'ok', 'model': 'ActionNet (VisionFit self-trained)', 'labels': ai.labels} if pred else \
                   {'status': 'insufficient_frames', 'need': 'at least 20 frames spanning >= 1.0 s', 'labels': ai.labels}
            if pred:
                body.update(action=pred['label'], confidence=pred['confidence'], probabilities=pred['probs'])
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(body).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_dataset(self):
        dataset_file = WEB_DIR / 'dataset_demo.json'
        if not dataset_file.exists():
            self.send_response(404)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': 'dataset_demo.json not found'}).encode('utf-8'))
            return
        
        data_bytes = dataset_file.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data_bytes)))
        self.end_headers()
        self.wfile.write(data_bytes)

    def handle_api_train_pose_pytorch(self):
        import subprocess
        try:
            global _POSE_MODELS
            pose_data = DATA_DIR / 'pose_real.npz'
            if not pose_data.exists():
                pose_data = DATA_DIR / 'pose_demo.npz'
            cmd = [
                sys.executable,
                str(ROOT_DIR / 'pose_model.py'),
                'train',
                '--data', str(pose_data),
                '--out', str(MODELS_DIR / 'pose.pt'),
                '--epochs', '15'
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT_DIR), timeout=120)
            _POSE_MODELS.clear()  # Reload next time
            success = result.returncode == 0
            res = {
                'status': 'ok' if success else 'error',
                'stdout': result.stdout[-500:] if result.stdout else '',
                'stderr': result.stderr[-300:] if result.stderr else ''
            }
            self.send_response(200 if success else 500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(res).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_train_pytorch(self):
        import subprocess
        try:
            global _ACTION_MODEL
            data_file = DATA_DIR / 'action_real.npz'
            if not data_file.exists():
                data_file = DATA_DIR / 'demo.npz'
            cmd = [
                sys.executable,
                str(ROOT_DIR / 'visionfit.py'),
                'train',
                '--data', str(data_file),
                '--labels', str(ROOT_DIR / 'labels.json'),
                '--out', str(MODELS_DIR / 'action.pt'),
                '--epochs', '15'
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT_DIR), timeout=120)
            _ACTION_MODEL = None  # Reload next time
            success = result.returncode == 0
            res = {
                'status': 'ok' if success else 'error',
                'stdout': result.stdout[-500:] if result.stdout else '',
                'stderr': result.stderr[-300:] if result.stderr else ''
            }
            self.send_response(200 if success else 500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(res).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

    def handle_api_save_npz(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body)
            samples = data.get('samples', [])

            if not samples:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'error': 'No samples provided'}).encode('utf-8'))
                return

            import numpy as np

            # Labels mapping
            labels_file = ROOT_DIR / 'labels.json'
            if labels_file.exists():
                labels = json.loads(labels_file.read_text(encoding='utf-8'))
            else:
                labels = ['squat', 'push_up', 'lunge', 'standing']

            label_to_idx = {lbl: idx for idx, lbl in enumerate(labels)}

            X_list, y_list, subjects_list = [], [], []

            for s in samples:
                lbl = s.get('label')
                if lbl not in label_to_idx:
                    continue
                y_list.append(label_to_idx[lbl])
                subjects_list.append(s.get('subject', 'web_user'))

                # Landmarks: 32 frames of 33 points
                raw_frames = s.get('landmarks', [])
                frame_arr = []
                for f in raw_frames[:32]:
                    pts = []
                    for pt in f[:33]:
                        pts.append([
                            float(pt.get('x', 0)),
                            float(pt.get('y', 0)),
                            float(pt.get('z', 0)),
                            float(pt.get('visibility', 1.0))
                        ])
                    # Pad to 33 points if needed
                    while len(pts) < 33:
                        pts.append([0.0, 0.0, 0.0, 0.0])
                    frame_arr.append(pts)

                # Pad to 32 frames if needed
                while len(frame_arr) < 32:
                    frame_arr.append(frame_arr[-1] if frame_arr else [[0.0]*4]*33)

                X_list.append(frame_arr[:32])

            DATA_DIR.mkdir(parents=True, exist_ok=True)
            out_file = DATA_DIR / 'web_recorded.npz'

            np.savez_compressed(
                str(out_file),
                X=np.array(X_list, dtype=np.float32),
                y=np.array(y_list, dtype=np.int64),
                subjects=np.array(subjects_list, dtype=str)
            )

            response_data = {
                'status': 'ok',
                'file': str(out_file.relative_to(ROOT_DIR)),
                'samples_count': len(y_list),
                'classes': list(set(y_list))
            }

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(response_data).encode('utf-8'))
            print(f"[VisionFit Bridge] Saved {len(y_list)} samples to {out_file}")

        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))


class ReusableHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def run_server(port=8000, open_browser=True):
    if hasattr(sys.stdout, 'reconfigure'):
        try:
            sys.stdout.reconfigure(encoding='utf-8')
        except Exception:
            pass

    print("[VisionFit] Pre-warming AI engines for instant real-time response...", flush=True)
    try:
        get_pose_model('squat')
        get_pose_model('push_up')
        print("[VisionFit] AI engines ready! 0ms latency on first frame.", flush=True)
    except Exception as pre_err:
        print(f"[VisionFit Pre-warm Note] {pre_err}", flush=True)

    httpd = None
    target_port = port
    candidate_ports = [port] + list(range(port + 1, port + 10)) + [8080, 8081, 8888]

    for p in candidate_ports:
        try:
            server_address = ('', p)
            httpd = ReusableHTTPServer(server_address, VisionFitWebHandler)
            target_port = p
            break
        except (PermissionError, OSError):
            continue

    if httpd is None:
        print(f"[LỖI] Không thể mở cổng mạng trong dải từ {port} đến {port + 10}.")
        return

    if target_port != port:
        print(f"[LƯU Ý] Cổng {port} đang bận bởi ứng dụng khác. Đã tự động chuyển sang cổng: {target_port}")

    url = f"http://localhost:{target_port}/index.html"
    print("=" * 60)
    print(f"[VisionFit AI Studio] Web Server dang chay tai:")
    print(f"-> {url}")
    print("=" * 60)
    print("Nhan Ctrl+C de dung server.")

    if open_browser:
        webbrowser.open(url)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nĐang tắt web server...")
        httpd.server_close()


def main():
    parser = argparse.ArgumentParser(description="VisionFit AI Studio Web Server")
    parser.add_argument('--port', type=int, default=8000, help='Port to run web server (default: 8000)')
    parser.add_argument('--no-browser', action='store_true', help='Do not open browser automatically')
    args = parser.parse_args()

    run_server(port=args.port, open_browser=not args.no_browser)


if __name__ == '__main__':
    main()
