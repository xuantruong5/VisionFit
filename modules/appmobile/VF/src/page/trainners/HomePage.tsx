import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, StatusBar, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { PASTEL, RADIUS, SOFT_SHADOW } from '../../general/theme';
import apiFitlife from '../../general/api';
import { useFocusEffect } from '@react-navigation/native';

// Dữ liệu mẫu (Frontend Mock Data) - sẽ thay bằng API sau
const TRAINER_AVATAR = 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200&auto=format&fit=crop&q=80';

const STATS = [
  { icon: 'calendar-outline', value: '8', label: 'Ca hôm nay', bg: PASTEL.tealSoft, ink: PASTEL.teal, route: 'Schedule' },
  { icon: 'people-outline', value: '24', label: 'Học viên', bg: PASTEL.mint, ink: PASTEL.mintInk, route: 'Members' },
  { icon: 'star-outline', value: '4.9', label: 'Đánh giá', bg: PASTEL.butter, ink: PASTEL.butterInk, route: 'Profile' },
  { icon: 'wallet-outline', value: '12.5tr', label: 'Thu nhập', bg: PASTEL.peach, ink: PASTEL.peachInk, route: 'Income' },
];
const RECENT_MEMBERS = [
  { name: 'Nguyễn Văn An', goal: 'Giảm cân', sessions: 18, totalSessions: 24, avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80' },
  { name: 'Trần Minh Anh', goal: 'Tăng cơ', sessions: 12, totalSessions: 20, avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80' },
  { name: 'Phạm Thu Hà', goal: 'Giảm cân', sessions: 21, totalSessions: 24, avatar: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=200&auto=format&fit=crop&q=80' },
];



const HomePage = ({ navigation }: any) => {
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingAiCount, setPendingAiCount] = useState(0);
  const [dashboard, setDashboard] = useState<any>(null);
  const hocVienGanDay = dashboard?.hoc_vien_gan_day || [];
  const fetchDashboard = async () => {
    try {
      const response = await apiFitlife.get('/trainer/dashboard');

      if (response.data.success) {
        setDashboard(response.data.data);
      }
    } catch (error: any) {
      console.log(
        'Lỗi lấy Dashboard:',
        error.response?.data || error.message
      );
    }
  };
  const fetchUnreadCount = async () => {
    try {
      const response = await apiFitlife.get('/trainer/thong-bao');

      if (response.data.success) {
        setUnreadCount(response.data.so_thong_bao_chua_doc || 0);
      }
    } catch (error: any) {
      console.log('Lỗi lấy số thông báo:', error.response?.data || error.message);
    }
  };
  // Dữ liệu trainer
  const trainer = dashboard?.trainer;
  const thongKe = dashboard?.thong_ke;
  const todaySessions = dashboard?.lich_day_hom_nay || [];
  const nextSession = dashboard?.ca_tiep_theo;

  const fetchPendingAiCount = () => {
    apiFitlife
      .get('/trainer/ai-phan-tich/danh-sach', { params: { trang_thai: 'cho_duyet' } })
      .then((res) => {
        if (res.data?.status) setPendingAiCount(res.data.so_cho_duyet || 0);
      })
      .catch(() => {});
  };

  // Mỗi lần quay lại HomePage sẽ cập nhật số thông bá
  useFocusEffect(
    useCallback(() => {
      fetchDashboard();
      fetchUnreadCount();
      fetchPendingAiCount();
    }, [])
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* 1. LỜI CHÀO */}
        <View style={styles.headerRow}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation?.navigate('Profile')}>
            <Image source={{ uri: trainer?.hinh_anh?.startsWith('http') ? trainer.hinh_anh : TRAINER_AVATAR }} style={styles.avatar} />
          </TouchableOpacity>
          <View style={styles.flex}>
            <View style={styles.greetingRow}>
              <Ionicons name="sunny" size={13} color={PASTEL.butterInk} />
              <Text style={styles.greeting}>Chào buổi sáng</Text>
            </View>
            <Text style={styles.name}>{trainer?.ho_ten || 'Huấn luyện viên'}</Text>
          </View>
          <TouchableOpacity style={styles.roundBtn} activeOpacity={0.7} onPress={() => navigation?.navigate('TrainerAiReview')}>
            <Ionicons name="videocam-outline" size={19} color={PASTEL.teal} />
            {pendingAiCount > 0 && (
              <View style={styles.notiBadge}>
                <Text style={styles.notiBadgeText}>
                  {pendingAiCount > 99 ? '99+' : pendingAiCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.roundBtn} activeOpacity={0.7} onPress={() => navigation?.navigate('TrainerChat')}>
            <Ionicons name="chatbubble-outline" size={19} color={PASTEL.ink} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.roundBtn} activeOpacity={0.7} onPress={() => navigation?.navigate('TrainerNotifications')} >
            <Ionicons name="notifications-outline" size={19} color={PASTEL.ink} />
            {unreadCount > 0 && (
              <View style={styles.notiBadge}>
                <Text style={styles.notiBadgeText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* 2. TỔNG QUAN HÔM NAY */}
        <View style={styles.todayCard}>
          <View style={styles.flex}>
            <Text style={styles.todayLabel}>Hôm nay bạn có</Text>
            <Text style={styles.todayValue}>
              {thongKe?.tong_ca_day ?? 0}
              <Text style={styles.todayUnit}> ca dạy</Text>
            </Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${thongKe?.tong_ca_day > 0 ? (thongKe.ca_hoan_thanh / thongKe.tong_ca_day) * 100 : 0}%` }]} />
            </View>
          </View>

          <View style={styles.todayCount}>
            <Text style={styles.todayCountValue}>
              {thongKe?.ca_hoan_thanh ?? 0}
            </Text>
            <Text style={styles.todayCountTotal}>
              /{thongKe?.tong_ca_day ?? 0} xong
            </Text>
          </View>
        </View>

        {/* 3. THỐNG KÊ */}
        <Text style={styles.sectionTitle}>Tổng quan</Text>
        <View style={styles.grid}>
          {STATS.map((item) => (
            <TouchableOpacity key={item.label} style={styles.statCard} activeOpacity={0.85} onPress={() => navigation?.navigate(item.route)} >
              <View style={[styles.statIcon, { backgroundColor: item.bg }]}>
                <Ionicons name={item.icon} size={18} color={item.ink} />
              </View>
              <View>
                <Text style={styles.statLabel}>{item.label}</Text>
                <Text style={styles.statValue}>
                  {item.label === 'Ca hôm nay'
                    ? thongKe?.tong_ca_day ?? 0
                    : item.label === 'Học viên'
                      ? thongKe?.tong_hoc_vien ?? 0
                      : item.value}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
        {/* 4. CA DẠY TIẾP THEO - KHỐI TỐI */}
        <View style={styles.darkBlock}>
          <View style={styles.darkHeader}>
            <Text style={styles.darkTitle}>Ca dạy tiếp theo</Text>
            <Text style={styles.darkTime}>
              {nextSession?.gio_bat_dau?.slice(0, 5) || '--:--'}
            </Text>
          </View>

          {nextSession ? (
            <View style={styles.nextRow}>
              <Image source={{ uri: nextSession.anh_dai_dien || TRAINER_AVATAR }} style={styles.nextAvatar} />
              <View style={styles.flex}>
                <Text style={styles.nextName}>
                  {nextSession.ho_ten}
                </Text>
                <Text style={styles.nextSub}>
                  {nextSession.ten_ngay_tap}
                  {' · '}
                  {nextSession.gio_bat_dau?.slice(0, 5)}
                </Text>
              </View>
              <TouchableOpacity style={styles.whiteCircle} activeOpacity={0.8}
                onPress={() => navigation?.navigate('ChatRoom', { name: nextSession.ho_ten })} >
                <Ionicons name="chatbubble-outline" size={17} color={PASTEL.dark} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.whiteCircle} activeOpacity={0.8}>
                <Ionicons name="call-outline" size={17} color={PASTEL.dark} />
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.nextSub}>
              Ngày hôm nay bạn đã hết ca dạy. Hãy nghỉ ngơi và chuẩn bị cho ngày mai nhé!
            </Text>
          )}
        </View>

        {/* 5. LỊCH HÔM NAY */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Lịch hôm nay</Text>
          <TouchableOpacity style={styles.linkPill} onPress={() => navigation?.navigate('Schedule')}>
            <Text style={styles.linkText}>Xem lịch</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          {todaySessions.length > 0 ? (
            todaySessions.map((item: any) => (
              <View key={item.id} style={styles.sessionRow}>
                <Text style={styles.sessionTime}>
                  {item.gio_bat_dau?.slice(0, 5)}
                </Text>
                <View style={styles.flex}>
                  <Text style={styles.sessionName}>
                    {item.ho_ten}
                  </Text>
                  <Text style={styles.sessionType}>
                    {item.gio_bat_dau?.slice(0, 5)}
                    {' - '}
                    {item.gio_ket_thuc?.slice(0, 5)}
                  </Text>
                </View>
                {item.tinh_trang === 3 ? (
                  <View style={[styles.statusPill, styles.statusDone]}>
                    <Text style={[styles.statusText, styles.statusDoneText]}>
                      Hoàn Thành
                    </Text>
                  </View>
                ) : item.tinh_trang === 1 ? (
                  <View style={[styles.statusPill, styles.statusNext]}>
                    <Text style={[styles.statusText, styles.statusNextText]}>
                      Chờ xác nhận
                    </Text>
                  </View>
                ) : item.tinh_trang === 2 &&
                  new Date().toTimeString().slice(0, 8) >= item.gio_bat_dau &&
                  new Date().toTimeString().slice(0, 8) < item.gio_ket_thuc ? (
                  <View style={[styles.statusPill, styles.statusActive]}>
                    <Text style={[styles.statusText, styles.statusActiveText]}>
                      Đang diễn ra
                    </Text>
                  </View>
                ) : item.tinh_trang === 2 ? (
                  <View style={[styles.statusPill, styles.statusNext]}>
                    <Text style={[styles.statusText, styles.statusNextText]}>
                      Sắp Tới
                    </Text>
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.sessionType}>Hôm nay chưa có lịch dạy.</Text>
          )}
        </View>

        {/* 6. HỌC VIÊN GẦN ĐÂY */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Học viên gần đây</Text>
          <TouchableOpacity style={styles.linkPill} onPress={() => navigation?.navigate('Members')} >
            <Text style={styles.linkText}>Tất cả</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          {hocVienGanDay.length > 0 ? (
            hocVienGanDay.map((item: any) => {
              const progress = item.so_buoi_pt > 0 ? Math.round((item.so_buoi_hoan_thanh / item.so_buoi_pt) * 100) : 0;
              return (
                <TouchableOpacity key={item.id_chi_tiet_dang_ky_goi} style={styles.memberRow} activeOpacity={0.8} onPress={() => navigation?.navigate('MemberDetail', {  member: item })} >
                  <Image source={{ uri: item.anh_dai_dien || TRAINER_AVATAR }}  style={styles.memberAvatar} />
                  <View style={styles.flex}>
                    <Text style={styles.memberName}>{item.ho_ten}</Text>
                    <Text style={styles.memberGoal}>
                      {item.so_buoi_hoan_thanh}/{item.so_buoi_pt} buổi PT đã hoàn thành
                    </Text>
                    <View style={styles.memberTrack}>
                      <View style={[ styles.memberFill, { width: `${progress}%` }  ]} />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <Text style={{ textAlign: 'center', color: '#888', padding: 16 }}>
              Chưa có học viên gần đây.
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};



const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PASTEL.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
  },

  // LỜI CHÀO
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  greeting: {
    fontSize: 12.5,
    color: PASTEL.inkSoft,
    fontWeight: '600',
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: PASTEL.ink,
    marginTop: 2,
  },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PASTEL.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...SOFT_SHADOW,
  },
  notiDot: {
    position: 'absolute',
    top: 11,
    right: 12,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: PASTEL.peachInk,
  },

  // HÔM NAY
  todayCard: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 16,
    backgroundColor: PASTEL.surface,
    borderRadius: RADIUS.lg,
    padding: 20,
    marginTop: 18,
    ...SOFT_SHADOW,
  },
  todayLabel: {
    fontSize: 13,
    color: PASTEL.inkSoft,
    fontWeight: '600',
  },
  todayValue: {
    fontSize: 34,
    fontWeight: '800',
    color: PASTEL.ink,
    marginTop: 2,
  },
  todayUnit: {
    fontSize: 16,
    fontWeight: '600',
    color: PASTEL.inkSoft,
  },
  progressTrack: {
    height: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: PASTEL.track,
    marginTop: 12,
    overflow: 'hidden',
  },
  // progressFill: {
  //   width: '37%',
  //   height: 8,
  //   borderRadius: RADIUS.pill,
  //   backgroundColor: PASTEL.teal,
  // },
  progressFill: {
    height: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: PASTEL.teal,
  },
  todayCount: {
    alignItems: 'flex-end',
  },
  todayCountValue: {
    fontSize: 30,
    fontWeight: '800',
    color: PASTEL.ink,
  },
  todayCountTotal: {
    fontSize: 12,
    color: PASTEL.inkMuted,
    fontWeight: '600',
  },

  // SECTION
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: PASTEL.ink,
    marginTop: 26,
    marginBottom: 12,
  },
  linkPill: {
    backgroundColor: PASTEL.surface,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: RADIUS.pill,
    justifyContent: 'center',
    marginTop: 12,
    ...SOFT_SHADOW,
  },
  linkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PASTEL.ink,
  },
  card: {
    backgroundColor: PASTEL.surface,
    borderRadius: RADIUS.lg,
    padding: 8,
    ...SOFT_SHADOW,
  },

  // THỐNG KÊ
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  statCard: {
    width: '48.3%',
    height: 124,
    justifyContent: 'space-between',
    backgroundColor: PASTEL.surface,
    borderRadius: 28,
    padding: 16,
    ...SOFT_SHADOW,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statLabel: {
    fontSize: 12.5,
    color: PASTEL.inkSoft,
    fontWeight: '600',
  },
  statValue: {
    fontSize: 26,
    fontWeight: '800',
    color: PASTEL.ink,
    marginTop: 2,
  },

  // KHỐI TỐI
  darkBlock: {
    backgroundColor: PASTEL.dark,
    borderRadius: RADIUS.lg,
    padding: 18,
    marginTop: 14,
  },
  darkHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  darkTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: PASTEL.surface,
  },
  darkTime: {
    fontSize: 28,
    fontWeight: '800',
    color: PASTEL.surface,
  },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nextAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  nextName: {
    fontSize: 15.5,
    fontWeight: '600',
    color: PASTEL.surface,
  },
  nextSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.6)',
    marginTop: 2,
    fontWeight: '600',
  },
  whiteCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PASTEL.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // LỊCH HÔM NAY
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  sessionRowActive: {
    backgroundColor: PASTEL.surfaceSoft,
  },
  sessionTime: {
    width: 48,
    fontSize: 15,
    fontWeight: '600',
    color: PASTEL.ink,
  },
  sessionName: {
    fontSize: 15,
    fontWeight: '600',
    color: PASTEL.ink,
  },
  sessionType: {
    fontSize: 12,
    color: PASTEL.inkSoft,
    marginTop: 2,
    fontWeight: '600',
  },
  mutedText: {
    color: PASTEL.inkMuted,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  statusActive: {
    backgroundColor: '#DCFCE7',
  },
  statusActiveText: {
    color: '#16A34A',
  },

  statusDone: {
    backgroundColor: PASTEL.mint,
  },
  statusDoneText: {
    color: PASTEL.mintInk,
  },
  statusNext: {
    backgroundColor: PASTEL.peach,
  },
  statusNextText: {
    color: PASTEL.peachInk,
  },

  // HỌC VIÊN
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  memberAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
    color: PASTEL.ink,
  },
  memberGoal: {
    fontSize: 12,
    color: PASTEL.inkSoft,
    marginTop: 2,
    fontWeight: '600',
  },
  memberTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: PASTEL.track,
    marginTop: 8,
    overflow: 'hidden',
  },
  memberFill: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: PASTEL.mintInk,
  },
  notiBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 10,
    backgroundColor: '#FF4545',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },

  notiBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
});
export default HomePage;