<script setup>
import { ref, onMounted } from "vue";
import { notificationService } from "../../../core/notification";

const notifications = ref([]);
const unreadCount = ref(0);

const getNotifications = async () => {
    try {
        const res = await notificationService.getAll();

        if (res.success) {
            notifications.value = res.data;
        }
    } catch (error) {
        console.error("Lỗi lấy thông báo:", error);
    }
};

const getUnreadCount = async () => {
    try {
        const res = await notificationService.getUnreadCount();

        if (res.success) {
            unreadCount.value = res.count;
        }
    } catch (error) {
        console.error("Lỗi đếm thông báo:", error);
    }
};

onMounted(() => {
    getNotifications();
    getUnreadCount();
});
</script>