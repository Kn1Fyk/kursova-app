<?php

namespace App\Http\Requests;

use App\Support\Permissions;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateUserRoleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // право users.manage перевіряє middleware os.can
    }

    public function rules(): array
    {
        return ['role' => ['required', Rule::in(Permissions::ACCOUNT_ROLES)]];
    }

    public function messages(): array
    {
        return ['role.in' => 'Роль облікового запису має бути admin або user.'];
    }
}
