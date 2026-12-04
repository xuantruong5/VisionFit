<?php

namespace App\Http\Requests\Admin;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class TinhBangLuongRequest extends FormRequest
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
            'thang' => 'required|integer|min:1|max:12',
            'nam' => 'required|integer|min:2020',

            // Cấu hình lương do Admin nhập
            'luong_co_ban' => 'nullable|numeric|min:0',
            'hoa_hong_member' => 'nullable|numeric|min:0|max:100',
            'hoa_hong_trainer' => 'nullable|numeric|min:0|max:100',
            'thuong_gioi_thieu_pt' => 'nullable|numeric|min:0',
            'thuong_5_sao' => 'nullable|numeric|min:0',
            'phat_vang' => 'nullable|numeric|min:0',
        ];
    }
    public function messages(): array
    {
        return [
            'thang.required' => 'Vui lòng chọn tháng.',
            'thang.integer' => 'Tháng phải là số nguyên.',
            'thang.min' => 'Tháng phải từ 1 đến 12.',
            'thang.max' => 'Tháng phải từ 1 đến 12.',
            'nam.required' => 'Vui lòng chọn năm.',
            'nam.integer' => 'Năm phải là số nguyên.',
            'nam.min' => 'Năm phải từ 2020 trở lên.',
            'luong_co_ban.numeric' => 'Lương cơ bản phải là số.',
            'luong_co_ban.min' => 'Lương cơ bản không được âm.',
            'hoa_hong_member.numeric' => 'Hoa hồng hội viên phải là số.',
            'hoa_hong_member.min' => 'Hoa hồng hội viên không được âm.',
            'hoa_hong_member.max' => 'Hoa hồng hội viên không được vượt quá 100%.',
            'hoa_hong_trainer.numeric' => 'Hoa hồng PT phải là số.',
            'hoa_hong_trainer.min' => 'Hoa hồng PT không được âm.',
            'hoa_hong_trainer.max' => 'Hoa hồng PT không được vượt quá 100%.',
            'thuong_gioi_thieu_pt.numeric' => 'Thưởng giới thiệu PT phải là số.',
            'thuong_gioi_thieu_pt.min' => 'Thưởng giới thiệu PT không được âm.',
            'thuong_5_sao.numeric' => 'Thưởng 5 sao phải là số.',
            'thuong_5_sao.min' => 'Thưởng 5 sao không được âm.',
            'phat_vang.numeric' => 'Tiền phạt vắng phải là số.',
            'phat_vang.min' => 'Tiền phạt vắng không được âm.',
        ];
    }
}
