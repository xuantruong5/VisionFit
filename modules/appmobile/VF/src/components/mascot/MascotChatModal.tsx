import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  TextInput,
  ScrollView,
  Platform,
  ActivityIndicator,
  Keyboard,
  BackHandler,
  Linking,
  AppState,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { MascotSpecies, MascotStage, ChatMessage } from './types';
import { getMascotImage } from './mascotImages';
import { getAIResponse, clearAssistantCache } from './mascotChatService';
import { parseInlineMarkdown, stripInlineMarkdown } from './mascotMarkdown';
import { MascotSelectorModal } from './MascotSelectorModal';
import { MascotVectorRig } from './MascotVectorRig';
import {
  mascotEmitter,
  MASCOT_EVENTS,
  triggerMascotState,
  triggerWorkoutStart,
  triggerWaterReminderSetting,
} from './mascotEvents';
import {
  navigateToWorkoutPlan,
  navigateToRegisterProgram,
  navigateToBodyMetrics,
  navigateToRegisterPackage,
} from '../../general/rootNavigation';
import { notify } from '../../general/notification';
import { COLORS, SHADOWS } from '../../general/theme';
import {
  subscribeVoiceEvents,
  requestMicrophonePermission,
  showMicrophoneDeniedGuide,
  startAudioRecording,
  stopAudioRecording,
  cancelAudioRecording,
  transcribeVietnameseAudio,
  cancelVoiceRecognition,
  speakVietnamese,
  stopTtsPlayback,
  isNativeVoiceAvailable,
} from './mascotVoiceService';

interface MascotChatModalProps {
  visible: boolean;
  currentSpecies: MascotSpecies;
  currentStage?: MascotStage;
  onClose: () => void;
  onSpeciesChange: (species: MascotSpecies) => void;
  onStageChange?: (stage: MascotStage) => void;
}

const QUICK_SUGGESTIONS = [
  { label: '🏋️ Tôi muốn tập luyện', query: 'Tôi muốn tập luyện' },
  { label: '📊 Chỉ số dinh dưỡng', query: 'Cho tôi biết chỉ số thể trạng và dinh dưỡng calo của tôi' },
  { label: '🥗 Thực đơn giảm mỡ', query: 'Gợi ý thực đơn ăn giảm mỡ Eat Clean' },
  { label: '📅 Lịch tập hôm nay', query: 'Lịch tập hôm nay của tôi' },
  { label: '💪 Gợi ý khởi động', query: 'Gợi ý bài tập khởi động chuẩn' },
  { label: '🎟 Gói tập của tôi', query: 'Gói tập của tôi còn bao nhiêu buổi?' },
];

const AUTO_NAVIGATE_SECONDS = 4;

export const MascotChatModal: React.FC<MascotChatModalProps> = ({
  visible,
  currentSpecies,
  currentStage = 'starter',
  onClose,
  onSpeciesChange,
  onStageChange,
}) => {
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [selectorVisible, setSelectorVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Voice Input (STT - US-056) & Text-to-Speech (TTS - US-057)
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);
  const [autoTtsEnabled, setAutoTtsEnabled] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const autoTtsRef = useRef(autoTtsEnabled);
  autoTtsRef.current = autoTtsEnabled;
  const recordTimerRef = useRef<any>(null);

  const scrollViewRef = useRef<any>(null);
  const inputRef = useRef<any>(null);
  const isShiftRef = useRef(false);
  const justSentRef = useRef(false);
  const isSendingRef = useRef(false);
  const lastTokenRef = useRef<string | null | undefined>(undefined);
  const sessionEpochRef = useRef(0);
  const activeRequestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const justSentTimerRef = useRef<any>(null);

  const clearInput = () => {
    setInputText('');
    inputRef.current?.clear();
  };

  // ── Tự động điều hướng (Task 2.3): đếm ngược rồi tự mở màn hình, người dùng có thể bấm "Ở lại" để hủy ──
  const [autoNav, setAutoNav] = useState<{ msgId: string; type: string; secondsLeft: number } | null>(null);

  // Một nơi duy nhất ánh xạ action -> màn hình, dùng chung cho nút bấm và tự chuyển trang
  const runNavigationAction = (type: string) => {
    setAutoNav(null);
    if (type === 'NAVIGATE_REGISTER_PROGRAM') {
      navigateToRegisterProgram();
    } else if (type === 'NAVIGATE_BODY_METRICS') {
      navigateToBodyMetrics();
    } else if (type === 'NAVIGATE_REGISTER_PACKAGE') {
      navigateToRegisterPackage();
    } else if (type === 'NAVIGATE_WORKOUT') {
      triggerWorkoutStart();
      navigateToWorkoutPlan();
    } else {
      return;
    }
    onClose();
  };

  useEffect(() => {
    if (!autoNav) return;
    if (!visible) {
      setAutoNav(null);
      return;
    }
    if (autoNav.secondsLeft <= 0) {
      runNavigationAction(autoNav.type);
      return;
    }
    const t = setTimeout(() => {
      setAutoNav((cur) => (cur && cur.msgId === autoNav.msgId ? { ...cur, secondsLeft: cur.secondsLeft - 1 } : cur));
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoNav, visible]);

  // ── Mở khung chat là thấy ngay tin nhắn MỚI NHẤT (không phải lướt từ trên xuống) ──
  // Mỗi lần mở, danh sách tin nhắn được dựng lại từ đầu -> nhảy thẳng xuống cuối, không hiệu ứng.
  // Sau đó chỉ tự bám đáy khi người dùng đang ở cuối (tin mới / ảnh, GIF tải xong làm nội dung dài thêm);
  // nếu người dùng đã kéo lên đọc tin cũ thì không giật xuống.
  const isNearBottomRef = useRef(true);
  const jumpToBottomOnOpenRef = useRef(false);

  useEffect(() => {
    if (visible) {
      jumpToBottomOnOpenRef.current = true;
      isNearBottomRef.current = true;
      // Ảnh / bảng trong tin nhắn cũ có thể tải chậm: tiếp tục bám đáy thêm một chút sau khi mở
      const t = setTimeout(() => {
        jumpToBottomOnOpenRef.current = false;
      }, 1200);
      return () => clearTimeout(t);
    }
  }, [visible]);

  const handleMessagesScroll = (e: any) => {
    const { contentOffset, contentSize, layoutMeasurement } = e?.nativeEvent || {};
    if (!contentOffset || !contentSize || !layoutMeasurement) return;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    isNearBottomRef.current = distanceFromBottom < 80;
  };

  const handleMessagesContentSizeChange = () => {
    if (jumpToBottomOnOpenRef.current) {
      scrollViewRef.current?.scrollToEnd({ animated: false });
    } else if (isNearBottomRef.current) {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }
  };

  // Lắng nghe độ cao bàn phím ảo và luôn đặt lại về 0 khi ẩn bàn phím / đóng modal (tránh co chiều cao trên Android)
  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return;
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const nextHeight = Math.max(0, e?.endCoordinates?.height || 0);
      setKeyboardHeight(nextHeight);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 120);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      setKeyboardHeight(0);
    };
  }, [visible]);

  const getWelcomeText = (species: MascotSpecies) => {
    if (species === 'cat') {
      return 'Meo meo! Chào bạn nha! Mình là Mèo VIF tinh nghịch 🐱. Hôm nay bạn muốn tìm hiểu về lịch tập, thực đơn ăn uống hay bắt đầu tập luyện?';
    }
    return 'Xin chào bạn! Mình là Gấu VIF khỏe khoắn 🐻, người bạn đồng hành của bạn tại VisionFit. Hôm nay bạn muốn mình hỗ trợ về lịch tập hay dinh dưỡng nào?';
  };

  const createWelcomeMessage = (species: MascotSpecies): ChatMessage => ({
    id: 'welcome',
    sender: 'assistant',
    text: getWelcomeText(species),
    time: 'Vừa xong',
  });

  const [messages, setMessages] = useState<ChatMessage[]>([
    createWelcomeMessage(currentSpecies),
  ]);

  const resetConversationSession = (nextToken?: string | null) => {
    sessionEpochRef.current += 1;
    activeRequestIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isSendingRef.current = false;
    setIsTyping(false);
    clearInput();
    clearAssistantCache();
    setMessages([createWelcomeMessage(currentSpecies)]);
    if (nextToken !== undefined) {
      lastTokenRef.current = nextToken;
    }
  };

  // Lắng nghe sự kiện đăng xuất / đăng nhập tài khoản khác để xóa ngay hội thoại & hủy request đang chạy
  useEffect(() => {
    const handleAuthChanged = () => {
      AsyncStorage.getItem('token')
        .then((token) => resetConversationSession(token))
        .catch(() => resetConversationSession(null));
    };
    mascotEmitter.on(MASCOT_EVENTS.AUTH_SESSION_CHANGED, handleAuthChanged);
    return () => {
      mascotEmitter.off(MASCOT_EVENTS.AUTH_SESSION_CHANGED, handleAuthChanged);
    };
  }, [currentSpecies]);

  // Nếu người dùng đăng xuất / đăng nhập / chuyển sang tài khoản khác, tự động xóa lịch sử chat và cache ngữ cảnh cũ
  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    AsyncStorage.getItem('token')
      .then((token) => {
        if (!isMounted) return;
        if (lastTokenRef.current !== undefined && lastTokenRef.current !== token) {
          resetConversationSession(token);
        } else {
          lastTokenRef.current = token;
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [visible, currentSpecies]);

  const clearRecordTimer = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  const stopAllAudioAndVoice = () => {
    clearRecordTimer();
    setSpeakingMsgId(null);
    setIsListening(false);
    setIsTranscribing(false);
    setRecordSeconds(0);
    setVoiceBanner(null);
    stopTtsPlayback();
    cancelAudioRecording();
    cancelVoiceRecognition();
  };

  const handleCloseModal = () => {
    stopAllAudioAndVoice();
    onClose();
  };

  // Đăng ký lắng nghe sự kiện STT & TTS từ Native Module (US-056 & US-057)
  useEffect(() => {
    const unsub = subscribeVoiceEvents({
      onVoiceStart: () => {
        setIsListening(true);
        setVoiceBanner('Đang nghe giọng nói tiếng Việt... Nói câu hỏi của bạn.');
      },
      onVoicePartial: (partialText) => {
        if (partialText) {
          setInputText(partialText);
        }
      },
      onVoiceResult: (finalText) => {
        setIsListening(false);
        setVoiceBanner(null);
        if (finalText) {
          setInputText(finalText);
        }
      },
      onVoiceError: (_code, message) => {
        setIsListening(false);
        setVoiceBanner(message || 'Không nhận diện được giọng nói. Bạn có thể nhập văn bản.');
      },
      onVoiceEnd: () => {
        setIsListening(false);
      },
      onTtsStart: (uid) => {
        if (!visibleRef.current) {
          stopTtsPlayback();
          return;
        }
        setSpeakingMsgId(uid || null);
        triggerMascotState('speaking');
      },
      onTtsDone: (uid) => {
        setSpeakingMsgId((cur) => (cur === uid ? null : cur));
        triggerMascotState('idle');
      },
      onTtsStopped: (uid) => {
        setSpeakingMsgId((cur) => (!uid || cur === uid ? null : cur));
        triggerMascotState('idle');
      },
      onTtsInterrupted: () => {
        // Bị ngắt bởi cuộc gọi đến / mất Audio Focus / ẩn màn hình (TC_MV_18)
        setSpeakingMsgId(null);
        triggerMascotState('idle');
      },
      onTtsError: (_uid, message) => {
        setSpeakingMsgId(null);
        triggerMascotState('idle');
        if (visibleRef.current && message) {
          notify({ type: 'info', message });
        }
      },
    });
    return unsub;
  }, []);

  // Tự động dừng ngay TTS & Micro khi đóng modal hoặc app mất focus / cuộc gọi đến (TC_MV_18)
  useEffect(() => {
    if (!visible) {
      stopAllAudioAndVoice();
    }
  }, [visible]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopAllAudioAndVoice();
      }
    });
    return () => sub.remove();
  }, []);

  const finishRecordingAndTranscribe = async () => {
    clearRecordTimer();
    setIsListening(false);
    setIsTranscribing(true);
    setVoiceBanner('Đang chuyển giọng nói tiếng Việt thành văn bản...');

    try {
      const audio = await stopAudioRecording();
      if (!audio?.base64) {
        setVoiceBanner('Không ghi nhận được âm thanh. Bạn hãy bấm micro và nói rõ hơn nhé.');
        return;
      }

      if (typeof audio.peakAmplitude === 'number' && audio.peakAmplitude < 50) {
        setVoiceBanner(
          'Micro thiết bị không nhận được âm thanh (tín hiệu = 0). Trên Emulator MacBook hãy kiểm tra quyền Micro cho Android Studio / Emulator trong System Settings.'
        );
        return;
      }

      const result = await transcribeVietnameseAudio(audio.base64, audio.mimeType);
      if (!visibleRef.current) return;

      if (result.ok && result.text) {
        setInputText((prev) => (prev.trim() ? `${prev.trim()} ${result.text}` : result.text));
        setVoiceBanner(null);
      } else {
        setVoiceBanner(
          result.message || 'Không nghe rõ câu nói. Bạn hãy nói gần micro hơn rồi thử lại nhé.'
        );
      }
    } catch (e: any) {
      if (!visibleRef.current) return;
      const errMsg =
        e?.response?.data?.message ||
        e?.message ||
        'Không thể chuyển giọng nói lúc này. Bạn có thể tiếp tục nhập chữ.';
      setVoiceBanner(errMsg);
    } finally {
      setIsTranscribing(false);
      setRecordSeconds(0);
    }
  };

  const handleToggleMic = async () => {
    if (isTyping || isTranscribing) return;

    if (isListening) {
      await finishRecordingAndTranscribe();
      return;
    }

    // Dừng TTS nếu đang đọc trước khi mở Micro
    if (speakingMsgId) {
      await stopTtsPlayback();
      setSpeakingMsgId(null);
    }

    const perm = await requestMicrophonePermission();
    if (!perm.granted) {
      setVoiceBanner('Chưa có quyền Microphone — hãy bật trong Cài đặt hoặc tiếp tục nhập chữ.');
      showMicrophoneDeniedGuide(perm.deniedForever);
      return;
    }

    if (!isNativeVoiceAvailable()) {
      setVoiceBanner('Chức năng giọng nói cần bản build Android mới nhất. Bạn vẫn có thể nhập chữ bình thường.');
      return;
    }

    try {
      setRecordSeconds(0);
      await startAudioRecording();
      setIsListening(true);
      setVoiceBanner('Đang thu âm tiếng Việt (00:00)... Bấm nút đỏ khi nói xong.');
      clearRecordTimer();
      let sec = 0;
      recordTimerRef.current = setInterval(() => {
        sec += 1;
        setRecordSeconds(sec);
        const mm = String(Math.floor(sec / 60)).padStart(2, '0');
        const ss = String(sec % 60).padStart(2, '0');
        setVoiceBanner(`Đang thu âm tiếng Việt (${mm}:${ss})... Bấm nút đỏ khi nói xong.`);
        if (sec >= 20) {
          finishRecordingAndTranscribe();
        }
      }, 1000);
    } catch (e: any) {
      clearRecordTimer();
      setIsListening(false);
      setVoiceBanner(
        e?.message || 'Không thể bật micro ghi âm lúc này. Bạn có thể tiếp tục nhập chữ.'
      );
    }
  };

  const handleSpeakMessage = async (msgId: string, text: string) => {
    if (speakingMsgId === msgId) {
      await stopTtsPlayback();
      setSpeakingMsgId(null);
      triggerMascotState('idle');
      return;
    }

    if (!isNativeVoiceAvailable()) {
      notify({
        type: 'info',
        message: 'Dịch vụ đọc giọng nói tiếng Việt chưa sẵn sàng trên thiết bị này.',
      });
      return;
    }

    try {
      if (isListening) {
        await cancelVoiceRecognition();
        setIsListening(false);
      }
      setSpeakingMsgId(msgId);
      const started = await speakVietnamese(text, msgId);
      if (!started) {
        setSpeakingMsgId(null);
        notify({
          type: 'info',
          message: 'Không thể phát giọng nói lúc này. Vui lòng kiểm tra dịch vụ TTS trên thiết bị.',
        });
      }
    } catch (e: any) {
      setSpeakingMsgId(null);
      notify({
        type: 'info',
        message: e?.message || 'Dịch vụ đọc giọng nói không khả dụng lúc này.',
      });
    }
  };

  const handleToggleAutoTts = () => {
    setAutoTtsEnabled((prev) => {
      const next = !prev;
      if (!next && speakingMsgId) {
        stopTtsPlayback();
        setSpeakingMsgId(null);
        triggerMascotState('idle');
      }
      notify({
        type: 'info',
        message: next
          ? '🔊 Đã bật tự động đọc câu trả lời tiếng Việt (TTS).'
          : '🔇 Đã tắt tự động đọc giọng nói.',
      });
      return next;
    });
  };

  useEffect(() => {
    return () => {
      stopAllAudioAndVoice();
      if (justSentTimerRef.current) {
        clearTimeout(justSentTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      isSendingRef.current = false;
    };
  }, []);

  // Xử lý nút Back vật lý trên Android: đóng khung chat thay vì thoát/lùi màn hình bên dưới
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectorVisible) {
        setSelectorVisible(false);
        return true;
      }
      handleCloseModal();
      return true;
    });
    return () => sub.remove();
  }, [visible, selectorVisible, onClose]);

  // Cập nhật câu chào khi đổi linh vật (nếu chưa có tin nhắn người dùng)
  useEffect(() => {
    setMessages((prev) => {
      const hasUserMsg = prev.some((m) => m.sender === 'user');
      if (!hasUserMsg) {
        return [createWelcomeMessage(currentSpecies)];
      }
      return prev;
    });
  }, [currentSpecies]);

  const handleKeyPress = (e: any) => {
    const key = e.nativeEvent?.key;
    const isShift = Boolean(
      e.nativeEvent?.shiftKey ||
      (e.nativeEvent as any)?.modifiers?.includes?.('shift')
    );
    isShiftRef.current = isShift;

    if (key === 'Enter') {
      if (!isShift) {
        const query = inputText.trim();
        if (query && !isSendingRef.current) {
          justSentRef.current = true;
          if (justSentTimerRef.current) clearTimeout(justSentTimerRef.current);
          justSentTimerRef.current = setTimeout(() => {
            justSentRef.current = false;
          }, 80);
          clearInput();
          handleSend(query);
        }
      }
    }
  };

  const handleInputChange = (text: string) => {
    if (justSentRef.current) {
      justSentRef.current = false;
      clearInput();
      return;
    }

    const isSingleNewlineAdded =
      text.length === inputText.length + 1 &&
      (text.endsWith('\n') || text.endsWith('\r\n'));

    if (!isShiftRef.current && isSingleNewlineAdded) {
      const trimmed = text.replace(/[\r\n]+$/, '').trim();
      clearInput();
      if (trimmed && !isSendingRef.current) {
        handleSend(trimmed);
      }
      return;
    }

    if (text === '\n' || text === '\r\n') {
      clearInput();
      return;
    }

    setInputText(text);
    isShiftRef.current = false;
  };

  const handleSend = async (customQuery?: string) => {
    const textToSend = (customQuery ?? inputText).trim();
    if (!textToSend || isSendingRef.current || isTyping) return;

    isSendingRef.current = true;
    clearInput();
    setAutoNav(null); // Người dùng hỏi tiếp -> hủy tự chuyển trang đang chờ

    // Xác minh lại token ngay trước khi gửi để tuyệt đối không gửi kèm lịch sử của tài khoản trước
    let sessionWasReset = false;
    try {
      const currentToken = await AsyncStorage.getItem('token');
      if (lastTokenRef.current !== undefined && lastTokenRef.current !== currentToken) {
        sessionEpochRef.current += 1;
        clearAssistantCache();
        lastTokenRef.current = currentToken;
        sessionWasReset = true;
      } else if (lastTokenRef.current === undefined) {
        lastTokenRef.current = currentToken;
      }
    } catch (_) {}

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: textToSend,
      time: nowTime,
    };

    const requestEpoch = sessionEpochRef.current;
    const requestId = ++activeRequestIdRef.current;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortControllerRef.current = controller;

    const historyPayload = sessionWasReset
      ? []
      : messages
          .filter((m) => m.id !== 'welcome' && m.source !== 'service_error')
          .slice(-8)
          .map((m) => ({
            sender: m.sender,
            text: m.text,
          }));

    setMessages((prev) =>
      sessionWasReset ? [createWelcomeMessage(currentSpecies), userMsg] : [...prev, userMsg]
    );
    setIsTyping(true);
    triggerMascotState('thinking');

    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);

    try {
      const res = await getAIResponse(textToSend, currentSpecies, historyPayload, controller?.signal);
      // Bỏ qua phản hồi cũ nếu người dùng đã đăng xuất / đổi tài khoản trong lúc chờ API
      if (res.canceled || sessionEpochRef.current !== requestEpoch || activeRequestIdRef.current !== requestId) {
        return;
      }

      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'assistant',
        text: res.answer,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        intent: res.intent,
        action: res.action || null,
        autoNavigate: res.autoNavigate === true,
        source: res.source,
        retryable: !res.ok && res.retryable !== false,
        retryQuery: !res.ok ? textToSend : undefined,
      };
      setMessages((prev) => [...prev, aiMsg]);
      if (autoTtsRef.current && visibleRef.current && res.answer && isNativeVoiceAvailable()) {
        speakVietnamese(res.answer, aiMsg.id)
          .then((ok) => {
            if (ok && visibleRef.current) {
              setSpeakingMsgId(aiMsg.id);
            }
          })
          .catch(() => {});
      }
      if (aiMsg.autoNavigate && aiMsg.action?.type) {
        setAutoNav({ msgId: aiMsg.id, type: aiMsg.action.type, secondsLeft: AUTO_NAVIGATE_SECONDS });
      }

      // Biểu cảm linh vật theo ngữ cảnh phân tích từ AI
      const emotion = res.emotion || 'explaining';
      if (emotion === 'encouraging' || emotion === 'celebrating') {
        triggerMascotState('celebrating', 4500);
      } else if (emotion === 'caring' || emotion === 'apologetic') {
        triggerMascotState('error', 3500);
      } else {
        triggerMascotState('speaking', 4000);
      }

      // Nhắc nhở uống nước: Bật / tắt thật sự timer trong FloatingMascotWidget
      if (res.action?.type === 'SET_WATER_REMINDER') {
        const isEnabled =
          res.action.params?.enabled !== false &&
          (res.action as any).enabled !== false;
        const intervalHours =
          Number(res.action.params?.interval_hours || (res.action as any).interval_hours) || 2;

        triggerWaterReminderSetting(isEnabled, intervalHours);
        notify({
          type: isEnabled ? 'success' : 'info',
          message: isEnabled
            ? `💧 Đã bật nhắc uống nước mỗi ${intervalHours} tiếng một lần!`
            : '🔕 Đã tắt tính năng nhắc uống nước.',
        });
        triggerMascotState('speaking', 3500);
      }
    } catch (e) {
      if (sessionEpochRef.current !== requestEpoch || activeRequestIdRef.current !== requestId) {
        return;
      }
      const errorMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'assistant',
        text: 'Có chút trục trặc khi kết nối, bạn thử hỏi lại mình nhé!',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        source: 'service_error',
        retryable: true,
        retryQuery: textToSend,
      };
      setMessages((prev) => [...prev, errorMsg]);
      triggerMascotState('error', 3500);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (activeRequestIdRef.current === requestId) {
        isSendingRef.current = false;
        setIsTyping(false);
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 100);
      }
    }
  };

  const headerMascotImg = getMascotImage(currentSpecies, currentStage);

  // Render đoạn text hỗ trợ in đậm **bold**, in nghiêng *italic* và mã nội tuyến `code` (dùng cho cả bóng chat và ô bảng)
  const renderInlineBoldText = (text: string, baseStyle: any, boldColor: string = COLORS.textDark) => {
    const tokens = parseInlineMarkdown(text);
    return (
      <Text style={baseStyle}>
        {tokens.map((tok, idx) => {
          if (tok.type === 'bold') {
            return (
              <Text key={idx} style={{ fontWeight: '700', color: boldColor }}>
                {tok.content}
              </Text>
            );
          }
          if (tok.type === 'italic') {
            return (
              <Text key={idx} style={{ fontStyle: 'italic' }}>
                {tok.content}
              </Text>
            );
          }
          if (tok.type === 'code') {
            return (
              <Text key={idx} style={styles.inlineCode}>
                {tok.content}
              </Text>
            );
          }
          if (tok.type === 'link') {
            return (
              <Text
                key={idx}
                style={styles.inlineLink}
                accessibilityRole="link"
                onPress={() => {
                  Linking.openURL(tok.url).catch(() => {});
                }}
              >
                {tok.content}
              </Text>
            );
          }
          return <React.Fragment key={idx}>{tok.content}</React.Fragment>;
        })}
      </Text>
    );
  };

  // Tính độ rộng đồng nhất cho từng cột của bảng Markdown để mọi dòng thẳng tắp với tiêu đề
  const computeColumnWidths = (headers: string[], rows: string[][]): number[] => {
    const colCount = headers.length;
    const widths = Array.from({ length: colCount }, (_, colIdx) => {
      const headerLen = stripInlineMarkdown(headers[colIdx] || '').length;
      const maxCellLen = rows.reduce((max, row) => {
        const clean = stripInlineMarkdown(row[colIdx] || '');
        return Math.max(max, clean.length);
      }, 0);
      const longest = Math.max(headerLen, maxCellLen);

      const headerLower = (headers[colIdx] || '').toLowerCase();
      if (colIdx === 0 && (headerLower === 'stt' || headerLower === '#')) {
        return 44;
      }
      if (colIdx === 0 && (headerLower.includes('bữa') || headerLower === 'bua')) {
        return Math.max(68, Math.min(88, longest * 7.5 + 22));
      }
      if (headerLower === 'pt' || headerLower === 'giờ') {
        return Math.max(66, Math.min(92, longest * 7.2 + 20));
      }
      // Ước lượng hợp lý theo độ dài ký tự, giữ gọn gàng trên màn hình mobile
      const estimated = Math.round(longest * 6.8 + 20);
      const minW = colIdx === 0 ? 72 : 68;
      const maxW = colCount <= 3 ? 148 : 145;
      return Math.max(minW, Math.min(maxW, estimated));
    });

    // Nếu bảng ít cột (2 cột) hẹp hơn 240px -> phóng tỷ lệ nhẹ để vừa vặn khung, không dư khoảng trắng
    const sum = widths.reduce((a, b) => a + b, 0);
    if (sum > 0 && sum < 240) {
      const ratio = 240 / sum;
      return widths.map((w) => Math.round(w * ratio));
    }
    return widths;
  };

  const renderFormattedAiMessage = (rawText: string) => {
    if (!rawText) return null;
    const lines = rawText.split('\n');
    const elements: React.ReactNode[] = [];
    let i = 0;

    const isPipeRow = (l: string) => {
      const t = l.trim();
      return t.includes('|') && (t.startsWith('|') || t.endsWith('|') || t.split('|').length >= 3);
    };
    const isSepRow = (l: string) => {
      const t = l.trim();
      return t.includes('|') && /^\|?[\s:\-+|]+\|?$/.test(t) && t.includes('-');
    };

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Kiểm tra Bảng Markdown
      if (isPipeRow(trimmed)) {
        let sepIdx = -1;
        for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
          if (!lines[j].trim()) continue;
          if (isSepRow(lines[j].trim())) {
            sepIdx = j;
            break;
          }
          break;
        }

        if (sepIdx !== -1) {
          const rawHeader = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
          const cleanHeader = rawHeader.endsWith('|') ? rawHeader.slice(0, -1) : rawHeader;
          const headers = cleanHeader.split('|').map((c) => stripInlineMarkdown(c.trim()));

          i = sepIdx + 1;
          const rows: string[][] = [];
          while (i < lines.length) {
            const rowTrim = lines[i].trim();
            if (!rowTrim) {
              i++;
              continue;
            }
            if (isPipeRow(rowTrim) && !isSepRow(rowTrim)) {
              const rawRow = rowTrim.startsWith('|') ? rowTrim.slice(1) : rowTrim;
              const cleanRow = rawRow.endsWith('|') ? rawRow.slice(0, -1) : rawRow;
              const rawCells = cleanRow.split('|').map((c) => c.trim());
              // Chuẩn hóa số cột của từng dòng khớp chính xác với headers
              const normalizedCells = Array.from({ length: headers.length }, (_, idx) => rawCells[idx] ?? '—');
              rows.push(normalizedCells);
              i++;
            } else {
              break;
            }
          }

          const colWidths = computeColumnWidths(headers, rows);
          const totalWidth = colWidths.reduce((sum, w) => sum + w, 0);

          elements.push(
            <View key={`tbl-${i}`} style={styles.tableWrapper}>
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator={true}
                contentContainerStyle={styles.tableScrollContent}
              >
                <View style={[styles.tableBox, { width: totalWidth }]}>
                  <View style={styles.tableHeaderRow}>
                    {headers.map((h, hIdx) => (
                      <View
                        key={`th-${hIdx}`}
                        style={[
                          styles.tableThCell,
                          { width: colWidths[hIdx] },
                          hIdx === headers.length - 1 && styles.tableLastCol,
                        ]}
                      >
                        <Text style={styles.tableThText} numberOfLines={2}>
                          {h}
                        </Text>
                      </View>
                    ))}
                  </View>
                  {rows.map((row, rIdx) => (
                    <View
                      key={`tr-${rIdx}`}
                      style={[
                        styles.tableTrRow,
                        rIdx % 2 === 1 && styles.tableTrEven,
                        rIdx === rows.length - 1 && styles.tableLastRow,
                      ]}
                    >
                      {row.map((cell, cIdx) => {
                        const plainCell = stripInlineMarkdown(cell);
                        const isNumericCell = /^(\d+([.,]\d+)?\s*(kcal|g|kg|cm|buổi|hiệp|reps)?|—)$/i.test(plainCell);
                        return (
                          <View
                            key={`td-${cIdx}`}
                            style={[
                              styles.tableTdCell,
                              { width: colWidths[cIdx] },
                              cIdx === headers.length - 1 && styles.tableLastCol,
                            ]}
                          >
                            {renderInlineBoldText(
                              cell,
                              [
                                styles.tableTdText,
                                cIdx === 0 && styles.tableTdFirstText,
                                isNumericCell && styles.tableTdNumText,
                              ],
                              cIdx === 0 ? COLORS.primary : COLORS.textDark
                            )}
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          );
          continue;
        }
      }

      // 1. Phân cách ngang: '---', '***'
      if (/^[-*_]{3,}$/.test(trimmed)) {
        elements.push(<View key={`div-${i}`} style={styles.dividerLine} />);
        i++;
        continue;
      }

      // 2. Tiêu đề Markdown: '# ', '## ', '### '
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const cleanText = headingMatch[2].replace(/\*\*/g, '');
        elements.push(
          <View key={`h-${i}`} style={styles.headingBadge}>
            <Text style={styles.headingBadgeText}>- {cleanText}</Text>
          </View>
        );
        i++;
        continue;
      }

      // 3. Tiêu đề đóng khung dạng 【 TIÊU ĐỀ 】
      if (trimmed.startsWith('【') && trimmed.endsWith('】')) {
        elements.push(
          <View key={`badge-${i}`} style={styles.headingBadge}>
            <Text style={styles.headingBadgeText}>{trimmed}</Text>
          </View>
        );
        i++;
        continue;
      }

      // 3.5. Hình ảnh Markdown: ![alt](url)
      const imgMatch = trimmed.match(/^!\[(.*?)\]\((https?:\/\/[^\s)]+)\)$/);
      if (imgMatch) {
        const altText = imgMatch[1];
        const imgUrl = imgMatch[2];
        elements.push(
          <View key={`img-${i}`} style={styles.imageWrapper}>
            <Image
              source={{ uri: imgUrl }}
              style={styles.chatInlineImage}
              resizeMode="cover"
            />
            {altText ? <Text style={styles.chatImageCaption}>{altText}</Text> : null}
          </View>
        );
        i++;
        continue;
      }

      // 4. Dòng thông thường (hỗ trợ **in đậm** inline)
      if (!trimmed) {
        elements.push(<View key={`sp-${i}`} style={{ height: 4 }} />);
      } else {
        elements.push(
          <View key={`txt-${i}`}>
            {renderInlineBoldText(line, [styles.bubbleText, styles.bubbleTextAi])}
          </View>
        );
      }
      i++;
    }

    return elements;
  };

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <View
        style={[
          styles.modalContainer,
          keyboardHeight > 0 && { paddingBottom: keyboardHeight },
        ]}
      >
        {/* HEADER CHATBOX */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.mascotAvatarBox}>
              <MascotVectorRig
                species={currentSpecies}
                stage={currentStage}
                state={isTyping ? 'thinking' : speakingMsgId ? 'speaking' : 'idle'}
                paused={!visible || selectorVisible}
                width={46}
                height={54}
              />
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.headerTitle}>
                {currentSpecies === 'bear' ? 'Gấu VIF Assistant' : 'Mèo VIF Assistant'}
              </Text>
              <Text style={styles.headerSubtitle}>
                {currentStage === 'champion'
                  ? 'Cấp 4 (Quán quân 🏆)'
                  : currentStage === 'strong'
                  ? 'Cấp 3 (Mạnh mẽ 💪)'
                  : currentStage === 'active'
                  ? 'Cấp 2 (Năng động ⚡)'
                  : 'Cấp 1 (Khởi đầu 🌱)'}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.ttsToggleBtn, autoTtsEnabled && styles.ttsToggleBtnActive]}
              onPress={handleToggleAutoTts}
              activeOpacity={0.75}
              accessibilityLabel={autoTtsEnabled ? 'Tắt tự động đọc giọng nói' : 'Bật tự động đọc giọng nói'}
            >
              <Ionicons
                name={autoTtsEnabled ? 'volume-high' : 'volume-mute-outline'}
                size={18}
                color={autoTtsEnabled ? '#FFFFFF' : COLORS.primary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.bearBtn}
              onPress={() => setSelectorVisible(true)}
              activeOpacity={0.8}
              accessibilityLabel="Chọn linh vật và xem 4 cấp độ"
            >
              <Image
                source={
                  currentSpecies === 'cat'
                    ? require('../../assets/mascot/cat_starter.png')
                    : require('../../assets/mascot/bear_starter.png')
                }
                style={styles.bearBtnImg}
                resizeMode="contain"
              />
              <Text style={styles.bearBtnText}>Đổi Mascot</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={handleCloseModal}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={20} color={COLORS.textDark} />
            </TouchableOpacity>
          </View>
        </View>

        {/* DANH SÁCH TIN NHẮN */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onScroll={handleMessagesScroll}
          scrollEventThrottle={100}
          onContentSizeChange={handleMessagesContentSizeChange}
        >
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            const actionType = !isUser && msg.id !== 'welcome' ? msg.action?.type : null;

            const actionLabels: Record<string, string> = {
              NAVIGATE_REGISTER_PROGRAM: '📋 Đăng ký chương trình tập ➔',
              NAVIGATE_BODY_METRICS: '📊 Cập nhật chỉ số cơ thể ➔',
              NAVIGATE_REGISTER_PACKAGE: '🎟 Đăng ký gói tập ngay ➔',
              NAVIGATE_WORKOUT: '🏋️ Mở Kế hoạch tập ngay ➔',
            };
            const actionButtonConfig =
              actionType && actionLabels[actionType]
                ? { label: actionLabels[actionType], onPress: () => runNavigationAction(actionType) }
                : null;
            const countdown = autoNav && autoNav.msgId === msg.id ? autoNav.secondsLeft : null;

            return (
              <View
                key={msg.id}
                style={[
                  styles.messageRow,
                  isUser ? styles.messageRowUser : styles.messageRowAi,
                ]}
              >
                {!isUser && (
                  <Image
                    source={headerMascotImg}
                    style={styles.smallAvatar}
                    resizeMode="contain"
                  />
                )}
                <View
                  style={[
                    styles.bubble,
                    isUser ? styles.bubbleUser : styles.bubbleAi,
                  ]}
                >
                  {isUser ? (
                    <Text style={[styles.bubbleText, styles.bubbleTextUser]}>
                      {msg.text}
                    </Text>
                  ) : (
                    <>
                      {renderFormattedAiMessage(msg.text)}
                      {actionButtonConfig && (
                        <TouchableOpacity
                          style={styles.workoutActionBtn}
                          onPress={actionButtonConfig.onPress}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.workoutActionBtnText}>
                            {actionButtonConfig.label}
                          </Text>
                        </TouchableOpacity>
                      )}
                      {actionButtonConfig && countdown !== null && (
                        <View style={styles.autoNavRow}>
                          <Text style={styles.autoNavText}>
                            Tự chuyển trang sau {countdown}s…
                          </Text>
                          <TouchableOpacity
                            onPress={() => setAutoNav(null)}
                            accessibilityRole="button"
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Text style={styles.autoNavCancel}>Ở lại</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                      {msg.retryable && msg.retryQuery && (
                        <TouchableOpacity
                          style={styles.workoutActionBtn}
                          onPress={() => handleSend(msg.retryQuery)}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.workoutActionBtnText}>
                            🔄 Thử lại câu hỏi này
                          </Text>
                        </TouchableOpacity>
                      )}
                    </>
                  )}
                  <View style={styles.msgFooterRow}>
                    <Text
                      style={[
                        styles.msgTime,
                        isUser ? styles.msgTimeUser : styles.msgTimeAi,
                      ]}
                    >
                      {msg.time}
                    </Text>
                    {!isUser && (
                      <TouchableOpacity
                        style={[
                          styles.speakBubbleBtn,
                          speakingMsgId === msg.id && styles.speakBubbleBtnActive,
                        ]}
                        onPress={() => handleSpeakMessage(msg.id, msg.text)}
                        activeOpacity={0.75}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityLabel={
                          speakingMsgId === msg.id ? 'Dừng đọc giọng nói' : 'Đọc câu trả lời bằng giọng nói'
                        }
                      >
                        <Ionicons
                          name={speakingMsgId === msg.id ? 'stop-circle' : 'volume-medium-outline'}
                          size={14}
                          color={speakingMsgId === msg.id ? '#FFFFFF' : COLORS.primary}
                        />
                        <Text
                          style={[
                            styles.speakBubbleBtnText,
                            speakingMsgId === msg.id && styles.speakBubbleBtnTextActive,
                          ]}
                        >
                          {speakingMsgId === msg.id ? 'Dừng' : 'Nghe'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            );
          })}

          {isTyping && (
            <View style={[styles.messageRow, styles.messageRowAi]}>
              <Image
                source={headerMascotImg}
                style={styles.smallAvatar}
                resizeMode="contain"
              />
              <View style={[styles.bubble, styles.bubbleAi, styles.typingBubble]}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.typingText}>VIF đang suy nghĩ...</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* GỢI Ý CÂU HỎI NHANH */}
        <View style={styles.suggestionsContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.suggestionsScroll}
          >
            {QUICK_SUGGESTIONS.map((s, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.suggestPill}
                onPress={() => handleSend(s.query)}
                disabled={isTyping}
                activeOpacity={0.7}
              >
                <Text style={styles.suggestPillText}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* THANH TRẠNG THÁI NHẬP GIỌNG NÓI (STT) */}
        {(isListening || isTranscribing || voiceBanner) && (
          <View style={[styles.voiceStatusBar, isListening && styles.voiceStatusBarActive]}>
            {isTranscribing ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons
                name={isListening ? 'radio-button-on' : 'information-circle-outline'}
                size={15}
                color={isListening ? '#DC2626' : COLORS.primary}
              />
            )}
            <Text style={styles.voiceStatusText} numberOfLines={2}>
              {voiceBanner || `Đang thu âm tiếng Việt (${recordSeconds}s)...`}
            </Text>
            {!isTranscribing && (
              <TouchableOpacity
                onPress={() => {
                  if (isListening) {
                    clearRecordTimer();
                    cancelAudioRecording();
                    setIsListening(false);
                    setRecordSeconds(0);
                  }
                  setVoiceBanner(null);
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Ionicons name="close" size={16} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* KHUNG NHẬP CÂU HỎI */}
        <View style={styles.composerContainer}>
          <TouchableOpacity
            style={[
              styles.micBtn,
              isListening && styles.micBtnListening,
              (isTyping || isTranscribing) && styles.micBtnDisabled,
            ]}
            onPress={handleToggleMic}
            disabled={isTyping || isTranscribing}
            activeOpacity={0.8}
            accessibilityLabel={isListening ? 'Dừng thu giọng nói' : 'Nhập câu hỏi bằng giọng nói'}
          >
            {isTranscribing ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons
                name={isListening ? 'stop' : 'mic-outline'}
                size={20}
                color={isListening ? '#FFFFFF' : COLORS.primary}
              />
            )}
          </TouchableOpacity>

          <TextInput
            ref={inputRef}
            style={styles.input}
            placeholder={
              isListening ? 'Đang nghe giọng nói tiếng Việt...' : 'Hỏi VIF điều bạn đang quan tâm...'
            }
            placeholderTextColor={COLORS.textMuted}
            value={inputText}
            onChangeText={handleInputChange}
            onKeyPress={handleKeyPress}
            blurOnSubmit={false}
            multiline
            maxLength={500}
            returnKeyType="send"
            onFocus={() => {
              setTimeout(() => {
                scrollViewRef.current?.scrollToEnd({ animated: true });
              }, 120);
            }}
            onBlur={() => {
              setKeyboardHeight(0);
            }}
            onEndEditing={() => {
              setKeyboardHeight(0);
            }}
            onSubmitEditing={() => handleSend()}
          />
          <TouchableOpacity
            style={[
              styles.sendBtn,
              (!inputText.trim() || isTyping) && styles.sendBtnDisabled,
            ]}
            onPress={() => handleSend()}
            disabled={!inputText.trim() || isTyping}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* MODAL CHỌN LINH VẬT GẤU HOẶC MÈO & 4 CẤP ĐỘ */}
      <MascotSelectorModal
        visible={selectorVisible}
        currentSpecies={currentSpecies}
        onClose={() => setSelectorVisible(false)}
        onSelect={(newSpecies) => {
          onSpeciesChange(newSpecies);
        }}
        onStageChange={onStageChange}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    zIndex: 999999,
    elevation: 999999,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    marginTop: Platform.OS === 'ios' ? 54 : 36,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    ...SHADOWS.card,
  },
  keyboardWrap: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF4F6',
    backgroundColor: '#FFFFFF',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  mascotAvatarBox: {
    width: 44,
    height: 48,
    marginRight: 10,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mascotAvatar: {
    width: '100%',
    height: '100%',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.textDark,
  },
  headerSubtitle: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF4F6',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D4E6EB',
    gap: 4,
  },
  bearBtnImg: {
    width: 22,
    height: 22,
  },
  bearBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F0F5F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesContainer: {
    flex: 1,
    backgroundColor: '#F8FCFB',
  },
  messagesContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowUser: {
    justifyContent: 'flex-end',
  },
  messageRowAi: {
    justifyContent: 'flex-start',
  },
  smallAvatar: {
    width: 30,
    height: 36,
  },
  bubble: {
    maxWidth: '84%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  bubbleUser: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 4,
  },
  inlineCode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12.5,
    backgroundColor: '#EAF3F5',
    color: COLORS.primary,
  },
  bubbleAi: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E6EFF1',
    ...SHADOWS.small,
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  bubbleTextUser: {
    color: '#FFFFFF',
  },
  bubbleTextAi: {
    color: COLORS.textDark,
  },
  headingBadge: {
    backgroundColor: '#EAF5F2',
    borderLeftWidth: 3.5,
    borderLeftColor: COLORS.primary,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginVertical: 4,
  },
  headingBadgeText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  subheadingText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803D',
    marginTop: 6,
    marginBottom: 2,
  },
  dividerLine: {
    height: 1,
    backgroundColor: '#E6EFF1',
    marginVertical: 6,
  },
  msgTime: {
    fontSize: 9.5,
    marginTop: 4,
  },
  msgTimeUser: {
    color: 'rgba(255, 255, 255, 0.75)',
    textAlign: 'right',
  },
  msgTimeAi: {
    color: COLORS.textMuted,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  typingText: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  suggestionsContainer: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0F5F6',
  },
  suggestionsScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  suggestPill: {
    backgroundColor: '#F0F7F8',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2EEF0',
  },
  suggestPillText: {
    fontSize: 11.5,
    color: COLORS.primary,
    fontWeight: '600',
  },
  composerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 34 : 26,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEF4F6',
    gap: 10,
  },
  tableWrapper: {
    marginVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D8E8E4',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  tableScrollContent: {
    flexGrow: 1,
  },
  tableBox: {
    alignSelf: 'flex-start',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.primary,
    borderBottomWidth: 1.5,
    borderBottomColor: '#0E6642',
  },
  tableThCell: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 0.5,
    borderRightColor: 'rgba(255, 255, 255, 0.25)',
  },
  tableThText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  tableTrRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#E6EFF1',
    backgroundColor: '#FFFFFF',
  },
  tableTrEven: {
    backgroundColor: '#F8FCFA',
  },
  tableLastRow: {
    borderBottomWidth: 0,
  },
  tableLastCol: {
    borderRightWidth: 0,
  },
  tableTdCell: {
    paddingHorizontal: 8,
    paddingVertical: 7,
    justifyContent: 'center',
    borderRightWidth: 0.5,
    borderRightColor: '#EDF3F1',
  },
  tableTdText: {
    color: COLORS.textDark,
    fontSize: 12,
    lineHeight: 16,
  },
  tableTdFirstText: {
    fontWeight: '600',
    color: COLORS.primary,
  },
  tableTdNumText: {
    textAlign: 'center',
    fontWeight: '600',
  },
  workoutActionBtn: {
    marginTop: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
  },
  workoutActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    flex: 1,
    backgroundColor: '#F4F8F9',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textDark,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: '#E2EEF0',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.small,
  },
  sendBtnDisabled: {
    backgroundColor: '#B5CCD2',
    elevation: 0,
    shadowOpacity: 0,
  },
  imageWrapper: {
    marginVertical: 8,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    width: '100%',
  },
  chatInlineImage: {
    width: '100%',
    height: 180,
    borderRadius: 14,
  },
  chatImageCaption: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 4,
    fontStyle: 'italic',
  },
  inlineLink: {
    color: COLORS.accentBlue,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  autoNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingHorizontal: 4,
  },
  autoNavText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  autoNavCancel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.accentRed,
  },
  ttsToggleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EBF7F8',
    borderWidth: 1,
    borderColor: '#CBE7EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ttsToggleBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  msgFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 8,
  },
  speakBubbleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#EBF7F8',
  },
  speakBubbleBtnActive: {
    backgroundColor: '#DC2626',
  },
  speakBubbleBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  speakBubbleBtnTextActive: {
    color: '#FFFFFF',
  },
  voiceStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#F0F9FA',
    borderWidth: 1,
    borderColor: '#CBE7EA',
  },
  voiceStatusBarActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  voiceStatusText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textDark,
    fontWeight: '600',
  },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EBF7F8',
    borderWidth: 1,
    borderColor: '#CBE7EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnListening: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  micBtnDisabled: {
    opacity: 0.5,
  },
});

export default MascotChatModal;
