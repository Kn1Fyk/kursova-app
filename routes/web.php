<?php

use App\Http\Controllers\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Admin\ItemApplicationController as AdminItemApplicationController;
use App\Http\Controllers\Admin\ItemController as AdminItemController;
use App\Http\Controllers\Admin\StatisticsController as AdminStatisticsController;
use App\Http\Controllers\Admin\UserController as AdminUserController;
use App\Http\Controllers\Api\ActiveSessionController;
use App\Http\Controllers\Api\EventController;
use App\Http\Controllers\Api\FileSystemController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\SoftwareController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\ApplicationController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CabinetController;
use App\Http\Controllers\DesktopController;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\ItemController;
use Illuminate\Support\Facades\Route;

// ---------------------------------------------------------------- Публічна частина (гість)
Route::get('/', [HomeController::class, 'index'])->name('home');
Route::get('/items', [ItemController::class, 'index'])->name('items.index');
Route::get('/items/{item}', [ItemController::class, 'show'])->whereNumber('item')->name('items.show');

// Вхід, реєстрація, гостьовий сеанс Vikno OS
Route::middleware('guest')->group(function () {
    Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:6,1');
    Route::get('/register', [AuthController::class, 'showRegister'])->name('register');
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:6,1');
    Route::post('/guest', [AuthController::class, 'guest'])->name('guest');
});
Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

// ---------------------------------------------------------------- Авторизований користувач
Route::middleware(['auth', 'account'])->group(function () {
    Route::get('/cabinet', [CabinetController::class, 'index'])->name('cabinet');
    Route::post('/items/{item}/applications', [ApplicationController::class, 'store'])
        ->whereNumber('item')->middleware('throttle:30,1')->name('applications.store');
    Route::delete('/applications/{application}', [ApplicationController::class, 'destroy'])
        ->whereNumber('application')->name('applications.destroy');
});

// ---------------------------------------------------------------- Адміністратор (middleware auth + admin)
Route::middleware(['auth', 'admin'])->prefix('admin')->name('admin.')->group(function () {
    Route::get('/', [AdminDashboardController::class, 'index'])->name('dashboard');
    Route::resource('items', AdminItemController::class)->where(['item' => '[0-9]+']);
    Route::patch('/items/{item}/status', [AdminItemController::class, 'updateStatus'])->whereNumber('item')->name('items.status');
    Route::get('/items/{item}/applications', [AdminItemApplicationController::class, 'index'])->whereNumber('item')->name('items.applications');
    Route::get('/statistics', [AdminStatisticsController::class, 'index'])->name('statistics');
    Route::get('/users', [AdminUserController::class, 'index'])->name('users.index');
});

// ---------------------------------------------------------------- Vikno OS — віртуальний лабораторний стенд
Route::middleware('os.session')->group(function () {
    Route::get('/desktop', [DesktopController::class, 'index'])->name('desktop');

    Route::prefix('api')->name('api.')->group(function () {
        Route::get('/session', [SessionController::class, 'show'])->name('session');
        Route::post('/session/restrict', [SessionController::class, 'restrict'])->name('session.restrict');
        Route::post('/session/unlock', [SessionController::class, 'unlock'])
            ->middleware('throttle:6,1')->name('session.unlock');

        Route::put('/settings', [SettingsController::class, 'update'])
            ->middleware('os.can:settings.personalize')->name('settings.update');

        Route::post('/events', [EventController::class, 'store'])
            ->middleware('throttle:60,1')->name('events.store');
        Route::get('/events', [EventController::class, 'index'])
            ->middleware('os.can:events.view')->name('events.index');

        Route::middleware('os.can:users.manage')->group(function () {
            Route::get('/users', [UserController::class, 'index'])->name('users.index');
            Route::patch('/users/{user}', [UserController::class, 'update'])->name('users.update');
            Route::delete('/users/{user}', [UserController::class, 'destroy'])->name('users.destroy');
        });

        Route::get('/sessions', [ActiveSessionController::class, 'index'])
            ->middleware('os.can:sessions.view')->name('sessions.index');

        // Файлова система: права rwx, власники й кошик перевіряє сервер (App\Support\FileSystem)
        Route::prefix('fs')->name('fs.')->controller(FileSystemController::class)
            ->middleware('throttle:240,1')->group(function () {
                Route::get('/', 'index')->name('index');
                Route::post('/', 'store')->name('store');
                Route::delete('/trash', 'emptyTrash')->name('trash.empty');
                Route::get('/{node}', 'show')->whereNumber('node')->name('show');
                Route::put('/{node}', 'update')->whereNumber('node')->name('update');
                Route::patch('/{node}', 'move')->whereNumber('node')->name('move');
                Route::delete('/{node}', 'destroy')->whereNumber('node')->name('destroy');
                Route::post('/{node}/restore', 'restore')->whereNumber('node')->name('restore');
                Route::post('/{node}/chmod', 'chmod')->whereNumber('node')->name('chmod');
                Route::post('/{node}/chown', 'chown')->whereNumber('node')->name('chown');
            });

        // Інсталятор сторонніх веб-програм (.zip, .html або папка з комп’ютера користувача) і їх запуск
        Route::prefix('software')->name('software.')->controller(SoftwareController::class)->group(function () {
            Route::middleware(['os.can:software.install', 'throttle:600,1'])->group(function () {
                Route::post('/uploads', 'begin')->name('uploads.begin');
                Route::post('/uploads/{upload}', 'append')->where('upload', '[A-Za-z0-9]{40}')->name('uploads.append');
                Route::post('/uploads/{upload}/commit', 'commit')->where('upload', '[A-Za-z0-9]{40}')->name('uploads.commit');
                Route::delete('/uploads/{upload}', 'cancel')->where('upload', '[A-Za-z0-9]{40}')->name('uploads.cancel');
            });
            Route::post('/apps/{node}/launch', 'launch')->whereNumber('node')->middleware('throttle:120,1')->name('apps.launch');
        });
    });
});
