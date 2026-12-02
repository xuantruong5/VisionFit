<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('phan_tich_ai_videos', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('id_client')->index();
            $table->unsignedBigInteger('id_trainer')->nullable()->index();

            // Metadata video (file MP4 lưu ngoài Object Storage MinIO/S3 hoặc Storage local)
            $table->string('ten_video')->nullable();
            $table->string('bai_tap', 50)->default('squat');
            $table->string('ten_bai_tap', 100)->default('Gánh đùi (Squat)');
            $table->string('o_dia_luu', 30)->default('local');
            $table->string('duong_dan_video')->nullable();
            $table->unsignedBigInteger('dung_luong_bytes')->default(0);
            $table->decimal('thoi_luong_giay', 6, 2)->nullable();

            // Kết quả AI chấm sơ bộ
            $table->unsignedSmallInteger('tong_rep')->default(0);
            $table->unsignedSmallInteger('rep_dat')->default(0);
            $table->unsignedTinyInteger('diem_ai')->default(0);
            $table->json('ket_qua_ai')->nullable();

            // Kết quả Trainer kiểm tra & chốt lại (Human-in-the-Loop)
            // cho_duyet | da_duyet | da_dieu_chinh | tu_choi
            $table->string('trang_thai', 30)->default('cho_duyet')->index();
            $table->unsignedTinyInteger('diem_trainer')->nullable();
            $table->text('nhan_xet_trainer')->nullable();
            $table->timestamp('thoi_gian_duyet')->nullable();

            // Chính sách giữ file video (hết hạn thì xóa file MP4, giữ lại số liệu DB)
            $table->timestamp('het_han_video')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('phan_tich_ai_videos');
    }
};
