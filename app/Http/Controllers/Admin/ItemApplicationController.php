<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ApplicationStatus;
use App\Http\Controllers\Controller;
use App\Models\Item;
use Illuminate\View\View;

/** Заявки на конкретний практикум: ім’я користувача, дата подання, статус. */
class ItemApplicationController extends Controller
{
    public function index(Item $item): View
    {
        $item->load('category')->loadCount([
            'applications as active_applications_count' => fn ($query) => $query->where('status', ApplicationStatus::Active),
        ]);

        $applications = $item->applications()->with('user')
            ->orderByRaw('CASE WHEN status = ? THEN 0 ELSE 1 END', [ApplicationStatus::Active->value])
            ->latest('updated_at')->latest('id')
            ->get();

        return view('admin.items.applications', ['item' => $item, 'applications' => $applications]);
    }
}
