<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('clients', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('id_phong_tap')->nullable();
            $table->string('email')->unique();
            $table->string('password');
            $table->string('ho_ten');
            $table->string('so_dien_thoai')->nullable();
            $table->string('anh_dai_dien', 500)->nullable();
            $table->date('ngay_sinh')->nullable();
            $table->string('gioi_tinh')->default(0)->comment('0: Nam, 1: Nu, 2: Khác');
            $table->decimal('chieu_cao_cm', 5, 2)->nullable();
            $table->decimal('can_nang_kg', 5, 2)->nullable();
            $table->string('dang_nguoi', 500)->nullable(); // kiểu như đưa hình cho người ta chọn 
            $table->string('muc_tieu_hien_tai', 50)->nullable();
            $table->string('muc_tieu_hoat_dong')->default(0)->comment('1: Ít vận động, 2: Vận động nhẹ, 3: Vận động thường xuyên, 4: Vận động nhiều');
            $table->string('cap_do_hien_tai', 50)->nullable();
            $table->string('noi_tap_uu_tien', 30)->nullable();
            $table->string('trang_thai_ho_so', 30)->nullable();
            $table->integer('ngan_sach_ban_dau')->nullable();
            $table->string('ma_gioi_thieu', 50)->nullable()->unique();
            $table->integer('tinh_trang')->default(0); 
            $table->text('note')->nullable();
            $table->json('di_ung')->nullable();
            $table->json('che_do_an_ua_thich')->nullable();
            $table->unsignedTinyInteger('muc_ngan_sach_an_uong')->nullable()->comment('1: Tiết kiệm (<50k/ngày), 2: Vừa phải (50k-100k/ngày), 3: Thoải mái (>100k/ngày)');
            $table->string('hash_reset')->nullable(); // quên mật khẩu 
            $table->string('hash_active')->nullable(); // kích hoạt tài khoản 
            $table->integer('is_active')->default(0); // đã kích hoạt chưa 
            $table->integer('is_block')->default(0);// có bị khóa không 
            $table->timestamp('ngay_cap_nhat_chi_so')->nullable();
            $table->timestamp('hash_reset_expires_at')->nullable();
            $table->unsignedTinyInteger('otp_attempts')->default(0);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('clients');
    }
};
