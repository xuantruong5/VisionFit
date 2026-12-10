import { useEffect, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import apiFitlife, { BASE_URL } from '../../../general/api';

export type ExerciseChoice = 'auto' | 'squat' | 'push_up';
export type AnalysisPhase = 'idle' | 'uploading' | 'analyzing' | 'done' | 'error';

export interface LocalVideoAsset {
  uri: string;
  fileName?: string;
  type?: string;
}

export interface RepDetail {
  repNumber: number;
  status: string;
  metricsSummary: string;
  feedback: string;
  advice?: string;
}

export interface KetQuaPhanTich {
  idBanGhi?: number;
  trangThai?: string;
  tenTrainer?: string | null;
  title: string;
  exerciseLabel: string;
  annotatedVideoUrl: string | null;
  score: number;
  rating: string;
  ratingColor: string;
  validRepsText: string;
  primaryAngleLabel: string;
  primaryAngleVal: string;
  secondaryAngleLabel: string;
  secondaryAngleVal: string;
  goodPoints: string[];
  improvements: string[];
  repsDetail: RepDetail[];
}

export interface TomTatAi {
  dat_chuan: boolean;
  nhan_xet_ngan: string;
  diem_tot: string[];
  de_xuat_cai_thien: string[];
  chi_tiet_rep: { rep: number; dat: boolean; thong_so: string; nhan_xet: string; goi_y?: string | null }[];
}

export interface LichSuItem {
  id: number;
  ten_video: string;
  ten_bai_tap: string;
  tong_rep: number;
  rep_dat: number;
  diem_ai: number;
  tom_tat_ai?: TomTatAi;
  diem_trainer: number | null;
  nhan_xet_trainer: string | null;
  ten_trainer: string | null;
  trang_thai: string;
  ngay_gui: string;
  thoi_gian_duyet: string | null;
  video_url: string | null;
}

export interface AiAnalysisSnapshot {
  phase: AnalysisPhase;
  fileName: string | null;
  exerciseMode: ExerciseChoice;
  progressPct: number;
  statusText: string;
  result: KetQuaPhanTich | null;
  errorMsg: string | null;
  unread: boolean;
  bannerDismissed: boolean;
  completedAt: number | null;
  historyRevision: number;
}

const APP_ENGINE = 'yolo_pose';
const CHUNK_BYTES = 700 * 1024;

export const taoUrlVideo = (path: string | null | undefined): string | null => {
  if (!path) return null;
  const sep = path.includes('?') ? '&' : '?';
  return `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}${sep}t=${Date.now()}`;
};

const docManhBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Không thể đọc file video từ thiết bị.'));
    reader.readAsDataURL(blob);
  });

export const chuanHoaKetQua = (raw: any, displayTitle: string): KetQuaPhanTich => {
  const report = raw?.report || {};
  const exercise = String(raw?.detected_exercise || report?.exercise || 'squat').toLowerCase();
  const isPushUp = exercise === 'push_up';
  const exerciseLabel =
    raw?.exercise_label || (isPushUp ? 'Hít đất (Push-up)' : 'Gánh đùi (Squat)');

  const totalReps = Number(report?.total_reps_counted ?? 0);
  const goodReps = Number(report?.good_reps_count ?? 0);
  const score =
    typeof report?.form_score_pct === 'number'
      ? Math.round(report.form_score_pct)
      : totalReps > 0
      ? Math.round((goodReps / totalReps) * 100)
      : 0;

  const rating =
    totalReps === 0
      ? 'Chưa đủ biên độ Rep'
      : score >= 85
      ? 'Kỹ thuật xuất sắc'
      : score >= 60
      ? 'Khá tốt • Cần tinh chỉnh'
      : 'Cần sửa kỹ thuật';
  const ratingColor =
    totalReps === 0 ? '#64748B' : score >= 85 ? '#10B981' : score >= 60 ? '#F59E0B' : '#EF4444';

  const rawReps: any[] = Array.isArray(report?.reps_detail) ? report.reps_detail : [];
  const pAngles: number[] = [];
  const sAngles: number[] = [];
  const goodSet = new Set<string>();
  const badSet = new Set<string>();

  const repsDetail: RepDetail[] = rawReps.map((r, idx) => {
    const status = String(r?.status || 'BAD_FORM').toUpperCase();
    let metricsSummary = '';

    if (isPushUp) {
      const elbow = typeof r?.min_elbow_angle === 'number' ? r.min_elbow_angle : null;
      const spine = typeof r?.min_spine_angle === 'number' ? r.min_spine_angle : null;
      if (elbow !== null) pAngles.push(elbow);
      if (spine !== null) sAngles.push(spine);
      metricsSummary = `Khuỷu đáy: ${elbow !== null ? elbow.toFixed(1) + '°' : '--'} • Trục plank: ${
        spine !== null ? spine.toFixed(1) + '°' : '--'
      }`;
    } else {
      const knee =
        typeof r?.min_knee_angle === 'number'
          ? r.min_knee_angle
          : typeof r?.knee_angle_bottom === 'number'
          ? r.knee_angle_bottom
          : null;
      const torso =
        typeof r?.max_torso_lean_vert === 'number'
          ? r.max_torso_lean_vert
          : typeof r?.max_torso_lean === 'number'
          ? r.max_torso_lean
          : typeof r?.torso_lean_bottom === 'number'
          ? r.torso_lean_bottom
          : null;
      if (knee !== null) pAngles.push(knee);
      if (torso !== null) sAngles.push(torso);
      metricsSummary = `Gối đáy: ${knee !== null ? knee.toFixed(1) + '°' : '--'} • Nghiêng thân: ${
        torso !== null ? torso.toFixed(1) + '°' : '--'
      }`;
    }

    const feedback = String(
      r?.feedback || r?.reason || (status === 'GOOD_FORM' ? 'Đạt chuẩn kỹ thuật' : 'Cần điều chỉnh')
    );
    const advice = r?.correction_tip ? String(r.correction_tip) : r?.advice ? String(r.advice) : undefined;
    if (status === 'GOOD_FORM') goodSet.add(feedback);
    else badSet.add(advice ? `${feedback} → ${advice}` : feedback);

    return {
      repNumber: Number(r?.rep_number ?? idx + 1),
      status,
      metricsSummary,
      feedback,
      advice,
    };
  });

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const avgP = avg(pAngles);
  const avgS = avg(sAngles);

  return {
    idBanGhi: raw?.id_ban_ghi,
    trangThai: raw?.trang_thai,
    tenTrainer: raw?.ten_trainer || null,
    title: displayTitle,
    exerciseLabel,
    annotatedVideoUrl: taoUrlVideo(raw?.annotated_video),
    score,
    rating,
    ratingColor,
    validRepsText: `${goodReps}/${totalReps} Reps`,
    primaryAngleLabel: isPushUp ? 'Góc khuỷu tay TB' : 'Góc khớp gối TB',
    primaryAngleVal:
      avgP !== null ? `${avgP.toFixed(1)}° ${isPushUp ? '(chuẩn 70°-90°)' : '(chuẩn 65°-90°)'}` : '--',
    secondaryAngleLabel: isPushUp ? 'Trục thân Plank TB' : 'Độ nghiêng thân TB',
    secondaryAngleVal:
      avgS !== null ? `${avgS.toFixed(1)}° ${isPushUp ? '(chuẩn 170°-180°)' : '(chuẩn 20°-35°)'}` : '--',
    goodPoints: goodSet.size
      ? Array.from(goodSet)
      : [`VisionFit AI đã nhận diện bài ${exerciseLabel} và phân tích khung xương hoàn tất.`],
    improvements: badSet.size
      ? Array.from(badSet)
      : totalReps === 0
      ? ['Chưa ghi nhận rep hoàn chỉnh. Hãy quay góc ngang/45° thấy rõ toàn thân và thực hiện đủ biên độ.']
      : ['Toàn bộ rep đều đạt chuẩn kỹ thuật! Hãy duy trì nhịp độ kiểm soát ổn định.'],
    repsDetail,
  };
};

// Chuyển đổi 1 bản ghi lịch sử (khi app bị ẩn rồi quay lại) sang KetQuaPhanTich để hiển thị đầy đủ
const chuyenLichSuSangKetQua = (item: LichSuItem): KetQuaPhanTich => {
  const isPushUp = String(item.ten_bai_tap || '').toLowerCase().includes('push') ||
    String(item.ten_bai_tap || '').toLowerCase().includes('hít đất');
  const totalReps = Number(item.tong_rep ?? 0);
  const goodReps = Number(item.rep_dat ?? 0);
  const score = Math.round(Number(item.diem_ai ?? 0));
  const rating =
    totalReps === 0
      ? 'Chưa đủ biên độ Rep'
      : score >= 85
      ? 'Kỹ thuật xuất sắc'
      : score >= 60
      ? 'Khá tốt • Cần tinh chỉnh'
      : 'Cần sửa kỹ thuật';
  const ratingColor =
    totalReps === 0 ? '#64748B' : score >= 85 ? '#10B981' : score >= 60 ? '#F59E0B' : '#EF4444';

  const tomTat = item.tom_tat_ai;
  const repsDetail: RepDetail[] = Array.isArray(tomTat?.chi_tiet_rep)
    ? tomTat!.chi_tiet_rep.map((r) => ({
        repNumber: r.rep,
        status: r.dat ? 'GOOD_FORM' : 'BAD_FORM',
        metricsSummary: r.thong_so || '--',
        feedback: r.nhan_xet || (r.dat ? 'Đạt chuẩn kỹ thuật' : 'Cần điều chỉnh'),
        advice: r.goi_y || undefined,
      }))
    : [];

  return {
    idBanGhi: item.id,
    trangThai: item.trang_thai,
    tenTrainer: item.ten_trainer,
    title: item.ten_video || 'Video bài tập',
    exerciseLabel: item.ten_bai_tap || (isPushUp ? 'Hít đất (Push-up)' : 'Gánh đùi (Squat)'),
    annotatedVideoUrl: taoUrlVideo(item.video_url),
    score,
    rating,
    ratingColor,
    validRepsText: `${goodReps}/${totalReps} Reps`,
    primaryAngleLabel: isPushUp ? 'Góc khuỷu tay TB' : 'Góc khớp gối TB',
    primaryAngleVal: '--',
    secondaryAngleLabel: isPushUp ? 'Trục thân Plank TB' : 'Độ nghiêng thân TB',
    secondaryAngleVal: '--',
    goodPoints:
      tomTat?.diem_tot?.length
        ? tomTat.diem_tot
        : [tomTat?.nhan_xet_ngan || 'VisionFit AI đã hoàn tất phân tích video của bạn.'],
    improvements:
      tomTat?.de_xuat_cai_thien?.length
        ? tomTat.de_xuat_cai_thien
        : ['Xem chi tiết lịch sử hoặc chờ phản hồi từ Huấn luyện viên.'],
    repsDetail,
  };
};

// =========================================================================
// SINGLETON BACKGROUND ANALYSIS STORE (Sống ngoài vòng đời của từng màn hình)
// =========================================================================
let state: AiAnalysisSnapshot = {
  phase: 'idle',
  fileName: null,
  exerciseMode: 'auto',
  progressPct: 0,
  statusText: '',
  result: null,
  errorMsg: null,
  unread: false,
  bannerDismissed: false,
  completedAt: null,
  historyRevision: 0,
};

let activeJobId = 0;
let previousLatestHistoryId = 0;
let progressPulseTimer: ReturnType<typeof setInterval> | null = null;
let appStateSubAdded = false;

const listeners = new Set<(snap: AiAnalysisSnapshot) => void>();

const emit = () => {
  const copy = { ...state };
  listeners.forEach((fn) => {
    try {
      fn(copy);
    } catch {}
  });
};

const patchState = (partial: Partial<AiAnalysisSnapshot>) => {
  state = { ...state, ...partial };
  emit();
};

const stopPulse = () => {
  if (progressPulseTimer) {
    clearInterval(progressPulseTimer);
    progressPulseTimer = null;
  }
};

// Nhích tiến độ mượt từ 58% -> 94% trong lúc BE + AI Python đang xử lý khung xương
const startAnalyzingPulse = (jobId: number) => {
  stopPulse();
  progressPulseTimer = setInterval(() => {
    if (jobId !== activeJobId || state.phase !== 'analyzing') {
      stopPulse();
      return;
    }
    const next = Math.min(94, state.progressPct + (state.progressPct < 80 ? 3 : 1));
    if (next !== state.progressPct) {
      patchState({ progressPct: next });
    }
  }, 1600);
};

// Khi người dùng thu nhỏ app rồi mở lại: kiểm tra xem BE đã phân tích & lưu xong vào DB chưa
const tryRecoverFromHistory = async (jobId: number): Promise<boolean> => {
  try {
    const res = await apiFitlife.get('/client/ai-phan-tich/lich-su', { timeout: 10000 });
    const list: LichSuItem[] = res.data?.status ? res.data.data || [] : [];
    const latest = list[0];
    if (latest && latest.id > previousLatestHistoryId && jobId === activeJobId) {
      stopPulse();
      patchState({
        phase: 'done',
        progressPct: 100,
        statusText: 'Phân tích hoàn tất!',
        result: chuyenLichSuSangKetQua(latest),
        errorMsg: null,
        unread: true,
        bannerDismissed: false,
        completedAt: Date.now(),
        historyRevision: state.historyRevision + 1,
      });
      return true;
    }
  } catch {}
  return false;
};

const ensureAppStateListener = () => {
  if (appStateSubAdded) return;
  appStateSubAdded = true;
  AppState.addEventListener('change', (nextState: AppStateStatus) => {
    if (nextState === 'active' && state.phase === 'analyzing') {
      tryRecoverFromHistory(activeJobId);
    }
  });
};

export const getAiAnalysisState = (): AiAnalysisSnapshot => ({ ...state });

export const subscribeAiAnalysis = (listener: (snap: AiAnalysisSnapshot) => void) => {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
};

export const useAiAnalysisState = (): AiAnalysisSnapshot => {
  const [snap, setSnap] = useState<AiAnalysisSnapshot>(() => getAiAnalysisState());
  useEffect(() => subscribeAiAnalysis(setSnap), []);
  return snap;
};

export const dismissAiAnalysisBanner = () => {
  patchState({ bannerDismissed: true, unread: false });
};

export const markAiAnalysisSeen = () => {
  if (state.unread || !state.bannerDismissed) {
    patchState({ unread: false });
  }
};

export const clearAiAnalysisError = () => {
  if (state.phase === 'error') {
    patchState({ phase: 'idle', errorMsg: null, bannerDismissed: true });
  } else {
    patchState({ errorMsg: null });
  }
};

export const resetAiAnalysisStore = () => {
  activeJobId += 1;
  stopPulse();
  state = {
    phase: 'idle',
    fileName: null,
    exerciseMode: 'auto',
    progressPct: 0,
    statusText: '',
    result: null,
    errorMsg: null,
    unread: false,
    bannerDismissed: false,
    completedAt: null,
    historyRevision: state.historyRevision,
  };
  emit();
};

/**
 * Bắt đầu tải video & phân tích AI chạy ngầm trên toàn ứng dụng.
 * Người dùng có thể rời màn hình AiVideoAnalysisScreen mà tiến trình vẫn tiếp tục chạy.
 */
export const startBackgroundVideoAnalysis = (
  asset: LocalVideoAsset,
  exerciseMode: ExerciseChoice
): boolean => {
  if (state.phase === 'uploading' || state.phase === 'analyzing') {
    return false;
  }

  ensureAppStateListener();
  const jobId = ++activeJobId;
  const fileName = asset.fileName || `workout_${Date.now()}.mp4`;

  patchState({
    phase: 'uploading',
    fileName,
    exerciseMode,
    progressPct: 5,
    statusText: 'Đang chuẩn bị video để tải lên...',
    result: null,
    errorMsg: null,
    unread: false,
    bannerDismissed: false,
    completedAt: null,
  });

  (async () => {
    // Lưu mốc ID lịch sử mới nhất để có thể tự phục hồi nếu kết nối bị ngắt khi người dùng ẩn app
    try {
      const hRes = await apiFitlife.get('/client/ai-phan-tich/lich-su', { timeout: 8000 });
      const list: LichSuItem[] = hRes.data?.status ? hRes.data.data || [] : [];
      previousLatestHistoryId = list[0]?.id ?? 0;
    } catch {
      previousLatestHistoryId = 0;
    }

    let uploadFinished = false;
    try {
      const blob = await fetch(asset.uri).then((r) => r.blob());

      let rawData: any;
      if (blob.size <= 1_400_000) {
        patchState({
          phase: 'analyzing',
          progressPct: 55,
          statusText: 'Đã gửi video • AI đang phân tích khung xương...',
        });
        uploadFinished = true;
        startAnalyzingPulse(jobId);

        const formData = new FormData();
        formData.append('video', {
          uri: asset.uri,
          name: fileName,
          type: asset.type || 'video/mp4',
        } as any);
        formData.append('exercise', exerciseMode);
        formData.append('engine', APP_ENGINE);

        const res = await apiFitlife.post('/ai-phan-tich/phan-tich-truc-tiep', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 240000,
        });
        if (!res.data?.status) {
          throw new Error(res.data?.message || 'Phân tích video thất bại.');
        }
        rawData = res.data.data;
      } else {
        const uploadId = `vf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const totalChunks = Math.ceil(blob.size / CHUNK_BYTES);

        for (let i = 0; i < totalChunks; i++) {
          if (jobId !== activeJobId) return;
          const pct = Math.min(54, Math.round(8 + ((i + 1) / totalChunks) * 46));
          patchState({
            phase: 'uploading',
            progressPct: pct,
            statusText: `Đang tải video lên máy chủ (${i + 1}/${totalChunks})...`,
          });
          const slice = blob.slice(i * CHUNK_BYTES, Math.min((i + 1) * CHUNK_BYTES, blob.size));
          const b64 = await docManhBase64(slice);
          await apiFitlife.post(
            '/ai-phan-tich/tai-manh-video',
            { upload_id: uploadId, chunk_index: i, data: b64 },
            { timeout: 30000 }
          );
        }

        if (jobId !== activeJobId) return;
        uploadFinished = true;
        patchState({
          phase: 'analyzing',
          progressPct: 58,
          statusText: 'Đã tải xong • AI đang phân tích khung xương...',
        });
        startAnalyzingPulse(jobId);

        const res = await apiFitlife.post(
          '/ai-phan-tich/phan-tich-video',
          { upload_id: uploadId, filename: fileName, exercise: exerciseMode, engine: APP_ENGINE },
          { timeout: 240000 }
        );
        if (!res.data?.status) {
          throw new Error(res.data?.message || 'Phân tích video thất bại.');
        }
        rawData = res.data.data;
      }

      if (jobId !== activeJobId) return;
      stopPulse();
      const result = chuanHoaKetQua(rawData, fileName);
      patchState({
        phase: 'done',
        progressPct: 100,
        statusText: `Phân tích xong • ${result.score}/100 điểm`,
        result,
        errorMsg: null,
        unread: true,
        bannerDismissed: false,
        completedAt: Date.now(),
        historyRevision: state.historyRevision + 1,
      });
    } catch (err: any) {
      if (jobId !== activeJobId) return;
      stopPulse();

      // Nếu đã upload xong và có thể server vẫn xử lý xong trong lúc mạng/app tạm ngắt, thử kiểm tra lịch sử
      if (uploadFinished) {
        const recovered = await tryRecoverFromHistory(jobId);
        if (recovered) return;
      }

      const msg =
        err?.response?.data?.message ||
        err?.message ||
        `Không kết nối được máy chủ VisionFit (${BASE_URL}).`;
      patchState({
        phase: 'error',
        progressPct: 0,
        statusText: 'Phân tích video thất bại',
        errorMsg: msg,
        unread: true,
        bannerDismissed: false,
      });
    }
  })();

  return true;
};
