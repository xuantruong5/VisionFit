import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Video from 'react-native-video';
import apiFitlife, { BASE_URL } from '../../general/api';
import { COLORS, PASTEL, SOFT_SHADOW } from '../../general/theme';

interface TomTatAi {
  dat_chuan: boolean;
  nhan_xet_ngan: string;
  diem_tot: string[];
  de_xuat_cai_thien: string[];
  chi_tiet_rep: { rep: number; dat: boolean; thong_so: string; nhan_xet: string; goi_y?: string | null }[];
}

interface VideoAiItem {
  id: number;
  ten_hoc_vien: string | null;
  ten_bai_tap: string;
  ngay_gui: string;
  tong_rep: number;
  rep_dat: number;
  diem_ai: number;
  tom_tat_ai?: TomTatAi;
  diem_trainer: number | null;
  nhan_xet_trainer: string | null;
  trang_thai: string;
  thoi_gian_duyet: string | null;
  video_url: string | null;
}

const layTrangThai = (tt: string) => {
  if (tt === 'da_duyet') return { label: 'Đã xác nhận', color: '#10B981', bg: '#DCFCE7' };
  if (tt === 'da_dieu_chinh') return { label: 'Đã điều chỉnh', color: '#0284C7', bg: '#E0F2FE' };
  if (tt === 'tu_choi') return { label: 'Đề nghị quay lại', color: '#DC2626', bg: '#FEE2E2' };
  return { label: 'Chờ duyệt', color: '#D97706', bg: '#FEF3C7' };
};

const TrainerAiReview = ({ navigation }: any) => {
  const [filter, setFilter] = useState<'cho_duyet' | 'da_duyet' | 'tat_ca'>('cho_duyet');
  const [danhSach, setDanhSach] = useState<VideoAiItem[]>([]);
  const [soChoDuyet, setSoChoDuyet] = useState(0);
  const [loading, setLoading] = useState(false);

  // Item đang mở để xem video & chấm duyệt
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [trangThaiDuyet, setTrangThaiDuyet] = useState<'da_duyet' | 'da_dieu_chinh' | 'tu_choi'>('da_duyet');
  const [diemInput, setDiemInput] = useState('');
  const [nhanXetInput, setNhanXetInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const dangDuyetRef = useRef(false);

  const taiDanhSach = (trangThaiLoc = filter) => {
    setLoading(true);
    apiFitlife
      .get('/trainer/ai-phan-tich/danh-sach', { params: { trang_thai: trangThaiLoc } })
      .then((res) => {
        if (res.data?.status) {
          setDanhSach(res.data.data || []);
          setSoChoDuyet(res.data.so_cho_duyet || 0);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useFocusEffect(
    useCallback(() => {
      taiDanhSach(filter);
    }, [filter])
  );

  const moChiTiet = (item: VideoAiItem) => {
    if (selectedId === item.id) {
      setSelectedId(null);
      return;
    }
    setSelectedId(item.id);
    setTrangThaiDuyet(item.trang_thai === 'da_dieu_chinh' ? 'da_dieu_chinh' : 'da_duyet');
    setDiemInput(String(item.diem_trainer ?? item.diem_ai ?? 0));
    setNhanXetInput(item.nhan_xet_trainer || '');
  };

  const guiKetQuaDuyet = (item: VideoAiItem) => {
    if (dangDuyetRef.current || submitting) return;

    const diem = Number(diemInput);
    if (Number.isNaN(diem) || diem < 0 || diem > 100) {
      Alert.alert('Thông báo', 'Điểm chốt phải nằm trong khoảng 0 đến 100.');
      return;
    }

    dangDuyetRef.current = true;
    setSubmitting(true);
    apiFitlife
      .post(`/trainer/ai-phan-tich/${item.id}/duyet`, {
        trang_thai: trangThaiDuyet,
        diem_trainer: Math.round(diem),
        nhan_xet_trainer: nhanXetInput.trim(),
      })
      .then((res) => {
        if (res.data?.status) {
          Alert.alert('Thành công', 'Đã gửi kết quả kiểm tra lại cho học viên.');
          setSelectedId(null);
          taiDanhSach(filter);
        } else {
          Alert.alert('Lỗi', res.data?.message || 'Không thể gửi duyệt.');
        }
      })
      .catch((err) => {
        Alert.alert('Lỗi', err?.response?.data?.message || 'Không kết nối được máy chủ.');
      })
      .finally(() => {
        dangDuyetRef.current = false;
        setSubmitting(false);
      });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" />

      {/* HEADER CÓ NÚT QUAY LẠI */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={22} color={PASTEL.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Duyệt Video AI Học Viên</Text>
          <Text style={styles.headerSub}>
            Kiểm tra lại kết quả AI và gửi nhận xét chính xác cho học viên
          </Text>
        </View>
      </View>

      {/* BỘ LỌC TRẠNG THÁI */}
      <View style={styles.filterRow}>
        {[
          { key: 'cho_duyet', label: `Chờ duyệt (${soChoDuyet})` },
          { key: 'da_duyet', label: 'Đã xác nhận' },
          { key: 'tat_ca', label: 'Tất cả' },
        ].map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.filterBtn, filter === tab.key && styles.filterBtnActive]}
            onPress={() => setFilter(tab.key as any)}
          >
            <Text style={[styles.filterText, filter === tab.key && styles.filterTextActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 40 }} />
        ) : danhSach.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="videocam-off-outline" size={32} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>Hiện chưa có video nào trong mục này.</Text>
          </View>
        ) : (
          danhSach.map((item) => {
            const badge = layTrangThai(item.trang_thai);
            const dangMo = selectedId === item.id;
            const fullVideoUrl = item.video_url
              ? `${BASE_URL}${item.video_url}&t=${item.id}`
              : null;

            return (
              <View key={item.id} style={styles.card}>
                <TouchableOpacity style={styles.cardTop} onPress={() => moChiTiet(item)} activeOpacity={0.8}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.studentName}>{item.ten_hoc_vien || 'Học viên VisionFit'}</Text>
                    <Text style={styles.exerciseMeta}>
                      {item.ten_bai_tap} • {item.ngay_gui}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.metricsRow}>
                  <View style={styles.metricItem}>
                    <Text style={styles.metricLabel}>AI chấm</Text>
                    <Text style={styles.metricVal}>{item.diem_ai}/100</Text>
                  </View>
                  <View style={styles.metricItem}>
                    <Text style={styles.metricLabel}>Reps chuẩn</Text>
                    <Text style={styles.metricVal}>
                      {item.rep_dat}/{item.tong_rep}
                    </Text>
                  </View>
                  <View style={styles.metricItem}>
                    <Text style={styles.metricLabel}>HLV chốt</Text>
                    <Text style={[styles.metricVal, { color: COLORS.primary }]}>
                      {item.diem_trainer !== null ? `${item.diem_trainer}/100` : '--'}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity style={styles.expandBtn} onPress={() => moChiTiet(item)}>
                  <Ionicons
                    name={dangMo ? 'chevron-up-outline' : 'play-circle-outline'}
                    size={18}
                    color={COLORS.primary}
                  />
                  <Text style={styles.expandBtnText}>
                    {dangMo ? 'Thu gọn' : 'Xem video khung xương & Chốt đánh giá'}
                  </Text>
                </TouchableOpacity>

                {dangMo ? (
                  <View style={styles.reviewPanel}>
                    {fullVideoUrl ? (
                      <View style={styles.videoWrap}>
                        <Video
                          source={{ uri: fullVideoUrl }}
                          style={styles.videoPlayer}
                          controls={true}
                          resizeMode="contain"
                        />
                      </View>
                    ) : null}

                    {item.tom_tat_ai ? (
                      <View style={styles.aiSummaryBox}>
                        <Text style={styles.aiSummaryTitle}>Phân tích sơ bộ từ AI:</Text>
                        <Text style={styles.aiSummaryMain}>{item.tom_tat_ai.nhan_xet_ngan}</Text>
                        {item.tom_tat_ai.de_xuat_cai_thien?.map((err, i) => (
                          <Text key={i} style={styles.aiSummaryWarn}>
                            • Cần sửa: {err}
                          </Text>
                        ))}
                        {item.tom_tat_ai.chi_tiet_rep?.map((rep) => (
                          <Text key={rep.rep} style={styles.aiRepLine}>
                            Rep {rep.rep} ({rep.dat ? 'Chuẩn' : 'Lỗi'}): {rep.thong_so} — {rep.nhan_xet}
                          </Text>
                        ))}
                      </View>
                    ) : null}

                    <Text style={styles.inputLabel}>Kết luận của Huấn luyện viên:</Text>
                    <View style={styles.choiceRow}>
                      {[
                        { key: 'da_duyet', label: 'Xác nhận chuẩn' },
                        { key: 'da_dieu_chinh', label: 'Điều chỉnh' },
                        { key: 'tu_choi', label: 'Quay lại' },
                      ].map((c) => (
                        <TouchableOpacity
                          key={c.key}
                          style={[styles.choiceBtn, trangThaiDuyet === c.key && styles.choiceBtnActive]}
                          onPress={() => setTrangThaiDuyet(c.key as any)}
                        >
                          <Text
                            style={[
                              styles.choiceText,
                              trangThaiDuyet === c.key && styles.choiceTextActive,
                            ]}
                          >
                            {c.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <Text style={styles.inputLabel}>Điểm chốt cuối cùng (0 - 100):</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={diemInput}
                      onChangeText={setDiemInput}
                      placeholder="VD: 85"
                    />

                    <Text style={styles.inputLabel}>Nhận xét gửi lại cho học viên:</Text>
                    <TextInput
                      style={[styles.input, styles.textArea]}
                      multiline
                      value={nhanXetInput}
                      onChangeText={setNhanXetInput}
                      placeholder="VD: Góc gối đạt tốt, chú ý giữ lưng thẳng hơn ở rep cuối..."
                    />

                    <TouchableOpacity
                      style={styles.submitBtn}
                      onPress={() => guiKetQuaDuyet(item)}
                      disabled={submitting}
                    >
                      {submitting ? (
                        <ActivityIndicator size="small" color="#FFF" />
                      ) : (
                        <Text style={styles.submitBtnText}>GỬI KẾT QUẢ CHO HỌC VIÊN</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: PASTEL.ink },
  headerSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  filterBtnActive: { backgroundColor: COLORS.primary },
  filterText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  filterTextActive: { color: '#FFF' },
  content: { padding: 16, paddingBottom: 40 },
  emptyBox: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { fontSize: 13, color: COLORS.textMuted },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SOFT_SHADOW,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  studentName: { fontSize: 15, fontWeight: '800', color: PASTEL.ink },
  exerciseMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metricItem: { flex: 1, backgroundColor: '#F8FAFC', borderRadius: 10, padding: 8, alignItems: 'center' },
  metricLabel: { fontSize: 10, color: COLORS.textMuted },
  metricVal: { fontSize: 13, fontWeight: '800', color: PASTEL.ink, marginTop: 2 },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F0F9FA',
  },
  expandBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  reviewPanel: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 8 },
  videoWrap: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  videoPlayer: { width: '100%', height: 240, backgroundColor: '#000' },
  aiSummaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  aiSummaryTitle: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  aiSummaryMain: { fontSize: 12, fontWeight: '600', color: PASTEL.ink },
  aiSummaryWarn: { fontSize: 11, color: '#B45309', lineHeight: 16 },
  aiRepLine: { fontSize: 11, color: '#475569', lineHeight: 16 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: PASTEL.ink, marginTop: 4 },
  choiceRow: { flexDirection: 'row', gap: 8 },
  choiceBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  choiceBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  choiceText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  choiceTextActive: { color: '#FFF' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: PASTEL.ink,
  },
  textArea: { minHeight: 72, textAlignVertical: 'top' },
  submitBtn: {
    marginTop: 6,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  submitBtnText: { fontSize: 13, fontWeight: '800', color: '#FFF' },
});

export default TrainerAiReview;
