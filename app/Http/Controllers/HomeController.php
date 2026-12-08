<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Models\Item;
use Illuminate\View\View;

class HomeController extends Controller
{
    /** Головна: призначення системи, актуальні практикуми (опубліковані з майбутньою датою початку), категорії. */
    public function index(): View
    {
        $upcoming = Item::published()->upcoming()
            ->with('category')->withActiveCount()
            ->orderBy('starts_at')->limit(6)->get();

        $categories = Category::query()
            ->withCount(['items' => fn ($query) => $query->published()])
            ->orderBy('name')->get();

        return view('home', [
            'upcoming' => $upcoming,
            'categories' => $categories,
            'totals' => [
                'published' => Item::published()->count(),
                'upcoming' => Item::published()->upcoming()->count(),
                'categories' => $categories->count(),
            ],
        ]);
    }
}
