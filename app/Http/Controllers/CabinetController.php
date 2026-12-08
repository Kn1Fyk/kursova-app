<?php

namespace App\Http\Controllers;

use App\Enums\ApplicationStatus;
use Illuminate\Http\Request;
use Illuminate\View\View;

/** Особистий кабінет: дані облікового запису й лише власні заявки (через зв’язок user → applications). */
class CabinetController extends Controller
{
    public function index(Request $request): View
    {
        $user = $request->user();
        $applications = $user->applications()
            ->with(['item' => fn ($query) => $query->withActiveCount(), 'item.category'])
            ->latest('updated_at')->latest('id')
            ->get();

        return view('cabinet.index', [
            'user' => $user,
            'applications' => $applications,
            'activeCount' => $applications->where('status', ApplicationStatus::Active)->count(),
        ]);
    }
}
