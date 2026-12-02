<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('bang_luong_trainers')) {
            return;
        }

        Schema::create('bang_luong_trainers', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('id_trainer');
            $table->unsignedTinyInteger('thang');
            $table->unsignedSmallInteger('nam');
            $table->decimal('luong_co_ban', 15, 2)->default(0);
            $table->decimal('hoa_hong', 15, 2)->default(0);
            $table->decimal('tien_cong_dang_ky', 15, 2)->default(0);
            $table->unsignedInteger('so_pt_gioi_thieu')->default(0);
            $table->decimal('thuong_gioi_thieu', 15, 2)->default(0);
            $table->decimal('thuong_5_sao', 15, 2)->default(0);
            $table->decimal('tien_phat', 15, 2)->default(0);
            $table->decimal('tong_luong', 15, 2)->default(0);
            $table->string('trang_thai', 30)->default('da_chot'); // tam_tinh | da_chot | da_thanh_toan
            $table->timestamp('ngay_chot')->nullable();
            $table->timestamp('ngay_thanh_toan')->nullable();
            $table->timestamps();

            $table->unique(['id_trainer', 'thang', 'nam'], 'uniq_bang_luong_trainer_thang_nam');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bang_luong_trainers');
    }
};
