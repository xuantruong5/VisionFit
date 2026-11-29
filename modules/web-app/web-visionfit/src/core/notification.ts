
import api from "./baseRequestAdmin";

export interface NotificationItem {
    id: number;
    title: string;
    message: string;
    type: string;
    read_at: string | null;
    created_at: string;
    data?: Record<string, any> | null;
}

export const notificationService = {

    // 1. Lấy danh sách thông báo Admin
    async getAll() {
        const response = await api.get("admin/notifications");
        return response.data;
    },

    // 2. Đếm thông báo chưa đọc
    async getUnreadCount() {
        const response = await api.get(
            "admin/notifications/unread-count"
        );
        return response.data;
    },

    // 3. Đánh dấu một thông báo đã đọc
    async markAsRead(id: number | string) {
        const response = await api.post(
            `admin/notifications/${id}/read`,
            {}
        );
        return response.data;
    },

    // 4. Đánh dấu tất cả thông báo đã đọc
    async markAllAsRead() {
        const response = await api.post(
            "admin/notifications/read-all",
            {}
        );
        return response.data;
    },

    // 5. Xóa một thông báo
    async deleteOne(id: number | string) {
        const response = await api.delete(
            `admin/thong-bao/${id}`
        );
        return response.data;
    },

    // 6. Xóa tất cả thông báo
    async deleteAll() {
        const response = await api.delete(
            "admin/thong-bao"
        );
        return response.data;
    }
};
