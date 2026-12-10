import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  StatusBar,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { navigationRef } from '../../../general/rootNavigation';
import {
  useAiAnalysisState,
  dismissAiAnalysisBanner,
  markAiAnalysisSeen,
} from './aiAnalysisStore';
import { COLORS, SHADOWS } from '../../../general/theme';

interface AiAnalysisBannerProps {
  currentRoute?: string;
}

const HIDDEN_ROUTES = [
  'AiVideoAnalysisScreen',
  'Onloading',
  'Login',
  'AuthScreen',
  'TrainerAuthScreen',
  'OnboardingScreen',
  'OnboardingScreen1',
  'OnboardingScreen2',
  'OnboardingScreen3',
];

export const AiAnalysisBanner: React.FC<AiAnalysisBannerProps> = ({ currentRoute }) => {
  const snap = useAiAnalysisState();
  const [collapsed, setCollapsed] = useState(false);
  const prevPhaseRef = useRef(snap.phase);

  // Khi phân tích hoàn tất hoặc có lỗi: tự động sổ xuống để người dùng bấm xem ngay
  useEffect(() => {
    const prev = prevPhaseRef.current;
    if (prev !== snap.phase) {
      if (snap.phase === 'done' || snap.phase === 'error') {
        setCollapsed(false);
      }
      prevPhaseRef.current = snap.phase;
    }
  }, [snap.phase]);

  const isRunning = snap.phase === 'uploading' || snap.phase === 'analyzing';
  const isDone = snap.phase === 'done' && !snap.bannerDismissed;
  const isError = snap.phase === 'error' && !snap.bannerDismissed;

  if (!isRunning && !isDone && !isError) {
    return null;
  }

  if (
    currentRoute &&
    (HIDDEN_ROUTES.includes(currentRoute) ||
      currentRoute.toLowerCase().includes('login') ||
      currentRoute.toLowerCase().includes('auth') ||
      currentRoute.toLowerCase().includes('onboarding'))
  ) {
    return null;
  }

  const handleOpen = () => {
    markAiAnalysisSeen();
    if (navigationRef.isReady()) {
      navigationRef.navigate('AiVideoAnalysisScreen' as never);
    }
  };

  const bgColor = isDone ? '#059669' : isError ? '#DC2626' : COLORS.primary;
  const titleText = isDone
    ? `AI phân tích xong • ${snap.result?.score ?? 0}/100 điểm`
    : isError
    ? 'Phân tích video AI gặp lỗi'
    : snap.phase === 'uploading'
    ? `Đang tải video ngầm (${snap.progressPct}%)`
    : `AI đang phân tích ngầm (${snap.progressPct}%)`;
  const subText = isDone
    ? `${snap.result?.exerciseLabel || 'Bài tập'} • Bấm để xem kết quả & video`
    : isError
    ? snap.errorMsg || 'Bấm để xem chi tiết'
    : snap.statusText || 'Đang xử lý khung xương...';

  // CHẾ ĐỘ THU GỌN THÀNH ICON TRÒN/VIÊN NHỎ GÓC PHẢI (KHÔNG CHE HEADER)
  if (collapsed) {
    return (
      <View style={styles.collapsedWrapper} pointerEvents="box-none">
        <TouchableOpacity
          style={[styles.collapsedPill, { backgroundColor: bgColor }]}
          activeOpacity={0.85}
          onPress={() => setCollapsed(false)}
          accessibilityLabel="Mở rộng thanh trạng thái phân tích AI"
        >
          {isRunning ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : isDone ? (
            <Ionicons name="checkmark-circle" size={18} color="#FFF" />
          ) : (
            <Ionicons name="alert-circle" size={18} color="#FFF" />
          )}
          <Text style={styles.collapsedText}>
            {isRunning ? `${snap.progressPct}%` : isDone ? 'Xong' : 'Lỗi'}
          </Text>
          <Ionicons name="chevron-down" size={16} color="rgba(255,255,255,0.92)" />
        </TouchableOpacity>
      </View>
    );
  }

  // CHẾ ĐỘ SỔ XUỐNG ĐẦY ĐỦ
  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <TouchableOpacity
        style={[styles.banner, { backgroundColor: bgColor }]}
        activeOpacity={0.9}
        onPress={handleOpen}
      >
        <View style={styles.iconWrap}>
          {isRunning ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : isDone ? (
            <Ionicons name="checkmark-circle" size={22} color="#FFF" />
          ) : (
            <Ionicons name="alert-circle" size={22} color="#FFF" />
          )}
        </View>

        <View style={styles.textCol}>
          <Text style={styles.title} numberOfLines={1}>
            {titleText}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {subText}
          </Text>
          {isRunning ? (
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.max(8, Math.min(100, snap.progressPct))}%` },
                ]}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.actionsRow}>
          {isRunning ? (
            <TouchableOpacity
              style={styles.viewChip}
              onPress={handleOpen}
              activeOpacity={0.8}
            >
              <Text style={styles.viewChipText}>Xem</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.iconActionBtn}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              onPress={dismissAiAnalysisBanner}
              accessibilityLabel="Đóng thông báo phân tích AI"
            >
              <Ionicons name="close" size={17} color="rgba(255,255,255,0.95)" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.iconActionBtn}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
            onPress={() => setCollapsed(true)}
            accessibilityLabel="Thu gọn thanh trạng thái phân tích AI"
          >
            <Ionicons name="chevron-up" size={18} color="rgba(255,255,255,0.95)" />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const TOP_OFFSET =
  Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 52;

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: TOP_OFFSET,
    left: 14,
    right: 14,
    zIndex: 99998,
    elevation: 20,
  },
  collapsedWrapper: {
    position: 'absolute',
    top: TOP_OFFSET,
    right: 14,
    zIndex: 99998,
    elevation: 20,
  },
  collapsedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    ...SHADOWS.card,
  },
  collapsedText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    ...SHADOWS.card,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  textCol: {
    flex: 1,
    marginRight: 8,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  sub: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11.5,
    marginTop: 2,
  },
  progressTrack: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.28)',
    borderRadius: 4,
    marginTop: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  viewChip: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  viewChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default AiAnalysisBanner;
