<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;
class ThongBaoController extends Controller
{
    public function danhSach()
    {
        $hoiVien = Auth::guard('sanctum')->user();
        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }
        $query = DB::table('thong_bao')
            ->where('id_nguoi_nhan', $hoiVien->id)
            ->where('vai_tro', 'hoi_vien')
            ->whereNull('deleted_at');
        $soThongBaoChuaDoc = (clone $query)
            ->where('da_doc', 0)
            ->count();
        $thongBao = $query
            // ->orderBy('da_doc')
            ->orderByDesc('created_at')
            ->paginate(20);
        return response()->json([
            'success' => true,
            'so_thong_bao_chua_doc' => $soThongBaoChuaDoc,
            'data' => $thongBao,
        ]);
    }
    public function danhDauDaDoc($id)
    {
        $hoiVien = Auth::guard('sanctum')->user();

        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $thongBao = DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $hoiVien->id)
            ->where('vai_tro', 'hoi_vien')
            ->whereNull('deleted_at')
            ->first();

        if (!$thongBao) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thông báo.',
            ], 404);
        }

        DB::table('thong_bao')
            ->where('id', $id)
            ->update([
                'da_doc' => 1,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã đánh dấu thông báo đã đọc.',
        ]);
    }
    public function danhDauTatCaDaDoc()
    {
        $hoiVien = Auth::guard('sanctum')->user();

        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        DB::table('thong_bao')
            ->where('id_nguoi_nhan', $hoiVien->id)
            ->where('vai_tro', 'hoi_vien')
            ->where('da_doc', 0)
            ->whereNull('deleted_at')
            ->update([
                'da_doc' => 1,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã đọc tất cả thông báo.',
        ]);
    }
    public function xoa($id)
    {
        $hoiVien = Auth::guard('sanctum')->user();

        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $soLuong = DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $hoiVien->id)
            ->where('vai_tro', 'hoi_vien')
            ->whereNull('deleted_at')
            ->update([
                'deleted_at' => now(),
                'updated_at' => now(),
            ]);

        if (!$soLuong) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thông báo.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Đã xóa thông báo.',
        ]);
    }
    public function xoaTatCa()
    {
        $hoiVien = Auth::guard('sanctum')->user();

        if (!$hoiVien) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        DB::table('thong_bao')
            ->where('id_nguoi_nhan', $hoiVien->id)
            ->where('vai_tro', 'hoi_vien')
            ->whereNull('deleted_at')
            ->update([
                'deleted_at' => now(),
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã xóa tất cả thông báo.',
        ]);
    }

    // trainer
    public function MemberTrainers(Request $request)
    {
        // Lấy PT đang đăng nhập
        $trainer = Auth::guard('sanctum')->user() ?? $request->trainer;

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        // Lấy danh sách thông báo của PT
        $thongBao = DB::table('thong_bao')
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->whereNull('deleted_at')
            ->orderBy('created_at', 'desc')
            ->get();

        // Đếm thông báo chưa đọc
        $soThongBaoChuaDoc = DB::table('thong_bao')
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->where('da_doc', 0)
            ->whereNull('deleted_at')
            ->count();

        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách thông báo thành công.',
            'data' => $thongBao,
            'so_thong_bao_chua_doc' => $soThongBaoChuaDoc,
        ], 200);
    }

    // đánh dấu đã đọc 
    public function TrainersDaDoc($id)
    {
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $thongBao = DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->whereNull('deleted_at')
            ->first();

        if (!$thongBao) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thông báo.',
            ], 404);
        }

        DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->update([
                'da_doc' => 1,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã đánh dấu thông báo đã đọc.',
        ]);
    }

    // đánh dấu tất cả đã đọc 
    public function TrainersTatCaDaDoc()
    {
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        DB::table('thong_bao')
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->where('da_doc', 0)
            ->whereNull('deleted_at')
            ->update([
                'da_doc' => 1,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã đọc tất cả thông báo.',
        ]);
    }

    //Xóa một thông báo
    public function TrainersXoa($id)
    {
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $soLuong = DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->whereNull('deleted_at')
            ->update([
                'deleted_at' => now(),
                'updated_at' => now(),
            ]);

        if (!$soLuong) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thông báo.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Đã xóa thông báo.',
        ]);
    }

    // Xóa tất cả thông báo
    public function xoaTatCaThongBaoTrainer()
    {
        $trainer = Auth::guard('sanctum')->user();

        if (!$trainer) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        DB::table('thong_bao')
            ->where('id_nguoi_nhan', $trainer->id)
            ->where('vai_tro', 'trainer')
            ->whereNull('deleted_at')
            ->update([
                'deleted_at' => now(),
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã xóa tất cả thông báo.',
        ]);
    }



    // =====================================================
    // 1. LẤY DANH SÁCH THÔNG BÁO ADMIN
    // =====================================================
    
    public function AdminGetAll()
    {
        // Lấy tài khoản Admin đang đăng nhập
        $admin = Auth::guard('sanctum')->user();

        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        // Lấy danh sách thông báo của Admin
        $thongBao = DB::table('thong_bao')
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->whereNull('deleted_at')
            ->orderByDesc('created_at')
            ->get()
            ->map(function ($item) {
                return [
                    'id' => $item->id,
                    'title' => $item->tieu_de,
                    'message' => $item->noi_dung,
                    'type' => $item->loai,
                    'read_at' => $item->da_doc && $item->updated_at ? Carbon::parse($item->updated_at)->format('d/m/Y H:i:s')  : null,
                    'created_at' => $item->created_at  ? Carbon::parse($item->created_at)->format('d/m/Y H:i:s') : null,
                    'data' => null,
                ];
            });

        return response()->json([
            'success' => true,
            'message' => 'Lấy danh sách thông báo thành công.',
            'data' => $thongBao,
        ]);
    }

    // =====================================================
    // 2. ĐẾM THÔNG BÁO CHƯA ĐỌC
    // =====================================================
    public function AdminUnreadCount()
    {
        $admin = Auth::guard('sanctum')->user();

        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $count = DB::table('thong_bao')
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->where('da_doc', 0)
            ->whereNull('deleted_at')
            ->count();

        return response()->json([
            'success' => true,
            'count' => $count,
        ]);
    }


    // =====================================================
    // 3. ĐÁNH DẤU MỘT THÔNG BÁO ĐÃ ĐỌC
    // =====================================================
    public function AdminDaDoc($id)
    {
        $admin = Auth::guard('sanctum')->user();

        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $thongBao = DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->whereNull('deleted_at')
            ->first();

        if (!$thongBao) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thông báo.',
            ], 404);
        }

        if ($thongBao->da_doc == 1) {
            return response()->json([
                'success' => true,
                'message' => 'Thông báo đã được đọc trước đó.',
            ]);
        }

        DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->whereNull('deleted_at')
            ->update([
                'da_doc' => 1,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã đánh dấu thông báo đã đọc.',
        ]);
    }


    // =====================================================
    // 4. ĐÁNH DẤU TẤT CẢ THÔNG BÁO ĐÃ ĐỌC
    // =====================================================
    public function AdminTatCaDaDoc()
    {
        $admin = Auth::guard('sanctum')->user();

        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        DB::table('thong_bao')
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->where('da_doc', 0)
            ->whereNull('deleted_at')
            ->update([
                'da_doc' => 1,
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã đọc tất cả thông báo.',
        ]);
    }


    // =====================================================
    // 5. XÓA MỘT THÔNG BÁO (SOFT DELETE)
    // =====================================================
    public function AdminXoa($id)
    {
        $admin = Auth::guard('sanctum')->user();

        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $soLuong = DB::table('thong_bao')
            ->where('id', $id)
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->whereNull('deleted_at')
            ->update([
                'deleted_at' => now(),
                'updated_at' => now(),
            ]);

        if (!$soLuong) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thông báo.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Đã xóa thông báo.',
        ]);
    }


    // =====================================================
    // 6. XÓA TẤT CẢ THÔNG BÁO ADMIN
    // =====================================================
    public function AdminXoaTatCa()
    {
        $admin = Auth::guard('sanctum')->user();

        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        DB::table('thong_bao')
            ->where('id_nguoi_nhan', $admin->id)
            ->where('vai_tro', 'admin')
            ->whereNull('deleted_at')
            ->update([
                'deleted_at' => now(),
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Đã xóa tất cả thông báo.',
        ]);
    }













}
