
import { PermissionsAndroid, Platform } from 'react-native';
import { getMessaging, getToken,} from '@react-native-firebase/messaging';

// Xin quyền thông báo và lấy FCM Token
export const getFCMToken = async (): Promise<string | null> => {
  try {
    // Android 13 trở lên cần xin quyền thông báo
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const permission = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );

      if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
        console.log('Người dùng chưa cấp quyền thông báo');
        return null;
      }
    }

    // Lấy FCM Token của thiết bị
    const token = await getToken(getMessaging());

    console.log('FCM Token:', token);

    return token;
  } catch (error: any) {
    console.log('Lỗi lấy FCM Token:', error?.code, error?.message);
    return null;
  }
};
