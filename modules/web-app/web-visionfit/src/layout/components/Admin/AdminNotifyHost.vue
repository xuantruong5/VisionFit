<template>
    <div class="vf-notify-root">
        <!-- Toast stack (góc trên phải) -->
        <transition-group name="vf-toast" tag="div" class="vf-toast-container">
            <div v-for="item in state.toasts" :key="item.id" class="vf-toast" :class="`vf-toast--${item.type}`">
                <div class="vf-toast-icon">
                    <i v-if="item.type === 'success'" class="bi bi-check-circle-fill"></i>
                    <i v-else-if="item.type === 'error'" class="bi bi-x-circle-fill"></i>
                    <i v-else-if="item.type === 'warning'" class="bi bi-exclamation-triangle-fill"></i>
                    <i v-else class="bi bi-info-circle-fill"></i>
                </div>
                <div class="vf-toast-body">
                    <strong>{{ item.title }}</strong>
                    <p>{{ item.message }}</p>
                </div>
                <button class="vf-toast-close" type="button" @click="dismiss(item.id)">
                    <i class="bi bi-x-lg"></i>
                </button>
            </div>
        </transition-group>

        <!-- Confirm / Prompt Modal -->
        <transition name="vf-modal">
            <div v-if="state.dialog.visible" class="vf-dialog-overlay" @click.self="closeDialog(false)">
                <div class="vf-dialog-card" role="dialog" aria-modal="true">
                    <div class="vf-dialog-icon" :class="`vf-dialog-icon--${state.dialog.type}`">
                        <i v-if="state.dialog.type === 'danger'" class="bi bi-trash3-fill"></i>
                        <i v-else-if="state.dialog.type === 'success'" class="bi bi-check-circle-fill"></i>
                        <i v-else-if="state.dialog.type === 'warning'" class="bi bi-exclamation-triangle-fill"></i>
                        <i v-else class="bi bi-question-circle-fill"></i>
                    </div>

                    <h3 class="vf-dialog-title">{{ state.dialog.title }}</h3>
                    <p class="vf-dialog-message">{{ state.dialog.message }}</p>

                    <div v-if="state.dialog.mode === 'prompt'" class="vf-dialog-input-wrap">
                        <input ref="promptInput" v-model="state.dialog.inputValue" type="text" class="vf-dialog-input"
                            :placeholder="state.dialog.inputPlaceholder" @keyup.enter="closeDialog(true)" />
                    </div>

                    <div class="vf-dialog-actions">
                        <button type="button" class="vf-btn-cancel" @click="closeDialog(false)">
                            {{ state.dialog.cancelText }}
                        </button>
                        <button type="button" class="vf-btn-confirm" :class="`vf-btn-confirm--${state.dialog.type}`"
                            @click="closeDialog(true)">
                            {{ state.dialog.confirmText }}
                        </button>
                    </div>
                </div>
            </div>
        </transition>
    </div>
</template>

<script>

import { notifyState, removeToast, resolveDialog } from '../../../core/adminNotify';
import { listenFirebaseMessage } from '../../../core/firebase';

export default {
    name: 'AdminNotifyHost',

    data() {
        return {
            state: notifyState,
            unsubscribeFcm: null,
        };
    },

    watch: {
        'state.dialog.visible'(val) {
            if (val && this.state.dialog.mode === 'prompt') {
                this.$nextTick(() => {
                    this.$refs.promptInput?.focus();
                    this.$refs.promptInput?.select();
                });
            }
        },
    },

    async mounted() {
        window.addEventListener('keydown', this.handleKeydown);

        // Lắng nghe thông báo FCM khi Admin đang mở Web
        this.unsubscribeFcm = await listenFirebaseMessage((payload) => {
            console.log('ADMIN NHẬN FCM:', payload);

            const title = payload.notification?.title || 'VisionFit';
            const body = payload.notification?.body || '';

            if (Notification.permission === 'granted') {
                new Notification(title, {
                    body: body,
                    icon: '/favicon.ico',
                    data: payload.data || {},
                });
            }
        });
    },

    beforeUnmount() {
        window.removeEventListener('keydown', this.handleKeydown);

        // Hủy lắng nghe FCM khi component bị hủy
        if (this.unsubscribeFcm) {
            this.unsubscribeFcm();
        }
    },

    methods: {
        dismiss(id) {
            removeToast(id);
        },

        closeDialog(confirmed) {
            resolveDialog(confirmed);
        },

        handleKeydown(e) {
            if (!this.state.dialog.visible) return;

            if (e.key === 'Escape') {
                this.closeDialog(false);
            }
        },
    },
};

</script>

<style scoped>
.vf-toast-container {
    position: fixed;
    top: 20px;
    right: 22px;
    z-index: 99999;
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 400px;
    width: calc(100vw - 32px);
    pointer-events: none;
}

.vf-toast {
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 16px;
    background: #ffffff;
    border: 1px solid #d9eef1;
    border-left: 4px solid #0d7f8d;
    box-shadow: 0 14px 34px rgba(13, 60, 70, 0.14);
}

.vf-toast--success {
    border-left-color: #16a34a;
}

.vf-toast--error {
    border-left-color: #dc2626;
}

.vf-toast--warning {
    border-left-color: #d97706;
}

.vf-toast--info {
    border-left-color: #0d7f8d;
}

.vf-toast-icon {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: 17px;
}

.vf-toast--success .vf-toast-icon {
    background: #dcfce7;
    color: #16a34a;
}

.vf-toast--error .vf-toast-icon {
    background: #fee2e2;
    color: #dc2626;
}

.vf-toast--warning .vf-toast-icon {
    background: #fef3c7;
    color: #d97706;
}

.vf-toast--info .vf-toast-icon {
    background: #dff6f8;
    color: #0d7f8d;
}

.vf-toast-body {
    flex: 1;
    min-width: 0;
}

.vf-toast-body strong {
    display: block;
    font-size: 13.5px;
    font-weight: 800;
    color: #11343a;
    line-height: 1.3;
}

.vf-toast-body p {
    margin: 3px 0 0;
    font-size: 13px;
    font-weight: 500;
    color: #4b6f75;
    line-height: 1.45;
    white-space: pre-line;
    word-break: break-word;
}

.vf-toast-close {
    border: none;
    background: transparent;
    color: #8ca9ae;
    width: 26px;
    height: 26px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    cursor: pointer;
    flex-shrink: 0;
    transition: 0.15s ease;
}

.vf-toast-close:hover {
    background: #eff7f8;
    color: #11343a;
}

/* Toast animations */
.vf-toast-enter-active,
.vf-toast-leave-active {
    transition: all 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.vf-toast-enter-from {
    opacity: 0;
    transform: translateX(28px) scale(0.96);
}

.vf-toast-leave-to {
    opacity: 0;
    transform: translateX(28px) scale(0.96);
}

/* Modal Confirm / Prompt */
.vf-dialog-overlay {
    position: fixed;
    inset: 0;
    z-index: 100000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(15, 42, 48, 0.45);
    backdrop-filter: blur(4px);
}

.vf-dialog-card {
    width: 100%;
    max-width: 420px;
    padding: 26px 24px 22px;
    border-radius: 22px;
    background: #ffffff;
    border: 1px solid #d9eef1;
    box-shadow: 0 24px 60px rgba(10, 42, 49, 0.22);
    text-align: center;
}

.vf-dialog-icon {
    width: 56px;
    height: 56px;
    margin: 0 auto 14px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 24px;
}

.vf-dialog-icon--warning {
    background: #fef3c7;
    color: #d97706;
}

.vf-dialog-icon--danger {
    background: #fee2e2;
    color: #dc2626;
}

.vf-dialog-icon--success {
    background: #dcfce7;
    color: #16a34a;
}

.vf-dialog-icon--info {
    background: #dff6f8;
    color: #0d7f8d;
}

.vf-dialog-title {
    margin: 0;
    font-size: 18px;
    font-weight: 800;
    color: #11343a;
}

.vf-dialog-message {
    margin: 8px 0 0;
    font-size: 14px;
    color: #5b7e84;
    line-height: 1.55;
    white-space: pre-line;
}

.vf-dialog-input-wrap {
    margin-top: 14px;
}

.vf-dialog-input {
    width: 100%;
    height: 42px;
    padding: 0 14px;
    border-radius: 12px;
    border: 1.5px solid #cfe6ea;
    background: #f8fcfd;
    color: #11343a;
    font-size: 14px;
    outline: none;
    transition: 0.16s ease;
}

.vf-dialog-input:focus {
    border-color: #0d7f8d;
    background: #ffffff;
    box-shadow: 0 0 0 3px rgba(13, 127, 141, 0.12);
}

.vf-dialog-actions {
    margin-top: 22px;
    display: flex;
    gap: 10px;
}

.vf-btn-cancel,
.vf-btn-confirm {
    flex: 1;
    height: 42px;
    border-radius: 12px;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    transition: 0.16s ease;
}

.vf-btn-cancel {
    border: 1.5px solid #d5eaed;
    background: #ffffff;
    color: #486b71;
}

.vf-btn-cancel:hover {
    background: #f2f9fa;
    color: #11343a;
}

.vf-btn-confirm {
    border: none;
    background: #0d7f8d;
    color: #ffffff;
}

.vf-btn-confirm:hover {
    background: #096873;
    transform: translateY(-1px);
}

.vf-btn-confirm--danger {
    background: #dc2626;
}

.vf-btn-confirm--danger:hover {
    background: #b91c1c;
}

.vf-btn-confirm--warning {
    background: #d97706;
}

.vf-btn-confirm--warning:hover {
    background: #b45309;
}

.vf-modal-enter-active,
.vf-modal-leave-active {
    transition: opacity 0.18s ease;
}

.vf-modal-enter-active .vf-dialog-card,
.vf-modal-leave-active .vf-dialog-card {
    transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.vf-modal-enter-from,
.vf-modal-leave-to {
    opacity: 0;
}

.vf-modal-enter-from .vf-dialog-card,
.vf-modal-leave-to .vf-dialog-card {
    transform: scale(0.94) translateY(8px);
}
</style>
