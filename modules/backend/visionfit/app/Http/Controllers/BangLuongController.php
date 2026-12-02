<?php

namespace App\Http\Controllers;
use App\Http\Requests\Admin\TinhBangLuongRequest;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\ThongBao;
use App\Models\Trainer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BangLuongController extends Controller
{
    
   public function tinhBangLuong(TinhBangLuongRequest $request)
    {
        // Lấy dữ liệu đã được validate
        $validated = $request->validated();

        $thang = $validated['thang'];
        $nam = $validated['nam'];

        // Lấy cấu hình Admin nhập, nếu không có thì dùng mặc định
        $luongCoBanMacDinh = $validated['luong_co_ban'] ?? 5000000;
        $phanTramMember = $validated['hoa_hong_member'] ?? 5;
        $phanTramTrainer = $validated['hoa_hong_trainer'] ?? 10;
        $thuongMoiPT = $validated['thuong_gioi_thieu_pt'] ?? 100000;
        $thuong5SaoMacDinh = $validated['thuong_5_sao'] ?? 50000;
        $phatVangMacDinh = $validated['phat_vang'] ?? 50000;
        $trainers = Trainer::all();
        $mucTien = [
            'GYM BASIC' => 50000,
            'GYM STANDARD' => 100000,
            'GYM ADVANCED' => 150000,
            'GYM VIP' => 200000,
        ];

        $dangKy = DB::table('dang_ky_goi as dk')
            ->join( 'chi_tiet_dang_ky_goi as ct','ct.id_dang_ky_goi','=', 'dk.id')
            ->join('goi_tap as g','g.id', '=', 'ct.id_goi_tap' )
            ->where('dk.is_thanh_toan', 1)
            ->whereMonth('dk.ngay_dang_ky', $thang)
            ->whereYear('dk.ngay_dang_ky', $nam)
            ->select('dk.id as id_dang_ky', 'dk.nguon_dang_ky', 'dk.id_trainer_dang_ky','ct.id_trainer', 'g.ma_goi_tap', 'g.gia')
            ->get();
        $daLuuMap = Schema::hasTable('bang_luong_trainers')
            ? DB::table('bang_luong_trainers')
                ->where('thang', $thang)
                ->where('nam', $nam)
                ->get()
                ->keyBy('id_trainer')
            : collect();

        $danhSachLuong = [];
        $i = 0;
        while ($i < count($trainers)) {
            $trainer = $trainers[$i];
            $banGhiDaLuu = $daLuuMap->get($trainer->id);

            if ($banGhiDaLuu && in_array($banGhiDaLuu->trang_thai, ['da_chot', 'da_thanh_toan'], true)) {
                $danhSachLuong[] = [
                    'id_trainer' => $trainer->id,
                    'ho_ten' => $trainer->ho_ten,
                    'luong_co_ban' => (float) $banGhiDaLuu->luong_co_ban,
                    'hoa_hong' => (float) $banGhiDaLuu->hoa_hong,
                    'tien_cong_dang_ky' => (float) $banGhiDaLuu->tien_cong_dang_ky,
                    'so_pt_gioi_thieu' => (int) $banGhiDaLuu->so_pt_gioi_thieu,
                    'thuong_gioi_thieu' => (float) $banGhiDaLuu->thuong_gioi_thieu,
                    'thuong_5_sao' => (float) $banGhiDaLuu->thuong_5_sao,
                    'tien_phat' => (float) $banGhiDaLuu->tien_phat,
                    'tong_luong' => (float) $banGhiDaLuu->tong_luong,
                    'trang_thai' => $banGhiDaLuu->trang_thai,
                    'ngay_chot' => $banGhiDaLuu->ngay_chot,
                    'ngay_thanh_toan' => $banGhiDaLuu->ngay_thanh_toan,
                ];
                $i++;
                continue;
            }

            $luongCoBan = $luongCoBanMacDinh;
            $hoaHong = 0;
            $tienCongDangKy = 0;
            $thuongGioiThieu = 0;
            $j = 0;
            while ($j < count($dangKy)) {
                $dk = $dangKy[$j];
                // PT trực tiếp đăng ký gói cho hội viên: 10% + tiền công đăng ký
                if (
                    $dk->nguon_dang_ky == 'trainer'
                    && (int) $dk->id_trainer_dang_ky === (int) $trainer->id
                ) {
                    $hoaHong += $dk->gia * $phanTramTrainer / 100;
                    $maGoi = strtoupper(trim($dk->ma_goi_tap));
                    $tienCongDangKy += $mucTien[$maGoi] ?? 0;
                }
                // Hội viên tự đăng ký hoặc Admin bán tại quầy có PT phụ trách: 5%
                else if (
                    in_array($dk->nguon_dang_ky, ['member', 'admin'], true)
                    && (int) $dk->id_trainer === (int) $trainer->id
                ) {
                    $hoaHong += $dk->gia * $phanTramMember / 100;
                }
                $j++;
            }

            // Thưởng giới thiệu PT mới
            $soPTGioiThieu = Trainer::where( 'id_trainer_gioi_thieu', $trainer->id)
                ->whereMonth('created_at', $thang)
                ->whereYear('created_at', $nam)
                ->count();
            $thuongGioiThieu = $soPTGioiThieu * $thuongMoiPT;
            // Các khoản thưởng/phạt bổ sung
            // Sẽ kết nối bảng đánh giá và chấm công sau
            $thuong5Sao = 0;
            $tienPhat = 0;
            $tongLuong =
                $luongCoBan
                + $hoaHong
                + $tienCongDangKy
                + $thuongGioiThieu
                + $thuong5Sao
                - $tienPhat;
            $danhSachLuong[] = [
                'id_trainer' => $trainer->id,
                'ho_ten' => $trainer->ho_ten,
                'luong_co_ban' => $luongCoBan,
                'hoa_hong' => $hoaHong,
                'tien_cong_dang_ky' => $tienCongDangKy,
                'so_pt_gioi_thieu' => $soPTGioiThieu,
                'thuong_gioi_thieu' => $thuongGioiThieu,
                'thuong_5_sao' => $thuong5Sao,
                'tien_phat' => $tienPhat,
                'tong_luong' => $tongLuong,
                'trang_thai' => 'tam_tinh',
                'ngay_chot' => null,
                'ngay_thanh_toan' => null,
            ];
            $i++;
        }
        $tongQuyLuong = collect($danhSachLuong)->sum('tong_luong');
        return response()->json([
            'success' => true,
            'message' => 'Tính lương thành công',
            'data' => [
                'thang' => $thang,
                'nam' => $nam,
                'cau_hinh' => [
                    'luong_co_ban' => $luongCoBanMacDinh,
                    'hoa_hong_member' => $phanTramMember,
                    'hoa_hong_trainer' => $phanTramTrainer,
                    'thuong_gioi_thieu_pt' => $thuongMoiPT,
                    'thuong_5_sao' => $thuong5SaoMacDinh,
                    'phat_vang' => $phatVangMacDinh,
                ],
                'tong_quy_luong' => $tongQuyLuong,
                'danh_sach' => $danhSachLuong,
            ]
        ]);
    }

    public function chotLuong(Request $request)
    {
        $data = $request->validate([
            'id_trainer' => 'required|integer|exists:trainers,id',
            'thang' => 'required|integer|min:1|max:12',
            'nam' => 'required|integer|min:2020',
            'luong_co_ban' => 'nullable|numeric|min:0',
            'hoa_hong' => 'nullable|numeric|min:0',
            'tien_cong_dang_ky' => 'nullable|numeric|min:0',
            'so_pt_gioi_thieu' => 'nullable|integer|min:0',
            'thuong_gioi_thieu' => 'nullable|numeric|min:0',
            'thuong_5_sao' => 'nullable|numeric|min:0',
            'tien_phat' => 'nullable|numeric|min:0',
            'tong_luong' => 'required|numeric|min:0',
        ]);

        $now = now();
        $hienTai = DB::table('bang_luong_trainers')
            ->where('id_trainer', $data['id_trainer'])
            ->where('thang', $data['thang'])
            ->where('nam', $data['nam'])
            ->first();

        if ($hienTai && $hienTai->trang_thai === 'da_thanh_toan') {
            return response()->json([
                'success' => true,
                'message' => 'Bảng lương tháng này đã được thanh toán trước đó.',
                'data' => ['trang_thai' => 'da_thanh_toan'],
            ]);
        }

        $payload = [
            'luong_co_ban' => (float) ($data['luong_co_ban'] ?? 0),
            'hoa_hong' => (float) ($data['hoa_hong'] ?? 0),
            'tien_cong_dang_ky' => (float) ($data['tien_cong_dang_ky'] ?? 0),
            'so_pt_gioi_thieu' => (int) ($data['so_pt_gioi_thieu'] ?? 0),
            'thuong_gioi_thieu' => (float) ($data['thuong_gioi_thieu'] ?? 0),
            'thuong_5_sao' => (float) ($data['thuong_5_sao'] ?? 0),
            'tien_phat' => (float) ($data['tien_phat'] ?? 0),
            'tong_luong' => (float) $data['tong_luong'],
            'trang_thai' => 'da_chot',
            'ngay_chot' => $now,
            'updated_at' => $now,
        ];

        if ($hienTai) {
            DB::table('bang_luong_trainers')->where('id', $hienTai->id)->update($payload);
        } else {
            DB::table('bang_luong_trainers')->insert(array_merge($payload, [
                'id_trainer' => $data['id_trainer'],
                'thang' => $data['thang'],
                'nam' => $data['nam'],
                'created_at' => $now,
            ]));
        }

        return response()->json([
            'success' => true,
            'message' => 'Đã chốt bảng lương thành công.',
            'data' => [
                'trang_thai' => 'da_chot',
                'ngay_chot' => $now->toDateTimeString(),
            ],
        ]);
    }

    public function thanhToanLuong(Request $request)
    {
        $data = $request->validate([
            'id_trainer' => 'required|integer|exists:trainers,id',
            'thang' => 'required|integer|min:1|max:12',
            'nam' => 'required|integer|min:2020',
            'luong_co_ban' => 'nullable|numeric|min:0',
            'hoa_hong' => 'nullable|numeric|min:0',
            'tien_cong_dang_ky' => 'nullable|numeric|min:0',
            'so_pt_gioi_thieu' => 'nullable|integer|min:0',
            'thuong_gioi_thieu' => 'nullable|numeric|min:0',
            'thuong_5_sao' => 'nullable|numeric|min:0',
            'tien_phat' => 'nullable|numeric|min:0',
            'tong_luong' => 'required|numeric|min:0',
        ]);

        $now = now();
        $hienTai = DB::table('bang_luong_trainers')
            ->where('id_trainer', $data['id_trainer'])
            ->where('thang', $data['thang'])
            ->where('nam', $data['nam'])
            ->first();

        $payload = [
            'luong_co_ban' => (float) ($data['luong_co_ban'] ?? 0),
            'hoa_hong' => (float) ($data['hoa_hong'] ?? 0),
            'tien_cong_dang_ky' => (float) ($data['tien_cong_dang_ky'] ?? 0),
            'so_pt_gioi_thieu' => (int) ($data['so_pt_gioi_thieu'] ?? 0),
            'thuong_gioi_thieu' => (float) ($data['thuong_gioi_thieu'] ?? 0),
            'thuong_5_sao' => (float) ($data['thuong_5_sao'] ?? 0),
            'tien_phat' => (float) ($data['tien_phat'] ?? 0),
            'tong_luong' => (float) $data['tong_luong'],
            'trang_thai' => 'da_thanh_toan',
            'ngay_chot' => $hienTai->ngay_chot ?? $now,
            'ngay_thanh_toan' => $now,
            'updated_at' => $now,
        ];

        if ($hienTai) {
            DB::table('bang_luong_trainers')->where('id', $hienTai->id)->update($payload);
        } else {
            DB::table('bang_luong_trainers')->insert(array_merge($payload, [
                'id_trainer' => $data['id_trainer'],
                'thang' => $data['thang'],
                'nam' => $data['nam'],
                'created_at' => $now,
            ]));
        }

        // Gửi thông báo cho HLV biết đã nhận lương tháng
        if (!$hienTai || $hienTai->trang_thai !== 'da_thanh_toan') {
            ThongBao::create([
                'id_nguoi_nhan' => $data['id_trainer'],
                'vai_tro' => 'trainer',
                'loai' => 'success',
                'tieu_de' => "Đã chuyển khoản lương tháng {$data['thang']}/{$data['nam']}",
                'noi_dung' => 'Tổng thực lĩnh ' . number_format((float) $data['tong_luong'], 0, ',', '.') . ' đ đã được Admin xác nhận chuyển khoản.',
                'da_doc' => 0,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Đã xác nhận thanh toán lương thành công.',
            'data' => [
                'trang_thai' => 'da_thanh_toan',
                'ngay_thanh_toan' => $now->toDateTimeString(),
            ],
        ]);
    }

}
