<?php

namespace Database\Seeders;

use App\Models\PhanTichAiVideo;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class DemoDuLieuAiVaDoanhThuSeeder extends Seeder
{
    public function run(): void
    {
        $clients = DB::table('clients')->orderBy('id')->pluck('id')->values()->all();
        $trainers = DB::table('trainers')->where('tinh_trang', 1)->orderBy('id')->pluck('id')->values()->all();
        $goiTaps = DB::table('goi_tap')->orderBy('id')->get()->keyBy('id');

        if (empty($clients) || empty($trainers) || $goiTaps->isEmpty()) {
            $this->command?->warn('Thiếu dữ liệu clients/trainers/goi_tap để seed.');
            return;
        }

        $this->seedDonBanGoi($clients, $trainers, $goiTaps);
        $this->seedPhanTichAi($clients, $trainers);
    }

    private function seedDonBanGoi(array $clients, array $trainers, $goiTaps): void
    {
        if (DB::table('dang_ky_goi')->count() >= 10) {
            $this->command?->info('Bảng dang_ky_goi đã có sẵn dữ liệu, bỏ qua bước seed đơn bán gói.');
            return;
        }

        // Rải đều trong 7 ngày / 30 ngày / 90 ngày để chọn bộ lọc nào biểu đồ cũng lên đẹp
        $danhSachDon = [
            // Trong 7 ngày gần nhất (7 đơn)
            ['days_ago' => 0,  'c' => 0, 't' => 0, 'g' => 4, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 100000],
            ['days_ago' => 1,  'c' => 1, 't' => 1, 'g' => 3, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 2,  'c' => 2, 't' => 2, 'g' => 2, 'method' => 'cash', 'paid' => 1, 'status' => 1, 'discount' => 50000],
            ['days_ago' => 3,  'c' => 3, 't' => 3, 'g' => 4, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 4,  'c' => 4, 't' => 4, 'g' => 1, 'method' => 'bank', 'paid' => 0, 'status' => 1, 'discount' => 0], // Chờ thanh toán
            ['days_ago' => 5,  'c' => 0, 't' => 0, 'g' => 3, 'method' => 'cash', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 6,  'c' => 1, 't' => 1, 'g' => 2, 'method' => 'bank', 'paid' => 0, 'status' => 0, 'discount' => 0], // Đã hủy

            // Từ 8 đến 28 ngày trước (5 đơn -> rõ khác biệt khi chọn lọc 30 ngày)
            ['days_ago' => 10, 'c' => 2, 't' => 2, 'g' => 3, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 14, 'c' => 3, 't' => 3, 'g' => 2, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 50000],
            ['days_ago' => 19, 'c' => 4, 't' => 4, 'g' => 4, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 200000],
            ['days_ago' => 23, 'c' => 0, 't' => 0, 'g' => 1, 'method' => 'cash', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 27, 'c' => 1, 't' => 1, 'g' => 3, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 0],

            // Từ 32 đến 55 ngày trước (3 đơn -> rõ khác biệt khi chọn lọc 3 tháng)
            ['days_ago' => 36, 'c' => 2, 't' => 2, 'g' => 4, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 44, 'c' => 3, 't' => 3, 'g' => 2, 'method' => 'cash', 'paid' => 1, 'status' => 1, 'discount' => 0],
            ['days_ago' => 52, 'c' => 4, 't' => 4, 'g' => 3, 'method' => 'bank', 'paid' => 1, 'status' => 1, 'discount' => 100000],
        ];

        $goiIds = $goiTaps->keys()->values()->all();

        foreach ($danhSachDon as $idx => $d) {
            $clientId = $clients[$d['c'] % count($clients)];
            $trainerId = $trainers[$d['t'] % count($trainers)];
            $goiId = $goiTaps->has($d['g']) ? $d['g'] : $goiIds[$idx % count($goiIds)];
            $goi = $goiTaps[$goiId];

            $donGia = (float) ($goi->gia ?? 500000);
            $giam = min($donGia, (float) $d['discount']);
            $thanhTien = max(0, $donGia - $giam);
            $thoiHan = max(1, (int) ($goi->thoi_han_ngay ?? 30));
            $thoiDiem = Carbon::now()->subDays($d['days_ago'])->setHour(9 + ($idx % 9))->setMinute(10 + ($idx * 3) % 45);

            $nguonList = ['trainer', 'member', 'admin'];
            $nguon = $nguonList[$idx % 3];

            $dkId = DB::table('dang_ky_goi')->insertGetId([
                'id_hoi_vien'            => $clientId,
                'nguon_dang_ky'          => $nguon,
                'id_trainer_dang_ky'     => $trainerId,
                'ngay_dang_ky'           => $thoiDiem->format('Y-m-d'),
                'tinh_trang'             => $d['status'],
                'phuong_thuc_thanh_toan' => $d['method'],
                'is_thanh_toan'          => $d['paid'],
                'tong_tien'              => $thanhTien,
                'created_at'             => $thoiDiem,
                'updated_at'             => $thoiDiem->copy()->addMinutes(5),
            ]);

            DB::table('chi_tiet_dang_ky_goi')->insert([
                'id_dang_ky_goi' => $dkId,
                'id_goi_tap'     => $goi->id,
                'id_trainer'     => $trainerId,
                'so_buoi'        => (int) ($goi->so_buoi ?? 30),
                'so_buoi_pt'     => (int) ($goi->so_buoi_pt ?? 8),
                'don_gia'        => $donGia,
                'giam_gia'       => $giam,
                'thanh_tien'     => $thanhTien,
                'ngay_bat_dau'   => $thoiDiem->format('Y-m-d'),
                'ngay_ket_thuc'  => $thoiDiem->copy()->addDays($thoiHan)->format('Y-m-d'),
                'tinh_trang'     => $d['status'],
                'created_at'     => $thoiDiem,
                'updated_at'     => $thoiDiem->copy()->addMinutes(5),
            ]);
        }

        $this->command?->info('Đã seed 15 đơn bán gói (rải 7 ngày / 30 ngày / 3 tháng).');
    }

    private function seedPhanTichAi(array $clients, array $trainers): void
    {
        if (PhanTichAiVideo::count() >= 10) {
            $this->command?->info('Bảng phan_tich_ai_videos đã có sẵn dữ liệu, bỏ qua bước seed AI.');
            return;
        }

        // Đẩy 3 file video khung xương thật lên MinIO (fallback local) để mọi bản ghi demo đều phát video thật
        $videoMap = [
            'squat_ok'  => $this->dayFileDemoLenKho('reports/squat/squat_dung_annotated.mp4', 'ai-videos/demo/squat_chuan_demo.mp4'),
            'squat_err' => $this->dayFileDemoLenKho('reports/squat/squatsai_annotated.mp4', 'ai-videos/demo/squat_loi_demo.mp4'),
            'pushup_ok' => $this->dayFileDemoLenKho('reports/push_up/pushup_nam_dung_chuan_1_annotated.mp4', 'ai-videos/demo/pushup_chuan_demo.mp4'),
        ];

        $mauPhien = [
            // Trong 7 ngày gần nhất (5 phiên + 2 phiên thật sẵn có = 7 phiên)
            [
                'days_ago' => 1, 'c' => 1, 't' => 1, 'bai_tap' => 'push_up', 'ten_bai_tap' => 'Hít đất (Push-up)',
                'video' => 'pushup_ok', 'ten_file' => 'pushup_mai_buoi1.mp4', 'dur' => 24.5,
                'tong' => 8, 'dat' => 7, 'diem_ai' => 88, 'tt' => 'da_duyet', 'diem_pt' => 90,
                'nx_pt' => 'Trục lưng thẳng tốt, giữ nhịp xuống chậm hơn ở 2 rep cuối.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_elbow_angle' => 82.4, 'min_spine_angle' => 174.1, 'feedback' => 'Hít đất chuẩn kỹ thuật'],
                    ['rep_number' => 2, 'status' => 'BAD_FORM', 'min_elbow_angle' => 104.2, 'min_spine_angle' => 171.0, 'feedback' => 'Hạ khuỷu tay chưa đủ sâu', 'correction_tip' => 'Hạ ngực gần sát sàn đến khi góc khuỷu đạt 70°-90°.'],
                ],
            ],
            [
                'days_ago' => 2, 'c' => 2, 't' => 2, 'bai_tap' => 'squat', 'ten_bai_tap' => 'Gánh đùi (Squat)',
                'video' => 'squat_err', 'ten_file' => 'squat_khoa_set2.mp4', 'dur' => 19.0,
                'tong' => 5, 'dat' => 3, 'diem_ai' => 60, 'tt' => 'da_dieu_chinh', 'diem_pt' => 68,
                'nx_pt' => 'Hạ hông hơi nông ở 2 rep giữa, cần mở mũi chân 15° và siết core.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_knee_angle' => 78.5, 'max_torso_lean_vert' => 29.4, 'feedback' => 'Form chuẩn (Gối 78.5°, Thân 29.4°)'],
                    ['rep_number' => 2, 'status' => 'BAD_FORM', 'min_knee_angle' => 112.0, 'max_torso_lean_vert' => 32.1, 'feedback' => 'Hạ chưa đủ sâu', 'correction_tip' => 'Hạ hông xuống ngang đầu gối (góc gối <= 90°).'],
                    ['rep_number' => 3, 'status' => 'BAD_FORM', 'min_knee_angle' => 88.2, 'max_torso_lean_vert' => 49.5, 'feedback' => 'Nghiêng thân trước quá mức', 'correction_tip' => 'Giữ ngực mở và đẩy trọng tâm về giữa bàn chân.'],
                ],
            ],
            [
                'days_ago' => 3, 'c' => 3, 't' => 3, 'bai_tap' => 'push_up', 'ten_bai_tap' => 'Hít đất (Push-up)',
                'video' => 'pushup_ok', 'ten_file' => 'pushup_huy_sang.mp4', 'dur' => 28.0,
                'tong' => 10, 'dat' => 6, 'diem_ai' => 60, 'tt' => 'cho_duyet', 'diem_pt' => null, 'nx_pt' => null,
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_elbow_angle' => 81.0, 'min_spine_angle' => 173.5, 'feedback' => 'Đạt chuẩn kỹ thuật'],
                    ['rep_number' => 2, 'status' => 'BAD_FORM', 'min_elbow_angle' => 86.0, 'min_spine_angle' => 152.3, 'feedback' => 'Võng lưng dưới khi đẩy lên', 'correction_tip' => 'Siết cơ bụng và mông giữ thân người thành đường thẳng.'],
                ],
            ],
            [
                'days_ago' => 5, 'c' => 4, 't' => 4, 'bai_tap' => 'squat', 'ten_bai_tap' => 'Gánh đùi (Squat)',
                'video' => 'squat_ok', 'ten_file' => 'squat_vy_goc45.mp4', 'dur' => 16.5,
                'tong' => 6, 'dat' => 6, 'diem_ai' => 100, 'tt' => 'da_duyet', 'diem_pt' => 98,
                'nx_pt' => 'Biên độ squat rất đẹp và đều, có thể tăng nhẹ tạ tuần tới.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_knee_angle' => 74.2, 'max_torso_lean_vert' => 28.1, 'feedback' => 'Form chuẩn (Gối 74.2°, Thân 28.1°)'],
                ],
            ],
            [
                'days_ago' => 6, 'c' => 0, 't' => 0, 'bai_tap' => 'push_up', 'ten_bai_tap' => 'Hít đất (Push-up)',
                'video' => 'pushup_ok', 'ten_file' => 'pushup_an_toi.mp4', 'dur' => 21.0,
                'tong' => 0, 'dat' => 0, 'diem_ai' => 0, 'tt' => 'tu_choi', 'diem_pt' => 0,
                'nx_pt' => 'Góc quay quá tối và bị che phần khuỷu tay, bạn quay lại góc ngang rõ sáng giúp HLV nhé.',
                'reps' => [],
            ],

            // Từ 8 đến 28 ngày trước (4 phiên -> hiện rõ khi lọc 30 ngày)
            [
                'days_ago' => 11, 'c' => 1, 't' => 1, 'bai_tap' => 'squat', 'ten_bai_tap' => 'Gánh đùi (Squat)',
                'video' => 'squat_err', 'ten_file' => 'squat_mai_tuan2.mp4', 'dur' => 22.0,
                'tong' => 6, 'dat' => 4, 'diem_ai' => 67, 'tt' => 'da_dieu_chinh', 'diem_pt' => 72,
                'nx_pt' => 'Cải thiện nhiều so với tuần đầu, chú ý giữ gót chân áp sát sàn.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_knee_angle' => 79.1, 'max_torso_lean_vert' => 31.2, 'feedback' => 'Form chuẩn'],
                    ['rep_number' => 2, 'status' => 'BAD_FORM', 'min_knee_angle' => 109.5, 'max_torso_lean_vert' => 33.0, 'feedback' => 'Hạ chưa đủ sâu', 'correction_tip' => 'Hạ hông sâu hơn đến mức đùi song song sàn.'],
                ],
            ],
            [
                'days_ago' => 16, 'c' => 2, 't' => 2, 'bai_tap' => 'push_up', 'ten_bai_tap' => 'Hít đất (Push-up)',
                'video' => 'pushup_ok', 'ten_file' => 'pushup_khoa_tuan2.mp4', 'dur' => 26.0,
                'tong' => 10, 'dat' => 9, 'diem_ai' => 90, 'tt' => 'da_duyet', 'diem_pt' => 90,
                'nx_pt' => 'Kỹ thuật hít đất vững, độ sâu đồng đều.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_elbow_angle' => 80.2, 'min_spine_angle' => 175.0, 'feedback' => 'Đạt chuẩn kỹ thuật'],
                ],
            ],
            [
                'days_ago' => 22, 'c' => 3, 't' => 3, 'bai_tap' => 'squat', 'ten_bai_tap' => 'Gánh đùi (Squat)',
                'video' => 'squat_ok', 'ten_file' => 'squat_huy_buoi3.mp4', 'dur' => 18.0,
                'tong' => 5, 'dat' => 5, 'diem_ai' => 100, 'tt' => 'da_duyet', 'diem_pt' => 96,
                'nx_pt' => 'Động tác chuẩn, giữ nhịp thở tốt.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_knee_angle' => 76.0, 'max_torso_lean_vert' => 27.5, 'feedback' => 'Form chuẩn'],
                ],
            ],
            [
                'days_ago' => 26, 'c' => 4, 't' => 4, 'bai_tap' => 'push_up', 'ten_bai_tap' => 'Hít đất (Push-up)',
                'video' => 'pushup_ok', 'ten_file' => 'pushup_vy_set1.mp4', 'dur' => 20.0,
                'tong' => 8, 'dat' => 5, 'diem_ai' => 63, 'tt' => 'da_duyet', 'diem_pt' => 65,
                'nx_pt' => 'Cần tập thêm plank để giữ hông không bị võng ở 3 rep cuối.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'BAD_FORM', 'min_elbow_angle' => 105.0, 'min_spine_angle' => 154.0, 'feedback' => 'Hạ khuỷu tay chưa đủ sâu', 'correction_tip' => 'Hạ thấp trọng tâm và giữ lưng thẳng.'],
                ],
            ],

            // Từ 32 đến 48 ngày trước (3 phiên -> hiện rõ khi lọc 3 tháng)
            [
                'days_ago' => 35, 'c' => 0, 't' => 0, 'bai_tap' => 'squat', 'ten_bai_tap' => 'Gánh đùi (Squat)',
                'video' => 'squat_err', 'ten_file' => 'squat_an_thangtruoc.mp4', 'dur' => 21.5,
                'tong' => 5, 'dat' => 4, 'diem_ai' => 80, 'tt' => 'da_duyet', 'diem_pt' => 82,
                'nx_pt' => 'Tiến bộ tốt, chỉ hơi đổ lưng về trước ở rep cuối.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'BAD_FORM', 'min_knee_angle' => 84.0, 'max_torso_lean_vert' => 47.0, 'feedback' => 'Nghiêng thân trước quá mức', 'correction_tip' => 'Giữ ngực thẳng khi đứng lên.'],
                ],
            ],
            [
                'days_ago' => 42, 'c' => 1, 't' => 1, 'bai_tap' => 'push_up', 'ten_bai_tap' => 'Hít đất (Push-up)',
                'video' => 'pushup_ok', 'ten_file' => 'pushup_mai_thangtruoc.mp4', 'dur' => 25.0,
                'tong' => 10, 'dat' => 8, 'diem_ai' => 80, 'tt' => 'da_duyet', 'diem_pt' => 85,
                'nx_pt' => 'Hoàn thành đủ số rep mục tiêu.',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_elbow_angle' => 83.0, 'min_spine_angle' => 172.0, 'feedback' => 'Đạt chuẩn kỹ thuật'],
                ],
            ],
            [
                'days_ago' => 48, 'c' => 2, 't' => 2, 'bai_tap' => 'squat', 'ten_bai_tap' => 'Gánh đùi (Squat)',
                'video' => 'squat_ok', 'ten_file' => 'squat_khoa_buoidau.mp4', 'dur' => 17.5,
                'tong' => 5, 'dat' => 5, 'diem_ai' => 100, 'tt' => 'da_duyet', 'diem_pt' => 95,
                'nx_pt' => 'Khởi đầu rất ấn tượng!',
                'reps' => [
                    ['rep_number' => 1, 'status' => 'GOOD_FORM', 'min_knee_angle' => 77.0, 'max_torso_lean_vert' => 29.0, 'feedback' => 'Form chuẩn'],
                ],
            ],
        ];

        foreach ($mauPhien as $idx => $m) {
            $thoiDiem = Carbon::now()->subDays($m['days_ago'])->setHour(8 + ($idx % 10))->setMinute(15 + ($idx * 4) % 40);
            $vid = $videoMap[$m['video']];

            PhanTichAiVideo::create([
                'id_client'        => $clients[$m['c'] % count($clients)],
                'id_trainer'       => $trainers[$m['t'] % count($trainers)],
                'ten_video'        => $m['ten_file'],
                'bai_tap'          => $m['bai_tap'],
                'ten_bai_tap'      => $m['ten_bai_tap'],
                'o_dia_luu'        => $vid['disk'],
                'duong_dan_video'  => $vid['key'],
                'dung_luong_bytes' => $vid['size'],
                'thoi_luong_giay'  => $m['dur'],
                'tong_rep'         => $m['tong'],
                'rep_dat'          => $m['dat'],
                'diem_ai'          => $m['diem_ai'],
                'ket_qua_ai'       => [
                    'exercise'           => $m['bai_tap'],
                    'total_reps_counted' => $m['tong'],
                    'good_reps_count'    => $m['dat'],
                    'form_score_pct'     => $m['diem_ai'],
                    'duration_sec'       => $m['dur'],
                    'reps_detail'        => $m['reps'],
                ],
                'trang_thai'       => $m['tt'],
                'diem_trainer'     => $m['diem_pt'],
                'nhan_xet_trainer' => $m['nx_pt'],
                'thoi_gian_duyet'  => $m['tt'] !== 'cho_duyet' ? $thoiDiem->copy()->addMinutes(25) : null,
                'het_han_video'    => $thoiDiem->copy()->addDays(60),
                'created_at'       => $thoiDiem,
                'updated_at'       => $thoiDiem->copy()->addMinutes(25),
            ]);
        }

        // Gắn HLV phụ trách cho 2 bản ghi cũ của client 1 nếu đang null
        PhanTichAiVideo::whereNull('id_trainer')->update(['id_trainer' => $trainers[0]]);

        $this->command?->info('Đã seed 12 phiên phân tích AI (rải 7 ngày / 30 ngày / 3 tháng, video thật trên MinIO).');
    }

    private function dayFileDemoLenKho(string $relFromAiDir, string $targetKey): array
    {
        $aiDir = realpath(base_path('../../model_AI/build/visionfit-ai-pro')) ?: base_path('../../model_AI/build/visionfit-ai-pro');
        $src = $aiDir . DIRECTORY_SEPARATOR . $relFromAiDir;
        if (!is_file($src)) {
            return ['disk' => 'local', 'key' => null, 'size' => 0];
        }

        $size = (int) filesize($src);
        $disk = (string) env('AI_VIDEO_DISK', 'local');

        if ($disk === 'minio' || $disk === 's3') {
            try {
                $bucket = config("filesystems.disks.{$disk}.bucket");
                $client = Storage::disk($disk)->getClient();
                if ($bucket && !$client->doesBucketExist($bucket)) {
                    $client->createBucket(['Bucket' => $bucket]);
                }
                if (!Storage::disk($disk)->exists($targetKey)) {
                    $stream = fopen($src, 'rb');
                    Storage::disk($disk)->writeStream($targetKey, $stream, ['ContentType' => 'video/mp4']);
                    if (is_resource($stream)) {
                        fclose($stream);
                    }
                }
                return ['disk' => $disk, 'key' => $targetKey, 'size' => $size];
            } catch (\Throwable $e) {
                // Fallback local nếu MinIO chưa chạy
            }
        }

        if (!Storage::disk('local')->exists($targetKey)) {
            $stream = fopen($src, 'rb');
            Storage::disk('local')->writeStream($targetKey, $stream);
            if (is_resource($stream)) {
                fclose($stream);
            }
        }
        return ['disk' => 'local', 'key' => $targetKey, 'size' => $size];
    }
}
