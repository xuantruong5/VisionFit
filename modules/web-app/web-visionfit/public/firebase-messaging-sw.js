
importScripts( "https://www.gstatic.com/firebasejs/12.6.0/firebase-app-compat.js");

importScripts( "https://www.gstatic.com/firebasejs/12.6.0/firebase-messaging-compat.js");

firebase.initializeApp({
    apiKey: "AIzaSyCkS8_O9oIltkBgGEReVNftH2VZY4MlyeI",
    authDomain: "visionfit-22400.firebaseapp.com",
    projectId: "visionfit-22400",
    storageBucket: "visionfit-22400.firebasestorage.app",
    messagingSenderId: "352909866328",
    appId: "1:352909866328:web:5e3fd8a73d67a3d5e0612d",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || "VisionFit";

    self.registration.showNotification(title, {
        body: payload.notification?.body || "",
        icon: "/favicon.ico",
        data: payload.data || {},
    });
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();

    event.waitUntil(clients.openWindow("/"));
});
