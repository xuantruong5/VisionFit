import {
  NativeModules,
  NativeEventEmitter,
  PermissionsAndroid,
  Platform,
  Alert,
  Linking,
} from 'react-native';
import apiFitlife from '../../general/api';

export interface RecordedAudioResult {
  base64: string;
  mimeType: string;
  durationMs: number;
  peakAmplitude?: number;
}

interface VisionFitVoiceNative {
  isSpeechAvailable(): Promise<boolean>;
  startRecording(): Promise<boolean>;
  stopRecording(): Promise<RecordedAudioResult | null>;
  cancelRecording(): Promise<boolean>;
  startListening(locale?: string): Promise<boolean>;
  stopListening(): Promise<boolean>;
  cancelListening(): Promise<boolean>;
  speak(text: string, locale?: string, utteranceId?: string): Promise<boolean>;
  stopSpeaking(): Promise<boolean>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

const NativeVoice: VisionFitVoiceNative | undefined = (NativeModules as any)?.VisionFitVoice;

const voiceEmitter = NativeVoice ? new NativeEventEmitter(NativeVoice as any) : null;

export interface VoiceListeners {
  onVoiceStart?: () => void;
  onVoicePartial?: (text: string) => void;
  onVoiceResult?: (text: string) => void;
  onVoiceError?: (code: string, message: string) => void;
  onVoiceEnd?: () => void;
  onTtsStart?: (utteranceId: string) => void;
  onTtsDone?: (utteranceId: string) => void;
  onTtsStopped?: (utteranceId: string) => void;
  onTtsInterrupted?: (utteranceId: string, reason: string) => void;
  onTtsError?: (utteranceId: string, message: string) => void;
}

export const isNativeVoiceAvailable = (): boolean => Boolean(NativeVoice);

/**
 * Làm sạch Markdown / bảng / link / ký tự trang trí để TTS tiếng Việt đọc tự nhiên, rõ ràng.
 */
export const cleanTextForSpeech = (raw: string): string => {
  if (!raw) return '';
  return raw
    // Link markdown [label](url) -> label
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    // Đường kẻ bảng markdown |---|---|
    .replace(/^\s*\|?[\s:\-+|]+\|?\s*$/gm, ' ')
    // Ký tự phân tách cột bảng
    .replace(/\|/g, ', ')
    // Heading, bold, italic, inline code
    .replace(/[#*_`~>]/g, ' ')
    // Ký tự mũi tên & dấu đầu dòng
    .replace(/[•➔→➜▪▸]/g, ', ')
    // Loại bỏ emoji unicode phổ biến để tránh TTS đọc tên ký hiệu dài dòng
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    // Gộp khoảng trắng & xuống dòng thành nhịp ngắt câu tự nhiên
    .replace(/\n+/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .replace(/([.,!?])\s*[.,!?]+/g, '$1 ')
    .trim();
};

/**
 * Xin quyền Microphone (RECORD_AUDIO) trên Android (TC_MV_15, TC_MV_16).
 * Nếu bị từ chối: không crash, hiển thị hướng dẫn mở Cài đặt và giữ nguyên chế độ nhập chữ.
 */
export const requestMicrophonePermission = async (): Promise<{
  granted: boolean;
  deniedForever: boolean;
}> => {
  if (Platform.OS !== 'android') {
    return { granted: true, deniedForever: false };
  }

  try {
    const alreadyGranted = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
    );
    if (alreadyGranted) {
      return { granted: true, deniedForever: false };
    }

    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: 'Cấp quyền Microphone cho VisionFit',
        message:
          'VisionFit cần quyền Microphone để nhận diện câu hỏi giọng nói tiếng Việt và chuyển thành văn bản trong khung chat.',
        buttonPositive: 'Cho phép',
        buttonNegative: 'Từ chối',
      }
    );

    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      return { granted: true, deniedForever: false };
    }

    return {
      granted: false,
      deniedForever: result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
    };
  } catch {
    return { granted: false, deniedForever: false };
  }
};

export const showMicrophoneDeniedGuide = (deniedForever: boolean) => {
  Alert.alert(
    'Chưa có quyền Microphone',
    deniedForever
      ? 'Bạn đã từ chối quyền Microphone. Vui lòng vào Cài đặt > Ứng dụng > VisionFit > Quyền > Micro để bật lại. Bạn vẫn có thể nhập văn bản bình thường.'
      : 'VisionFit cần quyền Microphone để nhập câu hỏi bằng giọng nói. Bạn có thể mở Cài đặt để cấp quyền hoặc tiếp tục nhập văn bản bình thường.',
    [
      { text: 'Tiếp tục nhập chữ', style: 'cancel' },
      {
        text: 'Mở Cài đặt',
        onPress: () => {
          Linking.openSettings().catch(() => {});
        },
      },
    ]
  );
};

export const subscribeVoiceEvents = (handlers: VoiceListeners): (() => void) => {
  if (!voiceEmitter) return () => {};

  const subs = [
    voiceEmitter.addListener('vfVoiceStart', () => handlers.onVoiceStart?.()),
    voiceEmitter.addListener('vfVoicePartial', (e: any) =>
      handlers.onVoicePartial?.(String(e?.text ?? ''))
    ),
    voiceEmitter.addListener('vfVoiceResult', (e: any) =>
      handlers.onVoiceResult?.(String(e?.text ?? ''))
    ),
    voiceEmitter.addListener('vfVoiceError', (e: any) =>
      handlers.onVoiceError?.(String(e?.code ?? 'ERROR'), String(e?.message ?? 'Lỗi giọng nói'))
    ),
    voiceEmitter.addListener('vfVoiceEnd', () => handlers.onVoiceEnd?.()),
    voiceEmitter.addListener('vfTtsStart', (e: any) =>
      handlers.onTtsStart?.(String(e?.utteranceId ?? ''))
    ),
    voiceEmitter.addListener('vfTtsDone', (e: any) =>
      handlers.onTtsDone?.(String(e?.utteranceId ?? ''))
    ),
    voiceEmitter.addListener('vfTtsStopped', (e: any) =>
      handlers.onTtsStopped?.(String(e?.utteranceId ?? ''))
    ),
    voiceEmitter.addListener('vfTtsInterrupted', (e: any) =>
      handlers.onTtsInterrupted?.(String(e?.utteranceId ?? ''), String(e?.reason ?? 'interrupted'))
    ),
    voiceEmitter.addListener('vfTtsError', (e: any) =>
      handlers.onTtsError?.(String(e?.utteranceId ?? ''), String(e?.message ?? 'Lỗi phát âm thanh'))
    ),
  ];

  return () => {
    subs.forEach((s) => {
      try {
        s.remove();
      } catch {}
    });
  };
};

export const startAudioRecording = async (): Promise<void> => {
  if (!NativeVoice || typeof NativeVoice.startRecording !== 'function') {
    throw new Error('Mô-đun ghi âm giọng nói chưa sẵn sàng. Vui lòng build lại app Android.');
  }
  await NativeVoice.startRecording();
};

export const stopAudioRecording = async (): Promise<RecordedAudioResult | null> => {
  if (!NativeVoice || typeof NativeVoice.stopRecording !== 'function') return null;
  return await NativeVoice.stopRecording();
};

export const cancelAudioRecording = async (): Promise<void> => {
  if (!NativeVoice || typeof NativeVoice.cancelRecording !== 'function') return;
  try {
    await NativeVoice.cancelRecording();
  } catch {}
};

export const transcribeVietnameseAudio = async (
  audioBase64: string,
  mimeType = 'audio/mp4'
): Promise<{ ok: boolean; text: string; message?: string }> => {
  const res = await apiFitlife.post(
    '/assistant/transcribe',
    { audio_base64: audioBase64, mime_type: mimeType },
    { timeout: 25000 }
  );
  const data = res?.data;
  if (data?.status && typeof data?.text === 'string' && data.text.trim()) {
    return { ok: true, text: data.text.trim() };
  }
  return {
    ok: false,
    text: '',
    message: data?.message || 'Không nghe thấy lời nói rõ ràng. Bạn hãy thử nói lại nhé.',
  };
};

export const startVoiceRecognition = async (locale = 'vi-VN'): Promise<void> => {
  if (!NativeVoice) {
    throw new Error('Mô-đun giọng nói chưa sẵn sàng trên thiết bị này. Vui lòng build lại app Android.');
  }
  await NativeVoice.startListening(locale);
};

export const stopVoiceRecognition = async (): Promise<void> => {
  if (!NativeVoice) return;
  try {
    await NativeVoice.stopListening();
  } catch {}
};

export const cancelVoiceRecognition = async (): Promise<void> => {
  if (!NativeVoice) return;
  try {
    await NativeVoice.cancelListening();
  } catch {}
};

export const speakVietnamese = async (text: string, utteranceId: string): Promise<boolean> => {
  if (!NativeVoice) {
    return false;
  }
  const clean = cleanTextForSpeech(text);
  if (!clean) return false;
  return await NativeVoice.speak(clean, 'vi-VN', utteranceId);
};

export const stopTtsPlayback = async (): Promise<void> => {
  if (!NativeVoice) return;
  try {
    await NativeVoice.stopSpeaking();
  } catch {}
};
