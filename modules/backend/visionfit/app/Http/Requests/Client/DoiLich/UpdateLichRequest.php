<?php

namespace App\Http\Requests\Client\DoiLich;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class UpdateLichRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'id_buoi_tap_pt' => 'required|integer|exists:buoi_tap_pt,id',
            'ngay_tap' => 'required|date|after_or_equal:today',
            'gio_bat_dau' => 'required|date_format:H:i',
            'gio_ket_thuc' => 'required|date_format:H:i|after:gio_bat_dau',
            'ghi_chu' => 'nullable|string|max:255',
        ];
    }
    public function messages(): array
    {
        return [
            'id_buoi_tap_pt.required' => 'Vui lòng chọn buổi tập cần đổi lịch.',
            'id_buoi_tap_pt.exists' => 'Buổi tập không tồn tại.',

            'ngay_tap.required' => 'Vui lòng chọn ngày tập mới.',
            'ngay_tap.date' => 'Ngày tập không hợp lệ.',
            'ngay_tap.after_or_equal' => 'Ngày tập mới không được ở quá khứ.',

            'gio_bat_dau.required' => 'Vui lòng chọn giờ bắt đầu.',
            'gio_bat_dau.date_format' => 'Giờ bắt đầu không hợp lệ.',

            'gio_ket_thuc.required' => 'Vui lòng chọn giờ kết thúc.',
            'gio_ket_thuc.date_format' => 'Giờ kết thúc không hợp lệ.',
            'gio_ket_thuc.after' => 'Giờ kết thúc phải sau giờ bắt đầu.',

            'ghi_chu.max' => 'Ghi chú không được vượt quá 255 ký tự.',
        ];
    }
}
