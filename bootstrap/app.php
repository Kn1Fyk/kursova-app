<?php

use App\Http\Controllers\WebAppController;
use App\Http\Middleware\EnsureAccountSession;
use App\Http\Middleware\EnsureAdmin;
use App\Http\Middleware\EnsureOsPermission;
use App\Http\Middleware\EnsureOsSession;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        // Файли встановлених веб-програм: поза групою web (без cookie, сеансу й CSRF) — доступ лише за дескриптором
        then: function () {
            Route::match(['GET', 'HEAD', 'OPTIONS'], '/vapp/{ticket}/{path?}', [WebAppController::class, 'show'])
                ->where(['ticket' => '[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', 'path' => '.*'])
                ->name('vapp.file');
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'os.session' => EnsureOsSession::class,
            'os.can' => EnsureOsPermission::class,
            'admin' => EnsureAdmin::class,
            'account' => EnsureAccountSession::class,
        ]);
        // Тему екрана Vikno OS записує JavaScript, тому cookie не шифрується (значення перевіряється на сервері)
        $middleware->encryptCookies(except: ['vikno_theme']);
        // Вміст файлів програм, що встановлюються, передається байт у байт: без обрізання пробілів і заміни '' на null
        $middleware->trimStrings(except: [fn (Request $request) => $request->is('api/software/uploads/*')]);
        $middleware->convertEmptyStringsToNull(except: [fn (Request $request) => $request->is('api/software/uploads/*')]);
        // Увійшов і відкрив /login чи /register — адміністратора ведемо в панель, користувача — у кабінет
        $middleware->redirectUsersTo(fn (Request $request) => $request->user()?->isAdmin()
            ? route('admin.dashboard')
            : route('cabinet'));
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
