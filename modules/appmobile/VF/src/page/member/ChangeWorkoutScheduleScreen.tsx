import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Alert, } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import { COLORS, SHADOWS } from '../../general/theme';
import apiFitlife from '../../general/api';
import { Calendar, LocaleConfig } from 'react-native-calendars';
import DateTimePicker from '@react-native-community/datetimepicker';

LocaleConfig.locales['vi'] = {
  monthNames: [
    'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4',
    'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8',
    'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
  ],
  monthNamesShort: [
    'Thg 1', 'Thg 2', 'Thg 3', 'Thg 4',
    'Thg 5', 'Thg 6', 'Thg 7', 'Thg 8',
    'Thg 9', 'Thg 10', 'Thg 11', 'Thg 12',
  ],
  dayNames: [
    'Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư',
    'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy',
  ],
  dayNamesShort: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
  today: 'Hôm nay',
};
LocaleConfig.defaultLocale = 'vi';
const ChangeWorkoutScheduleScreen = ({ navigation,route }: any) => {
  // Main Tab: 'auto_trainer' | 'custom'
  const [activeTab, setActiveTab] = useState<'auto_trainer' | 'custom'>(
  route.params?.id_buoi_tap_pt ? 'custom' : 'auto_trainer'
);
  // State cho chế độ chu kỳ (Ngày tập liên tiếp & Ngày nghỉ liên tiếp)
  const [startDayOffset, setStartDayOffset] = useState(0); // 0 = Hôm nay, 1 = Ngày mai
  const [consecutiveWorkoutDays, setConsecutiveWorkoutDays] = useState(3);
  const [consecutiveRestDays, setConsecutiveRestDays] = useState(1);
  const [lichTapPT, setLichTapPT] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [lichBanTrainer, setLichBanTrainer] = useState<any[]>([]);

  const [selectedDate, setSelectedDate] = useState(() => {
  if (route.params?.ngay_tap) {
    return String(route.params.ngay_tap).slice(0, 10);
  }

  const today = new Date();

  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
});
  const [selectedSlot, setSelectedSlot] = useState<any>(null);
  const [idLichCanDoi, setIdLichCanDoi] = useState<number | null>(
  route.params?.id_buoi_tap_pt
    ? Number(route.params.id_buoi_tap_pt)
    : null
);
  const [gioBatDau, setGioBatDau] = useState(new Date(2000, 0, 1, 7, 30));
  const [gioKetThuc, setGioKetThuc] = useState(new Date(2000, 0, 1, 8, 30));
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);


  const markedDates: any = {};
  lichBanTrainer.forEach(item => {
    // Đưa ngày về dạng YYYY-MM-DD
    const date = item.ngay_tap.includes('/')
      ? item.ngay_tap.split('/').reverse().join('-')
      : item.ngay_tap.slice(0, 10);

    if (Number(item.tinh_trang) !== 4) {
      markedDates[date] = {
        marked: true,
        dotColor: '#EF4444',
      };
    }
  });
  if (selectedDate) {
    markedDates[selectedDate] = {
      ...markedDates[selectedDate],
      selected: true,
      selectedColor: '#0E6075',
      selectedTextColor: '#FFFFFF',
    };
  }



  // Lấy lịch tập PT từ Backend
  const getLichTapPT = async () => {
    try {
      setLoading(true);

      const response = await apiFitlife.get('/client/lich-pt');

      if (response.data?.success) {
        setLichTapPT(response.data.data || []);
      } else {
        setLichTapPT([]);
      }
    } catch (error: any) {
      console.log('Lỗi lấy lịch tập PT:', error.response?.data || error.message);
    } finally {
      setLoading(false);
    }
  };
  const getLichBanTrainer = async () => {
    try {
      const response = await apiFitlife.get('/client/lich-ban-trainer');

      if (response.data?.success) {
        setLichBanTrainer(response.data.data.lich_ban || []);
      }
    } catch (error: any) {
      console.log('Lỗi lấy lịch bận:', error.response?.data || error.message);
    }
  };

  useEffect(() => {
    getLichTapPT();
    getLichBanTrainer();
  }, []);



  // Tính trước 14 ngày theo chu kỳ tập / nghỉ
  const generateCyclePreview = () => {
    const list = [];
    const totalCycle = consecutiveWorkoutDays + consecutiveRestDays;
    const now = new Date();
    now.setDate(now.getDate() + startDayOffset);

    for (let i = 0; i < 12; i++) {
      const targetDate = new Date(now);
      targetDate.setDate(now.getDate() + i);

      const cycleIndex = i % totalCycle;
      const isWorkout = cycleIndex < consecutiveWorkoutDays;

      const dateStr = `${targetDate.getDate().toString().padStart(2, '0')}/${(targetDate.getMonth() + 1).toString().padStart(2, '0')}`;
      const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
      const dayName = dayNames[targetDate.getDay()];

      list.push({
        index: i + 1,
        dateStr,
        dayName,
        isWorkout,
        activity: isWorkout ? `Buổi tập ${cycleIndex + 1}` : '🌴 Nghỉ ngơi phục hồi',
      });
    }
    return list;
  };

  const handleDoiLichPT = async () => {
    try {
      // Kiểm tra đã chọn buổi tập cần đổi chưa
      if (!idLichCanDoi) {
        Alert.alert('Thông báo', 'Vui lòng chọn buổi tập cần đổi lịch.');
        return;
      }

      // Lấy giờ bắt đầu và kết thúc
      const gioBatDauMoi =
        `${gioBatDau.getHours().toString().padStart(2, '0')}:${gioBatDau.getMinutes().toString().padStart(2, '0')}`;

      const gioKetThucMoi =
        `${gioKetThuc.getHours().toString().padStart(2, '0')}:${gioKetThuc.getMinutes().toString().padStart(2, '0')}`;

      // Kiểm tra giờ
      if (gioKetThucMoi <= gioBatDauMoi) {
        Alert.alert('Thông báo', 'Giờ kết thúc phải sau giờ bắt đầu.');
        return;
      }

      // Gửi API đổi lịch
      const response = await apiFitlife.post('/client/doi-lich-pt', {
        id_buoi_tap_pt: idLichCanDoi,
        ngay_tap: selectedDate,
        gio_bat_dau: gioBatDauMoi,
        gio_ket_thuc: gioKetThucMoi,
        ghi_chu: 'Hội viên yêu cầu đổi lịch tập PT.',
      });

      if (response.data?.success) {
        Alert.alert(
          'Thành công',
          'Đổi lịch tập PT thành công. Lịch bạn đã đổi sẽ được gửi đến huấn luyện viên',
          [
            {
              text: 'Đồng ý',
              onPress: () => {
                getLichTapPT();
                getLichBanTrainer();
                setActiveTab('auto_trainer');
                setIdLichCanDoi(null);
              },
            },
          ],
        );
      } else {
        Alert.alert('Thông báo', response.data?.message || 'Đổi lịch thất bại.');
      }
    } catch (error: any) {
      console.log(
        'Lỗi đổi lịch PT:',
        error.response?.data || error.message,
      );

      Alert.alert(
        'Thông báo',
        error.response?.data?.message || 'Không thể gửi yêu cầu đổi lịch.',
      );
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Đổi Lịch Tập Luyện</Text>
        <View style={styles.headerSpace} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* MAIN TABS: TỰ ĐỘNG THEO HLV vs TỰ CHỈNH */}
        <View style={styles.mainTabWrap}>
          <TouchableOpacity  style={[styles.mainTabBtn, activeTab === 'auto_trainer' && styles.mainTabBtnActive]} onPress={() => setActiveTab('auto_trainer')} activeOpacity={0.8} >
            <Ionicons name="sparkles" size={16} color={activeTab === 'auto_trainer' ? '#FFFFFF' : COLORS.textMuted} />
            <Text style={[styles.mainTabText, activeTab === 'auto_trainer' && styles.mainTabTextActive]}>
              Theo Huấn Luyện Viên
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.mainTabBtn, activeTab === 'custom' && styles.mainTabBtnActive]} onPress={() => setActiveTab('custom')} activeOpacity={0.8} >
            <Ionicons name="options-outline" size={16} color={activeTab === 'custom' ? '#FFFFFF' : COLORS.textMuted} />
            <Text style={[styles.mainTabText, activeTab === 'custom' && styles.mainTabTextActive]}>
              Tự Chỉnh Lịch
            </Text>
          </TouchableOpacity>
        </View>

        {/* ================= TAB 1: TỰ ĐỘNG THEO HLV ================= */}
        {activeTab === 'auto_trainer' && (
          <View>
            <LinearGradient colors={[COLORS.primary, COLORS.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.trainerScheduleCard}>
              <View style={styles.trainerBadge}>
                <Ionicons name="shield-checkmark" size={14} color="#A7F3D0" />
                <Text style={styles.trainerBadgeText}>CHẾ ĐỘ TỐI ƯU CHUYÊN SÂU</Text>
              </View>

              <Text style={styles.trainerCardTitle}>
                Đồng bộ tự động cùng HLV {lichTapPT[0]?.ho_ten || 'của bạn'}
              </Text>
              <Text style={styles.trainerCardDesc}>
                Huấn luyện viên của bạn sẽ trực tiếp sắp xếp lịch tập, đảm bảo cơ bắp có đủ thời gian phục hồi và đạt hiệu quả tối đa.
              </Text>

              <View style={styles.autoSyncPill}>
                <Ionicons name="sync-circle" size={17} color="#FDE68A" />
                <Text style={styles.autoSyncPillText}>Khi HLV dời ca (qua duyệt), lịch của bạn sẽ tự động nhảy theo</Text>
              </View>
            </LinearGradient>

            <Text style={styles.sectionHeaderTitle}>Lịch tập HLV đã xếp lịch với bạn </Text>
            <View style={styles.scheduleListCard}>
              {loading ? (
                <Text style={{ textAlign: 'center', padding: 20, color: COLORS.textMuted }}>
                  Đang tải lịch tập...
                </Text>
              ) : lichTapPT.length === 0 ? (
                <Text style={{ textAlign: 'center', padding: 20, color: COLORS.textMuted }}>
                  Chưa có lịch tập với huấn luyện viên.
                </Text>
              ) : (
                lichTapPT.map((item, index) => {
                  const trangThai = ({
                    1: { ten: 'Chờ xác nhận', mau: '#2196F3', nen: '#E3F2FD' },
                    2: { ten: 'Đã xác nhận', mau: '#F59E0B', nen: '#FFF3E0' },
                    3: { ten: 'Hoàn thành', mau: '#16A34A', nen: '#DCFCE7' },
                    4: { ten: 'Đã hủy', mau: '#F87171', nen: '#FEE2E2' },
                  } as Record<number, { ten: string; mau: string; nen: string }>)[Number(item.tinh_trang)]
                    || { ten: 'Không xác định', mau: '#6B7280', nen: '#F3F4F6' };
                  return (
                    <View key={item.id} style={[styles.sessionRow, index < lichTapPT.length - 1 && styles.sessionRowBorder]} >
                      <View style={styles.sessionDayBox}>
                        <Text style={styles.sessionDayText}>
                          {item.thu_tap}
                        </Text>
                        <Text style={styles.sessionTimeText}>
                          {item.ngay_tap}
                        </Text>
                        <Text style={styles.sessionTimeText}>
                          {item.gio_bat_dau?.slice(0, 5)} - {item.gio_ket_thuc?.slice(0, 5)}
                        </Text>
                      </View>
                      <View style={styles.sessionFocusBox}>
                        <Text style={styles.sessionFocusText}>
                          {item.ten_ngay_tap}
                        </Text>
                        <View
                          style={[styles.sessionPlaceRow, { backgroundColor: trangThai.nen, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, alignSelf: 'flex-start', }]} >
                          <Ionicons name="calendar-outline" size={12} color={trangThai.mau} />
                          <Text style={[styles.sessionPlaceText, { color: trangThai.mau, fontWeight: '600' }]} >
                            {trangThai.ten}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity style={styles.changeScheduleBtn}  onPress={() => { setIdLichCanDoi(item.id); setActiveTab('custom');}} activeOpacity={0.7} >
                        <Ionicons name="calendar-outline" size={16} color={COLORS.primary} />
                        <Text style={styles.changeScheduleBtnText}>
                          Đổi lịch
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        )}

        {/* ================= TAB 2: TỰ CHỈNH LỊCH ================= */}
        {activeTab === 'custom' && (
          <View>
            {/* CHẾ ĐỘ 1: THỨ CỐ ĐỊNH TRONG TUẦN */}
            <View style={styles.customCard}>
              <Text style={styles.cardSectionLabel}>Chọn ngày tập</Text>
              <Calendar
                current={selectedDate}
                minDate={new Date().toISOString().slice(0, 10)}
                onDayPress={day => {  setSelectedDate(day.dateString); setSelectedSlot(null); }}
                markedDates={markedDates}
                enableSwipeMonths={true}
                firstDay={0}
                theme={{
                  backgroundColor: '#FFFFFF',
                  calendarBackground: '#FFFFFF',

                  monthTextColor: COLORS.textPrimary,
                  textMonthFontSize: 16,
                  textMonthFontWeight: '800',

                  dayTextColor: COLORS.textPrimary,
                  textDayFontSize: 14,
                  textDayFontWeight: '600',

                  textDayHeaderFontSize: 12,
                  textDayHeaderFontWeight: '700',
                  textSectionTitleColor: COLORS.textSecondary,

                  todayTextColor: COLORS.primary,
                  selectedDayBackgroundColor: COLORS.primary,
                  selectedDayTextColor: '#FFFFFF',

                  arrowColor: COLORS.primary,
                  dotColor: '#EF4444',

                  textDisabledColor: '#CBD5E1',
                }}
              />

              <View style={styles.calendarLegend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
                  <Text style={styles.legendText}>Có lịch bận</Text>
                </View>

                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
                  <Text style={styles.legendText}>Ngày đang chọn</Text>
                </View>
              </View>

              <View style={styles.calendarDivider} />

              <Text style={styles.cardSectionLabel}>Lịch bận của Trainer</Text>

              {lichBanTrainer
                .filter(item => {
                  const ngayBan = item.ngay_tap.includes('/')
                    ? item.ngay_tap.split('/').reverse().join('-')
                    : item.ngay_tap.slice(0, 10);

                  return ngayBan === selectedDate &&
                    Number(item.tinh_trang) !== 4 &&
                    Number(item.id) !== Number(idLichCanDoi);
                })
                .map((item, index) => (
                  <View key={item.id || index} style={styles.busyTimeRow}>
                    <Ionicons name="time-outline" size={18} color="#EF4444" />
                    <Text style={styles.busyTimeText}>
                      {item.gio_bat_dau?.slice(0, 5)} - {item.gio_ket_thuc?.slice(0, 5)}
                    </Text>
                    <Text style={styles.busyLabel}>Trainer bận</Text>
                  </View>
                ))}

              <View style={styles.calendarDivider} />

              <Text style={styles.cardSectionLabel}>Tự chọn khung giờ tập</Text>

              <Text style={styles.timeInputLabel}>Giờ bắt đầu</Text>
              <TouchableOpacity  style={styles.timeInput} onPress={() => setShowStartPicker(true)} >
                <Ionicons name="time-outline" size={20} color={COLORS.primary} />
                <Text style={styles.timeInputText}>
                  {gioBatDau.getHours().toString().padStart(2, '0')}:
                  {gioBatDau.getMinutes().toString().padStart(2, '0')}
                </Text>
                <Ionicons name="chevron-down" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>

              {showStartPicker && (
                <DateTimePicker value={gioBatDau} mode="time" is24Hour
                  onChange={(event, date) => {
                    setShowStartPicker(false);
                    if (date) setGioBatDau(date);
                  }}
                />
              )}

              <Text style={styles.timeInputLabel}>Giờ kết thúc</Text>
              <TouchableOpacity style={styles.timeInput} onPress={() => setShowEndPicker(true)} >
                <Ionicons name="time-outline" size={20} color={COLORS.primary} />
                <Text style={styles.timeInputText}>
                  {gioKetThuc.getHours().toString().padStart(2, '0')}:
                  {gioKetThuc.getMinutes().toString().padStart(2, '0')}
                </Text>
                <Ionicons name="chevron-down" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>

              {showEndPicker && (
                <DateTimePicker value={gioKetThuc} mode="time"  is24Hour onChange={(event, date) => { setShowEndPicker(false); if (date) setGioKetThuc(date); }}/>
              )}
            </View>
          </View>
        )}

        {/* NÚT LƯU VÀ CẬP NHẬT LỊCH */}
        <TouchableOpacity style={styles.saveBtn} activeOpacity={0.85} onPress={handleDoiLichPT}>
          <LinearGradient colors={[COLORS.primary, COLORS.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.saveBtnGradient}>
            <Ionicons name="checkmark-done" size={20} color="#FFFFFF" />
            <Text style={styles.saveBtnText}>LƯU VÀ CẬP NHẬT LỊCH TẬP</Text>
          </LinearGradient>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};



const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surfaceTeal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  headerSpace: {
    width: 40,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },

  // MAIN TABS
  mainTabWrap: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 18,
    padding: 4,
    marginBottom: 16,
  },
  mainTabBtn: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mainTabBtnActive: {
    backgroundColor: COLORS.primary,
  },
  mainTabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  mainTabTextActive: {
    color: '#FFFFFF',
  },

  // CARD THEO HLV
  trainerScheduleCard: {
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
    ...SHADOWS.glow,
  },
  trainerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 5,
    marginBottom: 10,
  },
  trainerBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#A7F3D0',
  },
  trainerCardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  trainerCardDesc: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.88)',
    lineHeight: 19,
    marginBottom: 14,
  },
  autoSyncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    gap: 6,
  },
  autoSyncPillText: {
    fontSize: 11.5,
    color: '#FDE68A',
    fontWeight: '600',
    flex: 1,
  },
  sectionHeaderTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 12,
    marginTop: 4,
  },
  scheduleListCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 6,
    ...SHADOWS.card,
    marginBottom: 20,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },
  sessionRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sessionDayBox: {
    width: 100,
  },
  sessionDayText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primary,
  },
  sessionTimeText: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  sessionFocusBox: {
    flex: 1,
  },
  sessionFocusText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sessionPlaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  sessionPlaceText: {
    fontSize: 11.5,
    color: COLORS.textMuted,
  },

  // CUSTOM CARD
  customCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    ...SHADOWS.card,
  },
  cardSectionLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  // SAVE BUTTON
  saveBtn: {
    borderRadius: 999,
    overflow: 'hidden',
    ...SHADOWS.glow,
  },
  saveBtnGradient: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
  changeScheduleBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceTeal,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 9,
    marginLeft: 6,
    gap: 3,
  },

  changeScheduleBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primary,
  },
  calendarLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 12,
    marginBottom: 16,
  },

  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },

  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  legendText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },

  calendarDivider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginBottom: 16,
  },
  busyTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    marginBottom: 8,
    gap: 10,
  },

  busyTimeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#DC2626',
  },

  busyLabel: {
    marginLeft: 'auto',
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },

  noBusyText: {
    fontSize: 13,
    color: '#16A34A',
    backgroundColor: '#DCFCE7',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },

  timeInputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 7,
    marginTop: 8,
  },

  timeInput: {
    height: 48,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
    backgroundColor: '#F8FAFC',
  },

  timeInputText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
export default ChangeWorkoutScheduleScreen;
