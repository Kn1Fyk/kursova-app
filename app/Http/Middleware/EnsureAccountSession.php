<?php

namespace App\Http\Middleware;

use App\Support\OsSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Дії від імені облікового запису (кабінет, заявки). Якщо у Vikno OS увімкнено гостьовий режим,
 * сеанс тимчасово не має прав власника — і на сайті теж.
 */
class EnsureAccountSession
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_if(OsSession::from($request)->restricted(), 403, 'Увімкнено гостьовий режим Vikno OS: дії від імені облікового запису заблоковано. Розблокуйте сеанс паролем у Vikno OS.');

        return $next($request);
    }
}
