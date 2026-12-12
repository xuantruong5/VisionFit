<?php

namespace App\Http\Requests\Client;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class UploadAvatarRequest extends FormRequest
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
            'anh_dai_dien' => 'required|image|mimes:jpg,jpeg,png,webp|max:5120',
        ];
    }
    public function messages(): array
    {
        return [
            'anh_dai_dien.required' => 'Vui lòng chọn ảnh đại diện.',
            'anh_dai_dien.image' => 'File tải lên phải là hình ảnh.',
            'anh_dai_dien.mimes' => 'Ảnh phải có định dạng JPG, JPEG, PNG hoặc WEBP.',
            'anh_dai_dien.max' => 'Dung lượng ảnh không được vượt quá 5MB.',
        ];
    }
}
