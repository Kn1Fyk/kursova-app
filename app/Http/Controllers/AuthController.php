<?php

namespace App\Http\Controllers;

use App\Models\SystemEvent;
use App\Models\User;
use App\Models\UserSetting;
use App\Support\FileSystem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** Реєстрація, вхід, вихід і гостьовий сеанс Vikno OS (без облікового запису). */
class AuthController extends Controller
{
    public function showLogin(): View
    {
        return view('auth.login');
    }

    public function showRegister(): View
    {
        return view('auth.register');
    }

    public function login(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (! Auth::attempt($credentials, $request->boolean('remember'))) {
            SystemEvent::log('auth.failed', 'Невдала спроба входу: '.$credentials['email'], actor: $credentials['email']);
            throw ValidationException::withMessages(['email' => 'Невірний email або пароль.']);
        }

        // Новий ідентифікатор сесії після входу (захист від фіксації сесії)
        $request->session()->regenerate();
        $this->endGuestSession($request);
        SystemEvent::log('auth.login', 'Вхід у систему', $request->user());

        // Туди, куди користувач ішов до входу; інакше адміністратора — у панель, користувача — у кабінет
        return redirect()->intended($request->user()->isAdmin() ? route('admin.dashboard') : route('cabinet'));
    }

    public function register(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:60'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'confirmed', 'min:8'],
        ]);

        // Роль не приймається з форми: новий обліковий запис завжди отримує 'user' (DEFAULT у БД і в моделі)
        $user = User::create($data);
        $user->settings()->create(UserSetting::DEFAULTS);

        Auth::login($user);
        $request->session()->regenerate();
        $this->endGuestSession($request);
        SystemEvent::log('auth.register', 'Створено обліковий запис '.$user->email, $user);

        return redirect()->intended(route('cabinet'))->with('success', 'Обліковий запис створено. Ласкаво просимо!');
    }

    public function guest(Request $request): RedirectResponse
    {
        $request->session()->regenerate();
        $request->session()->put('os_guest', ['started_at' => now()->toIso8601String()]);
        SystemEvent::log('session.guest', 'Запуск гостьового сеансу');

        return redirect()->route('desktop');
    }

    public function logout(Request $request): RedirectResponse|JsonResponse
    {
        $user = $request->user();
        SystemEvent::log('auth.logout', $user ? 'Вихід із системи' : 'Завершення гостьового сеансу', $user);
        FileSystem::removeGuestProfile($request->session()->get('os_guest_key'));

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return $request->expectsJson()
            ? response()->json(['redirect' => route('home')])
            : redirect()->route('home')->with('success', 'Ви вийшли із системи.');
    }

    /** Після входу гостьовий сеанс і гостьовий режим завершуються, тимчасовий профіль гостя видаляється. */
    private function endGuestSession(Request $request): void
    {
        FileSystem::removeGuestProfile($request->session()->get('os_guest_key'));
        $request->session()->forget(['os_guest', 'os_restricted', 'os_settings', 'os_guest_key']);
    }
}
