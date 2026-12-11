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
        Schema::create('device_tokens', function (Blueprint $table) {
            $table->id();
             // ID tài khoản
            $table->unsignedBigInteger('user_id');
            // hoi_vien hoặc trainer
            $table->string('role', 30);
            // android, ios hoặc web
            $table->string('device', 30)->default('android');
            // SHA-256 của FCM Token, chống trùng
            $table->char('token_hash', 64)->unique();
            // FCM Token thực tế
            $table->text('fcm_token');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('device_tokens');
    }
};
