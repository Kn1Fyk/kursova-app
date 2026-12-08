<?php

namespace App\Http\Controllers;

use App\Enums\ItemStatus;
use App\Exceptions\EnrollmentException;
use App\Models\Application;
use App\Models\Item;
use App\Support\Enrollment;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/** Подання та скасування заявок (запис на практикум). Правила — у App\Support\Enrollment. */
class ApplicationController extends Controller
{
    public function store(Request $request, Item $item, Enrollment $enrollment): RedirectResponse
    {
        abort_if($item->status === ItemStatus::Draft, 404);

        try {
            $enrollment->submit($request->user(), $item);
        } catch (EnrollmentException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', "Ви записалися на практикум «{$item->title}».");
    }

    public function destroy(Application $application, Enrollment $enrollment): RedirectResponse
    {
        Gate::authorize('cancel', $application);

        try {
            $enrollment->cancel($application);
        } catch (EnrollmentException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', "Заявку на «{$application->item->title}» скасовано — місце звільнено.");
    }
}
