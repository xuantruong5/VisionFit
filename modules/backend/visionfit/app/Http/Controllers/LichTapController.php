<?php

namespace App\Http\Controllers;
use App\Http\Requests\Client\DoiLich\UpdateLichRequest;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use App\Models\ThongBao;
use App\Services\FirebaseService;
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
        $chiTiet = ChiTietDangKyGoi::join( 'dang_ky_goi', 'chi_tiet_dang_ky_goi.id_dang_ky_goi', '=','dang_ky_goi.id' )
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

        if (
            $buoiTap->ngay_tap == $ngayMoi &&
            substr($buoiTap->gio_bat_dau, 0, 5) == substr($gioBatDauMoi, 0, 5) &&
            substr($buoiTap->gio_ket_thuc, 0, 5) == substr($gioKetThucMoi, 0, 5)
        ) {
            return response()->json([
                'success' => true,
                'message' => 'Lịch PT đã được đổi trước đó.',
            ]);
        }
        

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


    public function getLichBan()
    {
        // 1. Lấy Trainer đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy lịch bận của Trainer
        $lichBan = BuoiTapPT::where('id_trainer', $trainer->id)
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

        // 3. Trả kết quả
        return response()->json([
            'success' => true,
            'message' => 'Lấy lịch bận của Trainer thành công.',
            'data' => [
                'id_trainer' => $trainer->id,
                'lich_ban' => $lichBan
            ]
        ]);
    }

    public function doiLich(UpdateLichRequest $request, FirebaseService $firebase)
    {
        // 1. Lấy Trainer đăng nhập
        $trainer = Auth::guard('sanctum')->user();
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy buổi tập PT của Trainer
        $buoiTap = DB::table('buoi_tap_pt')
            ->where('id', $request->id_buoi_tap_pt)
            ->where('id_trainer', $trainer->id)
            ->first();

        if (!$buoiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy buổi tập PT của bạn.'
            ], 404);
        }

        // 3. Chỉ được dời lịch đã xác nhận
        if ($buoiTap->tinh_trang != 2) {
            return response()->json([
                'success' => false,
                'message' => 'Chỉ được dời lịch của buổi tập đã xác nhận.'
            ], 400);
        }

        // 4. Lấy thông tin lịch mới
        $ngayMoi = $request->ngay_tap;
        $gioBatDauMoi = $request->gio_bat_dau;
        $gioKetThucMoi = $request->gio_ket_thuc;
        // Kiểm tra request đổi lịch trùng lặp
        if (
            $buoiTap->ngay_tap == $ngayMoi &&
            substr($buoiTap->gio_bat_dau, 0, 5) == substr($gioBatDauMoi, 0, 5) &&
            substr($buoiTap->gio_ket_thuc, 0, 5) == substr($gioKetThucMoi, 0, 5)
        ) {
            return response()->json([
                'success' => true,
                'message' => 'Lịch PT đã được dời trước đó.',
            ]);
        }

        // Kiểm tra ngày không được trong quá khứ
        if ($ngayMoi < now()->toDateString()) {
            return response()->json([
                'success' => false,
                'message' => 'Ngày dời lịch không được nằm trong quá khứ.'
            ], 400);
        }

        // Kiểm tra giờ bắt đầu và kết thúc
        $batDau = strtotime($gioBatDauMoi);
        $ketThuc = strtotime($gioKetThucMoi);

        if ($ketThuc <= $batDau) {
            return response()->json([
                'success' => false,
                'message' => 'Giờ kết thúc phải sau giờ bắt đầu.'
            ], 400);
        }

        // Kiểm tra thời lượng từ 60 đến 90 phút
        $thoiLuong = $ketThuc - $batDau;

        if ($thoiLuong < 3600 || $thoiLuong > 5400) {
            return response()->json([
                'success' => false,
                'message' => 'Thời lượng mỗi buổi tập PT phải từ 60 đến tối đa 90 phút.'
            ], 400);
        }

        // Nếu là hôm nay thì giờ bắt đầu phải lớn hơn thời điểm hiện tại
        if (
            $ngayMoi == now()->toDateString() &&
            $batDau <= strtotime(now()->format('H:i:s'))
        ) {
            return response()->json([
                'success' => false,
                'message' => 'Thời gian bạn chọn đã qua, vui lòng chọn khung giờ khác.'
            ], 400);
        }

        // 5. Kiểm tra Trainer có lịch PT khác bị trùng không
        $trainerBan = DB::table('buoi_tap_pt')
            ->where('id_trainer', $trainer->id)
            ->where('ngay_tap', $ngayMoi)
            ->where('tinh_trang', 2)
            ->where('id', '!=', $buoiTap->id)
            ->where('gio_bat_dau', '<', $gioKetThucMoi)
            ->where('gio_ket_thuc', '>', $gioBatDauMoi)
            ->exists();

        if ($trainerBan) {
            return response()->json([
                'success' => false,
                'message' => 'Bạn đã có lịch PT khác trong khung giờ này.'
            ], 400);
        }

        // 6. Kiểm tra Hội viên có lịch PT khác bị trùng không
        $hoiVienBan = DB::table('buoi_tap_pt')
            ->where('id_hoi_vien', $buoiTap->id_hoi_vien)
            ->where('ngay_tap', $ngayMoi)
            ->where('tinh_trang', 2)
            ->where('id', '!=', $buoiTap->id)
            ->where('gio_bat_dau', '<', $gioKetThucMoi)
            ->where('gio_ket_thuc', '>', $gioBatDauMoi)
            ->exists();

        if ($hoiVienBan) {
            return response()->json([
                'success' => false,
                'message' => 'Hội viên đã có lịch tập khác trong khung giờ này.'
            ], 400);
        }

        // 7. Cập nhật lịch PT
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

        // 8. Gửi thông báo cho Hội viên
        ThongBao::create([
            'id_nguoi_nhan' => $buoiTap->id_hoi_vien,
            'vai_tro' => 'hoi_vien',
            'loai' => 'doi_lich_pt',
            'tieu_de' => 'Huấn luyện viên đã dời lịch PT',
            'noi_dung' => 'Huấn luyện viên ' . $trainer->name .
                ' đã dời lịch PT của bạn sang ngày ' . $ngayMoi .
                ' từ ' . $gioBatDauMoi . ' đến ' . $gioKetThucMoi .
                '. Vui lòng kiểm tra lịch tập của bạn.' .
                ' [BUOI_TAP_PT:' . $buoiTap->id . ']',
            'da_doc' => 0,
        ]);
        // 9. Gửi thông báo Firebase đến thiết bị của hội viên
        $devices = DB::table('device_tokens')
            ->where('user_id', $buoiTap->id_hoi_vien)
            ->where('role', 'hoi_vien')
            ->get();

        foreach ($devices as $device) {
            $firebase->sendToDevice(
                $device->fcm_token,
                'Huấn luyện viên đã dời lịch PT',
                'Lịch PT của bạn đã được dời sang ngày ' . $ngayMoi .
                ' từ ' . $gioBatDauMoi . ' đến ' . $gioKetThucMoi . '.',
                [
                    'type' => 'doi_lich_pt',
                    'id_buoi_tap_pt' => (string) $buoiTap->id,
                ]
            );
        }

        return response()->json([
            'success' => true,
            'message' => 'Dời lịch PT thành công. Hội viên đã được thông báo.',
        ]);
    }





}
