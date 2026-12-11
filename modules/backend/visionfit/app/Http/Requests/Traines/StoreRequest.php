<?php

namespace App\Http\Requests\Traines;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class StoreRequest extends FormRequest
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
            'ho_ten' => ['required', 'string', 'max:255'],
            'email' => [ 'required','string','email:rfc','regex:/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/','max:255', 'unique:trainers,email',],
            'password' => [ 'required', 'string','min:8', 'max:255','regex:/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/', 'confirmed',],
            'so_dien_thoai' => [ 'nullable', 'string', 'max:20',],
            'ngay_sinh' => [ 'nullable', 'date',],
            'gioi_tinh' => [ 'nullable', 'integer', 'in:0,1,2',],
            'ma_gioi_thieu' => ['nullable','string',],
            'cv' => ['required', 'file', 'mimes:pdf,doc,docx', 'max:10240'],
        ];
    }
    public function messages(): array
    {
        return [
            'ho_ten.required' => 'Vui lòng nhập họ tên.',
            'email.required' => 'Vui lòng nhập email.',
            'email.email' => 'Email không đúng định dạng.',
            'email.unique' => 'Email đã được sử dụng.',
            'email.regex' => 'Email phải có tên miền đầy đủ, ví dụ: example@gmail.com.',
            'email.max' => 'Email không được vượt quá 255 ký tự.',

            'password.required' => 'Vui lòng nhập mật khẩu.',
            'password.min' => 'Mật khẩu phải có ít nhất 8 ký tự.',
            'password.max' => 'Mật khẩu không được vượt quá 255 ký tự.',
            'password.regex' => 'Mật khẩu phải có ít nhất một chữ hoa, một chữ thường, một chữ số và một ký tự đặc biệt (@$!%*?&).',
            'password.confirmed' => 'Xác nhận mật khẩu không khớp.',

            'gioi_tinh.in' => 'Giới tính không hợp lệ.',
            'cv.required' => 'Vui lòng chọn CV xin việc.',
            'cv.file' => 'File CV không hợp lệ.',
            'cv.mimes' => 'CV chỉ được phép là PDF, DOC hoặc DOCX.',
            'cv.max' => 'CV không được vượt quá 10MB.',
        ];
    }
}
