<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SystemEvent;
use App\Support\FileSystem;
use App\Support\OsSession;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class SessionController extends Controller
{
    public function show(Request $request)
    {
        return response()->json(OsSession::from($request)->toArray());
    }

    /**
     * Гостьовий режим для облікового запису: права зменшуються до ролі guest до розблокування,
     * а файли беруться з окремого тимчасового профілю гостя (домашня папка власника недоступна).
     */
    public function restrict(Request $request)
    {
        $session = OsSession::from($request);
        abort_if($session->user() === null, 422, 'Гостьовий сеанс уже має права гостя.');

        if (! $session->restricted()) {
            $request->session()->put('os_settings', $session->settings());
            $request->session()->put('os_restricted', true);
            $request->session()->forget('os_guest_key');
            SystemEvent::log('session.restricted', 'Увімкнено гостьовий режим', $session->user());
        }

        // Без цього cookie «Запам’ятати мене» після завершення сесії (простій або видалена cookie сесії)
        // знову впустило б у систему з повними правами — в обхід пароля для виходу з гостьового режиму.
        Cookie::queue(Cookie::forget(Auth::guard()->getRecallerName()));

        return response()->json(OsSession::from($request)->toArray());
    }

    /** Вихід із гостьового режиму лише з паролем власника облікового запису. */
    public function unlock(Request $request)
    {
        $data = $request->validate(['password' => ['required', 'string']]);
        $user = $request->user();
        abort_if($user === null, 422, 'Немає облікового запису для розблокування.');

        if (! Hash::check($data['password'], $user->password)) {
            SystemEvent::log('session.unlock_failed', 'Невірний пароль під час виходу з гостьового режиму', $user);
            throw ValidationException::withMessages(['password' => 'Невірний пароль.']);
        }

        // Гість «виходить»: його тимчасовий профіль видаляється
        FileSystem::removeGuestProfile($request->session()->get('os_guest_key'));
        $request->session()->forget(['os_restricted', 'os_settings', 'os_guest_key']);
        SystemEvent::log('session.unlocked', 'Гостьовий режим вимкнено', $user);

        return response()->json(OsSession::from($request)->toArray());
    }
}
