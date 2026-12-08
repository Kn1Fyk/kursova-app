<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\DB;

/** Активні сеанси з таблиці sessions (SESSION_DRIVER=database) — вкладка «Користувачі» диспетчера завдань. */
class ActiveSessionController extends Controller
{
    public function index()
    {
        if (config('session.driver') !== 'database') {
            return response()->json(['data' => [], 'driver' => config('session.driver')]);
        }

        $rows = DB::table('sessions')
            ->leftJoin('users', 'users.id', '=', 'sessions.user_id')
            ->where('sessions.last_activity', '>=', now()->subMinutes(config('session.lifetime'))->getTimestamp())
            ->orderByDesc('sessions.last_activity')->limit(50)
            ->get(['sessions.id', 'sessions.ip_address', 'sessions.user_agent', 'sessions.last_activity', 'users.name', 'users.role']);

        return response()->json([
            'driver' => 'database',
            'data' => $rows->map(fn ($s) => [
                'current' => $s->id === session()->getId(),
                'user' => $s->name ?? 'Гість / без входу',
                'role' => $s->role ?? 'guest',
                'ip' => $s->ip_address,
                'agent' => mb_substr((string) $s->user_agent, 0, 60),
                'last' => date('H:i:s', $s->last_activity),
            ]),
        ]);
    }
}
