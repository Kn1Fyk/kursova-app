<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ApplicationStatus;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\View\View;

/** Інформація про зареєстрованих користувачів та їхні заявки. */
class UserController extends Controller
{
    public function index(): View
    {
        $users = User::query()
            ->withCount([
                'applications as active_count' => fn ($query) => $query->where('status', ApplicationStatus::Active),
                'applications as cancelled_count' => fn ($query) => $query->where('status', ApplicationStatus::Cancelled),
            ])
            ->orderByRaw("CASE WHEN role = 'admin' THEN 0 ELSE 1 END")->orderBy('name')
            ->paginate(20);

        return view('admin.users.index', ['users' => $users]);
    }
}
