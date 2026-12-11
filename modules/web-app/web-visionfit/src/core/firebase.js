
import { initializeApp } from "firebase/app";
import { getMessaging, getToken, onMessage, isSupported,} from "firebase/messaging";

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

export const getFirebaseToken = async () => {
    try {
        if (!("Notification" in window) || !("serviceWorker" in navigator)) {
            console.log("Trình duyệt không hỗ trợ Notification hoặc Service Worker");
            return null;
        }

        if (!(await isSupported())) {
            console.log("Trình duyệt không hỗ trợ Firebase Messaging");
            return null;
        }

        let permission = Notification.permission;

        if (permission === "default") {
            permission = await Notification.requestPermission();
        }

        if (permission !== "granted") {
            console.log("Chưa cấp quyền thông báo:", permission);
            return null;
        }

        // Đăng ký Service Worker
        const registration = await navigator.serviceWorker.register(
            "/firebase-messaging-sw.js",
            { scope: "/" }
        );

        console.log("Service Worker đăng ký:", registration);

        // Chờ Service Worker kích hoạt
        const worker = registration.installing || registration.waiting || registration.active;

        if (worker && worker.state !== "activated") {
            await new Promise((resolve, reject) => {
                worker.addEventListener("statechange", () => {
                    if (worker.state === "activated") resolve();
                    if (worker.state === "redundant") {
                        reject(new Error("Service Worker bị lỗi khi kích hoạt"));
                    }
                });
            });
        }

        await navigator.serviceWorker.ready;

        const messaging = getMessaging(app);

        const token = await getToken(messaging, {
            vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
            serviceWorkerRegistration: registration,
        });

        console.log("WEB FCM TOKEN:", token);

        return token || null;

    } catch (error) {
        console.error("LỖI LẤY WEB FCM TOKEN:", error);
        return null;
    }
};

export const listenFirebaseMessage = async (callback) => {
    if (!(await isSupported())) return null;

    const messaging = getMessaging(app);
    return onMessage(messaging, callback);
};
