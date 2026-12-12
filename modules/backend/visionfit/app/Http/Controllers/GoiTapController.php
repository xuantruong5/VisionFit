<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use App\Models\GoiTap;
use App\Models\GioiThieu;
use App\Models\Client;
use App\Models\KhuyenMai;
use App\Models\DangKyGoi;
use App\Models\Trainer;
use App\Models\DKChuongTrinh;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;
use Illuminate\Support\Str;

class GoiTapController extends Controller
{
    public function getAll()
    {
        $data = GoiTap::where('tinh_trang', 1)
            ->orderBy('gia', 'asc')
            ->get();

        foreach ($data as $goi) {
            $goi->mo_ta = array_values(array_filter(
                array_map('trim', preg_split('/[.!?]+/', $goi->mo_ta ?? ''))
            ));
        }

        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách gói tập thành công',
            'data' => $data
        ], 200);
    }

    public function searchTrainer(Request $request)
    {
        $noi_dung_tim_kiem = $request->noi_dung_tim_kiem;
        $data = Trainer::where('is_active', 1)
            ->where('is_block', 0)
            ->where('tinh_trang', 1)
            ->whereRaw('(ho_ten LIKE ? OR chuyen_mon LIKE ?)', [
                '%' . $noi_dung_tim_kiem . '%',
                '%' . $noi_dung_tim_kiem . '%'
            ])
            ->get();

        return response()->json([
            'status' => true,
            'message' => 'Lấy dữ liệu huấn luyện viên thành công',
            'data' => $data
        ]);
    }
    public function getTrainer()
    {
        $data = Trainer::where('is_active', 1)
            ->where('is_block', 0)
            ->where('tinh_trang', 1)
            ->select(
                'id',
                'ho_ten',
                'hinh_anh',
                'chuc_danh',
                'so_nam_kinh_nghiem',
                'chuyen_mon',
                'mo_ta',
                'kinh_nghiem_lam_viec',
                'qua_trinh_dao_tao',
                'chung_chi',
                'thanh_tuu',
                'tinh_trang',
                'id_phong_tap'
            )
            ->get();

        return response()->json([
            'status' => true,
            'message' => 'Lấy danh sách huấn luyện viên thành công',
            'data' => $data
        ]);
    }

    public function getRegistrationPreview(Request $request)
    {
        $request->validate([
            'id_goi_tap' => 'required|integer',
            'id_trainer' => 'nullable|integer',
        ]);
        // 1. Lấy hội viên đang đăng nhập
        $hoiVien = Auth::guard('sanctum')->user();
        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }
        // 2. Lấy thông tin gói tập
        $goiTap = GoiTap::find($request->id_goi_tap);
        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập.'
            ], 404);
        }
        if ($goiTap->tinh_trang != 1) {
            return response()->json([
                'success' => false,
                'message' => 'Gói tập hiện không còn hoạt động.'
            ], 422);
        }
        // 3. Lấy thông tin PT đã chọn
        $trainer = null;
        if ($request->filled('id_trainer')) {
            $trainer = Trainer::find($request->id_trainer);

            if (!$trainer) {
                return response()->json([
                    'success' => false,
                    'message' => 'Không tìm thấy huấn luyện viên.'
                ], 404);
            }
        }
        // 4. Kiểm tra gói tập có yêu cầu PT không
        // if ($goiTap->so_buoi_pt > 0 && !$trainer) {
        //     return response()->json([
        //         'success' => false,
        //         'message' => 'Gói tập này yêu cầu chọn huấn luyện viên.'
        //     ], 422);
        // }

        // 5. Lấy chương trình tập hiện tại của hội viên
        $chuongTrinh = DB::table('dang_ky_chuong_trinh as dkct')
            ->join('chuong_trinh_tap as ct', 'dkct.id_chuong_trinh', '=', 'ct.id')
            ->leftJoin('cap_do as cd', 'ct.id_cap_do', '=', 'cd.id')
            ->leftJoin('noi_tap as nt', 'dkct.id_noi_tap', '=', 'nt.id')
            ->where('dkct.id_hoi_vien', $hoiVien->id)
            ->where('dkct.tinh_trang', 1)
            ->select(
                'ct.id',
                'ct.ten_chuong_trinh',
                'ct.so_ngay',
                'ct.so_buoi_moi_tuan',
                'ct.anh_dai_dien',
                'cd.id as id_cap_do',
                'cd.ten_cap_do',
                'nt.id as id_noi_tap',
                'nt.ten_noi_tap'
            )
            ->latest('dkct.id')
            ->first();
        // 6. Trả dữ liệu
        return response()->json([
            'success' => true,
            'message' => 'Lấy thông tin đăng ký thành công.',
            'data' => [
                'hoi_vien' => [
                    'id' => $hoiVien->id,
                    'ho_ten' => $hoiVien->ho_ten,
                    'email' => $hoiVien->email,
                    'so_dien_thoai' => $hoiVien->so_dien_thoai,
                    'ngay_sinh' => $hoiVien->ngay_sinh ? \Carbon\Carbon::parse($hoiVien->ngay_sinh)->format('d/m/Y'): null,
                    'anh_dai_dien' => $hoiVien->anh_dai_dien,
                ],
                'goi_tap' => $goiTap,
                'trainer' => [
                    'id' => $trainer->id,
                    'ho_ten' => $trainer->ho_ten,
                    'so_dien_thoai' => $trainer->so_dien_thoai,
                    'anh_dai_dien' => $trainer->anh_dai_dien,
                    'chuc_danh' => $trainer->chuc_danh,
                    'kinh_nghiem' => $trainer->kinh_nghiem,
                ],
                'chuong_trinh_tap' => $chuongTrinh,
                'tong_tien' => $goiTap->gia,
            ]
        ]);
    }


    public function tinhKhuyenMai(Request $request)
    {
        $request->validate([
            'id_goi_tap' => 'required|integer',
            'ma_khuyen_mai' => 'nullable|string',
        ]);

        // 1. Lấy hội viên đang đăng nhập
        $hoiVien = auth('sanctum')->user();
        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy thông tin gói tập
        $goiTap = GoiTap::find($request->id_goi_tap);
        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập.'
            ], 404);
        }
        if ($goiTap->tinh_trang != 1) {
            return response()->json([
                'success' => false,
                'message' => 'Gói tập đã ngừng hoạt động, không thể áp dụng khuyến mãi.'
            ], 422);
        }

        $giaGoc = (float) $goiTap->gia;

        // 3. Đếm số lần đăng ký đã thanh toán thành công
        $soLanDaDangKy = DangKyGoi::where('id_hoi_vien', $hoiVien->id)
            ->where('is_thanh_toan', 1)
            ->count();

        // Lần đăng ký hiện tại
        $lanDangKy = $soLanDaDangKy + 1;

        $phanTramGiam = 0;
        $tienGiamKhuyenMai = 0;
        $tienGiamGioiThieu = 0;
        $tenKhuyenMai = null;
        $maKhuyenMai = $request->ma_khuyen_mai;

        // 4. Xử lý khuyến mãi theo số lần đăng ký
        if ($lanDangKy == 2) {
            $phanTramGiam = 5;
        } elseif ($lanDangKy >= 3) {
            $phanTramGiam = 10;
        }

        // 5. Xử lý mã khuyến mãi
        if ($maKhuyenMai) {

            // Chỉ lần đăng ký đầu tiên mới được sử dụng mã
            if ($lanDangKy > 1) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã khuyến mãi chỉ áp dụng cho lần đăng ký đầu tiên.',
                ], 422);
            }

            $khuyenMai = KhuyenMai::where('ma_khuyen_mai', $maKhuyenMai)
                ->where('tinh_trang', 1)
                ->first();
            if (!$khuyenMai) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã khuyến mãi không tồn tại hoặc đã ngừng hoạt động.',
                ], 422);
            }
            // Kiểm tra số lượt sử dụng còn lại
            if (
                $khuyenMai->so_luong !== null &&
                $khuyenMai->da_su_dung >= $khuyenMai->so_luong
            ) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã khuyến mãi đã hết lượt sử dụng.',
                ], 422);
            }


            // Kiểm tra thời gian
            $homNay = Carbon::today();

            if (
                ($khuyenMai->ngay_bat_dau && $homNay->lt(Carbon::parse($khuyenMai->ngay_bat_dau)->startOfDay())) ||
                ($khuyenMai->ngay_ket_thuc && $homNay->gt(Carbon::parse($khuyenMai->ngay_ket_thuc)->endOfDay()))
            ) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã khuyến mãi chưa đến ngày áp dụng hoặc đã hết hạn.',
                ], 422);
            }

            // Kiểm tra gói tập được áp dụng
            if (
                $khuyenMai->id_goi_tap &&
                $khuyenMai->id_goi_tap != $goiTap->id
            ) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã khuyến mãi không áp dụng cho gói tập này.',
                ], 422);
            }

            // Kiểm tra số lần đăng ký được áp dụng
            if (
                ($khuyenMai->lan_dang_ky_tu !== null &&
                    $lanDangKy < $khuyenMai->lan_dang_ky_tu) ||
                ($khuyenMai->lan_dang_ky_den !== null &&
                    $lanDangKy > $khuyenMai->lan_dang_ky_den)
            ) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã khuyến mãi không áp dụng cho lần đăng ký này.',
                ], 422);
            }

            // Tính tiền giảm theo loại khuyến mãi
            if ($khuyenMai->loai_giam == 'phan_tram') {
                $phanTramGiam = (float) $khuyenMai->gia_tri_giam;
                $tienGiamKhuyenMai = $giaGoc * $phanTramGiam / 100;
            } elseif ($khuyenMai->loai_giam == 'tien_mat') {
                $tienGiamKhuyenMai = (float) $khuyenMai->gia_tri_giam;
            } else {
                return response()->json([
                    'success' => false,
                    'message' => 'Loại giảm giá không hợp lệ.',
                ], 422);
            }

            $tenKhuyenMai = $khuyenMai->ten_khuyen_mai;

        } else {
            // Không nhập mã: tính giảm theo số lần đăng ký
            $tienGiamKhuyenMai = $giaGoc * $phanTramGiam / 100;
        }




        // 6. Kiểm tra ưu đãi giới thiệu
        // Chỉ áp dụng từ lần đăng ký thứ 2 trở đi
        // if ($lanDangKy >= 2) {
        //     $gioiThieu = GioiThieu::where('id_hoi_vien_duoc_gioi_thieu', $hoiVien->id)
        //         ->where('tinh_trang', 1)
        //         ->first();
        //     if ($gioiThieu) {
        //         // Số tiền B được giảm khi đăng ký
        //         $tienGiamGioiThieu = (float) $gioiThieu->thuong_nguoi_duoc_gioi_thieu;
        //     }
        // }


        // 6. Kiểm tra tiền thưởng giới thiệu của A kể cả đăng ký lần đầu 
        $tienGiamGioiThieu = 0;
        $idGioiThieu = null;
        $gioiThieu = GioiThieu::where('id_nguoi_gioi_thieu', $hoiVien->id)
            ->where('tinh_trang', 1)
            ->where('da_su_dung', 0)
            ->where('thuong_nguoi_gioi_thieu', '>', 0)
            ->orderBy('id', 'asc')
            ->first();

        if ($gioiThieu) {
            $tienGiamGioiThieu = (float) $gioiThieu->thuong_nguoi_gioi_thieu;
            $idGioiThieu = $gioiThieu->id;
        } else {
            $idGioiThieu = null;
        }
        // 7. Tổng tiền giảm
        $tongTienGiam = $tienGiamKhuyenMai + $tienGiamGioiThieu;
        // Không cho giảm vượt quá giá gói tập
        $tongTienGiam = min($giaGoc, $tongTienGiam);
        // 8. Tổng tiền phải thanh toán
        $tongTien = $giaGoc - $tongTienGiam;

        return response()->json([
            'success' => true,
            'message' => 'Tính khuyến mãi thành công.',
            'data' => [
                'id_hoi_vien' => $hoiVien->id,
                'id_goi_tap' => $goiTap->id,
                'lan_dang_ky' => $lanDangKy,

                'gia_goc' => round($giaGoc),
                'ten_khuyen_mai' => $tenKhuyenMai,
                'ma_khuyen_mai' => $maKhuyenMai,

                'phan_tram_giam' => $phanTramGiam,
                'tien_giam_khuyen_mai' => round($tienGiamKhuyenMai),
                'tien_giam_gioi_thieu' => round($tienGiamGioiThieu),
                'id_gioi_thieu' => $idGioiThieu,

                'tong_tien_giam' => round($tongTienGiam),
                'tong_tien' => round($tongTien),
            ],
        ]);
    }


    public function luuMaGioiThieu(Request $request)
    {
        $request->validate([
            'ma_gioi_thieu' => 'required|string',
            'id_goi_tap' => 'required|integer',
        ]);

        // 1. Lấy hội viên B đang đăng nhập
        $hoiVien = auth('sanctum')->user();

        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Chuẩn hóa mã giới thiệu
        $maGioiThieu = strtoupper(trim($request->ma_gioi_thieu));

        // 3. Tìm gói tập
        $goiTap = GoiTap::find($request->id_goi_tap);

        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập.'
            ], 404);
        }
        // 4. Tìm người giới thiệu và kiểm tra tài khoản bị khóa
        $nguoiGioiThieu = Client::where( 'ma_gioi_thieu', $maGioiThieu)->first();
        if (!$nguoiGioiThieu) {
            return response()->json([
                'success' => false,
                'message' => 'Mã giới thiệu không tồn tại.'
            ], 422);
        }
        // Kiểm tra tài khoản đã kích hoạt chưa
        if ($nguoiGioiThieu->is_active != 1) {
            return response()->json([
                'success' => false,
                'message' => 'Tài khoản người giới thiệu chưa được kích hoạt hoặc đã ngừng hoạt động.'
            ], 422);
        }
        // Kiểm tra tài khoản có bị khóa không
        if ($nguoiGioiThieu->is_block == 1) {
            return response()->json([
                'success' => false,
                'message' => 'Tài khoản người giới thiệu đã bị khóa, không thể sử dụng mã giới thiệu này.'
            ], 422);
        }
        // 5. Không cho tự nhập mã của mình
        if ($nguoiGioiThieu->id == $hoiVien->id) {
            return response()->json([
                'success' => false,
                'message' => 'Bạn không thể nhập mã giới thiệu của chính mình.'
            ], 422);
        }

        // 6. Tìm bản ghi giới thiệu cũ
        $gioiThieuCu = GioiThieu::where(
            'id_hoi_vien_duoc_gioi_thieu',
            $hoiVien->id
        )->first();

        // 7. Nếu đã thanh toán thành công thì không cho đổi
        if ($gioiThieuCu && $gioiThieuCu->tinh_trang == 1) {
            return response()->json([
                'success' => false,
                'message' => 'Bạn đã thanh toán thành công, không thể thay đổi mã giới thiệu.'
            ], 422);
        }

        // 8. Tính tiền thưởng theo gói tập
        $tienThuong = match ((int) $goiTap->id) {
            1 => 10000,
            2 => 15000,
            3 => 30000,
            4 => 50000,
            default => 0,
        };

        // 9. Nếu đã có bản ghi thì cập nhật
        if ($gioiThieuCu) {

            $gioiThieuCu->update([
                'id_nguoi_gioi_thieu' => $nguoiGioiThieu->id,
                'ma_gioi_thieu' => $maGioiThieu,
                'tinh_trang' => 0,
                'thuong_nguoi_gioi_thieu' => $tienThuong,
                'thuong_nguoi_duoc_gioi_thieu' => 0,
            ]);

            $gioiThieu = $gioiThieuCu->fresh();

        } else {

            // Chưa có thì tạo mới
            $gioiThieu = GioiThieu::create([
                'id_nguoi_gioi_thieu' => $nguoiGioiThieu->id,
                'id_hoi_vien_duoc_gioi_thieu' => $hoiVien->id,
                'ma_gioi_thieu' => $maGioiThieu,
                'tinh_trang' => 0,
                'thuong_nguoi_gioi_thieu' => $tienThuong,
                'thuong_nguoi_duoc_gioi_thieu' => 0,
            ]);
        }

        // 10. Trả kết quả
        return response()->json([
            'success' => true,
            'message' => 'Lưu mã giới thiệu thành công. Đang chờ thanh toán.',
            'data' => [
                'id_gioi_thieu' => $gioiThieu->id,
                'id_goi_tap' => $goiTap->id,
                'ten_goi_tap' => $goiTap->ten_goi_tap,
                'ma_gioi_thieu' => $maGioiThieu,
                'thuong_nguoi_gioi_thieu' => $tienThuong,
                'thuong_nguoi_duoc_gioi_thieu' => 0,
                'tinh_trang' => $gioiThieu->tinh_trang,
                'ten_nguoi_gioi_thieu' => $nguoiGioiThieu->ho_ten,
            ],
        ]);
    }

    public function thongTinGioiThieu()
    {
        $hoiVien = auth('sanctum')->user();
        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }
        $gioiThieu = GioiThieu::where('id_hoi_vien_duoc_gioi_thieu', $hoiVien->id)
            ->where('tinh_trang', 0)
            ->latest('id')
            ->first();
        if (!$gioiThieu) {
            return response()->json([
                'success' => true,
                'data' => null,
            ]);
        }
        $nguoiGioiThieu = Client::find($gioiThieu->id_nguoi_gioi_thieu);
        return response()->json([
            'success' => true,
            'data' => [
                'ma_gioi_thieu' => $gioiThieu->ma_gioi_thieu,
                'ten_nguoi_gioi_thieu' => $nguoiGioiThieu->ho_ten ?? '',
            ],
        ]);
    }

    /* ========== ADMIN: QUẢN LÝ GÓI TẬP ========== */

    // 1. Lấy danh sách và tìm kiếm
    public function danhSachGoiTapAdmin(Request $request)
    {
        $query = GoiTap::leftJoin( DB::raw('(SELECT id_goi_tap, COUNT(*) as tong_so_da_ban   
            FROM chi_tiet_dang_ky_goi 
            GROUP BY id_goi_tap) as ct'),
            'goi_tap.id','=', 'ct.id_goi_tap')
        ->select(  'goi_tap.*', DB::raw('COALESCE(ct.tong_so_da_ban, 0) as tong_so_da_ban'));

        if ($request->keyword) {
            $query->where('goi_tap.ten_goi_tap', 'LIKE', '%' . $request->keyword . '%');
        }

        return response()->json([
            'success' => true,
            'data' => $query->orderByDesc('goi_tap.id')->get()
        ]);
    }

    public function timKiemGoiTapAdmin(Request $request)
    {
        return $this->danhSachGoiTapAdmin($request);
    }

    // 2. Thêm gói tập
    public function themMoiGoiTapAdmin(Request $request)
    {
        $data = $request->validate([
            'ten_goi_tap' => 'required|string',
            'gia' => 'required|numeric|min:0',
            'thoi_han_ngay' => 'required|integer|min:1',
            'so_buoi' => 'nullable|integer|min:0',
            'so_buoi_pt' => 'nullable|integer|min:0',
            'co_ai' => 'nullable|boolean',
            'co_trainer_review' => 'nullable|boolean',
            'mo_ta' => 'nullable|string',
            'hinh_anh' => 'nullable|string',
        ]);

        $data['ma_goi_tap'] = 'GT' . strtoupper(Str::random(6));
        $data['id_phong_tap'] = $request->id_phong_tap ?? 1;
        $data['thoi_han_mua'] = $request->thoi_han_ngay;
        $data['thoi_han_tang'] = $request->thoi_han_tang ?? 0;
        $data['tinh_trang'] = 1;

        $goiTap = GoiTap::create($data);

        return response()->json([
            'success' => true,
            'message' => 'Thêm gói tập thành công',
            'data' => $goiTap
        ], 201);
    }

    // 3. Xem chi tiết
    public function chiTietGoiTapAdmin($id)
    {
        $goiTap = GoiTap::find($id);

        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập'
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data' => $goiTap
        ]);
    }

    // 4. Cập nhật gói tập
    public function capNhatGoiTapAdmin(Request $request, $id)
    {
        $goiTap = GoiTap::find($id);

        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập'
            ], 404);
        }

        $data = $request->validate([
            'ten_goi_tap' => 'sometimes|string',
            'gia' => 'sometimes|numeric|min:0',
            'thoi_han_ngay' => 'sometimes|integer|min:1',
            'thoi_han_mua' => 'sometimes|integer|min:1',
            'thoi_han_tang' => 'sometimes|integer|min:0',
            'so_buoi' => 'sometimes|integer|min:0',
            'so_buoi_pt' => 'sometimes|integer|min:0',
            'co_ai' => 'sometimes|boolean',
            'co_trainer_review' => 'sometimes|boolean',
            'mo_ta' => 'sometimes|nullable|string',
            'hinh_anh' => 'sometimes|nullable|string',
        ]);

        $goiTap->update($data);

        return response()->json([
            'success' => true,
            'message' => 'Cập nhật gói tập thành công',
            'data' => $goiTap->fresh()
        ]);
    }

    // 5. Xóa gói tập
    public function xoaGoiTapAdmin($id)
    {
        $goiTap = GoiTap::find($id);

        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập'
            ], 404);
        }

        $goiTap->update(['tinh_trang' => 0]);

        return response()->json([
            'success' => true,
            'message' => 'Đã ngừng bán gói tập'
        ]);
    }

    // 6. Thay đổi trạng thái
    public function doiTrangThaiGoiTapAdmin($id)
    {
        $goiTap = GoiTap::find($id);

        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói tập'
            ], 404);
        }

        $goiTap->update([
            'tinh_trang' => $goiTap->tinh_trang == 1 ? 0 : 1
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Thay đổi trạng thái thành công',
            'data' => $goiTap
        ]);
    }
}