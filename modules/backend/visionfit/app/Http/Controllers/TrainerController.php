<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;
use App\Http\Requests\Traines\StoreRequest;
use App\Http\Requests\Traines\TaoLichPTRequest;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use App\Models\Trainer;
use App\Models\BuoiTapPT;
use App\Models\BuoiTap;
use Carbon\Carbon;
use App\Models\ThongBao;
use App\Jobs\SendMailJob;
use App\Models\Admin;
use App\Models\Client;
class TrainerController extends Controller
{
    public function checkMaPT(Request $request)
    {
        $trainer = Trainer::where('ma_gioi_thieu', $request->ma_gioi_thieu)
            ->first();

        if (!$trainer) {
            return response()->json([
                'status' => false,
                'message' => 'Mã PT không tồn tại',
            ]);
        }
        if ($trainer->tinh_trang != Trainer::DANGHOATDONG) {
            return response()->json([
                'status' => false,
                'message' => 'Mã PT hiện không hoạt động',
            ]);
        }
        if ($trainer->is_block == Trainer::DAKHOA) {
            return response()->json([
                'status' => false,
                'message' => 'Mã PT hiện đang bị khóa',
            ]);
        }
        return response()->json([
            'status' => true,
            'message' => 'Mã PT hợp lệ',
        ]);
    }

    public function loginTrainer(Request $request)
    {
        $check = Auth::guard('trainer')->attempt([
            'email' => $request->email,
            'password' => $request->password
        ]);
        if($check){
            $nhanVien = Auth::guard('trainer')->user();
            if ($nhanVien->is_block == 1) {
                Auth::guard('trainer')->logout();

                return response()->json([
                    'status' => false,
                    'message' => 'Tài khoản của bạn đã bị khóa!'
                ], 403);
            }
            if($nhanVien->is_active == 0){
                return response()->json([
                    'status' => false,
                    'message' => 'Tài khoản chưa được kích hoạt. Vui lòng kiểm tra email để kích hoạt tài khoạn',
                ]);
            }
           
            return response()->json([
                'status' => true,
                'message' => 'Đăng nhập thành công',
                'token' => $nhanVien->createToken('token_trainer')->plainTextToken,

            ]);
        }else {
            return response()->json([
                'status' => false,
                'message' => 'Tài khoản hoặc mật khẩu không đúng'
            ]);
        }
    }
    public function checkTokenTrainer()
    {
        $trainer = Auth::guard('sanctum')->user();
        if ($trainer && $trainer instanceof \App\Models\Trainer) {
            if ($trainer->tinh_trang == Trainer::DANGHI) {
                return response()->json([
                    'status' => false,
                    'message' => 'Tài khoản của bạn hiện không hoạt động!',
                ]);
            }
            if ($trainer->is_block == Trainer::DAKHOA) {
                return response()->json([
                    'status' => false,
                    'message' => 'Tài khoản của bạn đã bị khóa!',
                ]);
            }
            return response()->json([
                'status' => true,
                'message' => 'Token hợp lệ',
                'ho_ten' => $trainer->ho_ten,
                'email' => $trainer->email,
                'hinh_anh' => self::formatAvatar($trainer->hinh_anh, $trainer->gioi_tinh ?? 0),
                'so_dien_thoai' => $trainer->so_dien_thoai,
                'ma_gioi_thieu' => $trainer->ma_gioi_thieu ?: ('PT' . str_pad($trainer->id, 6, '0', STR_PAD_LEFT)),
            ]);

        } else {
            return response()->json([
                'status' => false,
                'message' => 'Bạn cần đăng nhập hệ thống!',
            ], 401);
        }
    }

    public function logoutTrainer()
    {
        $user = Auth::guard('sanctum')->user();
        if ($user && $user->currentAccessToken()) {
            DB::table('personal_access_tokens')
                ->where('id', $user->currentAccessToken()->id)
                ->delete();
            return response()->json([
                'status'  => true,
                'message' => "Đăng xuất thành công",
            ]);
        }
        else {
            return response()->json([
                'status'  => false,
                'message' => "Có lỗi xảy ra",
            ]);
        }
    }
    public function dangKy(StoreRequest $request)
    {
        // 1. Lấy dữ liệu đã validate
        $data = $request->validated();
        // 2. Kiểm tra mã giới thiệu
        $trainerGioiThieu = null;

        if (!empty($data['ma_gioi_thieu'])) {
            $trainerGioiThieu = Trainer::where( 'ma_gioi_thieu',  $data['ma_gioi_thieu'] )
                ->where('is_active', Trainer::DAKICHHOAT)
                ->where('is_verified', 1)
                ->where('is_block', Trainer::KHONGKHOA)
                ->where('tinh_trang', Trainer::DANGHOATDONG)
                ->first();

            if (!$trainerGioiThieu) {
                return response()->json([
                    'success' => false,
                    'message' => 'Mã giới thiệu không hợp lệ hoặc Trainer giới thiệu không còn hoạt động.',
                ], 422);
            }
        }

        $cv = $request->file('cv')->store('cv-trainers', 'public');

        // 3. Tạo tài khoản ứng tuyển Trainer
        $trainer = Trainer::create([
            'ho_ten' => $data['ho_ten'],
            'email' => $data['email'],
            'password' => Hash::make($data['password']),
            'so_dien_thoai' => $data['so_dien_thoai'] ?? null,
            'ngay_sinh' => $data['ngay_sinh'] ?? null,
            'gioi_tinh' => $data['gioi_tinh'] ?? 0,
            // Thông tin người giới thiệu
            'id_trainer_gioi_thieu' => $trainerGioiThieu ? $trainerGioiThieu->id : null,

            'cv' => $cv,

            // Chưa được cấp mã giới thiệu
            'ma_gioi_thieu' => null,
            // Trạng thái tuyển dụng
            'trang_thai_tuyen_dung' => Trainer::CHOLIENHE,
            'ngay_phong_van' => null,
            // Trạng thái xác minh và tài khoản
            'is_verified' => 0,
            'is_active' => Trainer::CHUAKICHHOAT_TK,
            'is_block' => Trainer::KHONGKHOA,
            // Trạng thái làm việc
            'tinh_trang' => Trainer::CHUAKICHHOAT,
        ]);
        // 4. Gửi thông báo cho tất cả Admin đang hoạt động
        $admins = Admin::where('tinh_trang', 1)->get();

        foreach ($admins as $admin) {
            ThongBao::create([
                'id_nguoi_nhan' => $admin->id,
                'vai_tro' => 'admin',
                'loai' => 'success',
                'tieu_de' => 'Trainer mới ứng tuyển',
                'noi_dung' => 'Trainer ' . $trainer->ho_ten .
                            ' vừa gửi hồ sơ ứng tuyển Huấn Luyện Viên bằng email ' .
                            $trainer->email,
                'da_doc' => 0,
            ]);
        }

       // 5. Gửi email xác nhận ứng tuyển Trainer kèm CV
        SendMailJob::dispatch(
            [
                'ho_ten' => $trainer->ho_ten,
                'email' => $trainer->email,
                'so_dien_thoai' => $trainer->so_dien_thoai,
                'cv' => $cv,
            ],
            'trainer_dang_ky_thanh_cong',
            '[VisionFit] Xác nhận tiếp nhận hồ sơ ứng tuyển Huấn Luyện Viên',
            $trainer->email
        );

        // 5. Trả kết quả
        return response()->json([
            'success' => true,
            'message' => 'Đăng ký ứng tuyển Trainer thành công. Vui lòng chờ Admin liên hệ.',
            'data' => [
                'id' => $trainer->id,
                'ho_ten' => $trainer->ho_ten,
                'email' => $trainer->email,
                'so_dien_thoai' => $trainer->so_dien_thoai,
                'cv' => $trainer->cv,
                'id_trainer_gioi_thieu' => $trainer->id_trainer_gioi_thieu,
                'trang_thai_tuyen_dung' => $trainer->trang_thai_tuyen_dung,
                'ngay_phong_van' => $trainer->ngay_phong_van,
                'is_verified' => $trainer->is_verified,
                'is_active' => $trainer->is_active,
                'tinh_trang' => $trainer->tinh_trang,
            ],
        ], 201);
    }

    
    public function getMembers(Request $request)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }
        // 2. Lấy chi tiết đăng ký mới nhất của từng hội viên
        $latestDetails = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->where('ct.id_trainer', $trainer->id)
            ->whereIn('ct.tinh_trang', [1, 2, 3])
            ->select(
                'dk.id_hoi_vien',
                DB::raw('MAX(ct.id) as max_id_chi_tiet')
            )
            ->groupBy('dk.id_hoi_vien');

        // 3. Lấy danh sách học viên
        $danhSach = DB::table('chi_tiet_dang_ky_goi as ct')
            ->joinSub($latestDetails, 'latest', 'ct.id', '=', 'latest.max_id_chi_tiet')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->join('clients as c', 'dk.id_hoi_vien', '=', 'c.id')
            ->leftJoin('goi_tap as gt', 'ct.id_goi_tap', '=', 'gt.id')
            ->select(
                'c.id as id_hoi_vien',
                'c.ho_ten',
                'c.email',
                'c.so_dien_thoai',
                'c.anh_dai_dien',
                'c.muc_tieu_hien_tai',
                'c.chieu_cao_cm',
                'c.can_nang_kg',
                'c.ngay_sinh',

                'ct.id as id_chi_tiet',
                'ct.id_dang_ky_goi',
                'ct.id_goi_tap',
                'gt.ten_goi_tap',
                'ct.so_buoi',
                'ct.so_buoi_pt',
                'ct.tinh_trang',
                'ct.ngay_bat_dau',
                'ct.ngay_ket_thuc'
            )
             // 4. Đếm số buổi PT đã hoàn thành của từng học viên
            ->addSelect([
                'so_buoi_da_hoan_thanh' => DB::table('buoi_tap_pt')
                    ->selectRaw('COUNT(*)')
                    ->whereColumn('buoi_tap_pt.id_hoi_vien', 'c.id')
                    ->where('buoi_tap_pt.id_trainer', $trainer->id)
                    ->where('buoi_tap_pt.id_chi_tiet_dang_ky_goi', DB::raw('ct.id'))
                    ->where('buoi_tap_pt.tinh_trang', 3)
            ])
            ->addSelect(DB::raw("
                CASE
                    WHEN ct.so_buoi_pt > 0
                    THEN ROUND((
                        SELECT COUNT(*)
                        FROM buoi_tap_pt
                        WHERE buoi_tap_pt.id_hoi_vien = c.id
                            AND buoi_tap_pt.id_trainer = {$trainer->id}
                            AND buoi_tap_pt.id_chi_tiet_dang_ky_goi = ct.id
                            AND buoi_tap_pt.tinh_trang = 3
                    ) * 100.0 / ct.so_buoi_pt, 0)
                    ELSE 0
                END AS chuyen_can
            "))

            ->orderByDesc('ct.id')
            ->get();

        // 5. Format ảnh đại diện
        $danhSach = $danhSach->map(function ($item) {
            $item->anh_dai_dien = self::formatAvatar($item->anh_dai_dien, 0);
            return $item;
        });
        $tongHocVien = $danhSach->count();
        $tongDangTap = $danhSach->where('tinh_trang', 1)->count();
        $tongHoanThanh = $danhSach->where('tinh_trang', 2)->count();

        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách học viên thành công.',
            'data' => $danhSach,
            'thong_ke' => [
                'tong_hoc_vien' => $tongHocVien,
                'tong_dang_tap' => $tongDangTap,
                'tong_hoan_thanh' => $tongHoanThanh,
            ],
        ]);
    }

  
    public function getMemberDetail($id)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        // 2. Lấy thông tin học viên và gói tập mới nhất
        $chiTiet = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->join('clients as c', 'dk.id_hoi_vien', '=', 'c.id')
            ->leftJoin('goi_tap as gt', 'ct.id_goi_tap', '=', 'gt.id')
            ->leftJoin('lich_su_chi_so_dinh_duong as ls', 'c.id', '=', 'ls.id_user')
            ->whereRaw('ls.id IS NULL OR ls.id = (  SELECT MAX(id) FROM lich_su_chi_so_dinh_duong WHERE id_user = c.id)')
            ->where('ct.id_trainer', $trainer->id)
            ->where('c.id', $id)
            ->whereIn('ct.tinh_trang', [1, 2, 3])
            ->select(
                // Thông tin học viên
                'c.id as id_hoi_vien',
                'c.ho_ten',
                'c.email',
                'c.so_dien_thoai',
                'c.anh_dai_dien',
                'c.muc_tieu_hien_tai',
                'c.chieu_cao_cm',
                'c.can_nang_kg',
                'c.ngay_sinh',

                // Thông tin gói tập
                'ct.id as id_chi_tiet',
                'ct.id_dang_ky_goi',
                'ct.id_goi_tap',
                'gt.ten_goi_tap',
                'ct.so_buoi',
                'ct.so_buoi_pt',
                'ct.tinh_trang',
                'ct.ngay_bat_dau',
                'ct.ngay_ket_thuc',

                // Chỉ số dinh dưỡng
                'ls.bmi',
                'ls.bmr',
                'ls.tdee',
                'ls.kcal_muc_tieu as kcal',
                'ls.protein',
                'ls.carb',
                'ls.fat'
            )
            ->orderByDesc('ct.id')
            ->first();

        // 3. Kiểm tra học viên
        if (!$chiTiet) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy học viên.',
            ], 404);
        }
        // 4. Lấy danh sách tất cả lịch tập PT của hội viên
        $lichTap = DB::table('buoi_tap_pt')
            ->where('id_hoi_vien', $id)
            ->where('id_trainer', $trainer->id)
            ->where('id_chi_tiet_dang_ky_goi', $chiTiet->id_chi_tiet)
            ->select(
                'id',
                'id_hoi_vien',
                'id_trainer',
                'id_chi_tiet_dang_ky_goi',
                'id_lich_tap',
                DB::raw("DATE_FORMAT(ngay_tap, '%d/%m/%Y') as ngay_tap"),
                'gio_bat_dau',
                'gio_ket_thuc',
                'ghi_chu',
                'tinh_trang'
            )
            ->orderBy('ngay_tap', 'desc')
            ->orderBy('gio_bat_dau', 'desc')
            ->get();

        // 4. Lấy lịch sử buổi tập PT đã hoàn thành
        $lichSu = DB::table('buoi_tap_pt')
            ->join('clients', 'buoi_tap_pt.id_hoi_vien', '=', 'clients.id')
            ->where('buoi_tap_pt.id_hoi_vien', $id)
            ->where('buoi_tap_pt.id_trainer', $trainer->id)
            ->where('buoi_tap_pt.id_chi_tiet_dang_ky_goi', $chiTiet->id_chi_tiet)
            ->where('buoi_tap_pt.tinh_trang', 3)
            ->select(
                'buoi_tap_pt.id',
                'buoi_tap_pt.id_hoi_vien',
                'buoi_tap_pt.id_trainer',
                'buoi_tap_pt.id_chi_tiet_dang_ky_goi',
                'buoi_tap_pt.id_lich_tap',
                DB::raw("DATE_FORMAT(buoi_tap_pt.ngay_tap, '%d/%m/%Y') as ngay_tap"),
                'buoi_tap_pt.gio_bat_dau',
                'buoi_tap_pt.gio_ket_thuc',
                'buoi_tap_pt.ghi_chu',
                'buoi_tap_pt.tinh_trang',
                'clients.ho_ten',
                'clients.anh_dai_dien'
            )
            ->orderByRaw('DATE(buoi_tap_pt.ngay_tap) DESC')
            ->orderBy('buoi_tap_pt.gio_bat_dau', 'desc')
            ->get();

        // 5. Đếm số buổi hoàn thành
        $chiTiet->so_buoi_da_hoan_thanh = $lichSu->count();

        // 6. Gắn lịch sử vào dữ liệu học viên
        $chiTiet->lich_tap = $lichTap;
        $chiTiet->lich_su = $lichSu;

        // 7. Format ảnh đại diện
        $chiTiet->anh_dai_dien = self::formatAvatar($chiTiet->anh_dai_dien, 0);

        return response()->json([
            'success' => true,
            'message' => 'Lấy chi tiết học viên và lịch sử buổi tập thành công.',
            'data' => $chiTiet,
        ]);
    }

  
    public function getCandidates(Request $request)
    {
        
        $trainer = Auth::guard('sanctum')->user() ?? $request->trainer;
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }
        $trainerCode = $trainer->ma_gioi_thieu  ?? ('PT' . str_pad($trainer->id, 6, '0', STR_PAD_LEFT));

        // 2. Lấy danh sách hội viên đã có chương trình tập
        $query = DB::table('clients')
            ->join('dang_ky_chuong_trinh', 'clients.id', '=', 'dang_ky_chuong_trinh.id_hoi_vien')
            ->where('clients.is_block', 0);

        // 3. Lấy danh sách hội viên đã có gói
        $daCoGoi = DB::table('dang_ky_goi')
            ->pluck('id_hoi_vien')
            ->toArray();

        if (count($daCoGoi) > 0) {
            $query->whereNotIn('clients.id', $daCoGoi);
        }

        // 4. Lấy danh sách hội viên đã có Trainer
        $daCoTrainer = DB::table('chi_tiet_dang_ky_goi')
            ->join('dang_ky_goi', 'chi_tiet_dang_ky_goi.id_dang_ky_goi', '=', 'dang_ky_goi.id')
            ->whereNotNull('chi_tiet_dang_ky_goi.id_trainer')
            ->pluck('dang_ky_goi.id_hoi_vien')
            ->toArray();

        if (count($daCoTrainer) > 0) {
            $query->whereNotIn('clients.id', $daCoTrainer);
        }

        // 5. Tìm kiếm hội viên
        if ($request->search) {
            $query->where('clients.ho_ten', 'like', '%' . $request->search . '%');
        }

        // 6. Lấy danh sách hội viên
        $clients = $query->select(
            'clients.id',
            'clients.ho_ten',
            'clients.so_dien_thoai',
            'clients.anh_dai_dien',
            'clients.muc_tieu_hien_tai'
        )
        ->distinct()
        ->get();

        $clients = $clients->map(function ($c) {
            $c->anh_dai_dien = self::formatAvatar($c->anh_dai_dien, 0);
            return $c;
        });

        // 7. Lấy danh sách gói tập có PT
        $goiTaps = DB::table('goi_tap')
            ->where('tinh_trang', 1)
            ->where('so_buoi_pt', '>', 0)
            ->select('id', 'ten_goi_tap', 'gia', 'so_buoi_pt')
            ->get();

        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách thành công.',
            'data' => [
                'clients' => $clients,
                'goi_taps' => $goiTaps,
                'trainer_code' => $trainerCode,
            ],
        ]);
    }


  
    public function addMember(Request $request)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $request->validate([
            'id_hoi_vien' => 'required|integer',
            'id_goi_tap' => 'required|integer',
        ]);

        // Kiểm tra xem học viên đã có trong danh sách của HLV này chưa
        $daTonTai = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->where('ct.id_trainer', $trainer->id)
            ->where('dk.id_hoi_vien', $request->id_hoi_vien)
            ->whereIn('ct.tinh_trang', [1, 3])
            ->exists();

        if ($daTonTai) {
            return response()->json([
                'success' => false,
                'message' => 'Học viên này đã có trong danh sách quản lý của bạn.',
            ], 400);
        }

        $goiTap = DB::table('goi_tap')
            ->where('id', $request->id_goi_tap)
            ->first();

        if (!$goiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Gói tập không tồn tại.',
            ], 404);
        }
        if ((int) $goiTap->tinh_trang !== 1) {
            return response()->json([
                'success' => false,
                'message' => 'Gói tập hiện không hợp lệ hoặc đã ngừng hoạt động.',
            ], 400);
        }
        $chuongTrinh = DB::table('dang_ky_chuong_trinh')
            ->where('id_hoi_vien', $request->id_hoi_vien)
            ->orderByDesc('id')
            ->first();
        $thoiHan = ($goiTap->thoi_han_mua ?? 0) + ($goiTap->thoi_han_tang ?? 0);

        // 2. Tạo đăng ký gói
        $idDangKy = DB::table('dang_ky_goi')->insertGetId([
            'id_hoi_vien' => $request->id_hoi_vien,
            'nguon_dang_ky' => 'trainer',
            'id_trainer_dang_ky' => $trainer->id,
            'ngay_dang_ky' => now(),
            'tinh_trang' => 1,
            'phuong_thuc_thanh_toan' => 1,
            'is_thanh_toan' => 1,
            'tong_tien' => $goiTap->gia,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // 3. Tạo chi tiết đăng ký gói cho HLV
        DB::table('chi_tiet_dang_ky_goi')->insert([
            'id_dang_ky_goi' => $idDangKy,
            'id_goi_tap' => $goiTap->id,
            'id_trainer' => $trainer->id,
            'id_chuong_trinh_tap' => $chuongTrinh->id_chuong_trinh,
            'so_buoi' => $goiTap->so_buoi,
            'so_buoi_pt' => $goiTap->so_buoi_pt,
            'don_gia' => $goiTap->gia,
            'thanh_tien' => $goiTap->gia,
            'ngay_bat_dau' => now(),
            'ngay_ket_thuc' => now()->addDays($thoiHan),
            'tinh_trang' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        // 4. Tạo thông báo cho hội viên được Trainer đăng ký
        $hoiVien = Client::find($request->id_hoi_vien);

        ThongBao::create([
            'id_nguoi_nhan' => $request->id_hoi_vien,
            'vai_tro' => 'hoi_vien',
            'loai' => 'dang_ky_goi',
            'tieu_de' => 'Bạn đã được đăng ký gói tập',
            'noi_dung' => 'Huấn luyện viên '
                . $trainer->ho_ten
                . ' đã đăng ký gói '
                . $goiTap->ten_goi_tap
                . ' cho bạn. Vui lòng kiểm tra thông tin gói tập.',
            'da_doc' => 0,
        ]);
        $admins = Admin::where('is_master', 1)
            ->where('tinh_trang', 1)
            ->whereNotNull('email')
            ->where('email', '!=', '')
            ->get();

        foreach ($admins as $admin) {
            ThongBao::create([
                'id_nguoi_nhan' => $admin->id,
                'vai_tro' => 'admin',
                'loai' => 'thanh_toan',
                'tieu_de' => 'Đăng ký gói tập thành công',
                'noi_dung' => ($hoiVien ? $hoiVien->ho_ten : 'Hội viên')
                    . ' vừa được huấn luyện viên '
                    . $trainer->ho_ten
                    . ' đăng ký gói '
                    . $goiTap->ten_goi_tap
                    . ' với số tiền '
                    . number_format($goiTap->gia, 0, ',', '.')
                    . ' VNĐ. Mã đơn: VF' . $idDangKy,
                'da_doc' => 0,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Thêm học viên thành công.',
        ]);
    }

    /**
     * Cập nhật trạng thái học viên (Đang tập, Tạm nghỉ, Hoàn thành)
     */
    public function updateMember($id, Request $request)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user() ?? $request->trainer;
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $request->validate([
            'tinh_trang' => 'required|integer',
        ]);

        // 2. Tìm chi tiết đăng ký gói của học viên này với HLV
        $chiTietIds = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->where('ct.id_trainer', $trainer->id)
            ->where('dk.id_hoi_vien', $id)
            ->pluck('ct.id');

        if ($chiTietIds->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy học viên trong danh sách của bạn.',
            ], 404);
        }

        // 3. Cập nhật trạng thái
        DB::table('chi_tiet_dang_ky_goi')
            ->whereIn('id', $chiTietIds)
            ->update([
                'tinh_trang' => $request->tinh_trang,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Cập nhật trạng thái học viên thành công.',
        ]);
    }

    /**
     * Gỡ học viên khỏi danh sách của HLV
     */
    public function deleteMember($id, Request $request = null)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user() ?? ($request ? $request->trainer : null);
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        // 2. Tìm chi tiết đăng ký gói của học viên này với HLV
        $chiTietIds = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dk', 'ct.id_dang_ky_goi', '=', 'dk.id')
            ->where('ct.id_trainer', $trainer->id)
            ->where('dk.id_hoi_vien', $id)
            ->pluck('ct.id');

        if ($chiTietIds->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy học viên trong danh sách của bạn.',
            ], 404);
        }

        // 3. Gỡ HLV khỏi gói này (set id_trainer = null)
        DB::table('chi_tiet_dang_ky_goi')
            ->whereIn('id', $chiTietIds)
            ->update([
                'id_trainer' => null,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã gỡ học viên khỏi danh sách thành công.',
        ]);
    }

    /**
     * Lấy hồ sơ chi tiết của Huấn luyện viên
     */
    public function getProfile(Request $request)
    {
        $trainer = Auth::guard('sanctum')->user() ?? $request->trainer;
        if (!$trainer) {
            return response()->json([
                'status' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $trainerRecord = DB::table('trainers')->where('id', $trainer->id)->first();
        if (!$trainerRecord) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy thông tin huấn luyện viên.',
            ], 404);
        }

        // Tên phòng tập / cơ sở
        $coSo = 'VisionFit Center - Quận 1';
        if ($trainerRecord->id_phong_tap) {
            $pt = DB::table('phong_taps')->where('id_phong_tap', $trainerRecord->id_phong_tap)->first();
            if ($pt) {
                $coSo = $pt->ten_phong_tap;
            } else {
                $pg = DB::table('phong_gyms')->where('id', $trainerRecord->id_phong_tap)->first();
                if ($pg) {
                    $coSo = $pg->ten_phong_gym;
                }
            }
        }

        // Chuyên môn
        $chuyenMon = [];
        if (!empty($trainerRecord->chuyen_mon)) {
            $decoded = json_decode($trainerRecord->chuyen_mon, true);
            if (is_array($decoded)) {
                $chuyenMon = $decoded;
            } else {
                $chuyenMon = array_map('trim', explode(',', $trainerRecord->chuyen_mon));
            }
        }
        if (empty($chuyenMon)) {
            $chuyenMon = ['Strength Training', 'Cardio', 'Giảm mỡ'];
        }

        // Chứng chỉ
        $chungChi = [];
        if (!empty($trainerRecord->chung_chi)) {
            $decodedCc = json_decode($trainerRecord->chung_chi, true);
            if (is_array($decodedCc)) {
                $chungChi = $decodedCc;
            } else {
                $chungChi = [['title' => $trainerRecord->chung_chi, 'org' => 'VisionFit']];
            }
        }
        if (empty($chungChi)) {
            $chungChi = [
                ['title' => 'NASM Certified Personal Trainer', 'org' => 'NASM • 2021'],
                ['title' => 'First Aid / CPR / AED', 'org' => 'Red Cross • 2023'],
            ];
        }

        return response()->json([
            'status' => true,
            'message' => 'Lấy hồ sơ thành công.',
            'data' => [
                'id' => $trainerRecord->id,
                'ma_gioi_thieu' => $trainerRecord->ma_gioi_thieu ?: ('PT' . str_pad($trainerRecord->id, 6, '0', STR_PAD_LEFT)),
                'ho_ten' => $trainerRecord->ho_ten,
                'email' => $trainerRecord->email,
                'so_dien_thoai' => $trainerRecord->so_dien_thoai,
                'mo_ta' => $trainerRecord->mo_ta ?: '5 năm kinh nghiệm huấn luyện sức mạnh và giảm mỡ. Tập trung vào kỹ thuật chuẩn và lộ trình bền vững.',
                'hinh_anh' => self::formatAvatar($trainerRecord->hinh_anh, $trainerRecord->gioi_tinh ?? 0),
                'chuc_danh' => $trainerRecord->chuc_danh ?: 'Personal Trainer',
                'so_nam_kinh_nghiem' => $trainerRecord->so_nam_kinh_nghiem ?: '5 năm',
                'chuyen_mon' => $chuyenMon,
                'chung_chi' => $chungChi,
                'co_so' => $coSo,
            ],
        ]);
    }

    /**
     * Cập nhật hồ sơ Huấn luyện viên vào Database
     */
    public function updateProfile(Request $request)
    {
        $trainer = Auth::guard('sanctum')->user() ?? $request->trainer;
        if (!$trainer) {
            return response()->json([
                'status' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $request->validate([
            'ho_ten' => 'nullable|string|max:255',
            'so_dien_thoai' => 'nullable|string|max:20',
            'mo_ta' => 'nullable|string|max:1000',
            'chuc_danh' => 'nullable|string|max:100',
            'so_nam_kinh_nghiem' => 'nullable|string|max:50',
            'chuyen_mon' => 'nullable',
            'chung_chi' => 'nullable',
            'hinh_anh' => 'nullable',
        ]);

        $updateData = [];

        if ($request->has('ho_ten')) {
            $updateData['ho_ten'] = $request->ho_ten;
        }
        if ($request->has('so_dien_thoai')) {
            $updateData['so_dien_thoai'] = $request->so_dien_thoai;
        }
        if ($request->has('mo_ta')) {
            $updateData['mo_ta'] = $request->mo_ta;
        }
        if ($request->has('chuc_danh')) {
            $updateData['chuc_danh'] = $request->chuc_danh;
        }
        if ($request->has('so_nam_kinh_nghiem')) {
            $updateData['so_nam_kinh_nghiem'] = $request->so_nam_kinh_nghiem;
        }

        // Upload avatar nếu có gửi file
        if ($request->hasFile('avatar')) {
            $path = $request->file('avatar')->store('avatars', 'public');
            $updateData['hinh_anh'] = $request->getSchemeAndHttpHost() . Storage::url($path);
        } elseif ($request->filled('hinh_anh')) {
            $updateData['hinh_anh'] = $request->hinh_anh;
        }

        if ($request->has('chuyen_mon')) {
            $cm = $request->chuyen_mon;
            $updateData['chuyen_mon'] = is_array($cm) ? json_encode($cm, JSON_UNESCAPED_UNICODE) : $cm;
        }

        if ($request->has('chung_chi')) {
            $cc = $request->chung_chi;
            $updateData['chung_chi'] = is_array($cc) ? json_encode($cc, JSON_UNESCAPED_UNICODE) : $cc;
        }

        if (!empty($updateData)) {
            $updateData['updated_at'] = now();
            DB::table('trainers')->where('id', $trainer->id)->update($updateData);
        }

        $fresh = DB::table('trainers')->where('id', $trainer->id)->first();

        return response()->json([
            'status' => true,
            'message' => 'Cập nhật hồ sơ thành công!',
            'data' => $fresh,
        ]);
    }

    /**
     * Định dạng đường dẫn ảnh đại diện chuẩn và có fallback ảnh đẹp
     */
    public static function formatAvatar($path, $gioiTinh = 0)
    {
        if (empty($path)) {
            return $gioiTinh == 1
                ? 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=300&auto=format&fit=crop&q=80'
                : 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300&auto=format&fit=crop&q=80';
        }

        // Nếu đã là link đầy đủ http / https
        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            return $path;
        }

        // Nếu là file upload trong storage (bắt đầu bằng avatars/ hoặc storage/)
        if (str_starts_with($path, 'avatars/') || str_starts_with($path, 'storage/')) {
            $cleanPath = ltrim(preg_replace('/^storage\//', '', $path), '/');
            return url(Storage::url($cleanPath));
        }

        // Bộ ảnh đại diện chất lượng cao tương ứng với các mã trainer1.jpg -> trainer6.jpg từ Seeder
        $dummyAvatars = [
            'trainer1.jpg' => 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
            'trainer2.jpg' => 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
            'trainer3.jpg' => 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80',
            'trainer4.jpg' => 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=400&auto=format&fit=crop&q=80',
            'trainer5.jpg' => 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80',
            'trainer6.jpg' => 'https://images.unsplash.com/photo-1568602471122-7832951cc4c5?w=400&auto=format&fit=crop&q=80',
        ];

        if (isset($dummyAvatars[$path])) {
            return $dummyAvatars[$path];
        }

        // Nếu file thực sự tồn tại trong thư mục public
        if (file_exists(public_path($path))) {
            return url($path);
        }

        return 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300&auto=format&fit=crop&q=80';
    }



    

    public function getMemberNew(Request $request)
    {
        // 1. Lấy Trainer đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy phần trăm hoàn thành theo từng lịch tập
        $tienDo = DB::table('buoi_tap')
            ->select(
                'id_lich_tap',
                DB::raw('MAX(phan_tram_hoan_thanh) as phan_tram_hoan_thanh')
            )
            ->groupBy('id_lich_tap');

        // 3. Lấy danh sách lịch tập của Trainer
        $data = DB::table('dang_ky_goi as dkg')
            ->join('chi_tiet_dang_ky_goi as ctdk', 'dkg.id', '=', 'ctdk.id_dang_ky_goi')
            ->join('lich_tap as lt', 'lt.id_hoi_vien', '=', 'dkg.id_hoi_vien')
            ->join('dang_ky_chuong_trinh as dkc', 'lt.id_dang_ky_chuong_trinh', '=', 'dkc.id')
            ->join('dang_ky_chuong_trinh_bai_tap as dkbt', 'dkc.id', '=', 'dkbt.id_dang_ky_chuong_trinh')
            ->join('chuong_trinh_bai_tap as ctb', 'dkbt.id_chuong_trinh_bai_tap', '=', 'ctb.id')
            ->join('clients as hv', 'dkg.id_hoi_vien', '=', 'hv.id')
            ->join('trainers as tr', 'ctdk.id_trainer', '=', 'tr.id')

            // Lấy tiến độ hoàn thành
            ->leftJoinSub($tienDo, 'td', 'lt.id', '=', 'td.id_lich_tap')
            ->leftJoin('buoi_tap_pt as bpt', function ($join) {
                $join->on('lt.id', '=', 'bpt.id_lich_tap')
                        ->where('bpt.tinh_trang', '!=', 4);
                })

            ->whereColumn('lt.id_chuong_trinh', 'ctdk.id_chuong_trinh_tap')
            ->whereColumn('lt.ngay_thu', 'ctb.ngay_thu')
            ->where('ctdk.id_trainer', $trainer->id)
            ->where('dkg.is_thanh_toan', 1)

            ->select(
                'lt.id as id_lich_tap',
                'lt.id_hoi_vien',
                'ctdk.id_trainer',
                'lt.id_dang_ky_chuong_trinh',
                'ctdk.id as id_chi_tiet_dang_ky_goi',
                'ctdk.so_buoi_pt',
                'lt.ngay_thu',
                'lt.ngay_tap',
                DB::raw('DAYOFWEEK(lt.ngay_tap) - 1 as thu_trong_tuan'),
                'lt.gio_bat_dau',
                'lt.gio_ket_thuc',
                'lt.tinh_trang',
                'ctb.ten_ngay_tap',
                'hv.ho_ten as ten_hoi_vien',
                'tr.ho_ten as ten_trainer',
                DB::raw('CASE WHEN bpt.id IS NOT NULL THEN 1 ELSE 0 END as da_dat_pt'),
                DB::raw("(
                    SELECT COUNT(*)
                    FROM buoi_tap_pt
                    WHERE id_trainer = $trainer->id
                    AND ngay_tap = lt.ngay_tap
                    AND tinh_trang != 4
                    AND gio_bat_dau < lt.gio_ket_thuc
                    AND gio_ket_thuc > lt.gio_bat_dau
                ) > 0 as trung_lich_trainer"),
                

                // Phần trăm hoàn thành, mặc định 0
                DB::raw('COALESCE(td.phan_tram_hoan_thanh, 0) as phan_tram_hoan_thanh')
            )
            ->orderBy('lt.ngay_tap')
            ->orderBy('lt.gio_bat_dau')
            ->get();

        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách lịch tập thành công.',
            'data' => $data
        ]);
    }
    
    public function taoLichPT(TaoLichPTRequest $request)
    {
        // 1. Lấy Trainer đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy thông tin gói đăng ký của hội viên
        $goi = DB::table('chi_tiet_dang_ky_goi as ctdk')
            ->join('dang_ky_goi as dkg', 'ctdk.id_dang_ky_goi', '=', 'dkg.id')
            ->where('ctdk.id', $request->id_chi_tiet_dang_ky_goi)
            ->where('ctdk.id_trainer', $trainer->id)
            ->where('dkg.id_hoi_vien', $request->id_hoi_vien)
            ->where('dkg.is_thanh_toan', 1)
            ->select('ctdk.id', 'ctdk.so_buoi_pt','ctdk.id_trainer', 'dkg.id_hoi_vien')
            ->first();
        if (!$goi) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy gói đăng ký hợp lệ hoặc bạn không phụ trách hội viên này.'
            ], 404);
        }

        // 3. Kiểm tra số buổi PT đã đặt
        // Không tính lịch đã hủy (tinh_trang = 4)
        $soBuoiDaDat = DB::table('buoi_tap_pt')
            ->where('id_chi_tiet_dang_ky_goi', $goi->id)
            ->where('tinh_trang', '!=', 4)
            ->count();

        // 4. Kiểm tra số buổi PT còn lại
        if ($soBuoiDaDat >= $goi->so_buoi_pt) {
            return response()->json([
                'success' => false,
                'message' => 'Hội viên đã đặt đủ số buổi PT của gói này.',
                'data' => [
                    'so_buoi_pt' => $goi->so_buoi_pt,
                    'so_buoi_da_dat' => $soBuoiDaDat,
                    'so_buoi_con_lai' => 0,
                ]
            ], 400);
        }

        // 5. Kiểm tra ngày tập không được ở quá khứ
        if ($request->ngay_tap < now()->toDateString()) {
            return response()->json([
                'success' => false,
                'message' => 'Không thể tạo lịch tập ở ngày đã qua.'
            ], 400);
        }

        // 6. Kiểm tra Trainer có bị trùng lịch không
        $trungLich = DB::table('buoi_tap_pt')
            ->where('id_trainer', $trainer->id)
            ->where('ngay_tap', $request->ngay_tap)
            ->where('tinh_trang', '!=', 4)
            ->where('gio_bat_dau', '<', $request->gio_ket_thuc)
            ->where('gio_ket_thuc', '>', $request->gio_bat_dau)
            ->exists();

        if ($trungLich) {
            return response()->json([
                'success' => false,
                'message' => 'Trainer đã có lịch tập trong khoảng thời gian này.'
            ], 400);
        }

        // 7. Kiểm tra hội viên có bị trùng lịch không
        $trungLichHoiVien = DB::table('buoi_tap_pt')
            ->where('id_hoi_vien', $goi->id_hoi_vien)
            ->where('ngay_tap', $request->ngay_tap)
            ->where('tinh_trang', '!=', 4)
            ->where('gio_bat_dau', '<', $request->gio_ket_thuc)
            ->where('gio_ket_thuc', '>', $request->gio_bat_dau)
            ->exists();

        if ($trungLichHoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Hội viên đã có lịch tập PT trong khoảng thời gian này.'
            ], 400);
        }

        // 8. Lưu lịch PT vào database
        $id = DB::table('buoi_tap_pt')->insertGetId([
            'id_lich_tap' => $request->id_lich_tap,
            'id_chi_tiet_dang_ky_goi' => $goi->id,
            'id_hoi_vien' => $goi->id_hoi_vien,
            'id_trainer' => $trainer->id,
            'ngay_tap' => $request->ngay_tap,
            'gio_bat_dau' => $request->gio_bat_dau,
            'gio_ket_thuc' => $request->gio_ket_thuc,
            'tinh_trang' => BuoiTapPT::TINH_TRANG_DA_XAC_NHAN,
            'ghi_chu' => $request->ghi_chu,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        // 9. Gửi thông báo cho hội viên
        ThongBao::create([
            'id_nguoi_nhan' => $goi->id_hoi_vien,
            'vai_tro' => 'hoi_vien',
            'loai' => 'info',
            'tieu_de' => 'Lịch tập PT mới',
            'noi_dung' => 'Trainer đã tạo lịch tập cho bạn vào ngày '
                . Carbon::parse($request->ngay_tap)->format('d/m/Y')
                . " từ {$request->gio_bat_dau} đến {$request->gio_ket_thuc}.",
            'da_doc' => 0,
        ]);

        // 10. Trả kết quả
        return response()->json([
            'success' => true,
            'message' => 'Tạo lịch tập PT thành công.',
            'data' => [
                'id' => $id,
                'id_chi_tiet_dang_ky_goi' => $goi->id,
                'id_hoi_vien' => $goi->id_hoi_vien,
                'id_trainer' => $trainer->id,
                'ngay_tap' => $request->ngay_tap,
                'gio_bat_dau' => $request->gio_bat_dau,
                'gio_ket_thuc' => $request->gio_ket_thuc,
                'tinh_trang' => 0,
                'so_buoi_pt' => $goi->so_buoi_pt,
                'so_buoi_da_dat' => $soBuoiDaDat + 1,
                'so_buoi_con_lai' => $goi->so_buoi_pt - ($soBuoiDaDat + 1),
            ]
        ], 201);
    }
    public function getLichTapPT(Request $request)
    {
        // 1. Lấy Trainer đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy danh sách lịch tập PT
        $lichTap = DB::table('buoi_tap_pt as bt')
            ->join('clients as hv', 'bt.id_hoi_vien', '=', 'hv.id')
            ->leftJoin('lich_tap as lt', 'bt.id_lich_tap', '=', 'lt.id')
            ->leftJoin('dang_ky_chuong_trinh as dkc', 'lt.id_dang_ky_chuong_trinh', '=', 'dkc.id')
            ->leftJoin('dang_ky_chuong_trinh_bai_tap as dkbt', 'dkc.id', '=', 'dkbt.id_dang_ky_chuong_trinh')
            ->leftJoin('chuong_trinh_bai_tap as ctb', 'dkbt.id_chuong_trinh_bai_tap', '=', 'ctb.id')

            // 3. Điều kiện lọc
            ->where('bt.id_trainer', $trainer->id)
            ->whereIn('bt.tinh_trang', [1, 2, 3, 4])
            ->whereColumn('lt.ngay_thu', 'ctb.ngay_thu')

            // 4. Lấy dữ liệu
            ->select(
                'bt.id',
                'bt.id_hoi_vien',
                'bt.id_trainer',
                'bt.id_lich_tap',
                'bt.ngay_tap',
                'bt.gio_bat_dau',
                'bt.gio_ket_thuc',
                'bt.tinh_trang',
                'bt.ghi_chu',

                'hv.ho_ten',
                'hv.anh_dai_dien',

                'ctb.ten_ngay_tap'
            )

            ->orderBy('bt.ngay_tap', 'asc')
            ->orderBy('bt.gio_bat_dau', 'asc')
            ->get();

        // 5. Trả kết quả
        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách lịch tập PT thành công.',
            'data' => $lichTap
        ]);
    }
    public function capNhatTrangThai(Request $request, $id)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        $request->validate([ 'tinh_trang' => 'required|in:3,4']);

        // 2. Tìm buổi tập PT
        $buoiTapPT = BuoiTapPT::where('id', $id)
            ->where('id_trainer', $trainer->id)
            ->first();
        if (!$buoiTapPT) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy buổi tập.'
            ], 404);
        }
        if ($buoiTapPT->tinh_trang != 2) {
            return response()->json([
                'success' => false,
                'message' => 'Chỉ có thể hoàn thành hoặc hủy buổi tập đã xác nhận.'
            ], 400);
        }
        $ngayTiepTheo = null;
        // 3. Nếu HLV xác nhận hoàn thành
        if ((int) $request->tinh_trang === 3) {
            // Lấy ngày tập và lần đăng ký chương trình
            $thongTinNgayTap = DB::table('lich_tap as lt')
                ->join( 'dang_ky_chuong_trinh_bai_tap as dkbt', 'dkbt.id_dang_ky_chuong_trinh', '=','lt.id_dang_ky_chuong_trinh')
                ->join( 'chuong_trinh_bai_tap as ctb', 'ctb.id',  '=', 'dkbt.id_chuong_trinh_bai_tap')
                ->where('lt.id', $buoiTapPT->id_lich_tap)
                ->whereColumn('lt.ngay_thu', 'ctb.ngay_thu')
                ->select(
                    'ctb.id',
                    'ctb.id_chuong_trinh',
                    'ctb.ngay_thu',
                    'lt.id_dang_ky_chuong_trinh'
                )
                ->first();
            if (!$thongTinNgayTap) {
                return response()->json([
                    'success' => false,
                    'message' => 'Không tìm thấy chương trình bài tập tương ứng với lịch tập.'
                ], 404);
            }
            // 4. Tạo buổi tập hoàn thành 100%
            BuoiTap::create([
                'id_hoi_vien' => $buoiTapPT->id_hoi_vien,
                'id_lich_tap' => $buoiTapPT->id_lich_tap,
                'id_chuong_trinh_bai_tap' => $thongTinNgayTap->id,
                'ngay_tap' => $buoiTapPT->ngay_tap,
                'thoi_gian_bat_dau' => now(),
                'thoi_gian_ket_thuc' => now(),
                'tong_thoi_gian_giay' => 0,
                'tong_thoi_gian_nghi' => 0,
                'tong_so_lan_lap' => 0,
                'calo_tieu_thu' => 0,
                'phan_tram_hoan_thanh' => 100,
                'tinh_trang' => 2,
            ]);

            // 5. Tìm ngày tập tiếp theo trong cùng chương trình
            $ngayTiepTheo = DB::table('chuong_trinh_bai_tap')
                ->where('id_chuong_trinh', $thongTinNgayTap->id_chuong_trinh)
                ->where('ngay_thu', '>', $thongTinNgayTap->ngay_thu)
                ->orderBy('ngay_thu', 'asc')
                ->first();

            // 6. Mở khóa ngày tiếp theo cho đúng lần đăng ký
            if ($ngayTiepTheo) {
                DB::table('dang_ky_chuong_trinh_bai_tap')
                    ->where( 'id_dang_ky_chuong_trinh', $thongTinNgayTap->id_dang_ky_chuong_trinh )
                    ->where( 'id_chuong_trinh_bai_tap', $ngayTiepTheo->id )
                    ->update(['tinh_trang' => 1 ]);
            }
        }

        // 7. Cập nhật trạng thái buổi tập PT
        $buoiTapPT->tinh_trang = $request->tinh_trang;
        $buoiTapPT->save();
        // 8. Kiểm tra số buổi PT đã hoàn thành của gói
        if ((int) $request->tinh_trang === 3) {
            $chiTietGoi = DB::table('chi_tiet_dang_ky_goi')
                ->where('id', $buoiTapPT->id_chi_tiet_dang_ky_goi)
                ->first();
            if ($chiTietGoi) {
                $soBuoiHoanThanh = DB::table('buoi_tap_pt')
                    ->where('id_chi_tiet_dang_ky_goi', $chiTietGoi->id)
                    ->where('id_trainer', $trainer->id)
                    ->where('tinh_trang', BuoiTapPT::TINH_TRANG_HOAN_THANH)
                    ->count();
                // Nếu hoàn thành đủ số buổi PT
                if ($soBuoiHoanThanh >= $chiTietGoi->so_buoi_pt) {
                    DB::table('chi_tiet_dang_ky_goi')
                        ->where('id', $chiTietGoi->id)
                        ->update([ 'tinh_trang' => 2]);
                }
            }
        }

        return response()->json([
            'success' => true,
            'message' => $request->tinh_trang == 3
                ? 'Hoàn thành buổi tập thành công.'
                : 'Hủy buổi tập thành công.',
            'data' => [
                'id_buoi_tap_pt' => $buoiTapPT->id,
                'tinh_trang' => $buoiTapPT->tinh_trang,
                'ngay_tap_da_hoan_thanh' => $request->tinh_trang == 3
                    ? $thongTinNgayTap->ngay_thu
                    : null,
                'da_mo_ngay_tiep_theo' => $ngayTiepTheo !== null,
                'ngay_tiep_theo' => $ngayTiepTheo ? [
                    'id' => $ngayTiepTheo->id,
                    'ngay_thu' => $ngayTiepTheo->ngay_thu,
                    'tinh_trang' => 1
                ] : null,
            ]
        ]);
    }
    public function getBaiTapBuoiPT($id)
    {
        // 1. Lấy HLV đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }

        // 2. Lấy buổi tập PT
        $buoiTapPT = BuoiTapPT::where('id', $id)
            ->where('id_trainer', $trainer->id)
            ->first();

        if (!$buoiTapPT) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy buổi tập.'
            ], 404);
        }

        // 3. Lấy ID chương trình bài tập tương ứng với lịch tập
        $idChuongTrinhBaiTap = DB::table('lich_tap as lt')
            ->join( 'dang_ky_chuong_trinh_bai_tap as dkbt','dkbt.id_dang_ky_chuong_trinh', '=', 'lt.id_dang_ky_chuong_trinh' )
            ->join( 'chuong_trinh_bai_tap as ctb', 'ctb.id', '=', 'dkbt.id_chuong_trinh_bai_tap')
            ->where('lt.id', $buoiTapPT->id_lich_tap)
            ->whereColumn('lt.ngay_thu', 'ctb.ngay_thu')
            ->value('ctb.id');

        if (!$idChuongTrinhBaiTap) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy chương trình bài tập.'
            ], 404);
        }

        // 4. Lấy cấp độ và nơi tập của hội viên
        $dangKy = DB::table('dang_ky_chuong_trinh as dk')
            ->where('dk.id_hoi_vien', $buoiTapPT->id_hoi_vien)
            ->where('dk.tinh_trang', 1)
            ->select('dk.id_cap_do', 'dk.id_noi_tap')
            ->first();

        if (!$dangKy) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy chương trình đăng ký của học viên.'
            ], 404);
        }

        // 5. Lấy danh sách bài tập qua bảng chi tiết chương trình
        $baiTap = DB::table('chuong_trinh_bai_tap as ctbt')
            ->join('chuong_trinh_bai_tap_chi_tiet as ctbtct', 'ctbt.id','=','ctbtct.id_chuong_trinh_bai_tap' )
            ->join( 'bai_tap as bt','bt.id', '=','ctbtct.id_bai_tap')
            ->join( 'bai_tap_phan_loai as btpl',
                function ($join) use ($dangKy) {
                    $join->on('bt.id', '=', 'btpl.id_bai_tap')
                        ->where('btpl.id_cap_do', '=', $dangKy->id_cap_do)
                        ->where('btpl.id_noi_tap', '=', $dangKy->id_noi_tap);
                }
            )
            ->leftJoin( 'chi_tiet_bai_tap as ctct', 'bt.id', '=', 'ctct.id_bai_tap' )
            ->where('ctbt.id', $idChuongTrinhBaiTap)
            ->select(
                'bt.id as id_bai_tap',
                'bt.ten_bai_tap',
                'bt.mo_ta as mo_ta_bai_tap',
                'bt.thoi_gian_phut',
                'bt.rep_yeu_cau',
                'bt.set_yeu_cau',
                'bt.giay_yeu_cau',
                'bt.anh_dai_dien',
                'bt.thiet_bi',
                'ctct.video_huong_dan',
                'ctct.video_sai',
                'ctct.huong_dan',
                'ctct.canh_bao',
                'ctct.noi_tap',
                'ctct.mo_ta',
                'ctbtct.thu_tu'
            )
            ->orderBy('ctbtct.thu_tu')
            ->get();
        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách bài tập thành công.',
            'data' => [
                'id_buoi_tap_pt' => $buoiTapPT->id,
                'id_chuong_trinh_bai_tap' => $idChuongTrinhBaiTap,
                'ngay_tap' => $buoiTapPT->ngay_tap,
                'danh_sach_bai_tap' => $baiTap
            ]
        ]);
    }

    public function getDashboard()
    {
        // 1. Lấy trainer đang đăng nhập
        $trainer = Auth::guard('sanctum')->user();
        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.'
            ], 401);
        }
        // 2. Lấy ngày hôm nay
        $homNay = Carbon::today()->toDateString();
        // 3. Tổng số ca dạy hôm nay
        $tongCaDay = BuoiTapPT::where('id_trainer', $trainer->id)
            ->whereDate('ngay_tap', $homNay)
            ->whereIn('tinh_trang', [
                BuoiTapPT::TINH_TRANG_DA_XAC_NHAN,
                BuoiTapPT::TINH_TRANG_HOAN_THANH
            ])
            ->count();
        // 4. Tổng số ca đã hoàn thành hôm nay
        $caHoanThanh = BuoiTapPT::where('id_trainer', $trainer->id)
            ->whereDate('ngay_tap', $homNay)
            ->where('tinh_trang', BuoiTapPT::TINH_TRANG_HOAN_THANH)
            ->count();
        // 5. Tổng số học viên của trainer
       $tongHocVien = DB::table('chi_tiet_dang_ky_goi as ct')
            ->join('dang_ky_goi as dkg', 'ct.id_dang_ky_goi', '=', 'dkg.id')
            ->where('ct.id_trainer', $trainer->id)
            ->where('ct.tinh_trang', 1)
            ->where('ct.so_buoi_pt', '>', 0)
            ->distinct()
            ->count('dkg.id_hoi_vien');
        // 6. Lịch dạy hôm nay
        $lichDayHomNay = BuoiTapPT::where('buoi_tap_pt.id_trainer', $trainer->id)
            ->whereDate('buoi_tap_pt.ngay_tap', $homNay)
            ->whereIn('buoi_tap_pt.tinh_trang', [
                BuoiTapPT::TINH_TRANG_DA_XAC_NHAN,
                BuoiTapPT::TINH_TRANG_HOAN_THANH
            ])
            ->join('clients', 'buoi_tap_pt.id_hoi_vien', '=', 'clients.id')
            ->select(
                'buoi_tap_pt.id',
                'buoi_tap_pt.id_hoi_vien',
                'buoi_tap_pt.ngay_tap',
                'buoi_tap_pt.gio_bat_dau',
                'buoi_tap_pt.gio_ket_thuc',
                'buoi_tap_pt.tinh_trang',
                'clients.ho_ten'
            )
            ->orderBy('buoi_tap_pt.gio_bat_dau', 'asc')
            ->get();
        // 7. Lấy ca dạy tiếp theo trong ngày
        $gioHienTai = Carbon::now()->format('H:i:s');

        $caTiepTheo = DB::table('buoi_tap_pt as bt')
            ->join('clients as hv', 'bt.id_hoi_vien', '=', 'hv.id')
            ->leftJoin('lich_tap as lt', 'bt.id_lich_tap', '=', 'lt.id')
            ->leftJoin('dang_ky_chuong_trinh as dkc', 'lt.id_dang_ky_chuong_trinh', '=', 'dkc.id')
            ->leftJoin('dang_ky_chuong_trinh_bai_tap as dkbt', 'dkc.id', '=', 'dkbt.id_dang_ky_chuong_trinh')
            ->leftJoin('chuong_trinh_bai_tap as ctb', 'dkbt.id_chuong_trinh_bai_tap', '=', 'ctb.id')

            ->where('bt.id_trainer', $trainer->id)
            ->whereDate('bt.ngay_tap', $homNay)
            ->where('bt.gio_bat_dau', '>=', $gioHienTai)
            ->whereIn('bt.tinh_trang', [1, 2])
            ->whereColumn('lt.ngay_thu', 'ctb.ngay_thu')

            ->select(
                'bt.id',
                'bt.id_hoi_vien',
                'hv.ho_ten',
                'hv.anh_dai_dien',
                'bt.ngay_tap',
                'bt.gio_bat_dau',
                'bt.gio_ket_thuc',
                'bt.tinh_trang',
                'ctb.ten_ngay_tap'
            )
            ->orderBy('bt.gio_bat_dau', 'asc')
            ->first();
        // 8. Lấy học viên gần đây
       $hocVienGanDay = DB::table('chi_tiet_dang_ky_goi as ct')
        ->join('dang_ky_goi as dkg', 'ct.id_dang_ky_goi', '=', 'dkg.id')
        ->join('clients as hv', 'dkg.id_hoi_vien', '=', 'hv.id')
        ->where('ct.id_trainer', $trainer->id)
        ->where('ct.tinh_trang', 1)
        ->where('ct.so_buoi_pt', '>', 0)
        ->whereRaw('(
            SELECT COUNT(*)
            FROM buoi_tap_pt bt
            WHERE bt.id_chi_tiet_dang_ky_goi = ct.id
            AND bt.id_trainer = ct.id_trainer
            AND bt.tinh_trang = ? ) < ct.so_buoi_pt', [
            BuoiTapPT::TINH_TRANG_HOAN_THANH
        ])
        ->select(
            'hv.id as id_hoi_vien',
            'hv.ho_ten',
            'hv.anh_dai_dien',
            'ct.id as id_chi_tiet_dang_ky_goi',
            'ct.so_buoi_pt'
        )
        ->selectRaw('(
            SELECT COUNT(*)
            FROM buoi_tap_pt bt
            WHERE bt.id_chi_tiet_dang_ky_goi = ct.id
            AND bt.id_trainer = ct.id_trainer
            AND bt.tinh_trang = ? ) as so_buoi_hoan_thanh', [ 
            BuoiTapPT::TINH_TRANG_HOAN_THANH
        ])
        ->orderByDesc('so_buoi_hoan_thanh')
        ->limit(3)
        ->get();

        return response()->json([
            'success' => true,
            'message' => 'Lấy dữ liệu dashboard thành công.',
            'data' => [
                'trainer' => [
                    'id' => $trainer->id,
                    'ho_ten' => $trainer->ho_ten,
                    'hinh_anh' => $trainer->hinh_anh,
                ],
                'thong_ke' => [
                    'tong_ca_day' => $tongCaDay,
                    'ca_hoan_thanh' => $caHoanThanh,
                    'ca_chua_hoan_thanh' => $tongCaDay - $caHoanThanh,
                    'tong_hoc_vien' => $tongHocVien,
                ],
                'lich_day_hom_nay' => $lichDayHomNay,
                'ca_tiep_theo' => $caTiepTheo,
                'hoc_vien_gan_day' => $hocVienGanDay
            ]
        ]);
    }

    
    public function getDoiLichMember(Request $request)
{
    $trainer = Auth::guard('sanctum')->user();

    if (!$trainer) {
        return response()->json([
            'success' => false,
            'message' => 'Vui lòng đăng nhập.'
        ], 401);
    }

    $data = DB::table('buoi_tap_pt as bt')
        ->join('clients as c', 'bt.id_hoi_vien', '=', 'c.id')
        ->leftJoin('lich_tap as lt', 'bt.id_lich_tap', '=', 'lt.id')
        ->leftJoin('dang_ky_chuong_trinh as dkc', 'lt.id_dang_ky_chuong_trinh', '=', 'dkc.id')
        ->where('bt.id', $request->id_buoi_tap_pt)
        ->where('bt.id_trainer', $trainer->id)
        ->where('bt.tinh_trang', 2)
        ->select(
            'bt.id as id_buoi_tap_pt',
            'bt.id_hoi_vien',
            'c.ho_ten as ten_hoi_vien',
            'c.anh_dai_dien',
            DB::raw("DATE_FORMAT(bt.ngay_tap, '%d/%m/%Y') as ngay_doi"),
            'bt.gio_bat_dau as gio_bat_dau_moi',
            'bt.gio_ket_thuc as gio_ket_thuc_moi',
            'bt.ghi_chu',
            DB::raw("(
                SELECT ctb.ten_ngay_tap
                FROM dang_ky_chuong_trinh_bai_tap as dkbt
                JOIN chuong_trinh_bai_tap as ctb
                    ON dkbt.id_chuong_trinh_bai_tap = ctb.id
                WHERE dkbt.id_dang_ky_chuong_trinh = dkc.id
                    AND ctb.ngay_thu = lt.ngay_thu
                LIMIT 1
            ) as ten_ngay_tap")
        )
        ->first();

    if (!$data) {
        return response()->json([
            'success' => false,
            'message' => 'Không tìm thấy lịch tập PT.'
        ], 404);
    }

    return response()->json([
        'success' => true,
        'message' => 'Lấy thông tin lịch PT đã thay đổi thành công.',
        'data' => $data
    ]);
}








  











    
}
