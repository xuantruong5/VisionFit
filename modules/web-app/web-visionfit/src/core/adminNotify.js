import { reactive } from 'vue';

let nextToastId = 1;
let dialogResolver = null;

export const notifyState = reactive({
    toasts: [],
    dialog: {
        visible: false,
        mode: 'confirm', // 'confirm' | 'prompt'
        type: 'info', // 'info' | 'warning' | 'danger' | 'success'
        title: '',
        message: '',
        confirmText: 'Xác nhận',
        cancelText: 'Hủy',
        inputValue: '',
        inputPlaceholder: '',
    },
});

function addToast(type, message, options = {}) {
    const id = nextToastId++;
    const titleMap = {
        success: 'Thành công',
        error: 'Có lỗi xảy ra',
        warning: 'Lưu ý',
        info: 'Thông báo',
    };
    const duration = options.duration ?? (type === 'error' ? 4500 : 3500);
    const toast = {
        id,
        type,
        title: options.title || titleMap[type] || 'Thông báo',
        message: String(message ?? '').trim(),
    };
    notifyState.toasts.push(toast);

    if (notifyState.toasts.length > 4) {
        notifyState.toasts.shift();
    }

    if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
    }
    return id;
}

export function removeToast(id) {
    const idx = notifyState.toasts.findIndex((t) => t.id === id);
    if (idx !== -1) {
        notifyState.toasts.splice(idx, 1);
    }
}

export function resolveDialog(confirmed) {
    const resolver = dialogResolver;
    const mode = notifyState.dialog.mode;
    const val = notifyState.dialog.inputValue;

    notifyState.dialog.visible = false;
    dialogResolver = null;

    if (!resolver) return;
    if (mode === 'prompt') {
        resolver(confirmed ? val : null);
    } else {
        resolver(Boolean(confirmed));
    }
}

export const adminNotify = {
    success(message, options) {
        return addToast('success', message, options);
    },
    error(message, options) {
        return addToast('error', message, options);
    },
    warning(message, options) {
        return addToast('warning', message, options);
    },
    info(message, options) {
        return addToast('info', message, options);
    },
    confirm(messageOrOptions, maybeOptions = {}) {
        const opts =
            typeof messageOrOptions === 'string'
                ? { message: messageOrOptions, ...maybeOptions }
                : messageOrOptions || {};

        return new Promise((resolve) => {
            dialogResolver = resolve;
            notifyState.dialog.mode = 'confirm';
            notifyState.dialog.type = opts.type || 'warning';
            notifyState.dialog.title = opts.title || 'Xác nhận thao tác';
            notifyState.dialog.message = opts.message || '';
            notifyState.dialog.confirmText = opts.confirmText || 'Xác nhận';
            notifyState.dialog.cancelText = opts.cancelText || 'Hủy';
            notifyState.dialog.inputValue = '';
            notifyState.dialog.inputPlaceholder = '';
            notifyState.dialog.visible = true;
        });
    },
    prompt(messageOrOptions, defaultValue = '', maybeOptions = {}) {
        const opts =
            typeof messageOrOptions === 'string'
                ? { message: messageOrOptions, defaultValue, ...maybeOptions }
                : messageOrOptions || {};

        return new Promise((resolve) => {
            dialogResolver = resolve;
            notifyState.dialog.mode = 'prompt';
            notifyState.dialog.type = opts.type || 'warning';
            notifyState.dialog.title = opts.title || 'Nhập thông tin';
            notifyState.dialog.message = opts.message || '';
            notifyState.dialog.confirmText = opts.confirmText || 'Xác nhận';
            notifyState.dialog.cancelText = opts.cancelText || 'Hủy';
            notifyState.dialog.inputValue = opts.defaultValue ?? '';
            notifyState.dialog.inputPlaceholder = opts.placeholder || 'Nhập nội dung...';
            notifyState.dialog.visible = true;
        });
    },
};

export default adminNotify;
