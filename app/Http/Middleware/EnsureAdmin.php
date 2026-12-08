<?php

namespace App\Http\Middleware;

use App\Support\OsSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Адміністративні маршрути — лише для ролі admin (використовується після middleware auth).
 * Береться ефективна роль: адміністратор у гостьовому режимі Vikno OS тимчасово втрачає права.
 */
class EnsureAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(OsSession::from($request)->role() === 'admin', 403, 'Доступ заборонено: розділ доступний лише адміністратору.');

        return $next($request);
    }
}
