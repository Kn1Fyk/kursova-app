<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ApplicationStatus;
use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\Category;
use App\Models\Item;
use App\Models\User;
use Illuminate\View\View;

/** Статистика: агрегати рахуються запитами до БД, без кешу — тож завжди відповідають даним. */
class StatisticsController extends Controller
{
    public function index(): View
    {
        $top = Item::with('category')->withActiveCount()
            ->orderByDesc('active_applications_count')->orderBy('title')
            ->limit(5)->get();

        $categories = Category::query()
            ->withCount([
                'items',
                'items as published_count' => fn ($query) => $query->published(),
                // через items: стовпець status є в обох таблицях, тому вказуємо таблицю явно
                'applications as active_count' => fn ($query) => $query->where('applications.status', ApplicationStatus::Active),
            ])
            ->orderBy('name')->get();

        return view('admin.statistics', [
            'counts' => [
                'items' => Item::count(),
                'published' => Item::published()->count(),
                'users' => User::count(),
                'admins' => User::where('role', 'admin')->count(),
                'active' => Application::where('status', ApplicationStatus::Active)->count(),
                'cancelled' => Application::where('status', ApplicationStatus::Cancelled)->count(),
            ],
            'top' => $top,
            'categories' => $categories,
            'full' => Item::published()->with('category')->withActiveCount()->orderBy('starts_at')->get()->filter->isFull()->values(),
        ]);
    }
}
