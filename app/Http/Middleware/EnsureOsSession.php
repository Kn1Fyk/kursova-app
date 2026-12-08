<?php

namespace App\Http\Middleware;

use App\Support\OsSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Пускає у Vikno OS лише після входу або запуску гостьового сеансу. */
class EnsureOsSession
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! OsSession::from($request)->active()) {
            // redirect()->guest запам’ятовує адресу — після входу користувач повернеться у Vikno OS
            return $request->expectsJson()
                ? response()->json(['message' => 'Сеанс завершено. Увійдіть знову.'], 401)
                : redirect()->guest(route('login'));
        }

        return $next($request);
    }
}
