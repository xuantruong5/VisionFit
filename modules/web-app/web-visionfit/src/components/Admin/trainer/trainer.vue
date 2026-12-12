<template>
    <div>
        <div class="page-header">
            <div>
                <h2>Quản lý Huấn luyện viên & Bảng lương</h2>
                <p>Quản lý Trainer, duyệt đơn đăng ký làm PT, gửi mail mời test và chốt bảng lương tự động</p>
            </div>

            <button v-if="currentTab === 'list'" class="btn-add" @click="openCreateModal">
                + Thêm Trainer
            </button>
        </div>

        <!-- NAVIGATION TABS -->
        <div class="trainer-nav-tabs">
            <button class="trainer-nav-tab" :class="{ active: currentTab === 'list' }" @click="currentTab = 'list'">
                <i class="bi bi-people-fill"></i> Danh sách Huấn luyện viên ({{ list_trainer.length }})
            </button>
            <button class="trainer-nav-tab" :class="{ active: currentTab === 'applicants' }"
                @click="currentTab = 'applicants'; layDanhSachUngVien()">
                <i class="bi bi-envelope-fill"></i> Ứng viên đăng ký làm PT
                <span class="badge-count" v-if="pendingApplicantsCount > 0">{{ pendingApplicantsCount }}</span>
            </button>
            <button class="trainer-nav-tab" :class="{ active: currentTab === 'payroll' }"
                @click="currentTab = 'payroll'; layBangLuong()">
                <i class="bi bi-cash-stack"></i> Quản lý Bảng lương Trainer
            </button>
        </div>

        <!-- ================= TAB 1: DANH SÁCH TRAINER ================= -->
        <div v-if="currentTab === 'list'">
            <div class="stat-row">
                <div class="mini-card">
                    <span>Tổng Trainer</span>
                    <strong>{{ list_trainer.length }}</strong>
                </div>

                <div class="mini-card">
                    <span>Đang hoạt động</span>
                    <strong>{{ countActive }}</strong>
                </div>

                <div class="mini-card">
                    <span>Gymmer đang phụ trách</span>
                    <strong>{{ totalGymmer }}</strong>
                </div>

                <div class="mini-card">
                    <span>Review tháng này</span>
                    <strong>{{ totalReview }}</strong>
                </div>
            </div>

            <div class="content-card">
                <div class="filter-bar">
                    <div class="search-box">
                        <span><i class="bi bi-search"></i></span>
                        <input v-model="search" type="text" placeholder="Tìm Trainer theo tên, email, mã giới thiệu...">
                    </div>

                    <select v-model="specialtyFilter">
                        <option value="">Tất cả chuyên môn</option>
                        <option value="Strength">Strength</option>
                        <option value="Fitness">Fitness</option>
                        <option value="Bodybuilding">Bodybuilding</option>
                        <option value="Functional">Functional</option>
                    </select>

                    <select v-model="statusFilter">
                        <option value="">Tất cả trạng thái</option>
                        <option value="active">Đang hoạt động</option>
                        <option value="inactive">Ngừng hoạt động</option>
                    </select>
                </div>

                <div class="table-responsive">
                    <table class="trainer-table">
                        <thead>
                            <tr>
                                <th>Trainer</th>
                                <th>Mã Giới Thiệu</th>
                                <th>Liên hệ</th>
                                <th>Chuyên môn</th>
                                <th>Gymmer phụ trách</th>
                                <th>Trạng thái</th>
                                <th></th>
                            </tr>
                        </thead>

                        <tbody>
                            <tr v-for="trainer in filteredTrainers" :key="trainer.id">
                                <td>
                                    <div class="user-cell">
                                        <div class="user-avatar">
                                            {{ getInitial(trainer.ho_ten) }}
                                        </div>
                                        <div>
                                            <strong>{{ trainer.ho_ten }}</strong>
                                            <span>#TR{{ trainer.id }}</span>
                                        </div>
                                    </div>
                                </td>

                                <td class="ref-code-cell">
                                    <span class="ref-code-badge">{{ trainer.ma_gioi_thieu || 'PT-HOANGNAM-88' }}</span>
                                </td>

                                <td>
                                    <div class="contact">
                                        <span>{{ trainer.email }}</span>
                                        <small>{{ trainer.so_dien_thoai }}</small>
                                    </div>
                                </td>

                                <td>
                                    <span class="specialty">
                                        {{ trainer.chuyen_mon }}
                                    </span>
                                </td>

                                <td>
                                    <div class="gymmer-count">
                                        <strong>{{ trainer.so_gymmer }}</strong>
                                        <span>Gymmer</span>
                                    </div>
                                </td>

                                <td>
                                    <span class="status" :class="trainer.trang_thai" @click="doiTrangThai(trainer)"
                                        style="cursor: pointer;" title="Nhấn để Khóa / Mở khóa tài khoản">
                                        <span class="status-dot"></span>
                                        {{
                                            trainer.trang_thai === 'active'
                                                ? 'Đang hoạt động'
                                                : 'Ngừng hoạt động'
                                        }}
                                    </span>
                                </td>

                                <td>
                                    <button class="btn-detail" @click="viewTrainer(trainer)">
                                        Chi tiết
                                    </button>
                                </td>
                            </tr>

                            <tr v-if="filteredTrainers.length === 0">
                                <td colspan="7">
                                    <div class="empty-state">
                                        Không tìm thấy Trainer phù hợp
                                    </div>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- ================= TAB 2: ỨNG VIÊN ĐĂNG KÝ LÀM PT ================= -->
        <div v-if="currentTab === 'applicants'">
            <div class="content-card">
                <div class="tab-intro-row">
                    <div>
                        <h3 class="tab-inner-title">Danh sách thành viên đăng ký làm Huấn Luyện Viên</h3>
                        <p class="tab-inner-sub">Xem hồ sơ, gửi email mẫu hẹn lịch test kỹ năng & phỏng vấn, phê duyệt
                            cấp mã Trainer</p>
                    </div>
                </div>

                <div class="table-responsive">
                    <table class="trainer-table">
                        <thead>
                            <tr>
                                <th>Ứng viên PT</th>
                                <th>Liên hệ</th>
                                <th>Người giới thiệu</th>
                                <th>Lịch hẹn test kỹ năng</th>
                                <th>Trạng thái</th>
                                <th class="col-actions">Hành động</th>
                            </tr>
                        </thead>

                        <tbody>
                            <tr v-for="app in pt_applicants" :key="app.id">
                                <td>
                                    <div class="user-cell">
                                        <div class="user-avatar alt">
                                            {{ getInitial(app.ho_ten) }}
                                        </div>
                                        <div>
                                            <strong>{{ app.ho_ten }}</strong>
                                            <span>#{{ app.id }} · {{ app.ngay_dang_ky }}</span>
                                        </div>
                                    </div>
                                </td>

                                <td>
                                    <div class="contact">
                                        <span>{{ app.email }}</span>
                                        <small>{{ app.so_dien_thoai }}</small>
                                    </div>
                                </td>

                                <td>
                                    <div v-if="app.nguoi_gioi_thieu">
                                        <strong class="ref-name">{{ app.nguoi_gioi_thieu }}</strong>
                                        <div class="ref-sub">{{ app.ma_gioi_thieu }}</div>
                                    </div>
                                    <span v-else class="muted">—</span>
                                </td>

                                <td>
                                    <div v-if="app.gio_hen || app.ngay_phong_van" class="schedule-brief">
                                        <strong>
                                            <i class="bi bi-clock"></i> {{ formatDateTime(app.ngay_phong_van || app.gio_hen) }}
                                        </strong>
                                        <small>
                                            <i class="bi bi-geo-alt-fill"></i> {{ app.dia_chi_test || 'Chưa có địa chỉ test' }}
                                        </small>
                                    </div>
                                    <span v-else class="muted italic">
                                        Chưa lên lịch test
                                    </span>
                                </td>

                                <td>
                                    <span class="status"
                                        :class="app.da_kich_hoat || app.trang_thai === 2 ? 'active' : app.trang_thai === 3 ? 'inactive' : app.trang_thai === 1 ? 'invited' : 'pending'">
                                        <span class="status-dot"></span>
                                        <template v-if="app.da_kich_hoat">Đã kích hoạt</template>
                                        <template v-else-if="app.trang_thai === 0">Chờ liên hệ & test</template>
                                        <template v-else-if="app.trang_thai === 1">Đã gửi thư mời phỏng vấn</template>
                                        <template v-else-if="app.trang_thai === 2">Phỏng vấn đậu</template>
                                        <template v-else>Rớt phỏng vấn</template>
                                    </span>
                                </td>

                                <td class="col-actions">
                                    <div class="action-btn-group">
                                        <button class="btn-action btn-detail" @click="openProfileModal(app)"
                                            title="Xem chi tiết hồ sơ & CV">
                                            <svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"
                                                stroke="currentColor" stroke-width="2">
                                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z">
                                                </path>
                                                <polyline points="14 2 14 8 20 8"></polyline>
                                                <line x1="16" y1="13" x2="8" y2="13"></line>
                                                <line x1="16" y1="17" x2="8" y2="17"></line>
                                            </svg>
                                            <span>Xem hồ sơ</span>
                                        </button>

                                        <button v-if="app.trang_thai === 0" class="btn-action btn-email"
                                            @click="openEmailModal(app)" title="Gửi thư mời phỏng vấn & kiểm tra">
                                            <svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"
                                                stroke="currentColor" stroke-width="2">
                                                <path
                                                    d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z">
                                                </path>
                                                <polyline points="22 6 12 13 2 6"></polyline>
                                            </svg>
                                            <span>Hẹn lịch test</span>
                                        </button>

                                        <div v-if="app.trang_thai === 1" class="decision-group">
                                            <button class="btn-action btn-approve"
                                                @click="capNhatKetQuaPhongVan(app, 2)" title="Đánh giá đạt phỏng vấn">
                                                <svg class="btn-icon" width="13" height="13" viewBox="0 0 24 24"
                                                    fill="none" stroke="currentColor" stroke-width="2.5">
                                                    <polyline points="20 6 9 17 4 12"></polyline>
                                                </svg>
                                                <span>Đạt</span>
                                            </button>
                                            <button class="btn-action btn-reject" @click="capNhatKetQuaPhongVan(app, 3)"
                                                title="Đánh giá không đạt">
                                                <svg class="btn-icon" width="13" height="13" viewBox="0 0 24 24"
                                                    fill="none" stroke="currentColor" stroke-width="2.5">
                                                    <line x1="18" y1="6" x2="6" y2="18"></line>
                                                    <line x1="6" y1="6" x2="18" y2="18"></line>
                                                </svg>
                                                <span>Rớt</span>
                                            </button>
                                        </div>

                                        <button v-if="app.trang_thai === 2 && !app.da_kich_hoat"
                                            class="btn-action btn-activate" @click="approveApplicant(app)"
                                            title="Phê duyệt & kích hoạt tài khoản PT">
                                            <svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"
                                                stroke="currentColor" stroke-width="2">
                                                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                                            </svg>
                                            <span>Kích hoạt PT</span>
                                        </button>
                                    </div>
                                </td>
                            </tr>

                            <tr v-if="pt_applicants.length === 0">
                                <td colspan="6">
                                    <div class="empty-state">
                                        Chưa có ứng viên đăng ký làm PT
                                    </div>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- ================= TAB 3: QUẢN LÝ BẢNG LƯƠNG TRAINER ================= -->
        <div v-if="currentTab === 'payroll'">
            <!-- BẢNG LƯƠNG CHI TIẾT -->
            <div class="content-card">
                <div class="payroll-toolbar">
                    <div class="payroll-filter">
                        <div class="payroll-filter-item">
                            <label>Tháng</label>
                            <select v-model.number="payroll_month" @change="layBangLuong()">
                                <option v-for="month in 12" :key="month" :value="month">
                                    Tháng {{ month }}
                                </option>
                            </select>
                        </div>

                        <div class="payroll-filter-item">
                            <label>Năm</label>
                            <select v-model.number="payroll_year" @change="layBangLuong()">
                                <option v-for="year in 5" :key="year" :value="new Date().getFullYear() - 2 + year">
                                    {{ new Date().getFullYear() - 2 + year }}
                                </option>
                            </select>
                        </div>

                        <button class="btn-view-payroll" @click="layBangLuong(true)" :disabled="loading_payroll">
                            <i class="bi bi-search" v-if="!loading_payroll"></i>
                            {{ loading_payroll ? 'Đang tải...' : 'Xem bảng lương' }}
                        </button>
                    </div>

                    <button
                        type="button"
                        class="btn-salary-config-toggle"
                        :class="{ active: showSalaryConfig }"
                        @click="showSalaryConfig = !showSalaryConfig"
                        title="Thiết lập chính sách lương & hoa hồng"
                    >
                        <i class="bi bi-sliders"></i>
                        <span>Thiết lập lương</span>
                        <i class="bi bi-chevron-down toggle-chevron" :class="{ open: showSalaryConfig }"></i>
                    </button>
                </div>

                <!-- KHUNG THIẾT LẬP NHANH (ẨN MẶC ĐỊNH, BẤM ICON SỔ RA) -->
                <transition name="salary-slide">
                    <div v-if="showSalaryConfig" class="salary-quick-setup-card">
                        <div class="quick-setup-header">
                            <div class="quick-title-group">
                                <span class="bolt-icon"><i class="bi bi-sliders"></i></span>
                                <div>
                                    <h4>Thiết lập nhanh chính sách lương & hoa hồng</h4>
                                    <p>Chỉnh lương cơ bản, tỷ lệ hoa hồng hoặc thưởng/phạt rồi bấm "Áp dụng" để tính lại bảng lương.</p>
                                </div>
                            </div>

                            <div class="quick-setup-actions">
                                <button
                                    type="button"
                                    class="btn-close-config"
                                    @click="showSalaryConfig = false"
                                >
                                    Thu gọn
                                </button>
                                <button
                                    type="button"
                                    class="btn-recalculate"
                                    @click="applyAndRecalculatePayroll"
                                    :disabled="loading_payroll"
                                >
                                    <i class="bi bi-check2-circle" v-if="!loading_payroll"></i>
                                    {{ loading_payroll ? 'Đang tính...' : 'Áp dụng & Tính lại' }}
                                </button>
                            </div>
                        </div>

                        <div class="quick-setup-inputs">
                            <div class="setup-col">
                                <label>Lương cơ bản mặc định (VNĐ)</label>
                                <input type="number" v-model.number="salary_config.luong_co_ban" min="0" />
                            </div>

                            <div class="setup-col">
                                <label>Hoa hồng hội viên tự đăng ký (%)</label>
                                <input type="number" v-model.number="salary_config.hoa_hong_member" min="0" max="100" />
                            </div>

                            <div class="setup-col">
                                <label>Hoa hồng PT đăng ký cho hội viên (%)</label>
                                <input type="number" v-model.number="salary_config.hoa_hong_trainer" min="0" max="100" />
                            </div>

                            <div class="setup-col">
                                <label>Thưởng giới thiệu PT mới (VNĐ)</label>
                                <input type="number" v-model.number="salary_config.thuong_gioi_thieu_pt" min="0" />
                            </div>

                            <div class="setup-col">
                                <label>Thưởng đánh giá 5 sao (VNĐ)</label>
                                <input type="number" v-model.number="salary_config.thuong_5_sao" min="0" />
                            </div>

                            <div class="setup-col">
                                <label>Phạt vắng không phép (VNĐ)</label>
                                <input type="number" v-model.number="salary_config.phat_vang" min="0" />
                            </div>
                        </div>
                    </div>
                </transition>

                <!-- TIÊU ĐỀ VÀ TỔNG QUỸ LƯƠNG -->
                <div class="tab-intro-row">
                    <div>
                        <h3 class="tab-inner-title">
                            Bảng tính lương Trainer tháng {{ payroll_month }}/{{ payroll_year }}
                        </h3>
                        <p class="tab-inner-sub">
                            Tổng thực lĩnh = Lương cơ bản + Hoa hồng + Tiền công đăng ký
                            + Thưởng giới thiệu + Thưởng 5 sao - Tiền phạt
                        </p>
                    </div>

                    <div class="total-payout-group">
                        <div class="total-payout-box">
                            <span>Tổng quỹ lương tháng:</span>
                            <strong>{{ formatCurrency(totalPayrollPayout) }}</strong>
                        </div>
                    </div>
                </div>
                <div class="table-responsive">
                    <table class="trainer-table payroll-table">
                        <thead>
                            <tr>
                                <th>Huấn luyện viên</th>
                                <th class="num">Lương cơ bản</th>
                                <th class="num">Hoa hồng</th>
                                <th class="num">Tiền công đăng ký</th>
                                <th>PT giới thiệu</th>
                                <th class="num">Thưởng</th>
                                <th class="num">Phạt</th>
                                <th class="num">Tổng thực lĩnh</th>
                                <th>Trạng thái</th>
                                <th class="col-actions">Hành động</th>
                            </tr>
                        </thead>

                        <tbody>
                            <tr v-for="payroll in trainer_payrolls" :key="payroll.id">

                                <td>
                                    <strong>{{ payroll.trainer_name }}</strong>
                                </td>

                                <td class="num">
                                    {{ formatCurrency(payroll.luong_co_ban) }}
                                </td>

                                <td class="num">
                                    <strong class="money-pink">
                                        {{ formatCurrency(payroll.hoa_hong) }}
                                    </strong>
                                </td>

                                <td class="num">
                                    <strong class="money-teal">
                                        {{ formatCurrency(payroll.tien_cong_dang_ky) }}
                                    </strong>
                                </td>

                                <td>
                                    <span class="count-pill">
                                        {{ payroll.so_pt_gioi_thieu }} PT
                                    </span>
                                </td>

                                <td>
                                    <span class="bonus-plus">
                                        +{{ formatCurrency(payroll.thuong_gioi_thieu + payroll.thuong_5_sao) }}
                                    </span>
                                </td>

                                <td>
                                    <span class="bonus-minus">
                                        -{{ formatCurrency(payroll.tien_phat) }}
                                    </span>
                                </td>

                                <td class="num">
                                    <strong class="total-salary-text">
                                        {{ formatCurrency(payroll.tong_luong) }}
                                    </strong>
                                </td>

                                <!-- GIỮ NGUYÊN PHẦN TRẠNG THÁI -->
                                <td>
                                    <span class="status" :class="payroll.trang_thai === 'da_thanh_toan'
                                        ? 'active'
                                        : payroll.trang_thai === 'da_chot'
                                            ? 'invited'
                                            : 'pending'
                                        ">
                                        <span class="status-dot"></span>

                                        {{
                                            payroll.trang_thai === 'da_thanh_toan'
                                                ? 'Đã thanh toán'
                                                : payroll.trang_thai === 'da_chot'
                                                    ? 'Đã chốt lương'
                                                    : 'Tạm tính'
                                        }}
                                    </span>
                                </td>

                                <!-- GIỮ NGUYÊN PHẦN HÀNH ĐỘNG -->
                                <td class="col-actions">
                                    <div class="action-btn-group">

                                        <button v-if="payroll.trang_thai === 'tam_tinh'" class="btn-action btn-approve"
                                            @click="chotLuong(payroll)">
                                            Chốt lương
                                        </button>

                                        <button v-if="payroll.trang_thai === 'da_chot'" class="btn-action btn-paid"
                                            @click="thanhToanLuong(payroll)">
                                            Chuyển khoản
                                        </button>

                                    </div>
                                </td>

                            </tr>

                            <tr v-if="trainer_payrolls.length === 0">
                                <td colspan="10" class="text-center">
                                    Chưa có dữ liệu bảng lương trong tháng này.
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- ================= MODAL XEM HỒ SƠ ỨNG VIÊN PT ================= -->
        <div v-if="showProfileModal" class="modal-overlay" @click.self="showProfileModal = false">
            <div class="modal-box modal-profile-box">
                <div class="modal-header">
                    <div>
                        <h3><i class="bi bi-file-earmark-person"></i> Hồ sơ ứng viên: {{ selectedApplicant.ho_ten }}</h3>
                        <p>{{ selectedApplicant.email }} · {{ selectedApplicant.so_dien_thoai }}</p>
                    </div>
                    <button class="btn-close" @click="showProfileModal = false">×</button>
                </div>

                <p class="profile-ref"><strong>Người giới thiệu:</strong> {{ selectedApplicant.nguoi_gioi_thieu ||
                    'Không có' }}
                </p>

                <iframe class="cv-frame" :src="selectedApplicant.cv_url"></iframe>
            </div>
        </div>

        <!-- ================= MODAL SOẠN EMAIL GỬI ỨNG VIÊN PT ================= -->
        <div v-if="showEmailModal" class="modal-overlay" @click.self="showEmailModal = false">
            <div class="modal-box modal-email-box">
                <div class="modal-header">
                    <div>
                        <h3><i class="bi bi-envelope-fill"></i> Soạn thư mời phỏng vấn & Test kỹ năng</h3>
                        <p>Mẫu thư có sẵn: Bạn chỉ cần sửa giờ hẹn và địa chỉ phòng tập rồi bấm gửi</p>
                    </div>
                    <button class="btn-close" @click="showEmailModal = false">×</button>
                </div>

                <div class="form-grid">
                    <div class="form-group full">
                        <label>Người nhận (Ứng viên PT)</label>
                        <input type="text" :value="emailForm.applicantName + ' <' + emailForm.recipient + '>'"
                            disabled />
                    </div>

                    <div class="form-group full">
                        <label>Tiêu đề email</label>
                        <input type="text" v-model="emailForm.title" />
                    </div>

                    <div class="form-group">
                        <label><i class="bi bi-clock"></i> Thời gian hẹn test kỹ năng (Sửa nhanh)</label>
                        <input type="datetime-local" v-model="emailForm.time" />
                    </div>

                    <div class="form-group">
                        <label><i class="bi bi-geo-alt-fill"></i> Địa chỉ cơ sở phòng gym (Sửa nhanh)</label>
                        <input type="text" v-model="emailForm.location"
                            placeholder="VD: VisionFit CS1 - 123 Nguyễn Thị Minh Khai, Q.1" />
                    </div>

                    <div class="form-group full">
                        <label>Lưu ý / Dặn dò ứng viên</label>
                        <textarea v-model="emailForm.note" rows="2"></textarea>
                    </div>

                    <!-- PREVIEW EMAIL -->
                    <div class="form-group full">
                        <label class="preview-label"><i class="bi bi-eye"></i> Xem trước nội dung thư gửi đi:</label>
                        <div class="email-preview-box">
                            <p><strong>Kính gửi bạn {{ emailForm.applicantName }},</strong></p>
                            <p>Cảm ơn bạn đã đăng ký gia nhập đội ngũ Huấn luyện viên thể hình cá nhân (PT) của hệ thống
                                VisionFit.</p>
                            <p>Ban quản trị trân trọng kính mời bạn tham gia buổi phỏng vấn và kiểm tra kỹ năng thực
                                hành chuyên
                                môn:</p>
                            <ul>
                                <li><strong>Thời gian:</strong> {{ formatDateTime(emailForm.time) }}</li>
                                <li><strong>Địa điểm:</strong> {{ emailForm.location }}</li>
                                <li><strong>Lưu ý:</strong> {{ emailForm.note }}</li>
                            </ul>
                            <p>Hệ thống sẽ gửi thông báo kết quả kích hoạt tài khoản HLV qua email trong vòng 2 ngày làm
                                việc
                                sau buổi test.</p>
                            <p class="mb-0"><em>Trân trọng,<br>Ban Tuyển dụng & Quản lý HLV VisionFit</em></p>
                        </div>
                    </div>
                </div>

                <div class="modal-actions">
                    <button class="btn-cancel" @click="showEmailModal = false">Đóng</button>
                    <button class="btn-send-email" @click="sendEmailToApplicant" :disabled="sendingEmail">
                        <i :class="sendingEmail ? 'bi bi-hourglass-split' : 'bi bi-send-fill'"></i>
                        {{ sendingEmail ? 'ĐANG GỬI EMAIL...' : 'BẤM GỬI EMAIL NGAY' }}
                    </button>
                </div>
            </div>
        </div>

        <!-- ================= MODAL THÊM TRAINER ================= -->
        <div v-if="showCreateModal" class="modal-overlay" @click.self="closeCreateModal">
            <div class="modal-box">
                <div class="modal-header">
                    <div>
                        <h3>Thêm Huấn luyện viên</h3>
                        <p>Tạo mới Trainer trong hệ thống VisionFit</p>
                    </div>

                    <button class="btn-close" @click="closeCreateModal">
                        ×
                    </button>
                </div>

                <div class="form-grid">
                    <div class="form-group full">
                        <label>Họ và tên</label>
                        <input v-model="create_trainer.ho_ten" type="text" placeholder="Nhập họ và tên">
                    </div>

                    <div class="form-group">
                        <label>Email</label>
                        <input v-model="create_trainer.email" type="email" placeholder="trainer@visionfit.vn">
                    </div>

                    <div class="form-group">
                        <label>Số điện thoại</label>
                        <input v-model="create_trainer.so_dien_thoai" type="text" placeholder="0905...">
                    </div>

                    <div class="form-group">
                        <label>Chuyên môn</label>

                        <select v-model="create_trainer.chuyen_mon">
                            <option value="Strength">Strength</option>
                            <option value="Fitness">Fitness</option>
                            <option value="Bodybuilding">Bodybuilding</option>
                            <option value="Functional">Functional</option>
                        </select>
                    </div>

                    <div class="form-group">
                        <label>Kinh nghiệm</label>
                        <input v-model="create_trainer.kinh_nghiem" type="number" min="0"
                            placeholder="Số năm kinh nghiệm">
                    </div>

                    <div class="form-group full">
                        <label>Giới thiệu ngắn</label>

                        <textarea v-model="create_trainer.mo_ta" rows="3"
                            placeholder="Nhập thông tin chuyên môn của Trainer..."></textarea>
                    </div>
                </div>

                <div class="modal-actions">
                    <button class="btn-cancel" @click="closeCreateModal">
                        Hủy
                    </button>

                    <button class="btn-save" @click="themMoiTrainer">
                        Thêm Trainer
                    </button>
                </div>
            </div>
        </div>

        <!-- MODAL XÁC NHẬN ĐỔI TRẠNG THÁI -->
        <div v-if="confirmModal.show" class="modal-overlay" @click.self="confirmModal.show = false">
            <div class="confirm-box">
                <div class="confirm-icon" :class="confirmModal.isLock ? 'lock' : 'unlock'">
                    <i :class="confirmModal.isLock ? 'bi bi-lock-fill' : 'bi bi-unlock-fill'"></i>
                </div>
                <h3>{{ confirmModal.isLock ? 'Khóa tài khoản' : 'Mở khóa tài khoản' }}</h3>
                <p>
                    Bạn có chắc chắn muốn {{ confirmModal.isLock ? 'khóa' : 'mở khóa' }} tài khoản của HLV
                    <strong>{{ confirmModal.target?.ho_ten }}</strong>?
                    <span v-if="confirmModal.isLock"><br>HLV sẽ tạm thời không thể đăng nhập hệ thống.</span>
                </p>

                <div class="modal-actions center">
                    <button class="btn-cancel" @click="confirmModal.show = false">
                        Hủy
                    </button>
                    <button :class="confirmModal.isLock ? 'btn-danger' : 'btn-save'" :disabled="confirmModal.loading"
                        @click="thucHienDoiTrangThai">
                        {{ confirmModal.loading ? 'Đang xử lý...' : (confirmModal.isLock ? 'Khóa tài khoản' : 'Mở khóa')
                        }}
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import baseRequestAdmin from '@/core/baseRequestAdmin';
export default {
    name: "AdminTrainer",

    data() {
        return {
            currentTab: 'list', // 'list' | 'applicants' | 'payroll'
            search: '',
            statusFilter: '',
            specialtyFilter: '',
            showCreateModal: false,
            showEmailModal: false,
            showProfileModal: false,
            selectedApplicant: null,
            sendingEmail: false,

            // Cấu hình Form Email mẫu gửi ứng viên PT
            emailForm: {
                recipient: '',
                applicantName: '',
                title: '[VisionFit] Thư mời phỏng vấn & Kiểm tra kỹ năng HLV thể hình',
                time: '2026-11-10T09:30',
                location: 'VisionFit Cơ sở 1 - 123 Nguyễn Thị Minh Khai, P. Bến Thành, Quận 1',
                note: 'Vui lòng mang theo trang phục thể thao thoải mái để thực hiện bài test kỹ năng hướng dẫn động tác và bản sao chứng chỉ.',
            },

            // Cấu hình tính lương nhanh
            salary_config: {
                luong_co_ban: 5000000,
                hoa_hong_member: 5,
                hoa_hong_trainer: 10,
                thuong_gioi_thieu_pt: 100000,
                thuong_5_sao: 50000,
                phat_vang: 50000,
            },

            payroll_month: new Date().getMonth() + 1,
            payroll_year: new Date().getFullYear(),
            loading_payroll: false,
            showSalaryConfig: false,

            // Danh sách ứng viên đăng ký làm PT từ app
            pt_applicants: [],

            // Bảng tính lương Trainer
            trainer_payrolls: [],

            list_trainer: [],
            loading_trainers: false,
            confirmModal: {
                show: false,
                loading: false,
                isLock: false,
                target: null,
            },

            create_trainer: {
                ho_ten: '',
                email: '',
                so_dien_thoai: '',
                chuyen_mon: 'Fitness',
                kinh_nghiem: '',
                mo_ta: ''
            }
        }
    },

    computed: {
        pendingApplicantsCount() {
            return this.pt_applicants.filter(a => a.trang_thai === 0).length;
        },

        filteredTrainers() {
            return this.list_trainer.filter((trainer) => {
                const keyword = this.search.toLowerCase();

                const matchSearch =
                    trainer.ho_ten.toLowerCase().includes(keyword) ||
                    trainer.email.toLowerCase().includes(keyword) ||
                    (trainer.ma_gioi_thieu && trainer.ma_gioi_thieu.toLowerCase().includes(keyword)) ||
                    trainer.so_dien_thoai.includes(keyword);

                const matchStatus =
                    !this.statusFilter ||
                    trainer.trang_thai === this.statusFilter;

                const matchSpecialty =
                    !this.specialtyFilter ||
                    trainer.chuyen_mon === this.specialtyFilter;

                return matchSearch && matchStatus && matchSpecialty;
            });
        },

        countActive() {
            return this.list_trainer.filter(
                trainer => trainer.trang_thai === 'active'
            ).length;
        },

        totalGymmer() {
            return this.list_trainer.reduce(
                (total, trainer) => total + trainer.so_gymmer,
                0
            );
        },

        totalReview() {
            return this.list_trainer.reduce(
                (total, trainer) => total + trainer.so_review,
                0
            );
        },

        totalPayrollPayout() {
            return this.trainer_payrolls.reduce(
                (sum, item) => sum + Number(item.tong_luong || 0),
                0
            );
        }
    },

    methods: {
        getInitial(name) {
            const words = (name || '').trim().split(' ');
            return words
                .slice(-2)
                .map(word => word.charAt(0))
                .join('')
                .toUpperCase();
        },

        openCreateModal() {
            this.showCreateModal = true;
        },

        closeCreateModal() {
            this.showCreateModal = false;
        },

        async layDanhSachTrainer() {
            try {
                this.loading_trainers = true;
                const response = await baseRequestAdmin.get('admin/trainers');
                if (response.data.status || response.data.success) {
                    this.list_trainer = response.data.data;
                }
            } catch (error) {
                console.error('Lỗi tải danh sách Trainer:', error);
            } finally {
                this.loading_trainers = false;
            }
        },

        async themMoiTrainer() {
            if (!this.create_trainer.ho_ten.trim()) {
                this.$notify.warning('Vui lòng nhập họ và tên Trainer!');
                return;
            }
            if (!this.create_trainer.email.trim()) {
                this.$notify.warning('Vui lòng nhập địa chỉ email!');
                return;
            }

            try {
                const response = await baseRequestAdmin.post('admin/trainers', this.create_trainer);
                if (response.data.status || response.data.success) {
                    this.$notify.success('Thêm Huấn luyện viên thành công!\nMật khẩu mặc định là: 123456');
                    this.closeCreateModal();
                    this.create_trainer = {
                        ho_ten: '',
                        email: '',
                        so_dien_thoai: '',
                        chuyen_mon: 'Fitness',
                        kinh_nghiem: '',
                        mo_ta: ''
                    };
                    this.layDanhSachTrainer();
                }
            } catch (error) {
                this.$notify.error(error.response?.data?.message || 'Có lỗi xảy ra khi thêm HLV!');
            }
        },

        doiTrangThai(trainer) {
            this.confirmModal = {
                show: true,
                loading: false,
                isLock: trainer.trang_thai === 'active',
                target: trainer,
            };
        },

        async thucHienDoiTrangThai() {
            const trainer = this.confirmModal.target;
            if (!trainer) return;

            try {
                this.confirmModal.loading = true;
                const response = await baseRequestAdmin.post(`admin/trainers/${trainer.raw_id || trainer.id}/trang-thai`);
                if (response.data.status || response.data.success) {
                    trainer.trang_thai = response.data.trang_thai;
                    this.confirmModal.show = false;
                }
            } catch (error) {
                this.$notify.error(error.response?.data?.message || 'Không thể cập nhật trạng thái!');
            } finally {
                this.confirmModal.loading = false;
            }
        },

        viewTrainer(trainer) {
            this.$router.push('/admin/trainer/' + (trainer.raw_id || trainer.id));
        },

        openProfileModal(applicant) {
            this.selectedApplicant = applicant;
            this.showProfileModal = true;
        },

        // EMAIL MODAL CHO ỨNG VIÊN PT
        openEmailModal(applicant) {
            this.selectedApplicant = applicant;
            this.emailForm.recipient = applicant.email;
            this.emailForm.applicantName = applicant.ho_ten;
            this.emailForm.time = applicant.gio_hen || '2026-11-10T09:30';
            this.emailForm.location = applicant.dia_chi_test || 'VisionFit Cơ sở 1 - 123 Nguyễn Thị Minh Khai, P. Bến Thành, Quận 1';
            this.emailForm.note = 'Vui lòng mang theo trang phục thể thao thoải mái để thực hiện bài test chuyên môn và bản sao các chứng chỉ liên quan.';
            this.showEmailModal = true;
        },


        async sendEmailToApplicant() {

            if (!this.emailForm.recipient) {
                this.$notify.warning('Không tìm thấy email ứng viên!');
                return;
            }
            if (!this.emailForm.time || !this.emailForm.location.trim()) {
                this.$notify.warning('Vui lòng nhập đầy đủ thời gian và địa chỉ hẹn test kỹ năng.');
                return;
            }
            if (!this.emailForm.title.trim()) {
                this.$notify.warning('Vui lòng nhập tiêu đề email!');
                return;
            }
            try {
                this.sendingEmail = true;
                const payload = {
                    email: this.emailForm.recipient.trim(),
                    ho_ten: this.emailForm.applicantName,
                    tieu_de: this.emailForm.title.trim(),
                    thoi_gian: this.emailForm.time,
                    dia_chi: this.emailForm.location.trim(),
                    ghi_chu: this.emailForm.note.trim(),
                };

                // Gọi API gửi thư mời
                const response = await baseRequestAdmin.post('admin/gui-thu-moi-phong-van', payload);
                if (response.data.success) {
                    if (this.selectedApplicant) {
                        this.selectedApplicant.trang_thai = 1;
                        this.selectedApplicant.gio_hen = this.formatDateTime(this.emailForm.time);
                        this.selectedApplicant.dia_chi_test = this.emailForm.location;
                    }
                    this.showEmailModal = false;
                    this.$notify.success(
                        'Người nhận: ' + this.emailForm.recipient + '\n' +
                        'Thời gian: ' + this.formatDateTime(this.emailForm.time),
                        { title: 'Gửi thư mời phỏng vấn thành công!' }
                    );
                }

            } catch (error) {
                console.error('Lỗi gửi email ứng viên:', error);

                const message =
                    error.response?.data?.message ||
                    'Không thể gửi email. Vui lòng thử lại!';

                this.$notify.error(message);

            } finally {
                this.sendingEmail = false;
            }
        },


        async approveApplicant(applicant) {
            if (applicant.da_kich_hoat) {
                this.$notify.info('Ứng viên đã được kích hoạt!');
                return;
            }
            try {
                const response = await baseRequestAdmin.post(`admin/trainers/${applicant.id}/kich-hoat`);
                if (response.data.success) {
                    const data = response.data.data;
                    // Cập nhật giao diện theo dữ liệu Backend
                    applicant.da_kich_hoat = Number(data.is_active) === 1;
                    applicant.tinh_trang = Number(data.tinh_trang);
                    applicant.trang_thai = Number(data.trang_thai_tuyen_dung);
                    this.$notify.success(`Đã kích hoạt tài khoản PT cho ${applicant.ho_ten}`);
                }

            } catch (error) {
                console.error('Lỗi kích hoạt PT:', error);
                this.$notify.error(
                    error.response?.data?.message ||
                    'Không thể kích hoạt tài khoản PT!'
                );
            }
        },

        // CẬP NHẬT KẾT QUẢ PHỎNG VẤN
        async capNhatKetQuaPhongVan(applicant, trangThai) {
            const ketQua = trangThai === 2 ? 'ĐẠT' : 'RỚT';
            try {
                const response = await baseRequestAdmin.post(
                    `admin/trainers/${applicant.id}/ket-qua-phong-van`,
                    {
                        trang_thai_tuyen_dung: trangThai
                    }
                );
                if (response.data.success) {
                    // Cập nhật giao diện sau khi API thành công
                    applicant.trang_thai = Number(
                        response.data.data.trang_thai_tuyen_dung
                    );
                    this.$notify.success(`Đã cập nhật kết quả phỏng vấn (${ketQua}) cho ${applicant.ho_ten}`);
                }
            } catch (error) {
                console.error('Lỗi cập nhật kết quả phỏng vấn:', error);

                this.$notify.error(
                    error.response?.data?.message ||
                    'Không thể cập nhật kết quả phỏng vấn!'
                );
            }
        },



        // BẢNG LƯƠNG
        // ==================== BẢNG LƯƠNG ====================

        formatCurrency(val) {
            return Number(val || 0).toLocaleString('vi-VN') + ' đ';
        },

        // Gọi API tính lương
        async layBangLuong(showToast = false) {
            try {
                this.loading_payroll = true;
                const payload = {
                    thang: Number(this.payroll_month),
                    nam: Number(this.payroll_year),
                    ...this.salary_config,
                };
                const response = await baseRequestAdmin.post(
                    'admin/bang-luong',
                    payload
                );

                if (response.data.success) {
                    const data = response.data.data;

                    this.trainer_payrolls = data.danh_sach.map(item => ({
                        id: item.id_trainer,
                        trainer_name: item.ho_ten,

                        luong_co_ban: Number(item.luong_co_ban || 0),
                        hoa_hong: Number(item.hoa_hong || 0),
                        tien_cong_dang_ky: Number(item.tien_cong_dang_ky || 0),

                        so_pt_gioi_thieu: Number(item.so_pt_gioi_thieu || 0),
                        thuong_gioi_thieu: Number(item.thuong_gioi_thieu || 0),
                        thuong_5_sao: Number(item.thuong_5_sao || 0),
                        tien_phat: Number(item.tien_phat || 0),

                        tong_luong: Number(item.tong_luong || 0),

                        // Trạng thái thật từ database (tam_tinh | da_chot | da_thanh_toan)
                        trang_thai: item.trang_thai || 'tam_tinh',
                    }));

                    this.payroll_month = Number(data.thang);
                    this.payroll_year = Number(data.nam);

                    if (showToast === true) {
                        this.$notify.success(
                            `Tổng quỹ lương: ${this.formatCurrency(data.tong_quy_luong)}`,
                            { title: `Đã tải bảng lương tháng ${data.thang}/${data.nam}` }
                        );
                    }
                }
            } catch (error) {
                console.error('Lỗi lấy bảng lương:', error);

                this.$notify.error(
                    error.response?.data?.message ||
                    'Không thể tính bảng lương!'
                );
            } finally {
                this.loading_payroll = false;
            }
        },

        // Admin thay đổi chính sách và tính lại lương
        async applyAndRecalculatePayroll() {
            await this.layBangLuong();

            if (this.trainer_payrolls.length > 0) {
                this.showSalaryConfig = false;
                this.$notify.success('Đã áp dụng chính sách và tính lại bảng lương thành công!');
            }
        },

        // Các hàm này lấy trực tiếp kết quả API
        calcTienCa(item) {
            return Number(item.tien_cong_dang_ky || 0);
        },

        calcTienHoaHong(item) {
            return Number(item.hoa_hong || 0);
        },

        calcTongThucLinh(item) {
            return Number(item.tong_luong || 0);
        },

        async chotLuong(payroll) {
            try {
                const res = await baseRequestAdmin.post('admin/bang-luong/chot', {
                    id_trainer: payroll.id,
                    thang: Number(this.payroll_month),
                    nam: Number(this.payroll_year),
                    luong_co_ban: payroll.luong_co_ban,
                    hoa_hong: payroll.hoa_hong,
                    tien_cong_dang_ky: payroll.tien_cong_dang_ky,
                    so_pt_gioi_thieu: payroll.so_pt_gioi_thieu,
                    thuong_gioi_thieu: payroll.thuong_gioi_thieu,
                    thuong_5_sao: payroll.thuong_5_sao,
                    tien_phat: payroll.tien_phat,
                    tong_luong: payroll.tong_luong,
                });

                if (res.data?.success) {
                    payroll.trang_thai = res.data?.data?.trang_thai || 'da_chot';
                    this.$notify.success(
                        `HLV ${payroll.trainer_name} • Thực lĩnh: ${this.formatCurrency(payroll.tong_luong)}`,
                        { title: `Đã chốt lương tháng ${this.payroll_month}/${this.payroll_year}` }
                    );
                } else {
                    this.$notify.error(res.data?.message || 'Không thể chốt lương!');
                }
            } catch (error) {
                this.$notify.error(error.response?.data?.message || 'Lỗi khi chốt bảng lương!');
            }
        },




        formatDateTime(value) {
            if (!value) return '';

            // Hỗ trợ cả ISO và datetime từ Laravel
            const normalizedValue = value.replace(' ', 'T');

            const date = new Date(normalizedValue);

            if (isNaN(date.getTime())) {
                return value;
            }

            const hours = String(date.getHours()).padStart(2, '0');
            const minutes = String(date.getMinutes()).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const year = date.getFullYear();

            return `${hours}:${minutes} ngày ${day}/${month}/${year}`;
        },

        async thanhToanLuong(payroll) {
            const ok = await this.$notify.confirm({
                title: 'Xác nhận chuyển khoản lương',
                message: `Xác nhận đã chuyển khoản ${this.formatCurrency(payroll.tong_luong)} lương tháng ${this.payroll_month}/${this.payroll_year} cho HLV ${payroll.trainer_name}?`,
                confirmText: 'Xác nhận đã chuyển',
                type: 'success',
            });
            if (!ok) return;

            try {
                const res = await baseRequestAdmin.post('admin/bang-luong/thanh-toan', {
                    id_trainer: payroll.id,
                    thang: Number(this.payroll_month),
                    nam: Number(this.payroll_year),
                    luong_co_ban: payroll.luong_co_ban,
                    hoa_hong: payroll.hoa_hong,
                    tien_cong_dang_ky: payroll.tien_cong_dang_ky,
                    so_pt_gioi_thieu: payroll.so_pt_gioi_thieu,
                    thuong_gioi_thieu: payroll.thuong_gioi_thieu,
                    thuong_5_sao: payroll.thuong_5_sao,
                    tien_phat: payroll.tien_phat,
                    tong_luong: payroll.tong_luong,
                });

                if (res.data?.success) {
                    payroll.trang_thai = res.data?.data?.trang_thai || 'da_thanh_toan';
                    this.$notify.success(
                        `Đã xác nhận chuyển khoản cho HLV ${payroll.trainer_name}`,
                        { title: 'Thanh toán lương thành công' }
                    );
                } else {
                    this.$notify.error(res.data?.message || 'Không thể xác nhận thanh toán!');
                }
            } catch (error) {
                this.$notify.error(error.response?.data?.message || 'Lỗi khi xác nhận thanh toán lương!');
            }
        },
        // LẤY DANH SÁCH ỨNG VIÊN TỪ API
        async layDanhSachUngVien() {
            try {
                const response = await baseRequestAdmin.get('admin/trainers/ung-vien');

                if (response.data.success) {
                    this.pt_applicants = response.data.data.map(item => ({
                        ...item,

                        // Đồng bộ tên trạng thái với giao diện
                        trang_thai: Number(item.trang_thai_tuyen_dung),

                        // Trạng thái kích hoạt
                        da_kich_hoat: Number(item.is_active) === 1,
                        tinh_trang: Number(item.tinh_trang),

                        // Lịch hẹn test
                        gio_hen: item.ngay_phong_van || '',
                        // Lấy địa chỉ test từ database
                        dia_chi_test: item.dia_chi_test || ''
                    }));
                }

            } catch (error) {
                console.error('Lỗi lấy danh sách ứng viên:', error);

                this.$notify.error(
                    error.response?.data?.message ||
                    'Không thể tải danh sách ứng viên!'
                );
            }
        },
    },
    mounted() {
        this.layDanhSachTrainer();
        this.layDanhSachUngVien();
    },
}
</script>

<style scoped>
.page-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 18px;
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

.btn-add {
    border: none;
    padding: 10px 16px;
    border-radius: 11px;
    background: #0d7f8d;
    color: white;
    font-size: 14.5px;
    font-weight: 700;
    cursor: pointer;
    transition: 0.18s ease;
}

.btn-add:hover {
    background: #075e68;
    transform: translateY(-1px);
}

/* NAVIGATION TABS */
.trainer-nav-tabs {
    display: flex;
    gap: 8px;
    background: #e2f0f2;
    padding: 5px;
    border-radius: 14px;
    margin-bottom: 20px;
}

.trainer-nav-tab {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 10px 16px;
    border: none;
    background: transparent;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    color: #51777d;
    cursor: pointer;
    transition: 0.18s ease;
}

.trainer-nav-tab:not(.active):hover {
    background: rgba(255, 255, 255, 0.6);
    color: #0d7f8d;
}

.trainer-nav-tab.active {
    background: #0d7f8d;
    color: white;
    box-shadow: 0 4px 12px rgba(13, 127, 141, 0.22);
}

.badge-count {
    background: #ef4444;
    color: white;
    font-size: 11px;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 10px;
}

/* STAT ROW */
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
    font-size: 28px;
    font-weight: 800;
}

/* CONTENT CARD */
.content-card {
    padding: 18px;
    background: white;
    border: 1px solid #d8eef1;
    border-radius: 18px;
    box-shadow: 0 7px 18px rgba(13, 127, 141, 0.06);
}

.tab-intro-row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 20px;
    margin-bottom: 20px;
}

.total-payout-group {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
    flex-shrink: 0;
}

.total-payout-group .btn-recalculate {
    align-self: flex-end;
}

.total-payout-box {
    text-align: center;
}

.tab-inner-title {
    margin: 0;
    font-size: 17px;
    font-weight: 800;
    color: #11343a;
}

.tab-inner-sub {
    margin: 4px 0 0;
    font-size: 13.5px;
    color: #71949a;
}

.filter-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 16px;
}

.search-box {
    flex: 1;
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
    font-size: 14.5px;
    color: #11343a;
}

.search-box:focus-within {
    border-color: #0d7f8d;
    box-shadow: 0 0 0 3px rgba(13, 127, 141, 0.08);
}

.filter-bar select {
    min-width: 170px;
    cursor: pointer;
    height: 42px;
    padding: 0 12px;
    border: 1px solid #d3e9ec;
    border-radius: 11px;
    background: #fbfeff;
    color: #11343a;
    font-size: 14px;
    outline: none;
}

/* TABLE */
.table-responsive {
    overflow-x: auto;
}

.trainer-table {
    width: 100%;
    border-collapse: collapse;
}

.trainer-table th {
    padding: 12px 14px;
    text-align: left;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    color: #5f8b92;
    background: #f4fafb;
    border-bottom: 1.5px solid #e1eff1;
}

.trainer-table th:first-child {
    border-radius: 10px 0 0 10px;
}

.trainer-table th:last-child {
    border-radius: 0 10px 10px 0;
}

.trainer-table tbody tr {
    transition: background 0.15s ease;
}

.trainer-table tbody tr:hover {
    background: #f8fcfd;
}

.trainer-table tbody tr:last-child td {
    border-bottom: none;
}

.empty-state {
    padding: 36px 0;
    text-align: center;
    color: #8faeb4;
    font-size: 14px;
}

/* tiện ích thay cho style inline */
.mt-16 {
    margin-top: 16px;
}

.mb-0 {
    margin-bottom: 0;
}

.muted {
    color: #9bb8bd;
    font-size: 12.5px;
}

.italic {
    font-style: italic;
}

.date-text {
    font-size: 13px;
    color: #51777d;
    white-space: nowrap;
}

.ref-name {
    color: #11343a;
    font-size: 13.5px;
}

.ref-sub {
    color: #71949a;
    font-size: 12px;
    margin-top: 2px;
}

.money-teal {
    color: #0d7f8d;
}

.money-pink {
    color: #db2777;
}

.bonus-cell {
    font-size: 12.5px;
    white-space: nowrap;
}

.bonus-plus {
    color: #10b981;
    font-weight: 700;
}

.bonus-minus {
    color: #ef4444;
    font-weight: 700;
    margin-left: 4px;
}

.profile-ref {
    margin: 0 0 12px;
    color: #2e5057;
}

.preview-label {
    color: #0d7f8d !important;
    font-weight: 800 !important;
}

.trainer-table td {
    padding: 14px 12px;
    vertical-align: middle;
    border-bottom: 1px solid #edf6f7;
    font-size: 14px;
}

.user-cell {
    display: flex;
    align-items: center;
    gap: 12px;
}

.user-avatar {
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: linear-gradient(135deg, #0d7f8d, #14a3b4);
    color: white;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 800;
}

.user-avatar.alt {
    background: #eaf9fb;
    color: #0d7f8d;
    border: 1px solid #bcecf0;
}

.user-cell strong {
    display: block;
    white-space: nowrap;
    color: #11343a;
    font-size: 14.5px;
}

.user-cell span {
    font-size: 12px;
    color: #8faeb4;
}

.ref-code-cell {
    white-space: nowrap;
}

.ref-code-badge {
    display: inline-block;
    white-space: nowrap;
    background: #f0fdfa;
    color: #0d7f8d;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    border: 1px solid #bcecf0;
    letter-spacing: 0.3px;
}

.contact span {
    display: block;
    color: #11343a;
    font-size: 13.5px;
}

.contact small {
    color: #71949a;
    font-size: 12px;
}

.specialty {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 8px;
    background: #f0f7f8;
    color: #2e5057;
    font-size: 12.5px;
    font-weight: 600;
}

.gymmer-count strong {
    color: #11343a;
    font-size: 15px;
}

.gymmer-count span {
    color: #71949a;
    font-size: 12px;
    margin-left: 4px;
}

.status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
}

.status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
}

.status.active {
    background: #ecfdf5;
    color: #059669;
}

.status.active .status-dot {
    background: #10b981;
}

.status.inactive {
    background: #f1f5f9;
    color: #64748b;
}

.status.inactive .status-dot {
    background: #94a3b8;
}

.status.pending {
    background: #fef3c7;
    color: #b45309;
}

.status.pending .status-dot {
    background: #f59e0b;
}

.status.invited {
    background: #eff6ff;
    color: #1d4ed8;
}

.status.invited .status-dot {
    background: #3b82f6;
}

.btn-detail {
    padding: 6px 12px;
    border: 1px solid #9ed9df;
    border-radius: 8px;
    background: white;
    color: #0d7f8d;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
}

.btn-detail:hover {
    background: #eaf9fb;
}

/* APPLICANT ACTIONS */
.trainer-table .col-actions {
    width: 1%;
    white-space: nowrap;
}

.trainer-table .num {
    text-align: right;
    white-space: nowrap;
}

.action-btn-group {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: nowrap;
    white-space: nowrap;
}

.decision-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    border-radius: 9px;
}

.btn-action {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 10px;
    border-radius: 8px;
    font-size: 12.5px;
    white-space: nowrap;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    border: 1px solid transparent;
    line-height: 1.2;
    outline: none;
}

.btn-action .btn-icon {
    flex-shrink: 0;
}

/* Xem hồ sơ */
.btn-action.btn-detail {
    background: #ffffff;
    border: 1px solid #cce5e8;
    color: #0d7f8d;
    box-shadow: 0 1px 2px rgba(13, 127, 141, 0.05);
}

.btn-action.btn-detail:hover {
    background: #eaf9fb;
    border-color: #0d7f8d;
    color: #08606b;
    transform: translateY(-1px);
    box-shadow: 0 3px 8px rgba(13, 127, 141, 0.15);
}

/* Gửi email hẹn test */
.btn-action.btn-email {
    background: linear-gradient(135deg, #0d7f8d, #085f6a);
    color: #ffffff;
    box-shadow: 0 2px 6px rgba(13, 127, 141, 0.2);
}

.btn-action.btn-email:hover {
    background: linear-gradient(135deg, #0a6c78, #064a53);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(13, 127, 141, 0.35);
}

/* Đạt */
.btn-action.btn-approve {
    background: #ffffff;
    border: 1px solid #86efac;
    color: #059669;
}

.btn-action.btn-approve:hover {
    background: #10b981;
    border-color: #10b981;
    color: #ffffff;
    box-shadow: 0 2px 8px rgba(16, 185, 129, 0.3);
    transform: translateY(-1px);
}

/* Rớt */
.btn-action.btn-reject {
    background: #ffffff;
    border: 1px solid #fca5a5;
    color: #dc2626;
}

.btn-action.btn-reject:hover {
    background: #ef4444;
    border-color: #ef4444;
    color: #ffffff;
    box-shadow: 0 2px 8px rgba(239, 68, 68, 0.3);
    transform: translateY(-1px);
}

/* Kích hoạt PT */
.btn-action.btn-activate {
    background: linear-gradient(135deg, #10b981, #059669);
    color: #ffffff;
    box-shadow: 0 2px 8px rgba(16, 185, 129, 0.25);
}

.btn-action.btn-activate:hover {
    background: linear-gradient(135deg, #059669, #047857);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(16, 185, 129, 0.35);
}

.modal-profile-box {
    max-width: 820px;
}

.cv-frame {
    width: 100%;
    height: 480px;
    border: 1px solid #d3e6e9;
    border-radius: 12px;
}

.schedule-brief {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    padding: 7px 11px;
    border-radius: 9px;
    display: inline-block;
    min-width: 200px;
    max-width: 250px;
}

.schedule-brief strong {
    display: block;
    white-space: nowrap;
    color: #1d4ed8;
    font-size: 12.5px;
    font-weight: 700;
    margin-bottom: 2px;
}

.schedule-brief small {
    display: block;
    color: #64748b;
    font-size: 11.5px;
    line-height: 1.35;
}

/* QUICK SALARY SETUP (COLLAPSIBLE LIGHT THEME) */
.payroll-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 18px;
    padding-bottom: 16px;
    border-bottom: 1px solid #e6f2f4;
}

.btn-view-payroll {
    height: 38px;
    padding: 0 16px;
    border: none;
    border-radius: 10px;
    background: #0d7f8d;
    color: #ffffff;
    font-size: 13px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    transition: 0.16s ease;
    white-space: nowrap;
}

.btn-view-payroll:hover:not(:disabled) {
    background: #096873;
    transform: translateY(-1px);
}

.btn-view-payroll:disabled {
    opacity: 0.65;
    cursor: not-allowed;
}

.btn-salary-config-toggle {
    height: 38px;
    padding: 0 14px;
    border: 1.5px solid #cde6ea;
    border-radius: 10px;
    background: #f5fbfc;
    color: #0d7f8d;
    font-size: 13px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    transition: 0.16s ease;
    white-space: nowrap;
}

.btn-salary-config-toggle:hover,
.btn-salary-config-toggle.active {
    background: #e1f4f6;
    border-color: #0d7f8d;
    color: #075e68;
}

.toggle-chevron {
    font-size: 11px;
    transition: transform 0.2s ease;
}

.toggle-chevron.open {
    transform: rotate(180deg);
}

.salary-quick-setup-card {
    background: #f4fbfc;
    color: #11343a;
    border: 1px solid #cde6ea;
    border-radius: 16px;
    padding: 18px 20px;
    margin-bottom: 20px;
}

.quick-setup-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
    gap: 16px;
    flex-wrap: wrap;
}

.quick-title-group {
    display: flex;
    align-items: center;
    gap: 12px;
}

.bolt-icon {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    background: #dff4f6;
    color: #0d7f8d;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 17px;
    flex-shrink: 0;
}

.quick-title-group h4 {
    margin: 0;
    font-size: 15.5px;
    font-weight: 800;
    color: #11343a;
}

.quick-title-group p {
    margin: 3px 0 0;
    font-size: 12.5px;
    color: #5b7e84;
    max-width: 620px;
}

.quick-setup-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

.btn-close-config {
    height: 38px;
    padding: 0 14px;
    border: 1.5px solid #cde6ea;
    border-radius: 10px;
    background: #ffffff;
    color: #4f7278;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: 0.16s ease;
}

.btn-close-config:hover {
    background: #eaf6f8;
    color: #11343a;
}

.btn-recalculate {
    height: 38px;
    background: #0d7f8d;
    color: #ffffff;
    border: none;
    padding: 0 16px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(13, 127, 141, 0.22);
    white-space: nowrap;
    transition: 0.16s ease;
}

.btn-recalculate:hover:not(:disabled) {
    background: #096873;
    transform: translateY(-1px);
}

.quick-setup-inputs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
}

.setup-col label {
    display: block;
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 5px;
    color: #3f666c;
}

.setup-col input {
    width: 100%;
    height: 38px;
    border-radius: 10px;
    border: 1px solid #cce4e8;
    background: #ffffff;
    color: #11343a;
    padding: 0 12px;
    font-size: 13.5px;
    font-weight: 700;
    outline: none;
    transition: 0.15s ease;
}

.setup-col input:focus {
    border-color: #0d7f8d;
    box-shadow: 0 0 0 3px rgba(13, 127, 141, 0.12);
}

.salary-slide-enter-active,
.salary-slide-leave-active {
    transition: all 0.2s ease;
}

.salary-slide-enter-from,
.salary-slide-leave-to {
    opacity: 0;
    transform: translateY(-6px);
}

.total-payout-box {
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    padding: 8px 14px;
    border-radius: 12px;
    text-align: right;
}

.total-payout-box span {
    font-size: 12px;
    color: #059669;
    display: block;
}

.total-payout-box strong {
    font-size: 18px;
    color: #047857;
    font-weight: 800;
}

/* PAYROLL TABLE */
.payroll-table th,
.payroll-table td {
    padding: 12px 8px;
    font-size: 13px;
}

.payroll-table th.num {
    white-space: normal;
}

.payroll-table td:first-child strong {
    white-space: nowrap;
}

.payroll-code {
    font-size: 11.5px;
    color: #0d7f8d;
    font-weight: 700;
}

.count-pill {
    display: inline-block;
    background: #eaf9fb;
    color: #0d7f8d;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 8px;
    font-size: 12px;
    white-space: nowrap;
}

.count-pill.pink {
    background: #fdf2f8;
    color: #db2777;
}

.total-salary-text {
    color: #059669;
    font-size: 14.5px;
    font-weight: 800;
}

.btn-action.btn-paid {
    background: #eff6ff;
    border: 1px solid #93c5fd;
    color: #1d4ed8;
}

.btn-action.btn-paid:hover {
    background: #3b82f6;
    border-color: #3b82f6;
    color: #ffffff;
    box-shadow: 0 2px 8px rgba(59, 130, 246, 0.3);
    transform: translateY(-1px);
}

/* MODAL */
.modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(17, 52, 58, 0.6);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    backdrop-filter: blur(3px);
}

.modal-box {
    width: 90%;
    max-width: 580px;
    max-height: 90vh;
    overflow-y: auto;
    background: white;
    border-radius: 20px;
    padding: 24px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
    animation: showModal 0.2s ease;
}

.modal-email-box {
    max-width: 680px;
}

.modal-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 20px;
}

.modal-header h3 {
    margin: 0;
    color: #11343a;
    font-size: 20px;
    font-weight: 800;
}

.modal-header p {
    margin: 4px 0 0;
    color: #71949a;
    font-size: 13.5px;
}

.btn-close {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 50%;
    background: #f0f7f8;
    font-size: 20px;
    line-height: 1;
    color: #71949a;
    cursor: pointer;
    transition: 0.15s ease;
}

.btn-close:hover {
    background: #fee2e2;
    color: #dc2626;
}

.form-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
}

.form-group.full {
    grid-column: span 2;
}

.form-group label {
    display: block;
    margin-bottom: 5px;
    color: #51777d;
    font-size: 13px;
    font-weight: 700;
}

.form-group input,
.form-group select,
.form-group textarea {
    width: 100%;
    padding: 0 11px;
    border: 1px solid #cfe8eb;
    border-radius: 10px;
    outline: none;
    color: #11343a;
    font-size: 14px;
    font-family: inherit;
    background: #fbfeff;
    box-sizing: border-box;
    transition: 0.15s ease;
}

.form-group input:disabled {
    background: #f1f5f9;
    color: #64748b;
    cursor: not-allowed;
}

.form-group input,
.form-group select {
    height: 40px;
}

.form-group textarea {
    padding-top: 8px;
    resize: vertical;
}

.form-group input:focus,
.form-group select:focus,
.form-group textarea:focus {
    border-color: #0d7f8d;
    box-shadow: 0 0 0 3px rgba(13, 127, 141, 0.08);
}

.email-preview-box {
    background: #f8fafc;
    border: 1.5px dashed #9ed9df;
    border-radius: 12px;
    padding: 14px;
    font-size: 13px;
    color: #2e5057;
    line-height: 20px;
}

.email-preview-box ul {
    margin: 8px 0;
    padding-left: 20px;
}

.modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 20px;
}

.btn-cancel:hover {
    background: #eaf9fb;
}

.btn-save:hover {
    background: #075e68;
}

.btn-cancel {
    padding: 9px 16px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    border: 1px solid #9ed9df;
    background: white;
    color: #0d7f8d;
    cursor: pointer;
}

.btn-save {
    padding: 9px 16px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    border: 1px solid #0d7f8d;
    background: #0d7f8d;
    color: white;
    cursor: pointer;
}

.btn-send-email {
    padding: 10px 20px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 800;
    border: none;
    background: #0d7f8d;
    color: white;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(13, 127, 141, 0.25);
}

.btn-send-email:hover {
    background: #075e68;
}

.btn-send-email:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}

/* CONFIRM MODAL */
.confirm-box {
    width: 90%;
    max-width: 420px;
    padding: 28px 24px;
    border-radius: 22px;
    background: white;
    text-align: center;
    box-shadow: 0 20px 50px rgba(13, 127, 141, 0.2);
    animation: popIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.confirm-icon {
    width: 58px;
    height: 58px;
    border-radius: 50%;
    margin: 0 auto 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 28px;
}

.confirm-icon.lock {
    background: #fee2e2;
    color: #ef4444;
}

.confirm-icon.unlock {
    background: #ecfdf5;
    color: #10b981;
}

.confirm-box h3 {
    margin: 0 0 8px;
    color: #11343a;
    font-size: 20px;
    font-weight: 700;
}

.confirm-box p {
    margin: 0 0 22px;
    color: #64748b;
    font-size: 14.5px;
    line-height: 1.5;
}

.confirm-box p strong {
    color: #11343a;
}

.modal-actions.center {
    display: flex;
    justify-content: center;
    gap: 12px;
}

.btn-danger {
    padding: 9px 18px;
    border: none;
    border-radius: 10px;
    background: #ef4444;
    color: white;
    font-size: 14.5px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
}

.btn-danger:hover {
    background: #dc2626;
}

.payroll-table th:nth-child(6),
.payroll-table td:nth-child(6),
.payroll-table th:nth-child(7),
.payroll-table td:nth-child(7) {
    text-align: center !important;
    vertical-align: middle;
}

.payroll-filter {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
}

.payroll-filter-item {
    display: flex;
    align-items: center;
    gap: 8px;
}

.payroll-filter-item label {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: #475569;
    white-space: nowrap;
}

.payroll-filter-item select {
    min-width: 105px;
    height: 36px;
    padding: 0 10px;
    border: 1px solid #dbe3ed;
    border-radius: 8px;
    background: #fff;
    color: #334155;
    font-size: 13px;
    outline: none;
    cursor: pointer;
}

.payroll-filter-item select:focus {
    border-color: #f59e0b;
    box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.12);
}

@keyframes popIn {
    from {
        opacity: 0;
        transform: scale(0.92);
    }

    to {
        opacity: 1;
        transform: scale(1);
    }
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

@media (max-width: 700px) {

    .page-header,
    .quick-setup-header,
    .tab-intro-row {
        flex-direction: column;
    }

    .trainer-nav-tabs {
        flex-direction: column;
    }

    .stat-row,
    .quick-setup-inputs,
    .form-grid {
        grid-template-columns: 1fr;
    }

    .form-group.full {
        grid-column: auto;
    }

    .total-payout-box {
        text-align: left;
        margin-top: 10px;
    }
}

@media (max-width: 1100px) {

    .stat-row,
    .quick-setup-inputs {
        grid-template-columns: repeat(2, 1fr);
    }

    .filter-bar {
        flex-wrap: wrap;
    }
}

/* ===== RESPONSIVE (tablet / điện thoại) ===== */
@media (max-width: 991px) {
    .trainer-nav-tabs {
        overflow-x: auto;
    }

    .trainer-nav-tab {
        flex: 1 0 auto;
        white-space: nowrap;
    }
}

@media (max-width: 640px) {
    .page-header {
        flex-direction: column;
        align-items: stretch;
        gap: 12px;
    }

    .page-header h2 {
        font-size: 23px;
    }

    .page-header p {
        font-size: 14px;
    }

    .btn-add {
        align-self: flex-start;
    }

    .stat-row {
        gap: 10px;
    }

    .mini-card {
        padding: 13px;
    }

    .mini-card strong {
        font-size: 22px;
    }

    .content-card {
        padding: 14px;
    }

    .filter-bar {
        flex-direction: column;
        align-items: stretch;
    }

    .search-box {
        flex: none;
        width: 100%;
    }

    .filter-bar select {
        width: 100%;
    }

    .table-responsive {
        overflow-x: auto;
    }

    .modal-box {
        max-width: calc(100vw - 24px);
        padding: 18px;
    }

    .form-grid {
        grid-template-columns: 1fr;
    }

    .form-group.full {
        grid-column: auto;
    }

    .trainer-nav-tabs {
        flex-direction: column;
        overflow-x: visible;
    }

    .trainer-nav-tab {
        white-space: normal;
    }

    .stat-row {
        grid-template-columns: repeat(2, 1fr);
    }

    .tab-intro-row {
        grid-template-columns: 1fr;
        align-items: stretch;
        gap: 12px;
    }

    .total-payout-group {
        align-items: flex-start;
    }

    .total-payout-group .btn-recalculate {
        align-self: flex-start;
    }

    .trainer-table {
        min-width: 720px;
    }

    .payroll-table {
        min-width: 920px;
    }

    .payroll-toolbar {
        flex-direction: column;
        align-items: stretch;
    }

    .payroll-filter {
        width: 100%;
    }

    .payroll-filter-item {
        flex: 1 1 auto;
    }

    .quick-setup-inputs {
        grid-template-columns: 1fr;
    }

    /* bảng cuộn ngang: để dòng "chưa có dữ liệu" nằm ở phần đang nhìn thấy */
    .empty-state {
        padding: 24px 8px;
        text-align: left;
    }
}
</style>