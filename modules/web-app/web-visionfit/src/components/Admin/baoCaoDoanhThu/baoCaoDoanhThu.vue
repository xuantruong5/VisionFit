<template>
    <div>
        <div class="page-header">
            <div>
                <h2>Báo cáo doanh thu</h2>
                <p>Theo dõi doanh thu thực nhận từ bán gói tập và thanh toán tại VisionFit</p>
            </div>

            <div class="header-actions">
                <select v-model="period">
                    <option value="7">7 ngày gần đây</option>
                    <option value="30">30 ngày gần đây</option>
                    <option value="90">3 tháng gần đây</option>
                </select>

                <button class="btn-export" @click="exportReport">
                    <i class="bi bi-download"></i> Xuất báo cáo
                </button>
            </div>
        </div>

        <div class="stat-row">
            <div class="mini-card">
                <span>Doanh thu hôm nay</span>
                <strong>{{ formatShortMoney(todayRevenue) }}</strong>
                <small class="up">Cập nhật trực tiếp</small>
            </div>

            <div class="mini-card">
                <span>Doanh thu tháng này</span>
                <strong>{{ formatShortMoney(monthRevenue) }}</strong>
                <small class="up">{{ monthSummary.month_label }}</small>
            </div>

            <div class="mini-card">
                <span>Giao dịch thành công</span>
                <strong>{{ successTransactions }}</strong>
                <small>Trong {{ period }} ngày gần đây</small>
            </div>

            <div class="mini-card">
                <span>Giá trị trung bình</span>
                <strong>{{ formatShortMoney(averageOrder) }}</strong>
                <small>Mỗi giao dịch thành công</small>
            </div>
        </div>

        <div class="dashboard-grid">
            <div class="chart-card large">
                <div class="card-header">
                    <div>
                        <h3>Doanh thu theo ngày</h3>
                        <p>Tiền thực tế đã nhận từ các giao dịch thành công</p>
                    </div>

                    <span class="chart-badge">
                        {{ period }} ngày
                    </span>
                </div>

                <div class="bar-chart">
                    <div
                        v-for="item in revenueChart"
                        :key="item.day"
                        class="bar-item"
                    >
                        <div class="bar-value">
                            {{ item.value }}M
                        </div>

                        <div class="bar-wrap">
                            <div
                                class="bar"
                                :style="{ height: item.height + '%' }"
                            ></div>
                        </div>

                        <span>{{ item.day }}</span>
                    </div>
                </div>
            </div>

            <div class="chart-card">
                <div class="card-header">
                    <div>
                        <h3>Phương thức thanh toán</h3>
                        <p>Tỷ trọng doanh thu</p>
                    </div>
                </div>

                <div class="donut-wrap">
                    <div class="donut" :style="donutStyle">
                        <div class="donut-center">
                            <strong>{{ paymentMethods.bank_pct }}%</strong>
                            <span>Chuyển khoản</span>
                        </div>
                    </div>
                </div>

                <div class="legend-list">
                    <div>
                        <span class="legend-dot bank"></span>
                        <span>Chuyển khoản</span>
                        <strong>{{ paymentMethods.bank_pct }}%</strong>
                    </div>

                    <div>
                        <span class="legend-dot cash"></span>
                        <span>Tiền mặt</span>
                        <strong>{{ paymentMethods.cash_pct }}%</strong>
                    </div>
                </div>
            </div>
        </div>

        <div class="dashboard-grid second">
            <div class="chart-card">
                <div class="card-header">
                    <div>
                        <h3>Doanh thu theo gói</h3>
                        <p>Các gói tạo doanh thu nhiều nhất</p>
                    </div>
                </div>

                <div class="package-list">
                    <div
                        v-for="item in packageRevenue"
                        :key="item.name"
                        class="package-item"
                    >
                        <div class="package-head">
                            <div>
                                <span class="package-icon">
                                    {{ item.icon }}
                                </span>

                                <div>
                                    <strong>{{ item.name }}</strong>
                                    <small>{{ item.sold }} gói đã bán</small>
                                </div>
                            </div>

                            <span>
                                {{ formatShortMoney(item.revenue) }}
                            </span>
                        </div>

                        <div class="progress">
                            <div
                                class="progress-value"
                                :style="{ width: item.percent + '%' }"
                            ></div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="chart-card">
                <div class="card-header">
                    <div>
                        <h3>Trạng thái dòng tiền</h3>
                        <p>Tổng hợp Payment hiện tại</p>
                    </div>
                </div>

                <div class="money-status">
                    <div class="money-row">
                        <div class="money-icon success"><i class="bi bi-check-lg"></i></div>

                        <div>
                            <span>Đã nhận</span>
                            <strong>{{ formatMoney(moneyStatus.paid) }}đ</strong>
                        </div>
                    </div>

                    <div class="money-row">
                        <div class="money-icon pending">…</div>

                        <div>
                            <span>Đang xử lý</span>
                            <strong>{{ formatMoney(moneyStatus.pending) }}đ</strong>
                        </div>
                    </div>

                    <div class="money-row">
                        <div class="money-icon refund"><i class="bi bi-arrow-return-left"></i></div>

                        <div>
                            <span>Đã hoàn tiền</span>
                            <strong>{{ formatMoney(moneyStatus.refunded) }}đ</strong>
                        </div>
                    </div>

                    <div class="money-row">
                        <div class="money-icon failed">×</div>

                        <div>
                            <span>Thất bại</span>
                            <strong>{{ formatMoney(moneyStatus.failed) }}đ</strong>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="content-card">
            <div class="card-header">
                <div>
                    <h3>Giao dịch doanh thu gần đây</h3>
                    <p>Chỉ hiển thị giao dịch đã thanh toán thành công</p>
                </div>

                <div class="table-actions">
                    <input
                        v-model="search"
                        type="text"
                        placeholder="Tìm Gymmer hoặc mã giao dịch..."
                    >

                    <select v-model="packageFilter">
                        <option value="">Tất cả loại gói</option>
                        <option value="GYM">GYM</option>
                        <option value="GYM + AI">GYM + AI</option>
                        <option value="PT">PT</option>
                    </select>
                </div>
            </div>

            <div class="table-responsive">
                <table class="revenue-table">
                    <thead>
                        <tr>
                            <th>Giao dịch</th>
                            <th>Gymmer</th>
                            <th>Gói tập</th>
                            <th>Phương thức</th>
                            <th>Thời gian</th>
                            <th>Doanh thu</th>
                        </tr>
                    </thead>

                    <tbody>
                        <tr
                            v-for="item in paginatedTransactions"
                            :key="item.id"
                        >
                            <td>
                                <div class="transaction-code">
                                    <strong>#{{ item.id }}</strong>
                                    <span>#{{ item.invoice_id }}</span>
                                </div>
                            </td>

                            <td>
                                <div class="user-cell">
                                    <div class="avatar">
                                        {{ getInitial(item.gymmer) }}
                                    </div>

                                    <div>
                                        <strong>{{ item.gymmer }}</strong>
                                        <span>#GM{{ item.gymmer_id }}</span>
                                    </div>
                                </div>
                            </td>

                            <td>
                                <span class="package-badge">
                                    {{ item.package_type }}
                                </span>

                                <div class="package-name">
                                    {{ item.package_name }}
                                </div>
                            </td>

                            <td>
                                <span
                                    class="method-badge"
                                    :class="item.method"
                                >
                                    {{ item.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt' }}
                                </span>
                            </td>

                            <td>
                                <div class="date-cell">
                                    <strong>{{ item.date }}</strong>
                                    <span>{{ item.time }}</span>
                                </div>
                            </td>

                            <td>
                                <strong class="amount">
                                    +{{ formatMoney(item.amount) }}đ
                                </strong>
                            </td>
                        </tr>

                        <tr v-if="filteredTransactions.length === 0">
                            <td colspan="6">
                                <div class="empty-state">
                                    Không tìm thấy giao dịch phù hợp
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div v-if="totalPages > 1" class="pagination-bar">
                <span class="pagination-info">
                    Hiển thị {{ pageStart }}–{{ pageEnd }} / {{ filteredTransactions.length }} giao dịch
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

        <div class="bottom-grid">
            <div class="content-card">
                <div class="card-header">
                    <div>
                        <h3>Hiệu quả bán gói</h3>
                        <p>Tỷ lệ theo loại sản phẩm</p>
                    </div>
                </div>

                <div class="performance-list">
                    <div>
                        <span>Gym + AI</span>

                        <div>
                            <strong>{{ typePercent.gym_ai }}%</strong>
                            <small>doanh thu</small>
                        </div>
                    </div>

                    <div>
                        <span>Personal Trainer</span>

                        <div>
                            <strong>{{ typePercent.pt }}%</strong>
                            <small>doanh thu</small>
                        </div>
                    </div>

                    <div>
                        <span>Gym cơ bản</span>

                        <div>
                            <strong>{{ typePercent.gym }}%</strong>
                            <small>doanh thu</small>
                        </div>
                    </div>
                </div>
            </div>

            <div class="content-card">
                <div class="card-header">
                    <div>
                        <h3>Tóm tắt tháng</h3>
                        <p>{{ monthSummary.month_label }}</p>
                    </div>
                </div>

                <div class="summary-list">
                    <div>
                        <span>Gói đã bán</span>
                        <strong>{{ monthSummary.sold_packages }}</strong>
                    </div>

                    <div>
                        <span>Khách hàng thanh toán</span>
                        <strong>{{ monthSummary.paying_customers }}</strong>
                    </div>

                    <div>
                        <span>Doanh thu</span>
                        <strong>{{ formatShortMoney(monthSummary.month_revenue) }}</strong>
                    </div>

                    <div>
                        <span>Hoàn tiền</span>
                        <strong>{{ formatShortMoney(monthSummary.refunded_amount) }}</strong>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import baseRequestAdmin from "../../../core/baseRequestAdmin";

export default {
    name: "AdminBaoCaoDoanhThu",

    data() {
        return {
            period: '7',
            search: '',
            packageFilter: '',
            currentPage: 1,
            pageSize: 6,

            todayRevenue: 0,
            monthRevenue: 0,
            successTransactions: 0,
            averageOrder: 0,

            paymentMethods: { bank_pct: 0, cash_pct: 0 },
            typePercent: { gym_ai: 0, pt: 0, gym: 0 },
            moneyStatus: { paid: 0, pending: 0, refunded: 0, failed: 0 },
            monthSummary: {
                month_label: '',
                sold_packages: 0,
                paying_customers: 0,
                month_revenue: 0,
                refunded_amount: 0
            },

            revenueChart: [],
            packageRevenue: [],
            list_transaction: []
        }
    },

    mounted() {
        this.loadReport();
    },

    watch: {
        period() {
            this.currentPage = 1;
            this.loadReport();
        },
        search() { this.currentPage = 1; },
        packageFilter() { this.currentPage = 1; }
    },

    computed: {
        donutStyle() {
            const bank = Math.min(100, Math.max(0, Number(this.paymentMethods.bank_pct || 0)));
            if (this.successTransactions === 0) {
                return { background: 'conic-gradient(#e2f1f3 0% 100%)' };
            }
            return {
                background: `conic-gradient(#0d7f8d 0% ${bank}%, #5dc4cd ${bank}% 100%)`
            };
        },

        filteredTransactions() {
            return this.list_transaction.filter((item) => {
                const keyword = this.search.toLowerCase();

                const matchSearch =
                    (item.gymmer || '').toLowerCase().includes(keyword) ||
                    (item.id || '').toLowerCase().includes(keyword);

                const matchPackage =
                    !this.packageFilter ||
                    item.package_type === this.packageFilter;

                return (
                    item.status === 'success' &&
                    matchSearch &&
                    matchPackage
                );
            });
        },

        totalPages() {
            return Math.max(1, Math.ceil(this.filteredTransactions.length / this.pageSize));
        },

        paginatedTransactions() {
            const start = (this.currentPage - 1) * this.pageSize;
            return this.filteredTransactions.slice(start, start + this.pageSize);
        },

        pageStart() {
            return this.filteredTransactions.length === 0 ? 0 : (this.currentPage - 1) * this.pageSize + 1;
        },

        pageEnd() {
            return Math.min(this.currentPage * this.pageSize, this.filteredTransactions.length);
        }
    },

    methods: {
        loadReport() {
            baseRequestAdmin
                .get('admin/bao-cao-doanh-thu?days=' + this.period)
                .then((res) => {
                    if (res.data?.status && res.data?.data) {
                        const d = res.data.data;
                        this.todayRevenue = Number(d.today_revenue || 0);
                        this.monthRevenue = Number(d.month_revenue || 0);
                        this.successTransactions = Number(d.success_transactions || 0);
                        this.averageOrder = Number(d.average_order || 0);
                        this.paymentMethods = d.payment_methods || this.paymentMethods;
                        this.typePercent = d.type_percent || this.typePercent;
                        this.moneyStatus = d.money_status || this.moneyStatus;
                        this.monthSummary = d.month_summary || this.monthSummary;
                        this.revenueChart = d.revenue_chart || [];
                        this.packageRevenue = d.package_revenue || [];
                        this.list_transaction = d.transactions || [];
                    }
                })
                .catch((err) => console.log('Lỗi tải báo cáo doanh thu:', err));
        },

        getInitial(name) {
            if (!name) {
                return '';
            }

            return name
                .trim()
                .split(' ')
                .slice(-2)
                .map(word => word.charAt(0))
                .join('')
                .toUpperCase();
        },

        formatMoney(value) {
            return new Intl.NumberFormat('vi-VN').format(value || 0);
        },

        formatShortMoney(value) {
            if (value >= 1000000) {
                const result = value / 1000000;

                return (
                    result.toFixed(result % 1 === 0 ? 0 : 2) +
                    'M'
                );
            }

            return this.formatMoney(value);
        },

        exportReport() {
            const payload = {
                ky_ngay: Number(this.period),
                doanh_thu_hom_nay: this.todayRevenue,
                doanh_thu_thang: this.monthRevenue,
                giao_dich_thanh_cong: this.successTransactions,
                dong_tien: this.moneyStatus,
                theo_goi: this.packageRevenue,
                giao_dich: this.list_transaction
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `bao_cao_doanh_thu_${this.period}ngay.json`;
            a.click();
            URL.revokeObjectURL(url);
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

.header-actions {
    display: flex;
    gap: 9px;
}

.header-actions select {
    height: 40px;
    padding: 0 11px;
    border: 1px solid #cfe8eb;
    border-radius: 10px;
    outline: none;
    background: white;
    color: #51777d;
    font-size: 14px;
}

.btn-export {
    height: 40px;
    padding: 0 14px;
    border: 1px solid #0d7f8d;
    border-radius: 10px;
    background: #0d7f8d;
    color: white;
    font-size: 14px;
    font-weight: 700;
}

.btn-export:hover {
    background: #075e68;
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
}

.mini-card > span {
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

.mini-card small {
    display: block;
    margin-top: 5px;
    color: #8aa7ab;
    font-size: 12px;
}

.mini-card small.up {
    color: #2c7c60;
}

.dashboard-grid {
    display: grid;
    grid-template-columns: 1.5fr 0.7fr;
    gap: 14px;
    margin-bottom: 14px;
}

.dashboard-grid.second {
    grid-template-columns: repeat(2, 1fr);
}

.chart-card,
.content-card {
    padding: 18px;
    background: white;
    border: 1px solid #d8eef1;
    border-radius: 18px;
    box-shadow: 0 7px 18px rgba(13, 127, 141, 0.05);
}

.card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
}

.card-header h3 {
    margin: 0;
    color: #11343a;
    font-size: 16px;
}

.card-header p {
    margin: 3px 0 0;
    color: #71949a;
    font-size: 13px;
}

.chart-badge {
    padding: 5px 8px;
    border-radius: 999px;
    background: #dff6f8;
    color: #075e68;
    font-size: 12px;
    font-weight: 700;
}

.bar-chart {
    height: 250px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 14px;
    padding-top: 28px;
}

.bar-item {
    flex: 1;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
}

.bar-value {
    margin-bottom: 6px;
    color: #51777d;
    font-size: 12px;
}

.bar-wrap {
    flex: 1;
    width: 29px;
    display: flex;
    align-items: flex-end;
    overflow: hidden;
    border-radius: 9px;
    background: #edf8f9;
}

.bar {
    width: 100%;
    border-radius: 9px 9px 0 0;
    background: linear-gradient(180deg, #1ba9b6, #0d7f8d);
    transition: 0.18s ease;
}

.bar:hover {
    background: #075e68;
}

.bar-item > span {
    margin-top: 8px;
    color: #71949a;
    font-size: 12.5px;
}

.donut-wrap {
    display: flex;
    justify-content: center;
    padding: 23px 0 18px;
}

.donut {
    position: relative;
    width: 150px;
    height: 150px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: conic-gradient(
        #0d7f8d 0% 87%,
        #9f9ce7 87% 100%
    );
}

.donut::after {
    content: "";
    position: absolute;
    width: 106px;
    height: 106px;
    border-radius: 50%;
    background: white;
}

.donut-center {
    position: relative;
    z-index: 2;
    text-align: center;
}

.donut-center strong {
    display: block;
    color: #11343a;
    font-size: 24px;
}

.donut-center span {
    color: #71949a;
    font-size: 11.5px;
}

.legend-list {
    display: grid;
    gap: 9px;
}

.legend-list div {
    display: grid;
    grid-template-columns: 12px 1fr auto;
    align-items: center;
    gap: 6px;
    color: #597d82;
    font-size: 13px;
}

.legend-list strong {
    color: #11343a;
}

.legend-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
}

.legend-dot.bank {
    background: #0d7f8d;
}

.legend-dot.cash {
    background: #9f9ce7;
}

.package-list {
    display: grid;
    gap: 18px;
    margin-top: 19px;
}

.package-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.package-head > div {
    display: flex;
    align-items: center;
    gap: 9px;
}

.package-icon {
    width: 31px;
    height: 31px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 9px;
    background: #dff6f8;
    color: #075e68;
    font-size: 12px;
    font-weight: 800;
}

.package-head strong,
.package-head small {
    display: block;
}

.package-head strong {
    color: #11343a;
    font-size: 14px;
}

.package-head small {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 11.5px;
}

.package-head > span {
    color: #075e68;
    font-size: 14px;
    font-weight: 700;
}

.progress {
    width: 100%;
    height: 7px;
    margin-top: 8px;
    overflow: hidden;
    border-radius: 999px;
    background: #e7f3f4;
}

.progress-value {
    height: 100%;
    border-radius: 999px;
    background: #0d7f8d;
}

.money-status {
    display: grid;
    gap: 9px;
    margin-top: 16px;
}

.money-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 11px;
    border-radius: 11px;
    background: #f7fcfd;
}

.money-icon {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 10px;
    font-size: 13.5px;
    font-weight: 800;
}

.money-icon.success {
    background: #e4f7ef;
    color: #2c7c60;
}

.money-icon.pending {
    background: #fff4df;
    color: #a76b1d;
}

.money-icon.refund {
    background: #eeeefe;
    color: #6563a8;
}

.money-icon.failed {
    background: #feecec;
    color: #b94f4f;
}

.money-row span,
.money-row strong {
    display: block;
}

.money-row span {
    color: #71949a;
    font-size: 12px;
}

.money-row strong {
    margin-top: 3px;
    color: #11343a;
    font-size: 14px;
    white-space: nowrap;
}

.content-card {
    margin-top: 14px;
}

.table-actions {
    display: flex;
    gap: 8px;
}

.table-actions input,
.table-actions select {
    height: 35px;
    padding: 0 9px;
    border: 1px solid #d3e9ec;
    border-radius: 9px;
    outline: none;
    background: white;
    color: #51777d;
    font-size: 13px;
}

.table-actions input {
    min-width: 220px;
}

.revenue-table {
    width: 100%;
    margin-top: 15px;
    border-collapse: collapse;
}

.revenue-table th {
    padding: 10px;
    border-bottom: 1px solid #d8eef1;
    color: #84a5aa;
    font-size: 12.5px;
    font-weight: 700;
    text-align: left;
    text-transform: uppercase;
}

.revenue-table td {
    padding: 12px 10px;
    border-bottom: 1px solid #eef6f7;
    color: #456a70;
    font-size: 14px;
}

.revenue-table tbody tr:hover {
    background: #f5fcfd;
}

.transaction-code strong,
.transaction-code span {
    display: block;
}

.transaction-code strong {
    color: #11343a;
    font-size: 13px;
}

.transaction-code span {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 11.5px;
}

.user-cell {
    display: flex;
    align-items: center;
    gap: 9px;
}

.avatar {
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

.user-cell strong,
.user-cell span {
    display: block;
}

.user-cell strong {
    color: #11343a;
    font-size: 13.5px;
}

.user-cell span {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 11.5px;
}

.package-badge {
    display: inline-flex;
    padding: 4px 7px;
    border-radius: 999px;
    background: #e3f8fb;
    color: #0b7481;
    font-size: 11.5px;
    font-weight: 700;
}

.package-name {
    margin-top: 4px;
    color: #597d82;
    font-size: 12.5px;
}

.method-badge {
    display: inline-flex;
    padding: 5px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
}

.method-badge.bank {
    background: #e3f8fb;
    color: #0b7481;
}

.method-badge.cash {
    background: #eeeefe;
    color: #6563a8;
}

.date-cell strong,
.date-cell span {
    display: block;
}

.date-cell strong {
    color: #456a70;
    font-size: 13px;
}

.date-cell span {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 11.5px;
}

.amount {
    color: #2c7c60;
    font-size: 14px;
}

.empty-state {
    padding: 40px;
    color: #71949a;
    text-align: center;
}

.bottom-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 14px;
}

.performance-list,
.summary-list {
    display: grid;
    gap: 8px;
    margin-top: 14px;
}

.performance-list > div,
.summary-list > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 11px;
    border-radius: 10px;
    background: #f7fcfd;
}

.performance-list > div > span,
.summary-list span {
    color: #597d82;
    font-size: 13px;
}

.performance-list > div > div {
    text-align: right;
}

.performance-list strong,
.performance-list small {
    display: block;
}

.performance-list strong,
.summary-list strong {
    color: #075e68;
    font-size: 14px;
}

.performance-list small {
    margin-top: 2px;
    color: #8aa7ab;
    font-size: 11px;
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

@media (max-width: 1100px) {
    .stat-row {
        grid-template-columns: repeat(2, 1fr);
    }

    .dashboard-grid,
    .dashboard-grid.second,
    .bottom-grid {
        grid-template-columns: 1fr;
    }

    .card-header {
        flex-wrap: wrap;
    }
}

/* ===== RESPONSIVE: tablet & điện thoại ===== */
@media (max-width: 991px) {
    .page-header {
        flex-wrap: wrap;
        gap: 14px;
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

    .page-header > :last-child {
        align-self: flex-start;
    }

    .page-header button {
        white-space: nowrap;
    }

    .page-header > :last-child {
        align-self: stretch;
    }

    .header-actions {
        width: 100%;
        flex-wrap: wrap;
    }

    .header-actions select {
        flex: 1;
        min-width: 0;
    }

    .stat-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }

    .table-actions {
        width: 100%;
        flex-direction: column;
        align-items: stretch;
    }

    .table-actions input,
    .table-actions select {
        width: 100%;
        min-width: 0;
    }

    .table-responsive {
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
    }

    .revenue-table {
        min-width: 720px;
    }

    /* Bảng trống: dòng thông báo luôn nằm giữa phần đang nhìn thấy */
    .revenue-table .empty-state {
        position: sticky;
        left: 0;
        width: calc(100vw - 72px);
    }

    .pagination-bar {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
    }
}
</style>