<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\PhanTichAiVideo;
use App\Models\ThongBao;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;

class PhanTichAiController extends Controller
{
    /**
     * 1. Kiểm tra trạng thái AI (tự bật ngầm nếu chưa chạy)
     * GET /api/ai-phan-tich/trang-thai
     */
    public function kiemTraTrangThai()
    {
        @set_time_limit(30);

        if (!$this->damBaoAiDangChay(true)) {
            return response()->json([
                'status' => false,
                'message' => 'Không thể khởi động mô-đun AI phân tích động tác.',
            ], 503);
        }

        return response()->json([
            'status' => true,
            'message' => 'Mô-đun AI phân tích động tác đã sẵn sàng.',
        ]);
    }

    /**
     * 2. Nhận từng mảnh video (<= 1MB) để ghép thành file hoàn chỉnh
     * POST /api/ai-phan-tich/tai-manh-video
     */
    public function taiManhVideo(Request $request)
    {
        $maTaiLen = preg_replace('/[^a-zA-Z0-9_\-]/', '', (string) $request->input('upload_id', ''));
        $thuTuManh = (int) $request->input('chunk_index', -1);
        $duLieuBase64 = (string) $request->input('data', '');

        if ($maTaiLen === '' || $thuTuManh < 0 || $duLieuBase64 === '') {
            return response()->json(['status' => false, 'message' => 'Thiếu thông tin mảnh video tải lên.'], 422);
        }

        $duLieuNhiPhan = base64_decode($duLieuBase64, true);
        if ($duLieuNhiPhan === false || $duLieuNhiPhan === '') {
            return response()->json(['status' => false, 'message' => 'Dữ liệu video không hợp lệ.'], 422);
        }

        $duongDanTam = $this->layThuMucTam() . '/' . $maTaiLen . '.part';
        if ($thuTuManh === 0 && is_file($duongDanTam)) {
            @unlink($duongDanTam);
        }

        $kichThuoc = is_file($duongDanTam) ? (int) filesize($duongDanTam) : 0;
        if ($kichThuoc + strlen($duLieuNhiPhan) > 100 * 1024 * 1024) {
            @unlink($duongDanTam);
            return response()->json(['status' => false, 'message' => 'Video vượt quá dung lượng tối đa 100MB.'], 413);
        }

        file_put_contents($duongDanTam, $duLieuNhiPhan, FILE_APPEND | LOCK_EX);

        return response()->json([
            'status' => true,
            'message' => 'Đã nhận mảnh video.',
            'data' => ['upload_id' => $maTaiLen, 'chunk_index' => $thuTuManh],
        ]);
    }

    /**
     * 3. Phân tích video đã ghép mảnh -> lưu file sang MinIO/Storage + lưu metadata vào DB -> báo Trainer
     * POST /api/ai-phan-tich/phan-tich-video
     */
    public function phanTichVideoDaTai(Request $request)
    {
        @set_time_limit(300);

        $maTaiLen = preg_replace('/[^a-zA-Z0-9_\-]/', '', (string) $request->input('upload_id', ''));
        $tenFile = basename((string) $request->input('filename', 'workout.mp4'));
        $baiTap = (string) $request->input('exercise', 'auto');
        $engine = (string) $request->input('engine', 'yolo_pose');

        $duongDanTam = $this->layThuMucTam() . '/' . $maTaiLen . '.part';
        if ($maTaiLen === '' || !is_file($duongDanTam)) {
            return response()->json(['status' => false, 'message' => 'Không tìm thấy video tải lên.'], 404);
        }

        $khoaTrung = $this->khoaChongGuiTrung($request);
        if ($khoaTrung === false) {
            return response()->json(['status' => false, 'message' => 'Video trước đang được xử lý, vui lòng đợi xong rồi gửi tiếp.'], 429);
        }

        try {
            $ketQua = $this->guiFileSangAi($duongDanTam, $tenFile, $baiTap, $engine);
            @unlink($duongDanTam);

            if (!$ketQua['ok']) {
                return response()->json(['status' => false, 'message' => $ketQua['message']], 500);
            }

            $duLieuTraVe = $this->luuKetQuaSauPhanTich($request, $ketQua['data'], $tenFile);
        } finally {
            if (is_string($khoaTrung)) {
                Cache::forget($khoaTrung);
            }
        }

        return response()->json([
            'status' => true,
            'message' => 'Phân tích và lưu kết quả thành công.',
            'data' => $duLieuTraVe,
        ]);
    }

    /**
     * 4. Upload trực tiếp file nhỏ (<= 1.4MB) -> phân tích + lưu MinIO/Storage + lưu DB
     * POST /api/ai-phan-tich/phan-tich-truc-tiep
     */
    public function phanTichVideoTrucTiep(Request $request)
    {
        @set_time_limit(300);

        $file = $request->file('video');
        if (!$file || !$file->isValid()) {
            return response()->json(['status' => false, 'message' => 'Vui lòng chọn file video hợp lệ.'], 422);
        }

        $tenFile = $file->getClientOriginalName() ?: ('workout_' . time() . '.mp4');
        $baiTap = (string) $request->input('exercise', 'auto');
        $engine = (string) $request->input('engine', 'yolo_pose');

        $khoaTrung = $this->khoaChongGuiTrung($request);
        if ($khoaTrung === false) {
            return response()->json(['status' => false, 'message' => 'Video trước đang được xử lý, vui lòng đợi xong rồi gửi tiếp.'], 429);
        }

        try {
            $ketQua = $this->guiFileSangAi($file->getRealPath(), $tenFile, $baiTap, $engine);
            if (!$ketQua['ok']) {
                return response()->json(['status' => false, 'message' => $ketQua['message']], 500);
            }

            $duLieuTraVe = $this->luuKetQuaSauPhanTich($request, $ketQua['data'], $tenFile);
        } finally {
            if (is_string($khoaTrung)) {
                Cache::forget($khoaTrung);
            }
        }

        return response()->json([
            'status' => true,
            'message' => 'Phân tích và lưu kết quả thành công.',
            'data' => $duLieuTraVe,
        ]);
    }

    /**
     * 5. Lịch sử phân tích video của học viên (Member)
     * GET /api/client/ai-phan-tich/lich-su
     */
    public function lichSuHocVien(Request $request)
    {
        $client = $this->layClientTuToken($request);
        if (!$client) {
            return response()->json(['status' => false, 'message' => 'Vui lòng đăng nhập.'], 401);
        }

        $danhSach = PhanTichAiVideo::with('trainer:id,ho_ten,hinh_anh')
            ->where('id_client', $client->id)
            ->orderByDesc('id')
            ->limit(30)
            ->get()
            ->map(fn ($item) => $this->dinhDangBanGhi($item));

        return response()->json([
            'status' => true,
            'message' => 'Lấy lịch sử phân tích thành công.',
            'data' => $danhSach,
        ]);
    }

    /**
     * 5b. Học viên xóa 1 bản ghi lịch sử phân tích (xóa luôn file trên MinIO/Local nếu không còn bản ghi nào dùng chung)
     * DELETE /api/client/ai-phan-tich/{id}
     */
    public function xoaBanGhiHocVien(Request $request, $id)
    {
        $client = $this->layClientTuToken($request);
        if (!$client) {
            return response()->json(['status' => false, 'message' => 'Vui lòng đăng nhập.'], 401);
        }

        $banGhi = PhanTichAiVideo::where('id', (int) $id)
            ->where('id_client', $client->id)
            ->first();
        if (!$banGhi) {
            return response()->json(['status' => false, 'message' => 'Không tìm thấy bản ghi phân tích.'], 404);
        }

        $this->xoaBanGhiVaFile($banGhi);

        return response()->json([
            'status' => true,
            'message' => 'Đã xóa bản ghi phân tích và giải phóng file video.',
        ]);
    }

    /**
     * 6. Danh sách video AI gửi lên cho Trainer kiểm tra & duyệt
     * GET /api/trainer/ai-phan-tich/danh-sach?trang_thai=cho_duyet
     */
    public function danhSachChoTrainer(Request $request)
    {
        $trainer = $request->get('trainer');
        if (!$trainer) {
            return response()->json(['status' => false, 'message' => 'Vui lòng đăng nhập Trainer.'], 401);
        }

        $trangThai = (string) $request->query('trang_thai', 'tat_ca');

        // Lấy video của học viên thuộc Trainer này (kèm video chưa gắn PT để HLV hỗ trợ duyệt)
        $query = PhanTichAiVideo::with('client:id,ho_ten,anh_dai_dien,email')
            ->where(function ($q) use ($trainer) {
                $q->where('id_trainer', $trainer->id)->orWhereNull('id_trainer');
            })
            ->orderByDesc('id');

        $soChoDuyet = (clone $query)->where('trang_thai', 'cho_duyet')->count();

        if ($trangThai !== '' && $trangThai !== 'tat_ca') {
            $query->where('trang_thai', $trangThai);
        }

        $danhSach = $query->limit(50)->get()->map(fn ($item) => $this->dinhDangBanGhi($item));

        return response()->json([
            'status' => true,
            'message' => 'Lấy danh sách video cần kiểm tra thành công.',
            'so_cho_duyet' => $soChoDuyet,
            'data' => $danhSach,
        ]);
    }

    /**
     * 7. Trainer duyệt / điều chỉnh kết quả AI và gửi lại cho học viên
     * POST /api/trainer/ai-phan-tich/{id}/duyet
     */
    public function trainerDuyetVideo(Request $request, $id)
    {
        $trainer = $request->get('trainer');
        if (!$trainer) {
            return response()->json(['status' => false, 'message' => 'Vui lòng đăng nhập Trainer.'], 401);
        }

        $banGhi = PhanTichAiVideo::find($id);
        if (!$banGhi) {
            return response()->json(['status' => false, 'message' => 'Không tìm thấy bản ghi phân tích.'], 404);
        }

        // Chống bấm đúp trùng khi HLV gửi duyệt
        $khoaDuyet = 'ai_duyet_lock_' . $banGhi->id;
        if (!Cache::add($khoaDuyet, true, 15)) {
            return response()->json(['status' => false, 'message' => 'Đang xử lý gửi duyệt, vui lòng đợi giây lát.'], 429);
        }

        try {
            $trangThai = (string) $request->input('trang_thai', 'da_duyet');
            if (!in_array($trangThai, ['da_duyet', 'da_dieu_chinh', 'tu_choi'], true)) {
                return response()->json(['status' => false, 'message' => 'Trạng thái duyệt không hợp lệ.'], 422);
            }

            $diemTrainer = $request->filled('diem_trainer')
                ? max(0, min(100, (int) $request->input('diem_trainer')))
                : $banGhi->diem_ai;
            $nhanXet = trim((string) $request->input('nhan_xet_trainer', ''));

            $banGhi->update([
                'id_trainer' => $banGhi->id_trainer ?: $trainer->id,
                'trang_thai' => $trangThai,
                'diem_trainer' => $diemTrainer,
                'nhan_xet_trainer' => $nhanXet !== '' ? $nhanXet : 'HLV đã xác nhận kết quả phân tích.',
                'thoi_gian_duyet' => now(),
            ]);

            // Gửi thông báo lại cho học viên (chống tạo 2 thông báo trùng nội dung trong 60 giây)
            $tieuDe = $trangThai === 'tu_choi'
                ? 'HLV đề nghị quay lại video bài tập'
                : 'HLV đã duyệt kết quả phân tích video AI';
            $noiDung = "HLV {$trainer->ho_ten} đã kiểm tra bài {$banGhi->ten_bai_tap} (Điểm chốt: {$diemTrainer}/100)."
                . ($nhanXet !== '' ? " Nhận xét: {$nhanXet}" : '');

            $daTonTai = ThongBao::where('id_nguoi_nhan', $banGhi->id_client)
                ->where('vai_tro', 'hoi_vien')
                ->where('tieu_de', $tieuDe)
                ->where('noi_dung', $noiDung)
                ->where('created_at', '>=', now()->subSeconds(60))
                ->exists();

            if (!$daTonTai) {
                ThongBao::create([
                    'id_nguoi_nhan' => $banGhi->id_client,
                    'vai_tro' => 'hoi_vien',
                    'loai' => $trangThai === 'tu_choi' ? 'info' : 'success',
                    'tieu_de' => $tieuDe,
                    'noi_dung' => $noiDung,
                    'da_doc' => 0,
                ]);
            }

            $banGhi->load('client:id,ho_ten,anh_dai_dien,email', 'trainer:id,ho_ten,hinh_anh');
        } finally {
            Cache::forget($khoaDuyet);
        }

        return response()->json([
            'status' => true,
            'message' => 'Đã gửi kết quả duyệt lại cho học viên.',
            'data' => $this->dinhDangBanGhi($banGhi),
        ]);
    }

    /**
     * 8a. Danh sách toàn bộ video & kết quả phân tích AI cho Web Admin
     * GET /api/admin/ai-phan-tich/danh-sach
     */
    public function danhSachAdmin()
    {
        $danhSach = PhanTichAiVideo::with([
            'client:id,ho_ten,anh_dai_dien,email',
            'trainer:id,ho_ten,hinh_anh',
        ])
            ->orderByDesc('id')
            ->limit(200)
            ->get()
            ->map(fn ($item) => $this->dinhDangBanGhi($item));

        return response()->json([
            'status' => true,
            'message' => 'Lấy danh sách phân tích AI thành công.',
            'data' => $danhSach,
        ]);
    }

    /**
     * 8b. Báo cáo thống kê hiệu suất AI & độ đồng thuận Trainer cho Web Admin
     * GET /api/admin/ai-phan-tich/bao-cao?days=7
     */
    public function baoCaoAdmin(Request $request)
    {
        $soNgay = max(1, min(365, (int) $request->query('days', 7)));
        $tuNgay = now()->subDays($soNgay - 1)->startOfDay();

        $danhSach = PhanTichAiVideo::where('created_at', '>=', $tuNgay)
            ->orderBy('created_at')
            ->get();

        $tong = $danhSach->count();
        $hoanTat = $danhSach->filter(fn ($r) => $r->tong_rep > 0)->count();
        $thieuDuLieu = $tong - $hoanTat;
        $diemTb = $tong > 0 ? round((float) $danhSach->avg('diem_ai'), 1) : 0;

        // Biểu đồ phân bổ đều theo kỳ lọc (7 ngày / 30 ngày / 90 ngày)
        $bieuDo = [];
        $maxCot = 1;
        if ($soNgay <= 7) {
            for ($i = $soNgay - 1; $i >= 0; $i--) {
                $ngay = now()->subDays($i);
                $key = $ngay->format('Y-m-d');
                $dem = $danhSach->filter(fn ($r) => $r->created_at && $r->created_at->format('Y-m-d') === $key)->count();
                if ($dem > $maxCot) {
                    $maxCot = $dem;
                }
                $bieuDo[] = ['day' => $ngay->format('d/m'), 'value' => $dem];
            }
        } else {
            $soNhom = 6;
            $buoc = (int) ceil($soNgay / $soNhom);
            for ($i = $soNhom - 1; $i >= 0; $i--) {
                $den = now()->subDays($i * $buoc)->endOfDay();
                $tu = now()->subDays(($i + 1) * $buoc - 1)->startOfDay();
                $dem = $danhSach->filter(fn ($r) => $r->created_at && $r->created_at->between($tu, $den))->count();
                if ($dem > $maxCot) {
                    $maxCot = $dem;
                }
                $bieuDo[] = ['day' => $tu->format('d/m'), 'value' => $dem];
            }
        }
        foreach ($bieuDo as &$cot) {
            $cot['height'] = $cot['value'] > 0 ? max(14, (int) round(($cot['value'] / $maxCot) * 100)) : 6;
        }
        unset($cot);

        // Phân bố bài tập & chất lượng trung bình theo bài tập
        $nhomBaiTap = [
            'squat' => ['name' => 'Squat', 'icon' => 'S', 'count' => 0, 'sum_score' => 0],
            'push_up' => ['name' => 'Push-up', 'icon' => 'P', 'count' => 0, 'sum_score' => 0],
        ];
        $loiMap = [];

        foreach ($danhSach as $item) {
            $k = strtolower((string) $item->bai_tap) === 'push_up' ? 'push_up' : 'squat';
            $nhomBaiTap[$k]['count']++;
            $nhomBaiTap[$k]['sum_score'] += (int) $item->diem_ai;

            $tomTat = $this->taoTomTatAi($item);
            foreach ($tomTat['de_xuat_cai_thien'] as $loi) {
                $tenBai = $nhomBaiTap[$k]['name'];
                $loiKey = $tenBai . '|' . $loi;
                if (!isset($loiMap[$loiKey])) {
                    $loiMap[$loiKey] = ['issue' => $loi, 'exercise' => $tenBai, 'count' => 0];
                }
                $loiMap[$loiKey]['count']++;
            }
        }

        $exerciseData = [];
        $qualityData = [];
        foreach ($nhomBaiTap as $row) {
            $exerciseData[] = [
                'name' => $row['name'],
                'icon' => $row['icon'],
                'count' => $row['count'],
                'percent' => $tong > 0 ? (int) round(($row['count'] / $tong) * 100) : 0,
            ];
            $qualityData[] = [
                'name' => $row['name'],
                'value' => $row['count'] > 0 ? (int) round($row['sum_score'] / $row['count']) : 0,
            ];
        }

        usort($loiMap, fn ($a, $b) => $b['count'] <=> $a['count']);
        $issues = [];
        $idx = 1;
        foreach (array_slice($loiMap, 0, 10) as $l) {
            $pct = $tong > 0 ? (int) round(($l['count'] / $tong) * 100) : 0;
            $issues[] = [
                'id' => $idx++,
                'issue' => $l['issue'],
                'exercise' => $l['exercise'],
                'count' => $l['count'],
                'percent' => min(100, $pct),
                'level' => $pct >= 30 ? 'high' : ($pct >= 15 ? 'medium' : 'low'),
            ];
        }

        // Độ đồng thuận Trainer Review & thống kê lưu trữ thực tế
        $daDuyet = $danhSach->where('trang_thai', 'da_duyet')->count();
        $daDieuChinh = $danhSach->where('trang_thai', 'da_dieu_chinh')->count();
        $tuChoi = $danhSach->where('trang_thai', 'tu_choi')->count();
        $choDuyet = $danhSach->where('trang_thai', 'cho_duyet')->count();
        $tongReview = $daDuyet + $daDieuChinh + $tuChoi;

        $luuMinio = $danhSach->where('o_dia_luu', 'minio')->count();
        $tongDungLuongMb = round((float) $danhSach->sum('dung_luong_bytes') / 1048576, 2);

        return response()->json([
            'status' => true,
            'message' => 'Lấy báo cáo AI thành công.',
            'data' => [
                'tong_phien' => $tong,
                'hoan_tat' => $hoanTat,
                'thieu_du_lieu' => $thieuDuLieu,
                'ty_le_hoan_tat' => $tong > 0 ? round(($hoanTat / $tong) * 100, 1) : 0,
                'ty_le_thieu_du_lieu' => $tong > 0 ? round(($thieuDuLieu / $tong) * 100, 1) : 0,
                'diem_trung_binh' => $diemTb,
                'session_chart' => $bieuDo,
                'exercise_data' => $exerciseData,
                'quality_data' => $qualityData,
                'issues' => $issues,
                'storage_stats' => [
                    'video_minio' => $luuMinio,
                    'video_local' => max(0, $tong - $luuMinio),
                    'tong_dung_luong_mb' => $tongDungLuongMb,
                    'cho_trainer_duyet' => $choDuyet,
                ],
                'trainer_review' => [
                    'tong_review' => $tongReview,
                    'confirmed_pct' => $tongReview > 0 ? round(($daDuyet / $tongReview) * 100, 1) : 0,
                    'adjusted_pct' => $tongReview > 0 ? round(($daDieuChinh / $tongReview) * 100, 1) : 0,
                    'rejected_pct' => $tongReview > 0 ? round(($tuChoi / $tongReview) * 100, 1) : 0,
                ],
            ],
        ]);
    }

    /**
     * 8c. Admin xóa video AI (xóa bản ghi DB + xóa file vật lý trên MinIO/Local)
     * DELETE /api/admin/ai-phan-tich/{id}
     */
    public function xoaBanGhiAdmin($id)
    {
        $banGhi = PhanTichAiVideo::find((int) $id);
        if (!$banGhi) {
            return response()->json(['status' => false, 'message' => 'Không tìm thấy video phân tích.'], 404);
        }

        $this->xoaBanGhiVaFile($banGhi);

        return response()->json([
            'status' => true,
            'message' => 'Đã xóa video phân tích khỏi hệ thống và Object Storage.',
        ]);
    }

    private function xoaBanGhiVaFile(PhanTichAiVideo $banGhi): void
    {
        $key = $banGhi->duong_dan_video;
        $disk = $banGhi->o_dia_luu ?: 'local';
        $banGhi->delete();

        if ($key) {
            $conDungChung = PhanTichAiVideo::where('duong_dan_video', $key)->exists();
            if (!$conDungChung) {
                try {
                    Storage::disk($disk)->delete($key);
                } catch (\Throwable $e) {
                    // Bỏ qua nếu file đã được dọn trước đó
                }
            }
        }
    }

    /**
     * 8. Phát video thành phẩm từ MinIO/S3 hoặc Storage local (hỗ trợ HTTP 206 Range tua mượt)
     * GET /api/ai-phan-tich/xem-video?id=12  (hoặc ?path=reports/... cũ)
     */
    public function xemVideoKetQua(Request $request)
    {
        $id = $request->query('id');
        if ($id) {
            $banGhi = PhanTichAiVideo::find((int) $id);
            if (!$banGhi || !$banGhi->duong_dan_video) {
                return response()->json(['status' => false, 'message' => 'Video không tồn tại hoặc đã hết hạn lưu trữ.'], 404);
            }

            $disk = $banGhi->o_dia_luu ?: 'local';
            if ($disk === 'minio' || $disk === 's3') {
                return $this->streamVideoTuS3($request, $disk, $banGhi->duong_dan_video);
            }

            $duongDanThat = Storage::disk($disk)->path($banGhi->duong_dan_video);
            if (!is_file($duongDanThat)) {
                return response()->json(['status' => false, 'message' => 'Không tìm thấy file video.'], 404);
            }
            return $this->streamVideoTuFile($request, $duongDanThat);
        }

        // Hỗ trợ đường dẫn tạm khi chưa đăng nhập
        $duongDanTuongDoi = ltrim(str_replace('\\', '/', (string) $request->query('path', '')), '/');
        if (str_starts_with($duongDanTuongDoi, 'reports/')) {
            $duongDanTuongDoi = substr($duongDanTuongDoi, strlen('reports/'));
        }
        if ($duongDanTuongDoi === '' || str_contains($duongDanTuongDoi, '..')) {
            return response()->json(['status' => false, 'message' => 'Đường dẫn video không hợp lệ.'], 400);
        }

        $thuMucReports = realpath($this->layThuMucAi() . DIRECTORY_SEPARATOR . 'reports');
        $duongDanThat = $thuMucReports ? realpath($thuMucReports . DIRECTORY_SEPARATOR . $duongDanTuongDoi) : false;
        if (
            !$duongDanThat
            || !is_file($duongDanThat)
            || !str_starts_with($duongDanThat, $thuMucReports . DIRECTORY_SEPARATOR)
            || strtolower(pathinfo($duongDanThat, PATHINFO_EXTENSION)) !== 'mp4'
        ) {
            return response()->json(['status' => false, 'message' => 'Không tìm thấy video kết quả.'], 404);
        }

        return $this->streamVideoTuFile($request, $duongDanThat);
    }

    // ==================== HÀM HỖ TRỢ NỘI BỘ ====================

    private function luuKetQuaSauPhanTich(Request $request, array $duLieuAi, string $tenFile)
    {
        $client = $this->layClientTuToken($request);
        $report = is_array($duLieuAi['report'] ?? null) ? $duLieuAi['report'] : [];

        $baiTap = strtolower((string) ($duLieuAi['detected_exercise'] ?? $report['exercise'] ?? 'squat'));
        $tenBaiTap = (string) ($duLieuAi['exercise_label'] ?? ($baiTap === 'push_up' ? 'Hít đất (Push-up)' : 'Gánh đùi (Squat)'));

        $tongRep = (int) ($report['total_reps_counted'] ?? 0);
        $repDat = (int) ($report['good_reps_count'] ?? 0);
        $diemAi = isset($report['form_score_pct'])
            ? (int) round((float) $report['form_score_pct'])
            : ($tongRep > 0 ? (int) round(($repDat / $tongRep) * 100) : 0);

        // Chuyển file MP4 thành phẩm từ thư mục AI sang Object Storage (MinIO/S3, fallback local)
        $khoLuu = $this->dayVideoLenKho(
            (string) ($duLieuAi['annotated_video'] ?? ''),
            $client?->id,
            $client?->ho_ten,
            $baiTap
        );

        // Nếu học viên đã đăng nhập -> lưu metadata vào MySQL + báo Trainer kiểm tra
        if ($client) {
            $idTrainer = $this->timTrainerPhuTrach($client->id);
            $soNgayGiu = max(1, (int) env('AI_VIDEO_RETENTION_DAYS', 30));

            $tenBaiSlug = $baiTap === 'push_up' ? 'PushUp' : 'Squat';
            $tenHvSlug = Str::studly(Str::ascii((string) ($client->ho_ten ?: ('Member' . $client->id))));
            $tenVideoHienThi = $tenBaiSlug . '_' . $tenHvSlug . '_' . now()->format('dmy_Hi') . '.mp4';

            $banGhi = PhanTichAiVideo::create([
                'id_client' => $client->id,
                'id_trainer' => $idTrainer,
                'ten_video' => $tenVideoHienThi,
                'bai_tap' => $baiTap,
                'ten_bai_tap' => $tenBaiTap,
                'o_dia_luu' => $khoLuu['disk'],
                'duong_dan_video' => $khoLuu['key'],
                'dung_luong_bytes' => $khoLuu['size'],
                'thoi_luong_giay' => isset($report['duration_sec']) ? (float) $report['duration_sec'] : null,
                'tong_rep' => $tongRep,
                'rep_dat' => $repDat,
                'diem_ai' => $diemAi,
                'ket_qua_ai' => $report,
                'trang_thai' => 'cho_duyet',
                'het_han_video' => now()->addDays($soNgayGiu),
            ]);

            if ($idTrainer) {
                ThongBao::create([
                    'id_nguoi_nhan' => $idTrainer,
                    'vai_tro' => 'trainer',
                    'loai' => 'info',
                    'tieu_de' => 'Học viên gửi video bài tập mới',
                    'noi_dung' => "{$client->ho_ten} vừa gửi video {$tenBaiTap} (AI chấm {$diemAi}/100, {$repDat}/{$tongRep} rep chuẩn). Vui lòng kiểm tra và chốt kết quả.",
                    'da_doc' => 0,
                ]);
            }

            $duLieuAi['id_ban_ghi'] = $banGhi->id;
            $duLieuAi['trang_thai'] = $banGhi->trang_thai;
            $duLieuAi['o_dia_luu'] = $banGhi->o_dia_luu;
            $duLieuAi['ten_trainer'] = $idTrainer ? DB::table('trainers')->where('id', $idTrainer)->value('ho_ten') : null;
            $duLieuAi['annotated_video'] = $banGhi->duong_dan_video
                ? '/api/ai-phan-tich/xem-video?id=' . $banGhi->id
                : null;
            return $duLieuAi;
        }

        // Trường hợp gọi thử không đăng nhập -> vẫn trả link xem video tạm
        if (!empty($duLieuAi['annotated_video'])) {
            $rel = ltrim((string) $duLieuAi['annotated_video'], '/');
            $duLieuAi['annotated_video'] = '/api/ai-phan-tich/xem-video?path=' . rawurlencode($rel);
        }
        return $duLieuAi;
    }

    private function dayVideoLenKho(string $annotatedRel, ?int $idClient, ?string $tenClient = null, string $baiTap = 'squat'): array
    {
        $rel = ltrim(str_replace('\\', '/', $annotatedRel), '/');
        if (str_starts_with($rel, 'reports/')) {
            $rel = substr($rel, strlen('reports/'));
        }
        $thuMucReports = realpath($this->layThuMucAi() . DIRECTORY_SEPARATOR . 'reports');
        $duongDanThat = ($rel !== '' && $thuMucReports)
            ? realpath($thuMucReports . DIRECTORY_SEPARATOR . $rel)
            : false;

        if (!$duongDanThat || !is_file($duongDanThat)) {
            return ['disk' => 'local', 'key' => null, 'size' => 0];
        }

        $dungLuong = (int) filesize($duongDanThat);
        $slugTen = $tenClient ? ('_' . Str::slug(Str::ascii($tenClient))) : '';
        $slugBai = Str::slug($baiTap ?: 'workout');
        $tenFileLuu = 'ai-videos/client_' . ($idClient ?: 'guest') . $slugTen . '/' . date('Ymd_His') . '_' . $slugBai . '_' . substr(uniqid(), -5) . '.mp4';
        $diskUuTien = (string) env('AI_VIDEO_DISK', 'local');

        // Ưu tiên đẩy lên MinIO / S3 nếu đang cấu hình; nếu máy chưa bật MinIO thì tự lùi về local
        if ($diskUuTien === 'minio' || $diskUuTien === 's3') {
            try {
                $this->damBaoBucketS3($diskUuTien);
                $stream = fopen($duongDanThat, 'rb');
                if ($stream) {
                    $ok = Storage::disk($diskUuTien)->writeStream($tenFileLuu, $stream, ['ContentType' => 'video/mp4']);
                    if (is_resource($stream)) {
                        fclose($stream);
                    }
                    if ($ok) {
                        @unlink($duongDanThat);
                        return ['disk' => $diskUuTien, 'key' => $tenFileLuu, 'size' => $dungLuong];
                    }
                }
            } catch (\Throwable $e) {
                // Tự chuyển về lưu local để không làm gián đoạn thành viên khác trong nhóm
            }
        }

        $stream = fopen($duongDanThat, 'rb');
        if ($stream) {
            Storage::disk('local')->writeStream($tenFileLuu, $stream);
            if (is_resource($stream)) {
                fclose($stream);
            }
            @unlink($duongDanThat);
        }

        return ['disk' => 'local', 'key' => $tenFileLuu, 'size' => $dungLuong];
    }

    private function damBaoBucketS3(string $disk): void
    {
        $bucket = config("filesystems.disks.{$disk}.bucket");
        if (!$bucket) {
            return;
        }
        $client = Storage::disk($disk)->getClient();
        if (!$client->doesBucketExist($bucket)) {
            $client->createBucket(['Bucket' => $bucket]);
        }
    }

    private function streamVideoTuS3(Request $request, string $disk, string $key)
    {
        $bucket = config("filesystems.disks.{$disk}.bucket");
        $client = Storage::disk($disk)->getClient();

        try {
            $meta = $client->headObject(['Bucket' => $bucket, 'Key' => $key]);
            $tongByte = (int) ($meta['ContentLength'] ?? 0);
        } catch (\Throwable $e) {
            return response()->json(['status' => false, 'message' => 'Không đọc được video từ kho lưu trữ S3/MinIO.'], 404);
        }

        $batDau = 0;
        $ketThuc = max(0, $tongByte - 1);
        $maHttp = 200;

        $range = $request->header('Range');
        if ($range && preg_match('/bytes=(\d+)-(\d*)/i', $range, $khop)) {
            $batDau = (int) $khop[1];
            if ($khop[2] !== '') {
                $ketThuc = min((int) $khop[2], $tongByte - 1);
            }
            if ($batDau > $ketThuc || $batDau >= $tongByte) {
                return response()->json(['status' => false, 'message' => 'Range không hợp lệ.'], 416);
            }
            $maHttp = 206;
        }

        $doDai = $ketThuc - $batDau + 1;
        $params = ['Bucket' => $bucket, 'Key' => $key];
        if ($maHttp === 206) {
            $params['Range'] = "bytes={$batDau}-{$ketThuc}";
        }

        $obj = $client->getObject($params);
        $body = $obj['Body'];

        $headers = [
            'Content-Type' => 'video/mp4',
            'Content-Length' => (string) $doDai,
            'Accept-Ranges' => 'bytes',
            'Cache-Control' => 'no-cache',
        ];
        if ($maHttp === 206) {
            $headers['Content-Range'] = "bytes {$batDau}-{$ketThuc}/{$tongByte}";
        }

        while (ob_get_level() > 0) {
            @ob_end_clean();
        }

        return response()->stream(function () use ($body) {
            while (!$body->eof()) {
                echo $body->read(65536);
                @flush();
            }
        }, $maHttp, $headers);
    }

    private function streamVideoTuFile(Request $request, string $duongDanThat)
    {
        $tongByte = (int) filesize($duongDanThat);
        $batDau = 0;
        $ketThuc = max(0, $tongByte - 1);
        $maHttp = 200;

        $range = $request->header('Range');
        if ($range && preg_match('/bytes=(\d+)-(\d*)/i', $range, $khop)) {
            $batDau = (int) $khop[1];
            if ($khop[2] !== '') {
                $ketThuc = min((int) $khop[2], $tongByte - 1);
            }
            if ($batDau > $ketThuc || $batDau >= $tongByte) {
                return response()->json(['status' => false, 'message' => 'Range không hợp lệ.'], 416);
            }
            $maHttp = 206;
        }

        $doDai = $ketThuc - $batDau + 1;
        $headers = [
            'Content-Type' => 'video/mp4',
            'Content-Length' => (string) $doDai,
            'Accept-Ranges' => 'bytes',
            'Cache-Control' => 'no-cache',
        ];
        if ($maHttp === 206) {
            $headers['Content-Range'] = "bytes {$batDau}-{$ketThuc}/{$tongByte}";
        }

        while (ob_get_level() > 0) {
            @ob_end_clean();
        }

        return response()->stream(function () use ($duongDanThat, $batDau, $doDai) {
            $fp = fopen($duongDanThat, 'rb');
            if (!$fp) {
                return;
            }
            fseek($fp, $batDau);
            $conLai = $doDai;
            while ($conLai > 0 && !feof($fp)) {
                $doan = fread($fp, min(65536, $conLai));
                if ($doan === false || $doan === '') {
                    break;
                }
                echo $doan;
                $conLai -= strlen($doan);
                @flush();
            }
            fclose($fp);
        }, $maHttp, $headers);
    }

    private function dinhDangBanGhi(PhanTichAiVideo $item): array
    {
        return [
            'id' => $item->id,
            'id_client' => $item->id_client,
            'id_trainer' => $item->id_trainer,
            'ten_hoc_vien' => $item->client?->ho_ten,
            'anh_hoc_vien' => $item->client?->anh_dai_dien,
            'ten_trainer' => $item->trainer?->ho_ten,
            'ten_video' => $item->ten_video,
            'bai_tap' => $item->bai_tap,
            'ten_bai_tap' => $item->ten_bai_tap,
            'o_dia_luu' => $item->o_dia_luu,
            'dung_luong_mb' => round(($item->dung_luong_bytes ?? 0) / 1048576, 2),
            'tong_rep' => $item->tong_rep,
            'rep_dat' => $item->rep_dat,
            'diem_ai' => $item->diem_ai,
            'tom_tat_ai' => $this->taoTomTatAi($item),
            'ket_qua_ai' => $item->ket_qua_ai,
            'trang_thai' => $item->trang_thai,
            'diem_trainer' => $item->diem_trainer,
            'nhan_xet_trainer' => $item->nhan_xet_trainer,
            'thoi_gian_duyet' => $item->thoi_gian_duyet?->format('H:i d/m/Y'),
            'ngay_gui' => $item->created_at?->format('H:i d/m/Y'),
            'ngay_upload' => $item->created_at?->format('d/m/Y'),
            'gio_upload' => $item->created_at?->format('H:i'),
            'thoi_luong_giay' => $item->thoi_luong_giay,
            'video_url' => $item->duong_dan_video ? '/api/ai-phan-tich/xem-video?id=' . $item->id : null,
            'video_full_url' => $item->duong_dan_video ? url('/api/ai-phan-tich/xem-video?id=' . $item->id) : null,
        ];
    }

    private function taoTomTatAi(PhanTichAiVideo $item): array
    {
        $report = is_array($item->ket_qua_ai) ? $item->ket_qua_ai : [];
        $repsRaw = is_array($report['reps_detail'] ?? null) ? $report['reps_detail'] : [];
        $isPushUp = strtolower((string) $item->bai_tap) === 'push_up';

        $diemTot = [];
        $deXuat = [];
        $chiTietRep = [];

        foreach ($repsRaw as $idx => $r) {
            $dat = strtoupper((string) ($r['status'] ?? '')) === 'GOOD_FORM';
            $fb = trim((string) ($r['feedback'] ?? $r['reason'] ?? ($dat ? 'Đạt chuẩn kỹ thuật' : 'Cần điều chỉnh')));
            $goiY = trim((string) ($r['correction_tip'] ?? $r['advice'] ?? ''));

            if ($isPushUp) {
                $e = isset($r['min_elbow_angle']) ? round((float) $r['min_elbow_angle'], 1) . '°' : '--';
                $s = isset($r['min_spine_angle']) ? round((float) $r['min_spine_angle'], 1) . '°' : '--';
                $thongSo = "Khuỷu đáy: {$e} • Trục plank: {$s}";
            } else {
                $kVal = $r['min_knee_angle'] ?? $r['knee_angle_bottom'] ?? null;
                $tVal = $r['max_torso_lean_vert'] ?? $r['max_torso_lean'] ?? $r['torso_lean_bottom'] ?? null;
                $k = $kVal !== null ? round((float) $kVal, 1) . '°' : '--';
                $t = $tVal !== null ? round((float) $tVal, 1) . '°' : '--';
                $thongSo = "Gối đáy: {$k} • Nghiêng thân: {$t}";
            }

            if ($dat) {
                $diemTot[$fb] = true;
            } else {
                $dong = $goiY !== '' ? "{$fb} → {$goiY}" : $fb;
                $deXuat[$dong] = true;
            }

            $chiTietRep[] = [
                'rep' => (int) ($r['rep_number'] ?? ($idx + 1)),
                'dat' => $dat,
                'thong_so' => $thongSo,
                'nhan_xet' => $fb,
                'goi_y' => $goiY !== '' ? $goiY : null,
            ];
        }

        $datChuan = $item->tong_rep > 0 && $item->diem_ai >= 85 && empty($deXuat);
        if ($item->tong_rep === 0) {
            $nhanXetNgan = 'Chưa ghi nhận rep hoàn chỉnh. Nên quay rõ toàn thân góc ngang/45° và tập đủ biên độ.';
            if (empty($deXuat)) {
                $deXuat['Thực hiện đủ biên độ lên xuống và giữ toàn thân trong khung hình.'] = true;
            }
        } elseif ($datChuan) {
            $nhanXetNgan = "Đạt chuẩn kỹ thuật ({$item->rep_dat}/{$item->tong_rep} rep tốt) — động tác ổn định, duy trì phong độ!";
        } else {
            $soLoi = max(0, $item->tong_rep - $item->rep_dat);
            $nhanXetNgan = "Có {$soLoi}/{$item->tong_rep} rep cần chỉnh sửa — xem đề xuất cải thiện bên dưới.";
        }

        return [
            'dat_chuan' => $datChuan,
            'nhan_xet_ngan' => $nhanXetNgan,
            'diem_tot' => array_keys($diemTot),
            'de_xuat_cai_thien' => array_keys($deXuat),
            'chi_tiet_rep' => $chiTietRep,
        ];
    }

    private function khoaChongGuiTrung(Request $request): string|false
    {
        $client = $this->layClientTuToken($request);
        $key = 'ai_phan_tich_lock_' . ($client ? 'c_' . $client->id : md5((string) $request->ip()));
        return Cache::add($key, true, 180) ? $key : false;
    }

    private function layClientTuToken(Request $request): ?Client
    {
        $plain = $request->bearerToken();
        if (!$plain) {
            return null;
        }
        $token = PersonalAccessToken::findToken($plain);
        return ($token && $token->tokenable instanceof Client) ? $token->tokenable : null;
    }

    private function timTrainerPhuTrach(int $idClient): ?int
    {
        $idTrainer = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->where('dk.id_hoi_vien', $idClient)
            ->whereNotNull('ct.id_trainer')
            ->orderByDesc('ct.id')
            ->value('ct.id_trainer');

        if ($idTrainer) {
            return (int) $idTrainer;
        }

        $fallback = DB::table('dang_ky_goi')
            ->where('id_hoi_vien', $idClient)
            ->whereNotNull('id_trainer_dang_ky')
            ->orderByDesc('id')
            ->value('id_trainer_dang_ky');

        return $fallback ? (int) $fallback : null;
    }

    private function layUrlAiNoiBo()
    {
        $host = env('AI_POSE_HOST', '127.0.0.1');
        $port = (int) env('AI_POSE_PORT', 8001);
        return rtrim((string) env('AI_POSE_URL', "http://{$host}:{$port}"), '/');
    }

    private function layThuMucAi()
    {
        $macDinh = realpath(base_path('../../model_AI/build/visionfit-ai-pro'))
            ?: base_path('../../model_AI/build/visionfit-ai-pro');
        return (string) env('AI_POSE_DIR', $macDinh);
    }

    private function layThuMucTam()
    {
        $dir = storage_path('app/private/ai_pose_uploads');
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        return $dir;
    }

    private function kiemTraAiSong()
    {
        $ch = curl_init($this->layUrlAiNoiBo() . '/api/status');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 1,
            CURLOPT_TIMEOUT => 2,
        ]);
        $raw = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($raw === false || $code !== 200) {
            return false;
        }
        $json = json_decode((string) $raw, true);
        return is_array($json) && ($json['status'] ?? null) === 'ok';
    }

    private function damBaoAiDangChay($tuDongBat = true)
    {
        if ($this->kiemTraAiSong()) {
            return true;
        }
        if (!$tuDongBat) {
            return false;
        }

        $thuMucAi = $this->layThuMucAi();
        $script = $thuMucAi . DIRECTORY_SEPARATOR . 'web_server.py';
        if (!is_file($script)) {
            return false;
        }

        $python = $this->timPython($thuMucAi);
        $port = (int) env('AI_POSE_PORT', 8001);
        $logFile = storage_path('logs/ai_pose_worker.log');
        @mkdir(dirname($logFile), 0775, true);

        if (PHP_OS_FAMILY === 'Windows') {
            $cmd = sprintf(
                'cmd /c start /B "" %s %s --port %d --no-browser >> %s 2>&1',
                escapeshellarg($python),
                escapeshellarg($script),
                $port,
                escapeshellarg($logFile)
            );
            $proc = @proc_open($cmd, [['file', 'NUL', 'r'], ['file', 'NUL', 'w'], ['file', 'NUL', 'w']], $pipes, $thuMucAi);
            if (is_resource($proc)) {
                @proc_close($proc);
            }
        } else {
            $cmd = sprintf(
                'nohup %s %s --port %d --no-browser </dev/null >>%s 2>&1 &',
                escapeshellarg($python),
                escapeshellarg($script),
                $port,
                escapeshellarg($logFile)
            );
            $proc = @proc_open(
                ['/bin/sh', '-c', $cmd],
                [['file', '/dev/null', 'r'], ['file', $logFile, 'a'], ['file', $logFile, 'a']],
                $pipes,
                $thuMucAi
            );
            if (is_resource($proc)) {
                @proc_close($proc);
            }
        }

        $hetGio = microtime(true) + 18.0;
        while (microtime(true) < $hetGio) {
            usleep(400_000);
            if ($this->kiemTraAiSong()) {
                return true;
            }
        }

        return false;
    }

    private function timPython($thuMucAi)
    {
        $cauHinh = env('AI_POSE_PYTHON');
        if (is_string($cauHinh) && $cauHinh !== '' && is_file($cauHinh)) {
            return $cauHinh;
        }

        foreach ([
            $thuMucAi . '/.venv/bin/python',
            $thuMucAi . '/.venv/bin/python3',
            $thuMucAi . '\\.venv\\Scripts\\python.exe',
        ] as $p) {
            if (is_file($p)) {
                return $p;
            }
        }

        return PHP_OS_FAMILY === 'Windows' ? 'python' : 'python3';
    }

    private function guiFileSangAi($duongDanFile, $tenFile, $baiTap, $engine)
    {
        if (!$this->damBaoAiDangChay(true)) {
            return ['ok' => false, 'message' => 'Không thể khởi động mô-đun AI nội bộ.'];
        }

        $url = $this->layUrlAiNoiBo() . '/api/upload_and_analyze?' . http_build_query([
            'filename' => $tenFile,
            'exercise' => $baiTap,
            'engine' => $engine,
        ]);

        $fp = fopen($duongDanFile, 'rb');
        if (!$fp) {
            return ['ok' => false, 'message' => 'Không thể đọc file video tạm.'];
        }

        $kichThuoc = (int) filesize($duongDanFile);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_UPLOAD => true,
            CURLOPT_CUSTOMREQUEST => 'POST',
            CURLOPT_INFILE => $fp,
            CURLOPT_INFILESIZE => $kichThuoc,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => 240,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/octet-stream',
                'Content-Length: ' . $kichThuoc,
                'Expect:',
            ],
        ]);

        $raw = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        fclose($fp);

        if ($raw === false || $err !== '') {
            return ['ok' => false, 'message' => 'Lỗi kết nối mô-đun AI nội bộ: ' . $err];
        }

        $data = json_decode((string) $raw, true);
        if (!is_array($data) || $code >= 400 || !empty($data['error'])) {
            return ['ok' => false, 'message' => $data['error'] ?? ('Mô-đun AI báo lỗi (HTTP ' . $code . ').')];
        }

        return ['ok' => true, 'data' => $data];
    }
}
