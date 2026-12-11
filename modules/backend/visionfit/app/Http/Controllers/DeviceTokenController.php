<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;
use App\Services\FirebaseService;

class DeviceTokenController extends Controller
{
    
    // Đăng ký FCM Token cho hội viên
    public function storeClient(Request $request)
    {
        return $this->saveToken($request, 'hoi_vien');
    }

    // Đăng ký FCM Token cho trainer
    public function storeTrainer(Request $request)
    {
        return $this->saveToken($request, 'trainer');
    }
    public function storeAdmin(Request $request)
    {
        return $this->saveToken($request, 'admin');
    }

    // Lưu FCM Token
    private function saveToken(Request $request, $role)
    {
        $request->validate([
            'fcm_token' => 'required|string',
            'device' => 'nullable|in:android,ios,web',
        ]);

        // Lấy tài khoản đang đăng nhập bằng Sanctum
        $user = Auth::guard('sanctum')->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        $token = $request->fcm_token;
        $tokenHash = hash('sha256', $token);

        DB::table('device_tokens')->updateOrInsert(
            [
                'token_hash' => $tokenHash,
            ],
            [
                'user_id' => $user->getAuthIdentifier(),
                'role' => $role,
                'device' => $request->device ?? 'android',
                'fcm_token' => $token,
                'updated_at' => now(),
                'created_at' => now(),
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'Đăng ký thiết bị nhận thông báo thành công',
        ]);
    }
    public function sendTestClient(FirebaseService $firebase)
    {
        $user = Auth::guard('sanctum')->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Vui lòng đăng nhập.',
            ], 401);
        }

        // Lấy thiết bị của hội viên đang đăng nhập
        $device = DB::table('device_tokens')
            ->where('user_id', $user->getAuthIdentifier())
            ->where('role', 'hoi_vien')
            ->first();

        if (!$device) {
            return response()->json([
                'success' => false,
                'message' => 'Không tìm thấy thiết bị đã đăng ký FCM.',
            ], 404);
        }

        // Gửi thông báo FCM
        $firebase->sendToDevice(
            $device->fcm_token,
            'VisionFit - Thông báo thử',
            'Chúc mừng! Bạn đã nhận được thông báo từ Firebase.',
            [
                'type' => 'test',
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'Gửi thông báo FCM thành công.',
        ]);
    }


}
