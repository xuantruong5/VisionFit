<?php

namespace App\Console\Commands;

use App\Models\PhanTichAiVideo;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

class DonVideoAiCu extends Command
{
    protected $signature = 'ai:don-video-cu';
    protected $description = 'Xóa các file video AI đã quá hạn lưu trữ trên Object Storage/Local nhưng giữ lại số liệu phân tích trong DB';

    public function handle(): int
    {
        $danhSach = PhanTichAiVideo::whereNotNull('duong_dan_video')
            ->whereNotNull('het_han_video')
            ->where('het_han_video', '<', now())
            ->get();

        $daXoa = 0;
        foreach ($danhSach as $banGhi) {
            $disk = $banGhi->o_dia_luu ?: 'local';
            if (Storage::disk($disk)->exists($banGhi->duong_dan_video)) {
                Storage::disk($disk)->delete($banGhi->duong_dan_video);
            }
            $banGhi->update(['duong_dan_video' => null]);
            $daXoa++;
        }

        $this->info("Đã dọn {$daXoa} file video quá hạn (giữ nguyên số liệu lịch sử trong MySQL).");
        return self::SUCCESS;
    }
}
