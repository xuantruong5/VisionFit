<?php

namespace App\Http\Controllers;
use App\Http\Requests\Admin\TinhBangLuongRequest;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Trainer;
use Illuminate\Support\Facades\DB;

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
        $danhSachLuong = [];
        $i = 0;
        while ($i < count($trainers)) {
            $trainer = $trainers[$i];
            $luongCoBan = $luongCoBanMacDinh;
            $hoaHong = 0;
            $tienCongDangKy = 0;
            $thuongGioiThieu = 0;
            $j = 0;
            while ($j < count($dangKy)) {
                $dk = $dangKy[$j];
                // PT trực tiếp đăng ký gói cho hội viên: 10%
                if (
                    $dk->nguon_dang_ky == 'trainer'
                    && $dk->id_trainer_dang_ky == $trainer->id
                ) {
                    $hoaHong += $dk->gia * $phanTramTrainer / 100;
                    $maGoi = strtoupper(trim($dk->ma_goi_tap));
                    $tienCongDangKy += $mucTien[$maGoi] ?? 0;
                }
                // Hội viên tự đăng ký, có PT phụ trách: 5%
                else if (
                    $dk->nguon_dang_ky == 'member'
                    && $dk->id_trainer == $trainer->id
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

}
