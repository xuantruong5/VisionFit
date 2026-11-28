<?php

namespace App\Http\Controllers;
use App\Http\Requests\Client\DoiLich\UpdateLichRequest;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use App\Models\ThongBao;

use App\Models\ChiTietDangKyGoi;
use App\Models\BuoiTapPT;


class LichTapController extends Controller
{
    public function getLichBanTrainer()
    {
        // 1. Lấy hội viên đang đăng nhập
        $hoiVien = Auth::guard('sanctum')->user();

        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy Trainer của hội viên thông qua bảng đăng ký gói
        $chiTiet = ChiTietDangKyGoi::join(
                'dang_ky_goi',
                'chi_tiet_dang_ky_goi.id_dang_ky_goi',
                '=',
                'dang_ky_goi.id'
            )
            ->where('dang_ky_goi.id_hoi_vien', $hoiVien->id)
            ->where('dang_ky_goi.is_thanh_toan', 1)
            ->whereNotNull('chi_tiet_dang_ky_goi.id_trainer')
            ->whereIn('chi_tiet_dang_ky_goi.tinh_trang', [1, 2])
            ->select('chi_tiet_dang_ky_goi.*')
            ->first();

        if (!$chiTiet) {
            return response()->json([
                'success' => false,
                'message' => 'Bạn chưa có Trainer.'
            ], 404);
        }

        // 3. Lấy lịch bận của Trainer
        $lichBan = BuoiTapPT::where('id_trainer', $chiTiet->id_trainer)
            ->whereIn('tinh_trang', [
                BuoiTapPT::TINH_TRANG_CHO_XAC_NHAN,
                BuoiTapPT::TINH_TRANG_DA_XAC_NHAN,
            ])
            ->orderBy('ngay_tap')
            ->orderBy('gio_bat_dau')
            ->get([
                'id',
                'ngay_tap',
                'gio_bat_dau',
                'gio_ket_thuc',
                'tinh_trang'
            ]);

        // 4. Trả kết quả
        return response()->json([
            'success' => true,
            'message' => 'Lấy lịch bận của Trainer thành công.',
            'data' => [
                'id_trainer' => $chiTiet->id_trainer,
                'lich_ban' => $lichBan
            ]
        ]);
    }
    
    

    public function doiLichPT(UpdateLichRequest $request)
    {
        // 1. Lấy hội viên đăng nhập
        $hoiVien = Auth::guard('sanctum')->user();
        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }
        // 2. Lấy buổi tập cần đổi
        $buoiTap = DB::table('buoi_tap_pt')
            ->where('id', $request->id_buoi_tap_pt)
            ->where('id_hoi_vien', $hoiVien->id)
            ->first();
        if (!$buoiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy buổi tập của bạn.'
            ], 404);
        }
        // 3. Chỉ được đổi lịch đã xác nhận
        if ($buoiTap->tinh_trang != 2) {
            return response()->json([
                'success' => false,
                'message' => 'Chỉ được đổi lịch của buổi tập đã xác nhận.'
            ], 400);
        }
        // 4. Lấy thông tin lịch mới từ Request
        $ngayMoi = $request->ngay_tap;
        $gioBatDauMoi = $request->gio_bat_dau;
        $gioKetThucMoi = $request->gio_ket_thuc;

        $batDau = strtotime($gioBatDauMoi);
        $ketThuc = strtotime($gioKetThucMoi);

        $thoiLuong = $ketThuc - $batDau;

        if ($thoiLuong < 3600 || $thoiLuong > 5400) {
            return response()->json([
                'success' => false,
                'message' => 'Thời lượng mỗi buổi tập PT phải từ 60 đến tối đa 90 phút.'
            ], 400);
        }

        // 5. Kiểm tra Trainer có lịch khác bị trùng không
        $trainerBan = DB::table('buoi_tap_pt')
            ->where('id_trainer', $buoiTap->id_trainer)
            ->where('ngay_tap', $ngayMoi)
            ->whereIn('tinh_trang', [2])
            ->where('id', '!=', $buoiTap->id)
            ->where('gio_bat_dau', '<', $gioKetThucMoi)
            ->where('gio_ket_thuc', '>', $gioBatDauMoi)
            ->exists();

        if ($trainerBan) {
            return response()->json([
                'success' => false,
                'message' => 'Huấn luyện viên đã bận trong khung giờ này.'
            ], 400);
        }

        // 6. Kiểm tra hội viên có lịch PT khác bị trùng không
        $hoiVienBan = DB::table('buoi_tap_pt')
            ->where('id_hoi_vien', $hoiVien->id)
            ->where('ngay_tap', $ngayMoi)
            ->whereIn('tinh_trang', [2])
            // ->where('id', '!=', $buoiTap->id)
            ->where('gio_bat_dau', '<', $gioKetThucMoi)
            ->where('gio_ket_thuc', '>', $gioBatDauMoi)
            ->exists();

        if ($hoiVienBan) {
            return response()->json([
                'success' => false,
                'message' => 'Bạn đã có lịch tập khác trong khung giờ này.'
            ], 400);
        }

        // 7. Cập nhật trực tiếp lịch tập
        DB::table('buoi_tap_pt')
            ->where('id', $buoiTap->id)
            ->update([
                'ngay_tap' => $ngayMoi,
                'gio_bat_dau' => $gioBatDauMoi,
                'gio_ket_thuc' => $gioKetThucMoi,
                'ghi_chu' => $request->ghi_chu,
                'tinh_trang' => 2,
                'updated_at' => now(),
            ]);
        // Gửi thông báo cho Trainer
        ThongBao::create([
            'id_nguoi_nhan' => $buoiTap->id_trainer,
            'vai_tro' => 'trainer',
            'loai' => 'doi_lich_pt',
            'tieu_de' => 'Yêu cầu đổi lịch tập',
            'noi_dung' => 'Hội viên ' . $hoiVien->name .
                ' đã gửi yêu cầu đổi lịch PT vào ngày ' . $ngayMoi .
                ' từ ' . $gioBatDauMoi . ' đến ' . $gioKetThucMoi .
                '. Vui lòng kiểm tra ' .
                ' [BUOI_TAP_PT:' . $buoiTap->id . ']',
            'da_doc' => 0,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Đổi lịch tập PT thành công. Lịch bạn đã đổi sẽ được gửi đến huấn luyện viên .'
        ]);
    }



}
