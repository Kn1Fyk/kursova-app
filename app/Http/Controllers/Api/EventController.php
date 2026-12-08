<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SystemEvent;
use App\Support\OsSession;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class EventController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'group' => ['nullable', Rule::in(array_keys(SystemEvent::GROUPS))],
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        $events = SystemEvent::query()
            ->when($data['group'] ?? null, fn ($q, $group) => $q->where('type', 'like', $group.'.%'))
            ->when($data['q'] ?? null, fn ($q, $text) => $q->where(fn ($w) => $w
                ->where('message', 'like', '%'.$text.'%')->orWhere('actor', 'like', '%'.$text.'%')))
            ->latest('id')->paginate(15)->withQueryString();

        $since = now()->subDay();
        // Підсумки за добу за групами (частина типу до крапки); підрахунок у PHP — сумісно з MySQL і SQLite
        $stats = SystemEvent::where('created_at', '>=', $since)
            ->selectRaw('type, COUNT(*) as total')->groupBy('type')->pluck('total', 'type')
            ->groupBy(fn ($total, $type) => strstr($type, '.', true) ?: $type, true)
            ->map(fn ($items) => $items->sum());

        return response()->json([
            'data' => $events->getCollection()->map(fn (SystemEvent $e) => [
                'id' => $e->id, 'time' => $e->created_at->format('d.m.Y H:i:s'), 'actor' => $e->actor,
                'type' => $e->type, 'message' => $e->message, 'ip' => $e->ip,
            ]),
            'meta' => ['page' => $events->currentPage(), 'pages' => $events->lastPage(), 'total' => $events->total()],
            'groups' => SystemEvent::GROUPS,
            'stats24h' => $stats,
        ]);
    }

    /** Події від інтерфейсу: дії з диском localStorage і завершення процесів. */
    public function store(Request $request)
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(SystemEvent::CLIENT_TYPES)],
            'message' => ['required', 'string', 'max:200'],
        ]);
        $session = OsSession::from($request);
        SystemEvent::log($data['type'], $data['message'], $session->user(), $session->name());

        return response()->json(['logged' => true], 201);
    }
}
