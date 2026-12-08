<?php

namespace App\Http\Middleware;

use App\Support\OsSession;
use App\Support\Permissions;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Серверна перевірка права з матриці Permissions (використання: os.can:users.manage). */
class EnsureOsPermission
{
    public function handle(Request $request, Closure $next, string $permission): Response
    {
        if (! OsSession::from($request)->can($permission)) {
            abort(403, 'Недостатньо прав: '.(Permissions::LABELS[$permission] ?? $permission).'.');
        }

        return $next($request);
    }
}
