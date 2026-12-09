<?php

namespace App\Http\Requests\Client\HoSo;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class UpdateProfileRequest extends FormRequest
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
            'ho_ten' => 'nullable|string|max:255',
            'so_dien_thoai' => [ 'nullable', 'string','regex:/^(0|\+84)[0-9]{9}$/', ],
            'email' => 'nullable|email|max:255',
            'chieu_cao_cm' => 'required|numeric|min:30|max:250',
            'can_nang_kg' => 'required|numeric|min:20|max:300',
            'muc_tieu_hien_tai' => 'nullable|string|max:255',
            'cap_do_hien_tai' => 'nullable|string|max:255',
            'noi_tap_uu_tien' => 'nullable|string|max:255',
            'dang_nguoi' => 'nullable|string|max:255',
            'ngay_sinh' => 'nullable|date_format:d/m/Y',
            'gioi_tinh' => 'nullable',
        ];
    }
     public function messages(): array
    {
        return [
            'ho_ten.string' => 'Họ tên phải là chuỗi ký tự.',
            'ho_ten.max' => 'Họ tên không được vượt quá 255 ký tự.',

            'so_dien_thoai.string' => 'Số điện thoại không hợp lệ.',
            'so_dien_thoai.regex' => 'Số điện thoại phải có 10 chữ số hoặc bắt đầu bằng +84.',

            'email.email' => 'Email không đúng định dạng.',
            'email.max' => 'Email không được vượt quá 255 ký tự.',

            'chieu_cao_cm.required' => 'Vui lòng nhập chiều cao.',
            'chieu_cao_cm.numeric' => 'Chiều cao phải là số.',
            'chieu_cao_cm.min' => 'Chiều cao tối thiểu là 30 cm.',
            'chieu_cao_cm.max' => 'Chiều cao tối đa là 250 cm.',

            'can_nang_kg.required' => 'Vui lòng nhập cân nặng.',
            'can_nang_kg.numeric' => 'Cân nặng phải là số.',
            'can_nang_kg.min' => 'Cân nặng tối thiểu là 20 kg.',
            'can_nang_kg.max' => 'Cân nặng tối đa là 300 kg.',

            'ngay_sinh.date_format' => 'Ngày sinh phải có định dạng DD/MM/YYYY.',
        ];
    }
}
