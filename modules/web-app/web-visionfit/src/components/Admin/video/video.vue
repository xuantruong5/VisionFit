<template>
    <div>
        <div class="page-header">
            <div>
                <h2>Video tập luyện</h2>
                <p>Quản lý toàn bộ video Gymmer đã tải lên hệ thống</p>
            </div>

            <button class="btn-refresh" @click="refreshData">
                <i class="bi bi-arrow-clockwise"></i> Làm mới
            </button>
        </div>

        <div class="stat-row">
            <div class="mini-card">
                <span>Tổng video</span>
                <strong>{{ list_video.length }}</strong>
            </div>

            <div class="mini-card">
                <span>Đã phân tích</span>
                <strong>{{ countCompleted }}</strong>
            </div>

            <div class="mini-card">
                <span>Đang xử lý</span>
                <strong>{{ countProcessing }}</strong>
            </div>

            <div class="mini-card">
                <span>Không đủ dữ liệu</span>
                <strong>{{ countInsufficient }}</strong>
            </div>
        </div>

        <div class="content-card">
            <div class="filter-bar">
                <div class="search-box">
                    <span><i class="bi bi-search"></i></span>

                    <input
                        v-model="search"
                        type="text"
                        placeholder="Tìm Gymmer, bài tập hoặc mã video..."
                    >
                </div>

                <select v-model="exerciseFilter">
                    <option value="">Tất cả bài tập</option>
                    <option value="Squat">Squat</option>
                    <option value="Push-up">Push-up</option>
                </select>

                <select v-model="statusFilter">
                    <option value="">Tất cả trạng thái</option>
                    <option value="completed">Đã phân tích</option>
                    <option value="processing">Đang xử lý</option>
                    <option value="insufficient">Không đủ dữ liệu</option>
                    <option value="failed">Lỗi xử lý</option>
                </select>

                <select v-model="dateRangeFilter" @change="onDateRangeChange">
                    <option value="">Tất cả thời gian</option>
                    <option value="today">Hôm nay</option>
                    <option value="7">7 ngày gần nhất</option>
                    <option value="30">30 ngày gần nhất</option>
                </select>

                <div class="date-filter-box">
                    <i class="bi bi-calendar3"></i>
                    <input
                        v-model="dateFilter"
                        type="date"
                        title="Lọc theo ngày tải lên"
                        @change="onExactDateChange"
                    >
                    <button
                        v-if="dateFilter"
                        type="button"
                        class="btn-clear-date"
                        title="Bỏ lọc ngày"
                        @click="dateFilter = ''"
                    >
                        <i class="bi bi-x-lg"></i>
                    </button>
                </div>
            </div>

            <div class="table-responsive">
                <table class="video-table">
                    <thead>
                        <tr>
                            <th>Video</th>
                            <th>Gymmer</th>
                            <th>Bài tập</th>
                            <th>Thời lượng</th>
                            <th>Ngày tải lên</th>
                            <th>AI</th>
                            <th>Trainer Review</th>
                            <th></th>
                        </tr>
                    </thead>

                    <tbody>
                        <tr
                            v-for="video in paginatedVideos"
                            :key="video.id"
                        >
                            <td>
                                <div class="video-cell">
                                    <div
                                        class="video-thumb"
                                        @click="openPreview(video)"
                                        title="Nhấn để xem video"
                                    >
                                        <video
                                            v-if="video.video_full_url"
                                            :src="video.video_full_url + '#t=0.5'"
                                            class="thumb-video"
                                            muted
                                            playsinline
                                            preload="metadata"
                                            @mouseenter="playMiniPreview($event)"
                                            @mouseleave="stopMiniPreview($event)"
                                        ></video>
                                        <div class="play-button">
                                            <i class="bi bi-play-fill"></i>
                                        </div>
                                    </div>

                                    <div class="video-meta">
                                        <strong>{{ video.display_title }}</strong>
                                        <span>{{ video.file_name }}</span>
                                    </div>
                                </div>
                            </td>

                            <td>
                                <div class="gymmer-cell">
                                    <div class="avatar">
                                        {{ getInitial(video.gymmer) }}
                                    </div>

                                    <div>
                                        <strong>{{ video.gymmer }}</strong>
                                        <span>#GM{{ video.gymmer_id }}</span>
                                    </div>
                                </div>
                            </td>

                            <td>
                                <span class="exercise-badge">
                                    {{ video.bai_tap }}
                                </span>
                            </td>

                            <td>{{ video.thoi_luong }}</td>

                            <td>
                                <div class="date-cell">
                                    <strong>{{ video.ngay_upload }}</strong>
                                    <span>{{ video.gio_upload }}</span>
                                </div>
                            </td>

                            <td>
                                <span
                                    class="status"
                                    :class="video.trang_thai_ai"
                                >
                                    <span class="status-dot"></span>
                                    {{ getAIStatus(video.trang_thai_ai) }}
                                </span>
                            </td>

                            <td>
                                <span
                                    class="review-status"
                                    :class="video.trainer_review"
                                >
                                    {{
                                        getReviewStatus(video.trainer_review)
                                    }}
                                </span>
                            </td>

                            <td>
                                <button
                                    class="btn-detail"
                                    @click="openDetail(video)"
                                >
                                    Chi tiết
                                </button>
                            </td>
                        </tr>

                        <tr v-if="filteredVideos.length === 0">
                            <td colspan="8">
                                <div class="empty-state">
                                    Không tìm thấy video phù hợp
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div v-if="totalPages > 1" class="pagination-bar">
                <span class="pagination-info">
                    Hiển thị {{ pageStart }}–{{ pageEnd }} / {{ filteredVideos.length }} video
                </span>
                <div class="pagination-controls">
                    <button class="page-btn" :disabled="currentPage <= 1" @click="currentPage--"><i class="bi bi-chevron-left"></i> Trước</button>
                    <button
                        v-for="p in totalPages"
                        :key="p"
                        class="page-btn"
                        :class="{ active: p === currentPage }"
                        @click="currentPage = p"
                    >{{ p }}</button>
                    <button class="page-btn" :disabled="currentPage >= totalPages" @click="currentPage++">Sau <i class="bi bi-chevron-right"></i></button>
                </div>
            </div>
        </div>

        <div
            v-if="showPreview"
            class="modal-overlay"
            @click.self="closePreview"
        >
            <div class="preview-modal">
                <div class="modal-header">
                    <div>
                        <h3>{{ selectedVideo?.display_title || 'Video tập luyện' }}</h3>
                        <p>
                            {{ selectedVideo?.file_name }} ·
                            {{ selectedVideo?.ngay_upload }} {{ selectedVideo?.gio_upload }}
                        </p>
                    </div>

                    <button
                        class="btn-close"
                        @click="closePreview"
                    >
                        ×
                    </button>
                </div>

                <div class="video-player">
                    <video
                        v-if="selectedVideo?.video_full_url"
                        :src="selectedVideo.video_full_url"
                        controls
                        style="width: 100%; max-height: 360px; border-radius: 12px; background: #000;"
                    ></video>
                    <div v-else class="fake-video">
                        <div class="fake-icon"><i class="bi bi-play-fill"></i></div>
                        <strong>{{ selectedVideo?.file_name }}</strong>
                        <span>Video đã hết hạn lưu trữ</span>
                    </div>
                </div>

                <div class="video-info-grid">
                    <div>
                        <span>Mã video</span>
                        <strong>#VD{{ selectedVideo?.id }}</strong>
                    </div>

                    <div>
                        <span>Bài tập</span>
                        <strong>{{ selectedVideo?.bai_tap }}</strong>
                    </div>

                    <div>
                        <span>Thời lượng</span>
                        <strong>{{ selectedVideo?.thoi_luong }}</strong>
                    </div>

                    <div>
                        <span>Lưu trữ / Dung lượng</span>
                        <strong>{{ selectedVideo?.do_phan_giai }}</strong>
                    </div>
                </div>

                <div
                    v-if="selectedVideo?.trang_thai_ai === 'completed'"
                    class="ai-summary"
                >
                    <div class="ai-summary-head">
                        <div>
                            <span>AI ANALYSIS</span>
                            <h4>Kết quả phân tích</h4>
                        </div>

                        <strong>
                            {{ selectedVideo?.confidence }}%
                        </strong>
                    </div>

                    <div class="ai-data">
                        <div>
                            <span>Tổng repetitions</span>
                            <strong>{{ selectedVideo?.reps }}</strong>
                        </div>

                        <div>
                            <span>Đúng kỹ thuật</span>
                            <strong>{{ selectedVideo?.good_reps }}</strong>
                        </div>

                        <div>
                            <span>Cần chú ý</span>
                            <strong>{{ selectedVideo?.bad_reps }}</strong>
                        </div>
                    </div>
                </div>

                <div class="modal-actions">
                    <button
                        class="btn-cancel"
                        style="color: #dc2626; border-color: #fecaca;"
                        @click="deleteVideo(selectedVideo)"
                    >
                        Xóa video
                    </button>

                    <button
                        class="btn-cancel"
                        @click="closePreview"
                    >
                        Đóng
                    </button>

                    <button
                        class="btn-save"
                        @click="goToAI(selectedVideo)"
                    >
                        Xem phân tích AI
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import baseRequestAdmin from "../../../core/baseRequestAdmin";

export default {
    name: "AdminVideo",

    data() {
        return {
            search: '',
            exerciseFilter: '',
            statusFilter: '',
            dateRangeFilter: '',
            dateFilter: '',
            currentPage: 1,
            pageSize: 8,
            showPreview: false,
            selectedVideo: null,
            list_video: []
        }
    },

    watch: {
        search() { this.currentPage = 1; },
        exerciseFilter() { this.currentPage = 1; },
        statusFilter() { this.currentPage = 1; },
        dateRangeFilter() { this.currentPage = 1; },
        dateFilter() { this.currentPage = 1; }
    },

    mounted() {
        this.loadData();
    },

    computed: {
        filteredVideos() {
            return this.list_video.filter((video) => {
                const keyword = this.search.toLowerCase();

                const matchSearch =
                    (video.gymmer || '').toLowerCase().includes(keyword) ||
                    (video.bai_tap || '').toLowerCase().includes(keyword) ||
                    (video.display_title || '').toLowerCase().includes(keyword) ||
                    (video.file_name || '').toLowerCase().includes(keyword) ||
                    String(video.id).includes(keyword);

                const matchExercise =
                    !this.exerciseFilter ||
                    video.bai_tap === this.exerciseFilter;

                const matchStatus =
                    !this.statusFilter ||
                    video.trang_thai_ai === this.statusFilter;

                let matchDate = true;
                if (this.dateFilter) {
                    matchDate = video.ngay_iso === this.dateFilter;
                } else if (this.dateRangeFilter && video.ngay_iso) {
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const [yy, mm, dd] = video.ngay_iso.split('-').map(Number);
                    const videoDate = new Date(yy, mm - 1, dd);
                    const diffDays = Math.floor((today - videoDate) / 86400000);
                    if (this.dateRangeFilter === 'today') {
                        matchDate = diffDays === 0;
                    } else {
                        const maxDays = Number(this.dateRangeFilter);
                        matchDate = diffDays >= 0 && diffDays <= maxDays;
                    }
                }

                return (
                    matchSearch &&
                    matchExercise &&
                    matchStatus &&
                    matchDate
                );
            });
        },

        totalPages() {
            return Math.max(1, Math.ceil(this.filteredVideos.length / this.pageSize));
        },

        paginatedVideos() {
            const start = (this.currentPage - 1) * this.pageSize;
            return this.filteredVideos.slice(start, start + this.pageSize);
        },

        pageStart() {
            return this.filteredVideos.length === 0 ? 0 : (this.currentPage - 1) * this.pageSize + 1;
        },

        pageEnd() {
            return Math.min(this.currentPage * this.pageSize, this.filteredVideos.length);
        },

        countCompleted() {
            return this.list_video.filter(
                video => video.trang_thai_ai === 'completed'
            ).length;
        },

        countProcessing() {
            return this.list_video.filter(
                video => video.trang_thai_ai === 'processing'
            ).length;
        },

        countInsufficient() {
            return this.list_video.filter(
                video => video.trang_thai_ai === 'insufficient'
            ).length;
        }
    },

    methods: {
        formatDuration(sec) {
            if (!sec && sec !== 0) return '—';
            const total = Math.round(Number(sec));
            const m = String(Math.floor(total / 60)).padStart(2, '0');
            const s = String(total % 60).padStart(2, '0');
            return `${m}:${s}`;
        },

        toIsoDate(dmy) {
            if (!dmy) return '';
            const parts = String(dmy).trim().split('/');
            if (parts.length !== 3) return '';
            const [d, m, y] = parts;
            return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
        },

        onDateRangeChange() {
            if (this.dateRangeFilter) {
                this.dateFilter = '';
            }
        },

        onExactDateChange() {
            if (this.dateFilter) {
                this.dateRangeFilter = '';
            }
        },

        playMiniPreview(event) {
            const el = event?.target;
            if (!el) return;
            const p = el.play();
            if (p && typeof p.catch === 'function') {
                p.catch(() => {});
            }
        },

        stopMiniPreview(event) {
            const el = event?.target;
            if (!el) return;
            el.pause();
            try {
                el.currentTime = 0.5;
            } catch (e) {
                // ignore seek errors when metadata not ready
            }
        },

        loadData() {
            baseRequestAdmin
                .get('admin/ai-phan-tich/danh-sach')
                .then((res) => {
                    if (res.data && res.data.status) {
                        const rows = res.data.data || [];
                        this.list_video = rows.map((r) => {
                            const tong = Number(r.tong_rep || 0);
                            const dat = Number(r.rep_dat || 0);
                            const baiTap = String(r.bai_tap || '').toLowerCase() === 'push_up' ? 'Push-up' : 'Squat';
                            const daDuyet = r.trang_thai && r.trang_thai !== 'cho_duyet';
                            const diskLabel = (r.o_dia_luu || 'local').toUpperCase();

                            const tenGymmer = r.ten_hoc_vien || 'Học viên VisionFit';

                            return {
                                id: String(r.id),
                                gymmer_id: String(r.id_client || ''),
                                gymmer: tenGymmer,
                                bai_tap: baiTap,
                                display_title: `${baiTap} - ${tenGymmer} #${r.id}`,
                                file_name: r.ten_video || `video_${r.id}.mp4`,
                                thoi_luong: this.formatDuration(r.thoi_luong_giay),
                                ngay_upload: r.ngay_upload || '',
                                ngay_iso: this.toIsoDate(r.ngay_upload),
                                gio_upload: r.gio_upload || '',
                                do_phan_giai: `${diskLabel} • ${r.dung_luong_mb || 0} MB`,
                                trang_thai_ai: tong > 0 ? 'completed' : 'insufficient',
                                trainer_review: daDuyet ? 'reviewed' : 'waiting',
                                confidence: Number(r.diem_ai || 0),
                                reps: tong,
                                good_reps: dat,
                                bad_reps: Math.max(0, tong - dat),
                                video_full_url: r.video_full_url || null
                            };
                        });
                    }
                })
                .catch((err) => {
                    console.log('Lỗi tải danh sách video AI:', err);
                });
        },

        getInitial(name) {
            if (!name) return '';
            return name
                .trim()
                .split(' ')
                .slice(-2)
                .map(word => word.charAt(0))
                .join('')
                .toUpperCase();
        },

        getAIStatus(status) {
            if (status === 'completed') return 'Đã phân tích';
            if (status === 'processing') return 'Đang xử lý';
            if (status === 'insufficient') return 'Không đủ dữ liệu';
            if (status === 'failed') return 'Lỗi xử lý';

            return status;
        },

        getReviewStatus(status) {
            if (status === 'reviewed') return 'Đã review';
            if (status === 'waiting') return 'Chờ review';
            if (status === 'not_available') return 'Chưa khả dụng';

            return status;
        },

        openPreview(video) {
            this.selectedVideo = video;
            this.showPreview = true;
        },

        closePreview() {
            this.showPreview = false;
            this.selectedVideo = null;
        },

        openDetail(video) {
            this.openPreview(video);
        },

        refreshData() {
            this.loadData();
        },

        async deleteVideo(video) {
            if (!video) return;
            const ok = await this.$notify.confirm({
                title: 'Xóa video tập luyện',
                message: `Bạn có chắc muốn xóa video "${video.display_title}" khỏi hệ thống và kho lưu trữ MinIO?`,
                confirmText: 'Xóa video',
                type: 'danger',
            });
            if (!ok) return;

            baseRequestAdmin
                .delete(`admin/ai-phan-tich/${video.id}`)
                .then((res) => {
                    if (res.data?.status) {
                        this.closePreview();
                        this.loadData();
                        this.$notify.success(`Đã xóa video "${video.display_title}"`);
                    } else {
                        this.$notify.error(res.data?.message || 'Không thể xóa video.');
                    }
                })
                .catch((err) => {
                    this.$notify.error(err?.response?.data?.message || 'Lỗi khi xóa video.');
                });
        },

        goToAI(video) {
            if (!video) {
                return;
            }

            if (video.trang_thai_ai !== 'completed') {
                this.$notify.info('Video này chưa có kết quả phân tích AI');
                return;
            }

            this.closePreview();
            this.$router.push({
                path: '/admin/phan-tich-ai',
                query: { sessionId: String(video.id) }
            });
        }
    }
}
</script>

<style scoped>
.page-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 22px;
}

.page-header h2 {
    margin: 0;
    color: #11343a;
    font-size: 28px;
    font-weight: 700;
}

.page-header p {
    margin: 5px 0 0;
    color: #71949a;
    font-size: 15px;
}

.btn-refresh {
    padding: 9px 14px;
    border: 1px solid #9ed9df;
    border-radius: 11px;
    background: white;
    color: #0d7f8d;
    font-size: 14.5px;
    font-weight: 700;
    transition: 0.15s ease;
}

.btn-refresh:hover {
    background: #dff6f8;
    transform: translateY(-1px);
}

.stat-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
    margin-bottom: 16px;
}

.mini-card {
    padding: 16px;
    background: white;
    border: 1px solid #d8eef1;
    border-radius: 16px;
    box-shadow: 0 6px 16px rgba(13, 127, 141, 0.05);
    transition: 0.18s ease;
}

.mini-card:hover {
    transform: translateY(-2px);
    border-color: #9ed9df;
}

.mini-card span {
    display: block;
    color: #71949a;
    font-size: 14px;
}

.mini-card strong {
    display: block;
    margin-top: 6px;
    color: #11343a;
    font-size: clamp(20px, 1.7vw, 25px);
    white-space: nowrap;
}

.content-card {
    padding: 18px;
    background: white;
    border: 1px solid #d8eef1;
    border-radius: 18px;
    box-shadow: 0 7px 18px rgba(13, 127, 141, 0.06);
}

.filter-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 16px;
}

.search-box {
    flex: 1;
    min-width: 220px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    border: 1px solid #d3e9ec;
    border-radius: 11px;
    background: #fbfeff;
}

.search-box span {
    color: #78a4aa;
}

.search-box input {
    width: 100%;
    height: 40px;
    border: none;
    outline: none;
    background: transparent;
    color: #11343a;
    font-size: 14.5px;
}

.filter-bar select {
    min-width: 150px;
    height: 42px;
    padding: 0 10px;
    border: 1px solid #d3e9ec;
    border-radius: 11px;
    outline: none;
    background: white;
    color: #51777d;
    font-size: 14px;
}

.date-filter-box {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 42px;
    padding: 0 10px;
    border: 1px solid #d3e9ec;
    border-radius: 11px;
    background: #ffffff;
    color: #51777d;
}

.date-filter-box i {
    color: #0d7f8d;
    font-size: 14px;
}

.date-filter-box input[type="date"] {
    border: none;
    outline: none;
    background: transparent;
    color: #11343a;
    font-size: 13.5px;
    font-weight: 600;
    cursor: pointer;
}

.btn-clear-date {
    border: none;
    background: #eef6f7;
    color: #51777d;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    cursor: pointer;
    transition: 0.15s ease;
}

.btn-clear-date:hover {
    background: #fee2e2;
    color: #dc2626;
}

.video-table {
    width: 100%;
    border-collapse: collapse;
}

.video-table th {
    padding: 11px 10px;
    border-bottom: 1px solid #d8eef1;
    color: #84a5aa;
    font-size: 13px;
    font-weight: 700;
    text-align: left;
    text-transform: uppercase;
}

.video-table td {
    padding: 13px 10px;
    border-bottom: 1px solid #eef6f7;
    color: #34585d;
    font-size: 15px;
}

.video-table tbody tr {
    transition: 0.15s ease;
}

.video-table tbody tr:hover {
    background: #f5fcfd;
}

.video-cell,
.gymmer-cell {
    display: flex;
    align-items: center;
    gap: 10px;
}

.video-thumb {
    position: relative;
    width: 76px;
    height: 48px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    cursor: pointer;
    border-radius: 10px;
    overflow: hidden;
    background: linear-gradient(135deg, #0b2c33, #0d7f8d);
    border: 1px solid #d3e9ec;
    transition: 0.16s ease;
}

.video-thumb:hover {
    transform: scale(1.05);
    box-shadow: 0 6px 14px rgba(13, 127, 141, 0.22);
}

.thumb-video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
}

.play-button {
    position: relative;
    z-index: 2;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding-left: 2px;
    border-radius: 50%;
    background: rgba(17, 52, 58, 0.68);
    backdrop-filter: blur(2px);
    color: #ffffff;
    font-size: 12px;
    border: 1.5px solid rgba(255, 255, 255, 0.85);
    transition: 0.16s ease;
}

.video-thumb:hover .play-button {
    background: #0d7f8d;
    transform: scale(1.08);
}

.video-cell strong,
.gymmer-cell strong {
    display: block;
    color: #11343a;
    font-size: 14px;
}

.video-cell span,
.gymmer-cell span {
    display: block;
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 12px;
}

.avatar {
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 10px;
    background: #dff6f8;
    color: #075e68;
    font-size: 13.5px;
    font-weight: 800;
}

.exercise-badge {
    display: inline-flex;
    padding: 5px 8px;
    border-radius: 999px;
    background: #e3f8fb;
    color: #0b7481;
    font-size: 12.5px;
    font-weight: 700;
}

.date-cell strong,
.date-cell span {
    display: block;
}

.date-cell strong {
    color: #34585d;
    font-size: 13.5px;
}

.date-cell span {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 12px;
}

.status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
}

.status.completed {
    background: #e4f7ef;
    color: #2c7c60;
}

.status.processing {
    background: #e3f8fb;
    color: #0b7481;
}

.status.insufficient {
    background: #fff4df;
    color: #a76b1d;
}

.status.failed {
    background: #feecec;
    color: #b94f4f;
}

.status-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
}

.review-status {
    display: inline-flex;
    padding: 5px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
}

.review-status.reviewed {
    background: #e4f7ef;
    color: #2c7c60;
}

.review-status.waiting {
    background: #fff4df;
    color: #a76b1d;
}

.review-status.not_available {
    background: #f1f5f9;
    color: #64748b;
}

.btn-detail {
    padding: 6px 10px;
    border: 1px solid #9ed9df;
    border-radius: 8px;
    background: white;
    color: #0d7f8d;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
}

.btn-detail:hover {
    background: #dff6f8;
}

.pagination-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid #eef6f7;
}
.pagination-info { font-size: 13.5px; color: #71949a; }
.pagination-controls { display: flex; align-items: center; gap: 6px; }
.page-btn {
    padding: 6px 11px;
    border: 1px solid #d3e9ec;
    border-radius: 8px;
    background: white;
    color: #34585d;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
}
.page-btn.active { background: #0d7f8d; border-color: #0d7f8d; color: white; }
.page-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.empty-state {
    padding: 40px;
    color: #71949a;
    text-align: center;
}

.modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(8, 58, 64, 0.18);
    backdrop-filter: blur(4px);
}

.preview-modal {
    width: 720px;
    max-width: 100%;
    max-height: 90vh;
    overflow-y: auto;
    padding: 22px;
    border: 1px solid #9ed9df;
    border-radius: 22px;
    background: white;
    box-shadow: 0 20px 50px rgba(13, 127, 141, 0.18);
    animation: showModal 0.2s ease;
}

.modal-header {
    display: flex;
    justify-content: space-between;
    margin-bottom: 18px;
}

.modal-header h3 {
    margin: 0;
    color: #11343a;
    font-size: 20px;
}

.modal-header p {
    margin: 4px 0 0;
    color: #71949a;
    font-size: 14px;
}

.btn-close {
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 9px;
    background: #edf8f9;
    color: #51777d;
    font-size: 20px;
}

.fake-video {
    height: 300px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border-radius: 17px;
    background: linear-gradient(135deg, #0b343b, #0d7f8d);
    color: white;
}

.fake-icon {
    width: 60px;
    height: 60px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding-left: 4px;
    margin-bottom: 14px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.94);
    color: #0d7f8d;
    font-size: 19px;
}

.fake-video strong {
    font-size: 16px;
}

.fake-video span {
    margin-top: 4px;
    color: #cfe8eb;
    font-size: 13px;
}

.video-info-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 9px;
    margin-top: 14px;
}

.video-info-grid div {
    padding: 11px;
    border: 1px solid #e0f0f2;
    border-radius: 11px;
    background: #f8fdfe;
}

.video-info-grid span {
    display: block;
    color: #8aa7ab;
    font-size: 12px;
}

.video-info-grid strong {
    display: block;
    margin-top: 4px;
    color: #11343a;
    font-size: 14px;
}

.ai-summary {
    margin-top: 14px;
    padding: 16px;
    border: 1px solid #9ed9df;
    border-radius: 15px;
    background: #f0fbfc;
}

.ai-summary-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.ai-summary-head span {
    color: #0d7f8d;
    font-size: 11.5px;
    font-weight: 800;
    letter-spacing: 1px;
}

.ai-summary-head h4 {
    margin: 3px 0 0;
    color: #11343a;
    font-size: 16px;
}

.ai-summary-head > strong {
    color: #075e68;
    font-size: 26px;
}

.ai-data {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-top: 13px;
}

.ai-data div {
    padding: 10px;
    border-radius: 10px;
    background: white;
}

.ai-data span {
    display: block;
    color: #71949a;
    font-size: 12px;
}

.ai-data strong {
    display: block;
    margin-top: 4px;
    color: #11343a;
    font-size: 16.5px;
}

.modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 9px;
    margin-top: 18px;
}

.btn-cancel,
.btn-save {
    padding: 9px 15px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
}

.btn-cancel {
    border: 1px solid #9ed9df;
    background: white;
    color: #0d7f8d;
}

.btn-save {
    border: 1px solid #0d7f8d;
    background: #0d7f8d;
    color: white;
}

.btn-save:hover {
    background: #075e68;
}

@keyframes showModal {
    from {
        opacity: 0;
        transform: scale(0.97);
    }

    to {
        opacity: 1;
        transform: scale(1);
    }
}

@media (max-width: 1100px) {
    .stat-row {
        grid-template-columns: repeat(2, 1fr);
    }

    .filter-bar {
        flex-wrap: wrap;
    }
}

/* Màn hình laptop: ô tìm kiếm chiếm cả hàng để không bị cắt chữ gợi ý */
@media (max-width: 1360px) {
    .filter-bar .search-box {
        flex: 1 1 100%;
    }

    .filter-bar select,
    .filter-bar .date-filter-box {
        flex: 1 1 0;
    }
}

/* ===== RESPONSIVE: TABLET ===== */
@media (max-width: 991px) {
    .page-header h2 {
        font-size: 25px;
    }

    .modal-overlay {
        padding: 12px;
    }
}

/* ===== RESPONSIVE: ĐIỆN THOẠI ===== */
@media (max-width: 640px) {
    .page-header {
        flex-direction: column;
        align-items: stretch;
        gap: 12px;
        margin-bottom: 16px;
    }

    .page-header > div:first-child {
        min-width: 0;
    }

    .page-header h2 {
        font-size: 23px;
        line-height: 1.25;
    }

    .page-header p {
        font-size: 14px;
    }

    .page-header > button,
    .page-header > a {
        align-self: flex-start;
    }

    .stat-row {
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
    }

    .mini-card {
        min-width: 0;
        padding: 14px;
    }

    .content-card {
        padding: 14px;
        border-radius: 16px;
    }

    .modal-overlay {
        padding: 10px;
    }

    .modal-actions {
        flex-wrap: wrap;
    }

    .filter-bar {
        flex-direction: column;
        align-items: stretch;
        flex-wrap: nowrap;
    }

    .filter-bar .search-box {
        flex: none;
        width: 100%;
        min-width: 0;
    }

    .filter-bar select {
        width: 100%;
        min-width: 0;
    }

    .filter-bar select,
    .filter-bar .date-filter-box {
        flex: none;
    }

    .date-filter-box {
        width: 100%;
    }

    .date-filter-box input[type="date"] {
        flex: 1;
    }

    .video-info-grid {
        grid-template-columns: repeat(2, 1fr);
    }

    .preview-modal {
        padding: 16px;
    }

    .table-responsive {
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
    }

    .video-table {
        min-width: 760px;
    }

    /* Bảng trống: giữ dòng thông báo nằm trong khung nhìn */
    .video-table:has(.empty-state) {
        min-width: 0;
    }

    .video-table .empty-state {
        position: sticky;
        left: 0;
        width: calc(100vw - 80px);
    }

    .pagination-bar {
        flex-direction: column;
        align-items: stretch;
    }

    .pagination-controls {
        flex-wrap: wrap;
        justify-content: center;
    }
}
</style>