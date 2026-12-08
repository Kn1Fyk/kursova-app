<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ApplicationStatus;
use App\Enums\ItemStatus;
use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\Item;
use App\Models\User;
use Illuminate\View\View;

/** Головна сторінка адміністративної панелі: загальні показники, останні заявки, найближчі практикуми. */
class DashboardController extends Controller
{
    public function index(): View
    {
        return view('admin.dashboard', [
            'counts' => [
                'items' => Item::count(),
                'published' => Item::where('status', ItemStatus::Published)->count(),
                'drafts' => Item::where('status', ItemStatus::Draft)->count(),
                'archived' => Item::where('status', ItemStatus::Archived)->count(),
                'users' => User::count(),
                'active' => Application::where('status', ApplicationStatus::Active)->count(),
            ],
            'latest' => Application::with(['user', 'item'])->latest('updated_at')->latest('id')->limit(8)->get(),
            'soon' => Item::published()->upcoming()->withActiveCount()->orderBy('starts_at')->limit(5)->get(),
        ]);
    }
}
