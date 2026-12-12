<template>
    <header class="top-rocker">
        <div class="top-left">
            <button class="menu-toggle" title="Mở menu" @click="toggleSidebar">
                <i class="bi bi-list"></i>
            </button>

            <div class="page-info">
                <span>VISIONFIT</span>
                <strong>Admin Portal</strong>
            </div>
        </div>

        <div class="top-right">
            <div class="system-status">
                <span class="status-dot"></span>
                Hệ thống hoạt động
            </div>

            <div class="divider"></div>
            <div class="notification-wrapper">
                <button class="notification-button" @click="toggleNotifications">
                    <span class="notification-icon"><i class="bi bi-bell-fill"></i></span>

                    <span v-if="unreadCount > 0" class="notification-badge">
                        {{ unreadCount > 99 ? '99+' : unreadCount }}
                    </span>
                </button>

                <div v-if="showNotifications" class="notification-menu">
                    <div class="notification-header">
                        <strong>Thông báo</strong>

                        <div class="notification-actions">
                            <button v-if="unreadCount > 0" @click.stop="markAllAsRead">
                                Đọc tất cả
                            </button>

                            <button v-if="notifications.length > 0" class="delete-all-button"
                                @click.stop="deleteAllNotifications">
                                Xóa tất cả
                            </button>
                        </div>
                    </div>

                    <div v-if="notifications.length === 0" class="empty-notification">
                        Chưa có thông báo
                    </div>

                    <div v-for="item in notifications" :key="item.id" class="notification-item"
                        :class="{ unread: !item.read_at }" @click="markAsRead(item)">
                        <div class="notification-content">
                            <strong>
                                {{ item.title || (item.data && item.data.title) }}
                            </strong>

                            <p>
                                {{ item.message || (item.data && item.data.message) }}
                            </p>

                            <small>{{ item.created_at }}</small>
                        </div>

                        <div class="notification-item-actions">
                            <span v-if="!item.read_at" class="unread-dot"></span>

                            <button class="delete-notification-button" title="Xóa thông báo"
                                @click.stop="deleteNotification(item)">
                                ×
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <div class="admin-wrapper">
                <button class="admin-button" @click="showMenu = !showMenu">
                    <div class="admin-avatar">
                        {{ avatarInitial }}
                    </div>

                    <div class="admin-info">
                        <strong>{{ adminName }}</strong>
                        <span>Gym Admin</span>
                    </div>

                    <span class="arrow" :class="{ active: showMenu }">
                        <i class="bi bi-chevron-down"></i>
                    </span>
                </button>

                <div v-if="showMenu" class="profile-menu">
                    <div class="menu-profile">
                        <div class="admin-avatar large">
                            {{ avatarInitial }}
                        </div>

                        <div>
                            <strong>{{ adminName }}</strong>
                            <span>{{ adminEmail }}</span>
                        </div>
                    </div>

                    <div class="menu-divider"></div>

                    <button class="menu-item" @click="goAccount">
                        <span class="menu-icon"><i class="bi bi-person-gear"></i></span>

                        <div>
                            <strong>Tài khoản</strong>
                            <small>Thông tin & phân quyền</small>
                        </div>
                    </button>

                    <button class="menu-item logout" @click="logout">
                        <span class="menu-icon"><i class="bi bi-box-arrow-right"></i></span>

                        <div>
                            <strong>Đăng xuất</strong>
                            <small>Thoát khỏi Admin Portal</small>
                        </div>
                    </button>
                </div>
            </div>
        </div>
    </header>
</template>

<script>
import api from '../../../core/baseRequestAdmin';
import { createToaster } from '@meforma/vue-toaster'
import { notificationService } from '../../../core/notification';

const toaster = createToaster({ position: 'top-right' })

export default {
    name: "TopRocker",

    data() {
        return {
            showMenu: false,
            showNotifications: false,
            adminName: localStorage.getItem('ho_ten_admin') || 'VisionFit Admin',
            adminEmail: localStorage.getItem('email_admin') || 'admin@visionfit.vn',

            notifications: [],
            unreadCount: 0,
        }
    },

    computed: {
        avatarInitial() {
            if (!this.adminName) return 'AD';
            const parts = this.adminName.trim().split(' ');
            return parts[parts.length - 1].charAt(0).toUpperCase();
        }
    },

    methods: {
        // LẤY DANH SÁCH THÔNG BÁO
        async getNotifications() {
            try {
                const res = await notificationService.getAll();

                if (res.success) {
                    this.notifications = res.data || [];
                }
            } catch (error) {
                console.error("Lỗi lấy thông báo:", error);
            }
        },
        // ==============================
        // ĐẾM THÔNG BÁO CHƯA ĐỌC
        // ==============================
        async getUnreadCount() {
            try {
                const res = await notificationService.getUnreadCount();

                if (res.success) {
                    this.unreadCount = res.count || 0;
                }
            } catch (error) {
                console.error("Lỗi đếm thông báo:", error);
            }
        },

        // ==============================
        // MỞ / ĐÓNG DANH SÁCH THÔNG BÁO
        // ==============================
        async toggleNotifications() {
            this.showNotifications = !this.showNotifications;

            // Đóng menu tài khoản nếu đang mở
            this.showMenu = false;

            if (this.showNotifications) {
                await Promise.all([
                    this.getNotifications(),
                    this.getUnreadCount()
                ]);
            }
        },

        // ==============================
        // ĐÁNH DẤU MỘT THÔNG BÁO ĐÃ ĐỌC
        // ==============================
        async markAsRead(item) {
            if (item.read_at) return;

            try {
                await notificationService.markAsRead(item.id);

                item.read_at = new Date().toISOString();

                this.unreadCount = Math.max(
                    0,
                    this.unreadCount - 1
                );

            } catch (error) {
                console.error("Lỗi đánh dấu đã đọc:", error);
            }
        },

        // ==============================
        // ĐÁNH DẤU TẤT CẢ ĐÃ ĐỌC
        // ==============================
        async markAllAsRead() {
            try {
                await notificationService.markAllAsRead();

                const now = new Date().toISOString();

                this.notifications.forEach(item => {
                    if (!item.read_at) {
                        item.read_at = now;
                    }
                });

                this.unreadCount = 0;

                toaster.success("Đã đánh dấu tất cả thông báo đã đọc");

            } catch (error) {
                console.error("Lỗi đánh dấu tất cả đã đọc:", error);
                toaster.error("Không thể cập nhật thông báo");
            }
        },
        // XÓA MỘT THÔNG BÁO
        async deleteNotification(item) {
            const confirmed = await this.$notify.confirm({
                title: 'Xóa thông báo',
                message: 'Bạn có chắc chắn muốn xóa thông báo này không?',
                confirmText: 'Xóa',
                type: 'danger',
            });

            if (!confirmed) return;

            try {
                const res = await notificationService.deleteOne(item.id);

                if (res.success) {
                    // Xóa khỏi giao diện
                    this.notifications = this.notifications.filter(
                        notification => notification.id !== item.id
                    );

                    // Nếu thông báo chưa đọc thì giảm số lượng
                    if (!item.read_at) {
                        this.unreadCount = Math.max(
                            0,
                            this.unreadCount - 1
                        );
                    }

                    this.$notify.success('Đã xóa thông báo');
                } else {
                    this.$notify.error(res.message || 'Không thể xóa thông báo');
                }

            } catch (error) {
                console.error("Lỗi xóa thông báo:", error);
                this.$notify.error('Không thể xóa thông báo');
            }
        },

        // XÓA TẤT CẢ THÔNG BÁO
        async deleteAllNotifications() {
            const confirmed = await this.$notify.confirm({
                title: 'Xóa tất cả thông báo',
                message: 'Bạn có chắc chắn muốn xóa toàn bộ danh sách thông báo không?',
                confirmText: 'Xóa tất cả',
                type: 'danger',
            });

            if (!confirmed) return;

            try {
                const res = await notificationService.deleteAll();

                if (res.success) {
                    this.notifications = [];
                    this.unreadCount = 0;

                    this.$notify.success('Đã xóa tất cả thông báo');
                } else {
                    this.$notify.error(res.message || 'Không thể xóa thông báo');
                }

            } catch (error) {
                console.error("Lỗi xóa tất cả thông báo:", error);
                this.$notify.error('Không thể xóa tất cả thông báo');
            }
        },

        toggleSidebar() {
            window.dispatchEvent(new CustomEvent('admin-menu-toggle'));
        },

        goAccount() {
            this.showMenu = false;
            this.$router.push('/admin/phan-quyen');
        },

        logout() {
            this.showMenu = false;
            const token = localStorage.getItem('token_admin');
            if (token) {
                api.post('admin/logout').catch(() => { });
            }
            localStorage.removeItem('token_admin');
            localStorage.removeItem('ho_ten_admin');
            localStorage.removeItem('email_admin');
            toaster.success('Đã đăng xuất khỏi hệ thống quản trị');
            this.$router.push('/admin/login');
        }
    },
    // ==============================
    // KHỞI TẠO COMPONENT
    // ==============================
    mounted() {
        this.getNotifications();
        this.getUnreadCount();
    }
}
</script>

<style scoped>
.menu-toggle {
    display: none;
    width: 40px;
    height: 40px;
    margin-right: 12px;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border: 1px solid #d8eef1;
    border-radius: 11px;
    background: #f4fbfc;
    color: #0d7f8d;
    font-size: 22px;
    cursor: pointer;
}

@media (max-width: 991px) {
    .menu-toggle {
        display: flex;
    }

    .top-rocker {
        padding: 0 16px !important;
    }
}

@media (max-width: 640px) {
    .top-rocker {
        height: 64px !important;
    }

    .system-status,
    .divider,
    .admin-info,
    .arrow {
        display: none !important;
    }

    .top-right {
        gap: 8px !important;
    }

    .page-info>strong {
        font-size: 14.5px !important;
    }

    .notification-menu {
        position: fixed !important;
        top: 70px !important;
        left: 10px !important;
        right: 10px !important;
        width: auto !important;
    }

    .profile-menu {
        max-width: calc(100vw - 20px);
    }
}

.top-rocker {
    position: sticky;
    top: 0;
    z-index: 50;
    height: 76px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 28px;
    border-bottom: 1px solid #d8eef1;
    background: rgba(255, 255, 255, 0.96);
    backdrop-filter: blur(10px);
}

.top-left,
.top-right {
    display: flex;
    align-items: center;
}

.page-info>span {
    display: block;
    color: #0d7f8d;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 1.4px;
}

.page-info>strong {
    display: block;
    margin-top: 2px;
    color: #11343a;
    font-size: 16px;
}

.top-right {
    gap: 14px;
}

.system-status {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 9px;
    border-radius: 999px;
    background: #eaf8f2;
    color: #2c7c60;
    font-size: 12px;
    font-weight: 700;
}

.status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #36a576;
}

.divider {
    width: 1px;
    height: 30px;
    background: #d8eef1;
}

.admin-wrapper {
    position: relative;
}

.admin-button {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 5px 7px;
    border: none;
    border-radius: 11px;
    background: transparent;
    text-align: left;
    transition: 0.15s ease;
}

.admin-button:hover {
    background: #edf8f9;
}

.admin-avatar {
    width: 35px;
    height: 35px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 10px;
    background: #dff6f8;
    color: #075e68;
    font-size: 12.5px;
    font-weight: 800;
}

.admin-avatar.large {
    width: 42px;
    height: 42px;
}

.admin-info strong,
.admin-info span {
    display: block;
}

.admin-info strong {
    color: #11343a;
    font-size: 13px;
}

.admin-info span {
    margin-top: 2px;
    color: #71949a;
    font-size: 11.5px;
}

.arrow {
    color: #71949a;
    font-size: 12.5px;
    transition: 0.2s ease;
}

.arrow.active {
    transform: rotate(180deg);
}

.profile-menu {
    position: absolute;
    top: calc(100% + 10px);
    right: 0;
    width: 265px;
    padding: 10px;
    border: 1px solid #d8eef1;
    border-radius: 15px;
    background: white;
    box-shadow: 0 15px 38px rgba(13, 127, 141, 0.14);
}

.menu-profile {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px;
}

.menu-profile strong,
.menu-profile span {
    display: block;
}

.menu-profile strong {
    color: #11343a;
    font-size: 13.5px;
}

.menu-profile span {
    margin-top: 3px;
    color: #71949a;
    font-size: 11.5px;
}

.menu-divider {
    height: 1px;
    margin: 6px 0;
    background: #e7f2f3;
}

.menu-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 9px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: left;
}

.menu-item:hover {
    background: #edf8f9;
}

.menu-icon {
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 9px;
    background: #dff6f8;
    color: #075e68;
    font-size: 12.5px;
    font-weight: 800;
}

.menu-item strong,
.menu-item small {
    display: block;
}

.menu-item strong {
    color: #11343a;
    font-size: 13px;
}

.menu-item small {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 11px;
}

.menu-item.logout:hover {
    background: #fff3f3;
}

.menu-item.logout .menu-icon {
    background: #feecec;
    color: #b94f4f;
}

.menu-item.logout strong {
    color: #b94f4f;
}

.notification-wrapper {
    position: relative;
}

.notification-button {
    position: relative;
    width: 40px;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 11px;
    background: #edf8f9;
    color: #0d7f8d;
    font-size: 18px;
    cursor: pointer;
}

.notification-button:hover {
    background: #dff6f8;
}

.notification-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    line-height: 1;
}

.notification-badge {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 19px;
    height: 19px;
    padding: 0 4px;
    display: flex;
    justify-content: center;
    align-items: center;
    border: 2px solid white;
    border-radius: 20px;
    background: #e74c3c;
    color: white;
    font-size: 10px;
    font-weight: 700;
}

.notification-menu {
    position: absolute;
    top: calc(100% + 15px);
    right: -80px;
    width: 350px;
    max-height: 420px;
    overflow-y: auto;
    border: 1px solid #d8eef1;
    border-radius: 14px;
    background: white;
    box-shadow: 0 15px 38px rgba(13, 127, 141, 0.14);
    z-index: 100;
}

.notification-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 15px;
    border-bottom: 1px solid #e7f2f3;
}

.notification-header strong {
    color: #11343a;
    font-size: 15px;
}

.notification-header button {
    border: none;
    background: none;
    color: #0d7f8d;
    font-size: 12px;
    cursor: pointer;
}

.notification-item {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 13px 15px;
    border-bottom: 1px solid #edf4f5;
    cursor: pointer;
}

.notification-item:hover {
    background: #f4fafb;
}

.notification-item.unread {
    background: #edf8f9;
}

.notification-content {
    min-width: 0;
}

.notification-content strong {
    color: #11343a;
    font-size: 13px;
}

.notification-content p {
    margin: 5px 0;
    color: #66858a;
    font-size: 12px;
}

.notification-content small {
    color: #9aafb2;
    font-size: 10px;
}

.unread-dot {
    width: 8px;
    height: 8px;
    flex-shrink: 0;
    margin-top: 5px;
    border-radius: 50%;
    background: #0d7f8d;
}

.empty-notification {
    padding: 30px 15px;
    color: #8aa7ab;
    font-size: 13px;
    text-align: center;
}

.notification-actions {
    display: flex;
    align-items: center;
    gap: 10px;
}

.notification-actions button {
    border: none;
    background: none;
    color: #0d7f8d;
    font-size: 12px;
    cursor: pointer;
}

.notification-actions .delete-all-button {
    color: #dc5555;
}

.notification-item-actions {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    flex-shrink: 0;
}

.delete-notification-button {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #a0aeb0;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
}

.delete-notification-button:hover {
    background: #feecec;
    color: #dc5555;
}
</style>