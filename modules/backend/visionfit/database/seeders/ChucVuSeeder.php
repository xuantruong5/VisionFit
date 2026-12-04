<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class ChucVuSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        DB::table('chuc_vus')->truncate();
        DB::table('chuc_vus')->insert([
            [
                'ten_chuc_vu' => 'Quản lý hệ thống',
                'mo_ta' => 'Quản lý và giám sát toàn bộ hệ thống VisionFit',
                'tinh_trang' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'ten_chuc_vu' => 'Nhân viên phòng gym',
                'mo_ta' => 'Quản lý và hỗ trợ các hoạt động tại phòng gym',
                'tinh_trang' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'ten_chuc_vu' => 'Quản lý huấn luyện viên',
                'mo_ta' => 'Quản lý thông tin và hoạt động huấn luyện viên',
                'tinh_trang' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'ten_chuc_vu' => 'Nhân viên hỗ trợ',
                'mo_ta' => 'Hỗ trợ và giải đáp thắc mắc của người dùng',
                'tinh_trang' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
    }
}
