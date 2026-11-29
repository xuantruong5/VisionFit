<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // User::factory(10)->create();

        $this->call([
            ClientSeeder::class,
            PhongTapSeeder::class,
            TrainerSeeder::class,
            AdminSeeder::class,
            ChuongTrinhBaiTapSeeder::class,
            ChuongTrinhTapSeeder::class,
            BaiTapSeeder::class,
            // DangKyChuongTrinhSeeder::class,
            MonAnSeeder::class,
            KeHoachAnSeeder::class,
            KhauPhanAnSeeder::class,
            ChatSeeder::class,
            BachKhoaToanThuSeeder::class,
            CapDoSeeder::class,
            ChiTietBaiTapSeeder::class,
            BaiTapNhomCoSeeder::class,
            LichTapSeeder::class,
            LichTapChuongTrinhSeeder::class,
            NoiTapSeeder::class,
            MucTieuDinhDuongSeeder::class,
            ChuongTrinhBaiTapChiTietSeeder::class,
            BaiTapPhanLoaiSeeder::class,
            GoiTapSeeder::class,
            // DangKyGoiSeeder::class,
            KhuyenMaiSeeder::class,
            MocPhanThuongChuoiTapSeeder::class,
            ChucVuSeeder::class,
       ]);
    }
}
