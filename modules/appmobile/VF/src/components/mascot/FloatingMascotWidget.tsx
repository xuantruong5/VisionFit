import React, { Component, useState, useEffect, useRef, ReactNode, ErrorInfo } from 'react';
import {
  View,
  Text,
  Image,
  Animated,
  PanResponder,
  Dimensions,
  StyleSheet,
  TouchableOpacity,
  DeviceEventEmitter,
  LogBox,
} from 'react-native';

LogBox.ignoreLogs([
  "Style property 'bottom' is not supported",
  "Style property 'left' is not supported",
  "Attempting to run JS driven animation",
]);
import { MascotSpecies, MascotStage, MascotState } from './types';
import { MascotVectorRig } from './MascotVectorRig';
import { MascotChatModal } from './MascotChatModal';
import { mascotEmitter, MASCOT_EVENTS, WATER_REMINDER_STORAGE_KEY } from './mascotEvents';
import { getMascotPeekingImage } from './mascotImages';
import { getStoredSpecies, subscribeSpeciesChange } from './mascotStorage';
import { getProgressionData, recordWorkoutSession } from './mascotProgression';
import { getScreenMood, pickWaterReminderMessage } from './mascotScreenMood';
import { navigationRef } from '../../general/rootNavigation';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Error Boundary bảo vệ ứng dụng chính (100% không bao giờ crash app)
interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class MascotErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn('[VisionFit Mascot] Đã ngăn lỗi mascot ảnh hưởng app chính:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

export interface MascotProps {
  species?: MascotSpecies;
  stage?: MascotStage;
}

export const FloatingMascotWidget: React.FC<MascotProps> = ({
  species,
  stage,
}) => {
  return (
    <MascotErrorBoundary>
      <MascotInner species={species} stage={stage} />
    </MascotErrorBoundary>
  );
};

const WIDGET_WIDTH = 75;
const WIDGET_HEIGHT = 90;
const MIN_BOTTOM_OFFSET = 75; // Luôn cách đáy tối thiểu 75px để KHÔNG BAO GIỜ đè lên Bottom Navigation Bar
const EDGE_PEEK_THRESHOLD = 20; // Khoảng cách <= 20px tới mép viền sẽ kích hoạt chế độ Núp mép màn hình

const MascotInner: React.FC<MascotProps> = ({
  species,
  stage,
}) => {
  const [screen, setScreen] = useState(Dimensions.get('window'));
  const screenRef = useRef(screen);
  const drinkRevertTimerRef = useRef<any>(null);
  const [currentSpecies, setCurrentSpecies] = useState<MascotSpecies>(species || 'bear');
  const [currentStage, setCurrentStage] = useState<MascotStage>(stage || 'starter');

  // Trạng thái hoạt cảnh: Mặc định luôn ở trạng thái 'idle' nhún nhảy thể thao tại chỗ
  const [currentState, setCurrentState] = useState<MascotState>('idle');
  const currentStateRef = useRef<MascotState>('idle');
  currentStateRef.current = currentState;
  const [isChatVisible, setIsChatVisible] = useState(false);

  // Bong bóng lời nói: câu nhắc uống nước (luân phiên) hoặc câu theo màn hình đang mở
  const [drinkMessage, setDrinkMessage] = useState('💧 Uống nước đi!');
  const [moodMessage, setMoodMessage] = useState<string | null>(null);
  const moodTimerRef = useRef<any>(null);

  // CHẾ ĐỘ NÚP MÉP MÀN HÌNH (EDGE PEEKING / DOCKED MODE)
  const [isPeeking, setIsPeeking] = useState(false);
  const [peekingSide, setPeekingSide] = useState<'left' | 'right' | null>(null);
  const isPeekingRef = useRef(false);
  const peekingSideRef = useRef<'left' | 'right' | null>(null);

  // Tọa độ vị trí bám ngón tay 1:1, khởi đầu ngay ngắn trên thanh Bottom Nav (85px)
  const panX = useRef(new Animated.Value(50)).current;
  const panY = useRef(new Animated.Value(85)).current;
  const currentXRef = useRef(50);
  const currentYRef = useRef(85);

  const dragLiftAnim = useRef(new Animated.Value(1)).current; // Nhấc nhẹ khi kéo
  const bubbleScale = useRef(new Animated.Value(0)).current;  // Bong bóng uống nước

  const dockSnapAnim = useRef(new Animated.Value(1)).current;

  const dragOffsetRef = useRef({
    touchX: 0,
    touchY: 0,
    startX: 50,
    startY: 85,
    wasPeeking: false,
    peekingSide: null as 'left' | 'right' | null,
  });

  // Theo dõi giá trị panX, panY liên tục không gây re-render
  useEffect(() => {
    const idX = panX.addListener(({ value }) => {
      currentXRef.current = value;
    });
    const idY = panY.addListener(({ value }) => {
      currentYRef.current = value;
    });
    return () => {
      panX.removeListener(idX);
      panY.removeListener(idY);
    };
  }, [panX, panY]);

  // Nạp species từ AsyncStorage và lắng nghe thay đổi tự động
  useEffect(() => {
    let isMounted = true;
    if (!species) {
      getStoredSpecies().then((stored) => {
        if (isMounted && stored) {
          setCurrentSpecies(stored);
        }
      });
    }

    const unsubSpecies = subscribeSpeciesChange((newSpecies) => {
      if (isMounted) {
        setCurrentSpecies(newSpecies);
      }
    });

    return () => {
      isMounted = false;
      unsubSpecies();
    };
  }, [species]);

  // Cập nhật khi props thay đổi
  useEffect(() => {
    if (species) {
      setCurrentSpecies(species);
    }
  }, [species]);

  useEffect(() => {
    if (stage) {
      setCurrentStage(stage);
      return;
    }
    let isMounted = true;
    getProgressionData()
      .then((prog) => {
        if (isMounted && prog?.currentStage) {
          setCurrentStage(prog.currentStage);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [stage]);

  // LẮNG NGHE SỰ KIỆN TỪ TOÀN BỘ ỨNG DỤNG
  useEffect(() => {
    let revertTimer: any;

    const handleSetState = (newState: MascotState, durationMs?: number) => {
      clearTimeout(revertTimer);
      setCurrentState(newState);

      if (newState === 'drinking') {
        setDrinkMessage(pickWaterReminderMessage());
        bubbleScale.setValue(0.3);
        Animated.spring(bubbleScale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: false }).start();
      }

      if (durationMs && durationMs > 0) {
        revertTimer = setTimeout(() => {
          if (newState === 'drinking') {
            Animated.timing(bubbleScale, { toValue: 0, duration: 250, useNativeDriver: false }).start(() => {
              setCurrentState('idle');
            });
          } else {
            setCurrentState('idle');
          }
        }, durationMs);
      }
    };

    const handleAuthReset = () => {
      clearTimeout(revertTimer);
      if (drinkRevertTimerRef.current) {
        clearTimeout(drinkRevertTimerRef.current);
      }
      setCurrentState('idle');
    };

    mascotEmitter.on(MASCOT_EVENTS.SET_STATE, handleSetState);
    mascotEmitter.on(MASCOT_EVENTS.SET_SPECIES, setCurrentSpecies);
    mascotEmitter.on(MASCOT_EVENTS.SET_STAGE, setCurrentStage);
    mascotEmitter.on(MASCOT_EVENTS.AUTH_SESSION_CHANGED, handleAuthReset);

    // Lắng nghe sự kiện bài tập
    const workoutTrainSub = DeviceEventEmitter.addListener(
      'workout-training-change',
      (running: boolean) => {
        if (running) {
          handleSetState('training');
        } else {
          handleSetState('stretching', 4000);
        }
      }
    );

    const workoutFinishSub = DeviceEventEmitter.addListener(
      'workout-session-finish',
      () => {
        handleSetState('celebrating', 8000);
        recordWorkoutSession()
          .then((updated) => {
            if (updated?.currentStage) {
              setCurrentStage(updated.currentStage);
            }
          })
          .catch(() => {});
      }
    );

    return () => {
      clearTimeout(revertTimer);
      mascotEmitter.off(MASCOT_EVENTS.SET_STATE, handleSetState);
      mascotEmitter.off(MASCOT_EVENTS.SET_SPECIES, setCurrentSpecies);
      mascotEmitter.off(MASCOT_EVENTS.SET_STAGE, setCurrentStage);
      mascotEmitter.off(MASCOT_EVENTS.AUTH_SESSION_CHANGED, handleAuthReset);
      workoutTrainSub.remove();
      workoutFinishSub.remove();
    };
  }, [bubbleScale]);

  // Lắng nghe thay đổi kích thước màn hình
  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }: { window: any }) => {
      screenRef.current = window;
      setScreen(window);
    });
    return () => {
      sub?.remove?.();
      if (drinkRevertTimerRef.current) {
        clearTimeout(drinkRevertTimerRef.current);
      }
    };
  }, []);

  // NHẮC UỐNG NƯỚC MỖI 2 TIẾNG (7200s) - Lưu bền vững vào AsyncStorage và bật/tắt động từ AI Chatbot
  const [waterReminderEnabled, setWaterReminderEnabled] = useState(true);
  const [waterIntervalHours, setWaterIntervalHours] = useState(2);
  const isChatVisibleRef = useRef(false);

  useEffect(() => {
    isChatVisibleRef.current = isChatVisible;
  }, [isChatVisible]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(WATER_REMINDER_STORAGE_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw);
        if (typeof parsed?.enabled === 'boolean') {
          setWaterReminderEnabled(parsed.enabled);
        }
        if (typeof parsed?.intervalHours === 'number' && parsed.intervalHours > 0) {
          setWaterIntervalHours(parsed.intervalHours);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // BIỂU CẢM THEO MÀN HÌNH (Task 5.2): mỗi khi người dùng chuyển màn hình, linh vật đổi tư thế + nói 1 câu ngắn
  useEffect(() => {
    let lastRoute: string | null = null;
    const onNavState = () => {
      let routeName: string | null = null;
      try {
        routeName = (navigationRef.getCurrentRoute() as any)?.name ?? null;
      } catch (_) {
        routeName = null;
      }
      if (!routeName || routeName === lastRoute) return;
      lastRoute = routeName;

      const mood = getScreenMood(routeName);
      // Không cắt ngang lúc đang nhắc uống nước hoặc đang mở khung chat
      if (!mood || currentStateRef.current === 'drinking' || isChatVisibleRef.current) return;

      if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
      mascotEmitter.emit(MASCOT_EVENTS.SET_STATE, mood.state, mood.durationMs);
      setMoodMessage(mood.message);
      bubbleScale.setValue(0.3);
      Animated.spring(bubbleScale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: false }).start();
      moodTimerRef.current = setTimeout(() => {
        Animated.timing(bubbleScale, { toValue: 0, duration: 250, useNativeDriver: false }).start(() => {
          setMoodMessage(null);
        });
      }, mood.durationMs);
    };

    const unsubscribe = (navigationRef as any).addListener?.('state', onNavState);
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
      if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
    };
  }, [bubbleScale]);

  const triggerDrink = () => {
    setMoodMessage(null);
    setDrinkMessage(pickWaterReminderMessage());
    setCurrentState('drinking');
    bubbleScale.setValue(0.3);
    Animated.spring(bubbleScale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: false }).start();

    if (drinkRevertTimerRef.current) {
      clearTimeout(drinkRevertTimerRef.current);
    }
    drinkRevertTimerRef.current = setTimeout(() => {
      Animated.timing(bubbleScale, { toValue: 0, duration: 250, useNativeDriver: false }).start(() => {
        setCurrentState('idle');
      });
    }, 6000);
  };

  useEffect(() => {
    const handleWaterSetting = (payload?: { enabled?: boolean; intervalHours?: number }) => {
      let nextEnabled = waterReminderEnabled;
      let nextHours = waterIntervalHours;
      if (typeof payload?.enabled === 'boolean') {
        nextEnabled = payload.enabled;
        setWaterReminderEnabled(payload.enabled);
      }
      if (typeof payload?.intervalHours === 'number' && payload.intervalHours > 0) {
        nextHours = payload.intervalHours;
        setWaterIntervalHours(payload.intervalHours);
      }
      AsyncStorage.setItem(
        WATER_REMINDER_STORAGE_KEY,
        JSON.stringify({ enabled: nextEnabled, intervalHours: nextHours })
      ).catch(() => {});
    };
    mascotEmitter.on(MASCOT_EVENTS.SET_WATER_REMINDER, handleWaterSetting);
    return () => {
      mascotEmitter.off(MASCOT_EVENTS.SET_WATER_REMINDER, handleWaterSetting);
    };
  }, [waterReminderEnabled, waterIntervalHours]);

  useEffect(() => {
    let drinkTimer: any = null;
    if (waterReminderEnabled) {
      const intervalMs = Math.max(1, waterIntervalHours) * 60 * 60 * 1000;
      drinkTimer = setInterval(triggerDrink, intervalMs);
    }

    const handleKeyDown = (e: any) => {
      // Không kích hoạt phím tắt demo khi đang mở khung chat hoặc đang gõ trong ô nhập liệu
      if (isChatVisibleRef.current) return;
      const tag = String(e?.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e?.target?.isContentEditable) return;
      if (e?.key === 'd' || e?.key === 'D') {
        triggerDrink();
      }
    };
    const globalWin = (globalThis as any).window;
    if (globalWin && globalWin.addEventListener) {
      globalWin.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      if (drinkTimer) clearInterval(drinkTimer);
      if (globalWin && globalWin.removeEventListener) {
        globalWin.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [waterReminderEnabled, waterIntervalHours]);

  // HÀM HÚT VÀO MÉP VIỀN (EDGE SNAPPING -> DOCKED PEEKING)
  const dockToEdge = (side: 'left' | 'right') => {
    setIsPeeking(true);
    setPeekingSide(side);
    isPeekingRef.current = true;
    peekingSideRef.current = side;

    // Khi núp mép, linh vật dính sát vào mép trái (0) hoặc mép phải (screenRef.current.width - WIDGET_WIDTH)
    const targetX = side === 'left' ? 0 : screenRef.current.width - WIDGET_WIDTH;

    Animated.parallel([
      Animated.spring(panX, {
        toValue: targetX,
        friction: 6.5,
        tension: 85,
        useNativeDriver: false,
      }),
      Animated.sequence([
        Animated.timing(dockSnapAnim, { toValue: 1.15, duration: 120, useNativeDriver: false }),
        Animated.spring(dockSnapAnim, { toValue: 1, friction: 5, tension: 100, useNativeDriver: false }),
      ]),
    ]).start();
  };

  // HÀM THOÁT CHẾ ĐỘ NÚP (UNDOCK -> BUNG TOÀN BỘ CƠ THỂ RA)
  const undockToNormal = (preferredSide?: 'left' | 'right') => {
    const side = preferredSide || peekingSideRef.current || 'left';
    setIsPeeking(false);
    setPeekingSide(null);
    isPeekingRef.current = false;
    peekingSideRef.current = null;

    const targetX = side === 'left' ? 24 : screenRef.current.width - WIDGET_WIDTH - 24;

    Animated.parallel([
      Animated.spring(panX, {
        toValue: targetX,
        friction: 6,
        tension: 75,
        useNativeDriver: false,
      }),
      Animated.sequence([
        Animated.timing(dockSnapAnim, { toValue: 1.1, duration: 100, useNativeDriver: false }),
        Animated.spring(dockSnapAnim, { toValue: 1, friction: 6, useNativeDriver: false }),
      ]),
    ]).start();
  };

  // CƠ CHẾ KÉO THẢ & CHẠM MỞ CHATBOX
  const isDraggingRef = useRef(false);
  const touchStartTimeRef = useRef(0);

  const handleMascotPress = () => {
    console.log('[VisionFit Mascot] ĐÃ BẤM VÀO LINH VẬT -> MỞ KHUNG CHATBOX NGAY');
    setIsChatVisible(true);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 5 || Math.abs(g.dy) > 5,
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 5 || Math.abs(g.dy) > 5,
      onPanResponderGrant: (evt) => {
        touchStartTimeRef.current = Date.now();
        isDraggingRef.current = false;
        dragOffsetRef.current = {
          touchX: evt.nativeEvent.pageX,
          touchY: evt.nativeEvent.pageY,
          startX: currentXRef.current,
          startY: currentYRef.current,
          wasPeeking: isPeekingRef.current,
          peekingSide: peekingSideRef.current,
        };
        Animated.spring(dragLiftAnim, { toValue: 1.08, friction: 6, useNativeDriver: false }).start();
      },
      onPanResponderMove: (evt, gestureState) => {
        const deltaX = evt.nativeEvent.pageX - dragOffsetRef.current.touchX;
        const deltaY = dragOffsetRef.current.touchY - evt.nativeEvent.pageY;

        if (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6) {
          isDraggingRef.current = true;
        }

        // THOÁT CHẾ ĐỘ NÚP: KHI KÉO RA NGOÀI >= 10PX VỀ PHÍA GIỮA MÀN HÌNH -> BUNG TOÀN BỘ CƠ THỂ
        if (isPeekingRef.current) {
          const pulledAway =
            (peekingSideRef.current === 'left' && deltaX >= 10) ||
            (peekingSideRef.current === 'right' && deltaX <= -10);

          if (pulledAway) {
            setIsPeeking(false);
            setPeekingSide(null);
            isPeekingRef.current = false;
            peekingSideRef.current = null;
          }
        }

        const currentScreen = screenRef.current;
        const minX = 0;
        const maxX = currentScreen.width - WIDGET_WIDTH;
        const maxTop = currentScreen.height - WIDGET_HEIGHT - 30;

        let nextX = dragOffsetRef.current.startX + deltaX;
        // Nếu vẫn đang giữ núp và chỉ di chuyển dọc theo viền
        if (isPeekingRef.current) {
          if (peekingSideRef.current === 'left' && deltaX < 10) {
            nextX = 0;
          } else if (peekingSideRef.current === 'right' && deltaX > -10) {
            nextX = currentScreen.width - WIDGET_WIDTH;
          }
        } else {
          nextX = Math.max(minX, Math.min(maxX, nextX));
        }

        // LUÔN GIỮ KHOẢNG CÁCH TỐI THIỂU 75PX ĐỂ KHÔNG ĐÈ LÊN THANH NAVIGATION
        const nextY = Math.max(MIN_BOTTOM_OFFSET, Math.min(maxTop, dragOffsetRef.current.startY + deltaY));

        panX.setValue(nextX);
        panY.setValue(nextY);
        currentXRef.current = nextX;
        currentYRef.current = nextY;
      },
      onPanResponderRelease: (_, gestureState) => {
        Animated.spring(dragLiftAnim, { toValue: 1, friction: 6, useNativeDriver: false }).start();
        const touchDuration = Date.now() - touchStartTimeRef.current;
        const isTap = !isDraggingRef.current || (Math.abs(gestureState.dx) < 7 && Math.abs(gestureState.dy) < 7);

        // NẾU BẤM NHẸ (TAP):
        if (isTap) {
          if (isPeekingRef.current) {
            // Đang núp mà người dùng bấm vào -> Tự động bung toàn bộ cơ thể ra và mở chatbox
            undockToNormal();
            setTimeout(() => {
              handleMascotPress();
            }, 260);
          } else {
            handleMascotPress();
          }
          return;
        }

        // NẾU KÉO THẢ: KIỂM TRA KHOẢNG CÁCH TỚI MÉP VIỀN (<= 18PX) -> TỰ ĐỘNG HÚT VÀO MÉP
        const newX = currentXRef.current;

        if (newX <= 18) {
          dockToEdge('left');
        } else if (newX >= screenRef.current.width - WIDGET_WIDTH - 18) {
          dockToEdge('right');
        } else {
          // Thả ở giữa màn hình -> Giữ nguyên tư thế hoạt động bình thường
          if (isPeekingRef.current) {
            setIsPeeking(false);
            setPeekingSide(null);
            isPeekingRef.current = false;
            peekingSideRef.current = null;
          }
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(dragLiftAnim, { toValue: 1, friction: 6, useNativeDriver: false }).start();
      },
    })
  ).current;

  return (
    <>
      {/* KHUNG LINH VẬT NỔI: DÙNG LEFT VÀ BOTTOM TRỰC TIẾP ĐỂ HIT-BOX CHÍNH XÁC 100% TRÊN ANDROID */}
      <Animated.View
        style={[
          styles.container,
          {
            left: panX,
            bottom: panY,
            transform: [
              { scale: Animated.multiply(dragLiftAnim, dockSnapAnim) },
            ],
          },
        ]}
        {...panResponder.panHandlers}
      >
        {/* BONG BÓNG LỜI NÓI: nhắc uống nước (STATE-DRINKING) hoặc câu theo màn hình đang mở */}
        {(currentState === 'drinking' || moodMessage) && !isPeeking && (
          <Animated.View
            style={[
              styles.waterBubble,
              {
                transform: [{ scale: bubbleScale }],
              },
            ]}
          >
            <Text style={styles.waterBubbleText}>
              {currentState === 'drinking' ? drinkMessage : moodMessage}
            </Text>
            <View style={styles.waterBubbleArrow} />
          </Animated.View>
        )}

        {/* NÚT BẤM VÀO MASCOT ĐỂ MỞ NGAY KHUNG CHATBOX */}
        <View style={styles.mascotPressable}>
          <View style={styles.mascotRig} pointerEvents="none">
            {isPeeking ? (
              /* TƯ THẾ NÚP LÓ ĐẦU BÁM MÉP VIỀN (PEEKING / DOCKED MODE) */
              <MascotPeekingRig
                species={currentSpecies}
                stage={currentStage}
                side={peekingSide || 'left'}
                width={WIDGET_WIDTH}
                height={WIDGET_HEIGHT}
              />
            ) : (
              /* LINH VẬT Ở TRẠNG THÁI NHÚN NHẢY THỂ THAO BÌNH THƯỜNG (BOUNCING) */
              <MascotVectorRig
                species={currentSpecies}
                stage={currentStage}
                state={currentState}
                mode="bouncing"
                paused={isChatVisible}
                width={WIDGET_WIDTH}
                height={WIDGET_HEIGHT}
              />
            )}
          </View>
        </View>
      </Animated.View>

      {/* MODAL KHUNG CHAT AI CHATBOX & XEM CẤP ĐỘ */}
      <MascotChatModal
        visible={isChatVisible}
        currentSpecies={currentSpecies}
        currentStage={currentStage}
        onClose={() => setIsChatVisible(false)}
        onSpeciesChange={(s) => setCurrentSpecies(s)}
        onStageChange={(st) => setCurrentStage(st)}
      />
    </>
  );
};

// =====================================================================
// COMPONENT TƯ THẾ NÚP LÓ ĐẦU BÁM MÉP VIỀN MÀN HÌNH (STATIC IMAGE TỪ HÌNH THẬT)
// =====================================================================
interface MascotPeekingRigProps {
  species?: MascotSpecies;
  stage?: MascotStage;
  side: 'left' | 'right';
  width: number;
  height: number;
}

const MascotPeekingRig: React.FC<MascotPeekingRigProps> = ({
  species = 'bear',
  side = 'left',
  width,
  height,
}) => {
  const isCat = species === 'cat';
  // Cat vẽ gốc peeking từ mép phải -> peeking mép trái lật scaleX: -1
  // Bear vẽ gốc peeking từ mép trái -> peeking mép phải lật scaleX: -1
  const shouldFlip = isCat ? side === 'left' : side === 'right';
  const imageSource = getMascotPeekingImage(species);

  // Tỷ lệ thực tế của ảnh gốc để tràn sát viền 100% không bị khe hở
  // Bear: 369 / 500 = 0.738 -> width = height * 0.738
  // Cat: 384 / 545 = 0.7045 -> width = height * 0.7045
  const aspectRatio = isCat ? 384 / 545 : 369 / 500;
  const imgWidth = Math.round(height * aspectRatio);

  return (
    <View
      style={[
        peekingStyles.container,
        {
          width,
          height,
          alignItems: side === 'left' ? 'flex-start' : 'flex-end',
        },
      ]}
    >
      <Image
        source={imageSource}
        style={{
          width: imgWidth,
          height: height,
          transform: shouldFlip ? [{ scaleX: -1 }] : undefined,
        }}
        resizeMode="contain"
      />
    </View>
  );
};

const peekingStyles = StyleSheet.create({
  container: {
    width: WIDGET_WIDTH,
    height: WIDGET_HEIGHT,
    justifyContent: 'center',
  },
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    width: WIDGET_WIDTH,
    height: WIDGET_HEIGHT,
    zIndex: 99999,
    elevation: 99999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mascotPressable: {
    width: WIDGET_WIDTH,
    height: WIDGET_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mascotRig: {
    width: WIDGET_WIDTH,
    height: WIDGET_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterBubble: {
    position: 'absolute',
    bottom: WIDGET_HEIGHT + 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#0284C7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 124,
    maxWidth: 200,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 8,
  },
  waterBubbleText: {
    color: '#0369A1',
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  waterBubbleArrow: {
    position: 'absolute',
    bottom: -6,
    width: 10,
    height: 10,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: '#0284C7',
    transform: [{ rotate: '45deg' }],
  },
});

export default FloatingMascotWidget;
