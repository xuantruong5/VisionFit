<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PhanTichAiVideo extends Model
{
    protected $table = 'phan_tich_ai_videos';

    protected $fillable = [
        'id_client',
        'id_trainer',
        'ten_video',
        'bai_tap',
        'ten_bai_tap',
        'o_dia_luu',
        'duong_dan_video',
        'dung_luong_bytes',
        'thoi_luong_giay',
        'tong_rep',
        'rep_dat',
        'diem_ai',
        'ket_qua_ai',
        'trang_thai',
        'diem_trainer',
        'nhan_xet_trainer',
        'thoi_gian_duyet',
        'het_han_video',
    ];

    protected $casts = [
        'ket_qua_ai' => 'array',
        'thoi_gian_duyet' => 'datetime',
        'het_han_video' => 'datetime',
    ];

    public function client()
    {
        return $this->belongsTo(Client::class, 'id_client');
    }

    public function trainer()
    {
        return $this->belongsTo(Trainer::class, 'id_trainer');
    }
}
