import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import Video from 'react-native-video';
import apiFitlife from '../../../general/api';
import { COLORS, SHADOWS } from '../../../general/theme';
import {
  ExerciseChoice,
  LocalVideoAsset,
  LichSuItem,
  taoUrlVideo,
  useAiAnalysisState,
  startBackgroundVideoAnalysis,
  markAiAnalysisSeen,
  clearAiAnalysisError,
} from './aiAnalysisStore';

type TabMode = 'phan_tich' | 'lich_su';

// Hiển thị nhãn và màu theo trạng thái duyệt của HLV
const layNhanTrangThai = (trangThai?: string) => {
  if (trangThai === 'da_duyet') return { label: 'HLV đã xác nhận', color: '#10B981', bg: '#DCFCE7' };
  if (trangThai === 'da_dieu_chinh') return { label: 'HLV đã điều chỉnh', color: '#0284C7', bg: '#E0F2FE' };
  if (trangThai === 'tu_choi') return { label: 'HLV đề nghị quay lại', color: '#DC2626', bg: '#FEE2E2' };
  return { label: 'Chờ HLV kiểm tra', color: '#D97706', bg: '#FEF3C7' };
};

const AiVideoAnalysisScreen = ({ navigation }: any) => {
  const bgState = useAiAnalysisState();
  const isAnalyzing = bgState.phase === 'uploading' || bgState.phase === 'analyzing';
  const analysisResult = bgState.result;

  const [activeTab, setActiveTab] = useState<TabMode>('phan_tich');
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [exerciseMode, setExerciseMode] = useState<ExerciseChoice>(bgState.exerciseMode || 'auto');

  const [selectedVideo, setSelectedVideo] = useState<LocalVideoAsset | null>(null);
  const [localErrorMsg, setLocalErrorMsg] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  const errorMsg = localErrorMsg || bgState.errorMsg;

  const [lichSu, setLichSu] = useState<LichSuItem[]>([]);
  const [loadingLichSu, setLoadingLichSu] = useState(false);
  const [videoDangXemId, setVideoDangXemId] = useState<number | null>(null);

  const taiLichSu = () => {
    setLoadingLichSu(true);
    apiFitlife
      .get('/client/ai-phan-tich/lich-su')
      .then((res) => {
        if (res.data?.status) setLichSu(res.data.data || []);
      })
      .catch(() => {})
      .finally(() => setLoadingLichSu(false));
  };

  const xoaLichSu = (id: number) => {
    Alert.alert('Xóa video phân tích', 'Bạn có chắc muốn xóa bản ghi và video này không?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => {
          apiFitlife
            .delete(`/client/ai-phan-tich/${id}`)
            .then((res) => {
              if (res.data?.status) {
                setLichSu((prev) => prev.filter((item) => item.id !== id));
                if (videoDangXemId === id) setVideoDangXemId(null);
              }
            })
            .catch(() => Alert.alert('Lỗi', 'Không thể xóa bản ghi lúc này.'));
        },
      },
    ]);
  };

  useEffect(() => {
    markAiAnalysisSeen();
    apiFitlife
      .get('/ai-phan-tich/trang-thai', { timeout: 20000 })
      .then((res) => setServerOnline(Boolean(res.data?.status)))
      .catch(() => setServerOnline(false));
    taiLichSu();
  }, []);

  // Tự động cập nhật lịch sử và trạng thái khi tiến trình chạy ngầm hoàn tất
  useEffect(() => {
    if (bgState.phase === 'done') {
      markAiAnalysisSeen();
      setServerOnline(true);
      taiLichSu();
    }
  }, [bgState.phase, bgState.historyRevision]);

  const handlePickVideo = () => {
    launchImageLibrary({ mediaType: 'video', videoQuality: 'medium' })
      .then((res) => {
        const file = res.assets?.[0];
        if (file?.uri) {
          setSelectedVideo({ uri: file.uri, fileName: file.fileName, type: file.type });
          setLocalErrorMsg(null);
          clearAiAnalysisError();
        }
      })
      .catch(() => Alert.alert('Thông báo', 'Không thể mở thư viện video.'));
  };

  const handleRecordVideo = () => {
    launchCamera({ mediaType: 'video', videoQuality: 'medium', durationLimit: 45 })
      .then((res) => {
        const file = res.assets?.[0];
        if (file?.uri) {
          setSelectedVideo({ uri: file.uri, fileName: file.fileName, type: file.type });
          setLocalErrorMsg(null);
          clearAiAnalysisError();
        }
      })
      .catch(() => Alert.alert('Thông báo', 'Không thể mở camera để quay video.'));
  };

  const triggerAnalysis = () => {
    if (isAnalyzing) return;
    if (!selectedVideo) {
      setLocalErrorMsg('Vui lòng chọn video từ thư viện hoặc quay trực tiếp trước khi gửi phân tích.');
      return;
    }

    setLocalErrorMsg(null);
    setVideoError(null);
    const started = startBackgroundVideoAnalysis(selectedVideo, exerciseMode);
    if (started) {
      setSelectedVideo(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" />

      {/* HEADER CÓ NÚT QUAY LẠI TRANG CHÍNH */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Phân tích động tác AI</Text>
          <Text style={styles.headerSubtitle}>
            VisionFit AI • Đánh giá kỹ thuật chuẩn PT{' '}
            {serverOnline === true ? '• Trực tuyến' : serverOnline === false ? '• Ngoại tuyến' : ''}
          </Text>
        </View>
        <View style={styles.aiBadge}>
          <Ionicons name="videocam" size={17} color="#FFF" />
        </View>
      </View>

      {/* THANH CHUYỂN TAB: PHÂN TÍCH MỚI / LỊCH SỬ & HLV DUYỆT */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'phan_tich' && styles.tabBtnActive]}
          onPress={() => setActiveTab('phan_tich')}
        >
          <Ionicons
            name="cloud-upload-outline"
            size={16}
            color={activeTab === 'phan_tich' ? '#FFF' : COLORS.textMuted}
          />
          <Text style={[styles.tabBtnText, activeTab === 'phan_tich' && styles.tabBtnTextActive]}>
            Phân tích mới
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'lich_su' && styles.tabBtnActive]}
          onPress={() => {
            setActiveTab('lich_su');
            taiLichSu();
          }}
        >
          <Ionicons
            name="time-outline"
            size={16}
            color={activeTab === 'lich_su' ? '#FFF' : COLORS.textMuted}
          />
          <Text style={[styles.tabBtnText, activeTab === 'lich_su' && styles.tabBtnTextActive]}>
            Lịch sử & HLV duyệt ({lichSu.length})
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'phan_tich' ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {/* MỤC 1: CHỌN / QUAY VIDEO */}
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionNumberCircle}>
              <Text style={styles.sectionNumberText}>1</Text>
            </View>
            <Text style={styles.sectionTitle}>Gửi video bài tập</Text>
          </View>

          <View style={styles.uploadCard}>
            <TouchableOpacity style={styles.uploadMainBtn} onPress={handlePickVideo} activeOpacity={0.85}>
              <LinearGradient
                colors={[COLORS.primary, '#0A3E4F']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.uploadGradient}
              >
                <View style={styles.uploadIconWrap}>
                  <Ionicons name="cloud-upload-outline" size={24} color="#FFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.uploadMainTitle}>Tải video từ thiết bị</Text>
                  <Text style={styles.uploadMainSub}>Chọn từ thư viện ảnh/video (MP4, MOV • 5s - 45s)</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="rgba(255,255,255,0.7)" />
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.recordBtn} onPress={handleRecordVideo} activeOpacity={0.8}>
              <Ionicons name="camera-outline" size={18} color={COLORS.primary} />
              <Text style={styles.recordBtnText}>Quay video trực tiếp</Text>
            </TouchableOpacity>

            <Text style={styles.promptLabel}>Chế độ nhận diện bài tập:</Text>
            <View style={styles.chipRow}>
              {(['auto', 'squat', 'push_up'] as ExerciseChoice[]).map((ex) => (
                <TouchableOpacity
                  key={ex}
                  style={[styles.chipBtn, exerciseMode === ex && styles.chipBtnActive]}
                  onPress={() => setExerciseMode(ex)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, exerciseMode === ex && styles.chipTextActive]}>
                    {ex === 'auto' ? 'Tự động nhận diện' : ex === 'squat' ? 'Squat' : 'Push-up'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.selectedVideoBanner}>
              <Ionicons
                name="videocam"
                size={20}
                color={selectedVideo ? COLORS.primary : COLORS.textMuted}
                style={{ marginRight: 8 }}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.selectedVideoLabel}>Video đang chọn:</Text>
                <Text style={styles.selectedVideoTitle} numberOfLines={1}>
                  {selectedVideo ? selectedVideo.fileName || 'Video từ thiết bị' : 'Chưa chọn video'}
                </Text>
              </View>
              {selectedVideo ? (
                <View style={styles.readyBadge}>
                  <Text style={styles.readyBadgeText}>Sẵn sàng</Text>
                </View>
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.submitAnalysisBtn}
              onPress={triggerAnalysis}
              disabled={isAnalyzing || !selectedVideo}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={
                  isAnalyzing || !selectedVideo
                    ? ['#94A3B8', '#64748B']
                    : [COLORS.accentGold || '#E9A23B', '#D97706']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.submitGradient}
              >
                {isAnalyzing ? (
                  <ActivityIndicator size="small" color="#FFF" style={{ marginRight: 8 }} />
                ) : (
                  <Ionicons name="sparkles" size={18} color="#FFF" style={{ marginRight: 8 }} />
                )}
                <Text style={styles.submitBtnText}>
                  {isAnalyzing ? 'ĐANG PHÂN TÍCH VIDEO...' : 'GỬI VIDEO VÀO PHÂN TÍCH'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* MỤC 2: KẾT QUẢ PHÂN TÍCH */}
          <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
            <View style={[styles.sectionNumberCircle, { backgroundColor: '#10B981' }]}>
              <Text style={styles.sectionNumberText}>2</Text>
            </View>
            <Text style={styles.sectionTitle}>Kết quả phân tích</Text>
          </View>

          {errorMsg ? (
            <View style={[styles.feedbackCard, styles.errorCard]}>
              <View style={styles.feedbackCardHeader}>
                <Ionicons name="warning-outline" size={18} color="#DC2626" />
                <Text style={[styles.feedbackHeaderTitle, { color: '#991B1B' }]}>Không thể phân tích video</Text>
              </View>
              <Text style={styles.feedbackItem}>{errorMsg}</Text>
            </View>
          ) : null}

          {isAnalyzing ? (
            <View style={styles.analyzingCard}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.analyzingTitle}>
                {bgState.statusText || 'VisionFit AI đang phân tích từng khung hình...'}
              </Text>
              <View style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    { width: `${Math.max(8, Math.min(100, bgState.progressPct))}%` },
                  ]}
                />
              </View>
              <Text style={styles.progressPctText}>{bgState.progressPct}%</Text>
              <Text style={styles.analyzingSub}>
                Bạn có thể quay lại và dùng các chức năng khác — AI vẫn tiếp tục phân tích ngầm và thông báo ngay khi có kết quả.
              </Text>
              <TouchableOpacity
                style={styles.runBackgroundBtn}
                onPress={() => navigation.goBack()}
                activeOpacity={0.85}
              >
                <Ionicons name="albums-outline" size={16} color={COLORS.primary} />
                <Text style={styles.runBackgroundBtnText}>Chạy ngầm & tiếp tục dùng app</Text>
              </TouchableOpacity>
            </View>
          ) : analysisResult ? (
            <View style={styles.resultContainer}>
              {analysisResult.idBanGhi ? (
                <View style={styles.sentBanner}>
                  <Ionicons name="checkmark-done-circle" size={18} color="#0284C7" />
                  <Text style={styles.sentBannerText}>
                    {analysisResult.tenTrainer
                      ? `Đã lưu lịch sử và gửi cho HLV phụ trách (${analysisResult.tenTrainer}) kiểm tra & phản hồi.`
                      : 'Đã lưu lịch sử và gửi tới Huấn luyện viên để kiểm tra & phản hồi.'}
                  </Text>
                </View>
              ) : null}

              {analysisResult.annotatedVideoUrl ? (
                <View style={styles.videoPlayerWrap}>
                  <Video
                    source={{ uri: analysisResult.annotatedVideoUrl }}
                    style={styles.videoPlayer}
                    controls={true}
                    resizeMode="contain"
                    repeat={true}
                    onError={() => setVideoError('Không phát được video kết quả. Vui lòng thử lại.')}
                  />
                  {videoError ? <Text style={styles.videoErrorText}>{videoError}</Text> : null}
                  <Text style={styles.videoCaption}>
                    Bài tập: {analysisResult.exerciseLabel} • VisionFit AI
                  </Text>
                </View>
              ) : null}

              <View style={styles.scoreHeroCard}>
                <View style={[styles.scoreCircle, { borderColor: analysisResult.ratingColor }]}>
                  <Text style={[styles.scoreBigNumber, { color: analysisResult.ratingColor }]}>
                    {analysisResult.score}
                  </Text>
                  <Text style={styles.scoreOutOf}>/100</Text>
                </View>
                <View style={styles.scoreInfoCol}>
                  <Text style={[styles.ratingTitle, { color: analysisResult.ratingColor }]}>
                    {analysisResult.rating}
                  </Text>
                  <Text style={styles.quickStatText}>
                    Bài tập: <Text style={styles.boldText}>{analysisResult.exerciseLabel}</Text>
                  </Text>
                  <Text style={styles.quickStatText}>
                    Số Reps chuẩn: <Text style={styles.boldText}>{analysisResult.validRepsText}</Text>
                  </Text>
                </View>
              </View>

              <View style={styles.anglesGrid}>
                <View style={styles.angleCard}>
                  <Text style={styles.angleLabel}>{analysisResult.primaryAngleLabel}</Text>
                  <Text style={styles.angleVal}>{analysisResult.primaryAngleVal}</Text>
                </View>
                <View style={styles.angleCard}>
                  <Text style={styles.angleLabel}>{analysisResult.secondaryAngleLabel}</Text>
                  <Text style={styles.angleVal}>{analysisResult.secondaryAngleVal}</Text>
                </View>
              </View>

              <View style={styles.feedbackCard}>
                <View style={styles.feedbackCardHeader}>
                  <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                  <Text style={[styles.feedbackHeaderTitle, { color: '#065F46' }]}>Điểm làm tốt</Text>
                </View>
                {analysisResult.goodPoints.map((pt, idx) => (
                  <Text key={idx} style={styles.feedbackItem}>
                    • {pt}
                  </Text>
                ))}
              </View>

              <View style={[styles.feedbackCard, styles.improvementCard]}>
                <View style={styles.feedbackCardHeader}>
                  <Ionicons name="alert-circle" size={18} color="#D97706" />
                  <Text style={[styles.feedbackHeaderTitle, { color: '#92400E' }]}>Nhận xét & Chỉnh sửa</Text>
                </View>
                {analysisResult.improvements.map((pt, idx) => (
                  <Text key={idx} style={styles.feedbackItem}>
                    • {pt}
                  </Text>
                ))}
              </View>

              {analysisResult.repsDetail.length > 0 ? (
                <View style={styles.repsBox}>
                  <Text style={styles.repsBoxTitle}>
                    Chi tiết từng Rep ({analysisResult.repsDetail.length} reps)
                  </Text>
                  {analysisResult.repsDetail.map((rep) => (
                    <View key={rep.repNumber} style={styles.repRow}>
                      <View style={styles.repHeader}>
                        <Text style={styles.repNum}>Rep {rep.repNumber}</Text>
                        <Text
                          style={[
                            styles.repStatus,
                            { color: rep.status === 'GOOD_FORM' ? '#10B981' : '#EF4444' },
                          ]}
                        >
                          {rep.status === 'GOOD_FORM' ? 'CHUẨN FORM' : 'CẦN SỬA'}
                        </Text>
                      </View>
                      <Text style={styles.repMetrics}>{rep.metricsSummary}</Text>
                      <Text style={styles.repFeedback}>{rep.feedback}</Text>
                      {rep.advice ? <Text style={styles.repAdvice}>Gợi ý: {rep.advice}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.emptyHintCard}>
              <Ionicons name="analytics-outline" size={28} color={COLORS.textMuted} />
              <Text style={styles.emptyHintText}>
                Chọn video từ thư viện hoặc quay trực tiếp, sau đó bấm “Gửi video vào phân tích”.
              </Text>
            </View>
          )}
        </ScrollView>
      ) : (
        /* TAB 2: LỊCH SỬ PHÂN TÍCH & KẾT QUẢ CHỐT TỪ HLV */
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {loadingLichSu ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 40 }} />
          ) : lichSu.length === 0 ? (
            <View style={styles.emptyHintCard}>
              <Ionicons name="folder-open-outline" size={32} color={COLORS.textMuted} />
              <Text style={styles.emptyHintText}>
                Bạn chưa gửi video phân tích nào. Chuyển sang tab “Phân tích mới” để bắt đầu nhé!
              </Text>
            </View>
          ) : (
            lichSu.map((item) => {
              const badge = layNhanTrangThai(item.trang_thai);
              const dangMo = videoDangXemId === item.id;
              const tomTat = item.tom_tat_ai;
              return (
                <View key={item.id} style={styles.historyCard}>
                  <View style={styles.historyTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyTitle}>{item.ten_bai_tap}</Text>
                      <Text style={styles.historyDate}>
                        {item.ngay_gui}
                        {item.ten_trainer ? ` • HLV: ${item.ten_trainer}` : ''}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.statusBadgeText, { color: badge.color }]}>{badge.label}</Text>
                      </View>
                      <TouchableOpacity onPress={() => xoaLichSu(item.id)} style={{ padding: 4 }}>
                        <Ionicons name="trash-outline" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.historyScoresRow}>
                    <View style={styles.miniStat}>
                      <Text style={styles.miniStatLabel}>Điểm AI gợi ý</Text>
                      <Text style={styles.miniStatVal}>{item.diem_ai}/100</Text>
                    </View>
                    <View style={styles.miniStat}>
                      <Text style={styles.miniStatLabel}>Reps chuẩn</Text>
                      <Text style={styles.miniStatVal}>
                        {item.rep_dat}/{item.tong_rep}
                      </Text>
                    </View>
                    <View style={styles.miniStat}>
                      <Text style={styles.miniStatLabel}>Điểm HLV chốt</Text>
                      <Text style={[styles.miniStatVal, { color: COLORS.primary }]}>
                        {item.diem_trainer !== null ? `${item.diem_trainer}/100` : 'Đang chờ'}
                      </Text>
                    </View>
                  </View>

                  {tomTat?.nhan_xet_ngan ? (
                    <View
                      style={[
                        styles.aiQuickSummary,
                        tomTat.dat_chuan ? styles.aiQuickGood : styles.aiQuickWarn,
                      ]}
                    >
                      <Ionicons
                        name={tomTat.dat_chuan ? 'checkmark-circle' : 'alert-circle'}
                        size={16}
                        color={tomTat.dat_chuan ? '#10B981' : '#D97706'}
                      />
                      <Text
                        style={[
                          styles.aiQuickSummaryText,
                          { color: tomTat.dat_chuan ? '#065F46' : '#92400E' },
                        ]}
                      >
                        {tomTat.nhan_xet_ngan}
                      </Text>
                    </View>
                  ) : null}

                  {item.nhan_xet_trainer ? (
                    <View style={styles.trainerReviewBox}>
                      <Text style={styles.trainerReviewTitle}>
                        Phản hồi của HLV {item.ten_trainer || ''} ({item.thoi_gian_duyet || ''}):
                      </Text>
                      <Text style={styles.trainerReviewText}>{item.nhan_xet_trainer}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    style={styles.toggleVideoBtn}
                    onPress={() => setVideoDangXemId(dangMo ? null : item.id)}
                  >
                    <Ionicons
                      name={dangMo ? 'chevron-up-outline' : 'chevron-down-outline'}
                      size={18}
                      color={COLORS.primary}
                    />
                    <Text style={styles.toggleVideoText}>
                      {dangMo ? 'Thu gọn bản phân tích' : 'Xem bản phân tích & Video khung xương'}
                    </Text>
                  </TouchableOpacity>

                  {dangMo ? (
                    <View style={styles.historyDetailWrap}>
                      {item.video_url ? (
                        <View style={styles.videoPlayerWrap}>
                          <Video
                            source={{ uri: taoUrlVideo(item.video_url) || '' }}
                            style={styles.videoPlayer}
                            controls={true}
                            resizeMode="contain"
                          />
                        </View>
                      ) : null}

                      {tomTat?.diem_tot?.length ? (
                        <View style={styles.feedbackCard}>
                          <Text style={[styles.feedbackHeaderTitle, { color: '#065F46', marginBottom: 4 }]}>
                            Điểm làm tốt
                          </Text>
                          {tomTat.diem_tot.map((pt, i) => (
                            <Text key={i} style={styles.feedbackItem}>
                              • {pt}
                            </Text>
                          ))}
                        </View>
                      ) : null}

                      {tomTat?.de_xuat_cai_thien?.length ? (
                        <View style={[styles.feedbackCard, styles.improvementCard]}>
                          <Text style={[styles.feedbackHeaderTitle, { color: '#92400E', marginBottom: 4 }]}>
                            Đề xuất cải thiện
                          </Text>
                          {tomTat.de_xuat_cai_thien.map((pt, i) => (
                            <Text key={i} style={styles.feedbackItem}>
                              • {pt}
                            </Text>
                          ))}
                        </View>
                      ) : null}

                      {tomTat?.chi_tiet_rep?.length ? (
                        <View style={styles.repsBox}>
                          <Text style={styles.repsBoxTitle}>
                            Chi tiết từng Rep ({tomTat.chi_tiet_rep.length} reps)
                          </Text>
                          {tomTat.chi_tiet_rep.map((rep) => (
                            <View key={rep.rep} style={styles.repRow}>
                              <View style={styles.repHeader}>
                                <Text style={styles.repNum}>Rep {rep.rep}</Text>
                                <Text
                                  style={[
                                    styles.repStatus,
                                    { color: rep.dat ? '#10B981' : '#EF4444' },
                                  ]}
                                >
                                  {rep.dat ? 'CHUẨN FORM' : 'CẦN SỬA'}
                                </Text>
                              </View>
                              <Text style={styles.repMetrics}>{rep.thong_so}</Text>
                              <Text style={styles.repFeedback}>{rep.nhan_xet}</Text>
                              {rep.goi_y ? <Text style={styles.repAdvice}>Gợi ý: {rep.goi_y}</Text> : null}
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  aiBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textDark },
  headerSubtitle: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    padding: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  tabBtnActive: { backgroundColor: COLORS.primary },
  tabBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  tabBtnTextActive: { color: '#FFF' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 48 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 10 },
  sectionNumberCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionNumberText: { fontSize: 13, fontWeight: '800', color: '#FFF' },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textDark },
  uploadCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
  },
  uploadMainBtn: { borderRadius: 14, overflow: 'hidden', marginBottom: 10 },
  uploadGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  uploadIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadMainTitle: { fontSize: 15, fontWeight: '700', color: '#FFF' },
  uploadMainSub: { fontSize: 11, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    backgroundColor: '#F0F9FA',
    marginBottom: 14,
  },
  recordBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  promptLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textDark, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  chipBtnActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFF' },
  selectedVideoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  selectedVideoLabel: { fontSize: 11, color: COLORS.textMuted },
  selectedVideoTitle: { fontSize: 13, fontWeight: '700', color: COLORS.textDark },
  readyBadge: { backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  readyBadgeText: { fontSize: 11, fontWeight: '700', color: '#166534' },
  submitAnalysisBtn: { borderRadius: 14, overflow: 'hidden' },
  submitGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  submitBtnText: { fontSize: 14, fontWeight: '800', color: '#FFF', letterSpacing: 0.5 },
  sentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E0F2FE',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  sentBannerText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#0369A1', lineHeight: 17 },
  analyzingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
  },
  analyzingTitle: { fontSize: 15, fontWeight: '700', color: COLORS.textDark, marginTop: 14 },
  analyzingSub: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  emptyHintCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  emptyHintText: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center', lineHeight: 18 },
  resultContainer: { gap: 12 },
  videoPlayerWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  videoPlayer: { width: '100%', height: 280, backgroundColor: '#000' },
  videoErrorText: { color: '#FCA5A5', fontSize: 12, textAlign: 'center', paddingHorizontal: 12, paddingTop: 6 },
  videoCaption: { color: '#CBD5E1', fontSize: 11, fontWeight: '600', paddingVertical: 8, textAlign: 'center' },
  scoreHeroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
    gap: 16,
  },
  scoreCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAFAFA',
  },
  scoreBigNumber: { fontSize: 26, fontWeight: '900', lineHeight: 30 },
  scoreOutOf: { fontSize: 11, color: COLORS.textMuted, fontWeight: '600' },
  scoreInfoCol: { flex: 1, gap: 4 },
  ratingTitle: { fontSize: 17, fontWeight: '800', marginBottom: 4 },
  quickStatText: { fontSize: 12, color: COLORS.textDark },
  boldText: { fontWeight: '700' },
  anglesGrid: { flexDirection: 'row', gap: 10 },
  angleCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  angleLabel: { fontSize: 11, color: COLORS.textMuted, marginBottom: 4 },
  angleVal: { fontSize: 13, fontWeight: '700', color: COLORS.textDark },
  feedbackCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  improvementCard: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  errorCard: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', marginBottom: 12 },
  feedbackCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  feedbackHeaderTitle: { fontSize: 13, fontWeight: '800' },
  feedbackItem: { fontSize: 12, color: '#334155', lineHeight: 18, marginBottom: 4 },
  repsBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  repsBoxTitle: { fontSize: 13, fontWeight: '800', color: COLORS.textDark, marginBottom: 8 },
  repRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  repHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
  repNum: { fontSize: 13, fontWeight: '700', color: COLORS.textDark },
  repStatus: { fontSize: 11, fontWeight: '800' },
  repMetrics: { fontSize: 11, color: '#64748B', marginBottom: 2 },
  repFeedback: { fontSize: 12, color: '#334155' },
  repAdvice: { fontSize: 11, color: '#0369A1', marginTop: 3, fontWeight: '600' },
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
  },
  historyTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  historyTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textDark },
  historyDate: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontWeight: '800' },
  historyScoresRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  miniStat: { flex: 1, backgroundColor: '#F8FAFC', borderRadius: 10, padding: 8, alignItems: 'center' },
  miniStatLabel: { fontSize: 10, color: COLORS.textMuted },
  miniStatVal: { fontSize: 13, fontWeight: '800', color: COLORS.textDark, marginTop: 2 },
  trainerReviewBox: {
    marginTop: 10,
    backgroundColor: '#F0F9FA',
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  trainerReviewTitle: { fontSize: 11, fontWeight: '800', color: COLORS.primary, marginBottom: 3 },
  trainerReviewText: { fontSize: 12, color: '#1E293B', lineHeight: 17 },
  aiQuickSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  aiQuickGood: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  aiQuickWarn: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  aiQuickSummaryText: { flex: 1, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  historyDetailWrap: { marginTop: 10, gap: 10 },
  toggleVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  toggleVideoText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  progressBarTrack: {
    width: '100%',
    height: 7,
    backgroundColor: '#E2E8F0',
    borderRadius: 99,
    overflow: 'hidden',
    marginTop: 12,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 99,
  },
  progressPctText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
    marginTop: 5,
  },
  runBackgroundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#E6F4F6',
    borderWidth: 1,
    borderColor: '#B2DFE5',
  },
  runBackgroundBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
});

export default AiVideoAnalysisScreen;
