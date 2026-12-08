<?php

namespace App\Support;

use App\Models\User;
use App\Models\UserSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Поточний сеанс Vikno OS: обліковий запис або гостьовий сеанс без облікового запису.
 * Ефективна роль = 'guest', якщо користувач увімкнув гостьовий режим (os_restricted).
 */
class OsSession
{
    public function __construct(private Request $request) {}

    public static function from(?Request $request = null): self
    {
        return new self($request ?? request());
    }

    public function user(): ?User
    {
        return $this->request->user();
    }

    public function isGuestSession(): bool
    {
        return $this->user() === null && $this->request->session()->has('os_guest');
    }

    public function active(): bool
    {
        return $this->user() !== null || $this->isGuestSession();
    }

    public function restricted(): bool
    {
        return $this->user() !== null && (bool) $this->request->session()->get('os_restricted', false);
    }

    public function baseRole(): string
    {
        return $this->user()?->role ?? 'guest';
    }

    public function role(): string
    {
        return $this->restricted() ? 'guest' : $this->baseRole();
    }

    public function can(string $permission): bool
    {
        return $this->active() && Permissions::allows($this->role(), $permission);
    }

    public function name(): string
    {
        return $this->user()?->name ?? 'Гість';
    }

    /**
     * Ключ тимчасового профілю гостя (домашня папка гостьового сеансу або гостьового режиму).
     * Профіль видаляється після виходу гостя — як гостьовий обліковий запис у Windows.
     */
    public function guestKey(): ?string
    {
        if (! $this->isGuestSession() && ! $this->restricted()) {
            return null;
        }
        $key = $this->request->session()->get('os_guest_key');
        if (! is_string($key) || $key === '') {
            $key = Str::lower(Str::random(16));
            $this->request->session()->put('os_guest_key', $key);
        }

        return $key;
    }

    /** Налаштування: тимчасові (гість, обмежений режим) або збережені в БД. */
    public function settings(): array
    {
        $temporary = $this->request->session()->get('os_settings');
        if (is_array($temporary)) {
            return array_merge(UserSetting::DEFAULTS, $temporary);
        }
        $stored = $this->user()?->settings;

        return $stored ? $stored->only(array_keys(UserSetting::DEFAULTS)) : UserSetting::DEFAULTS;
    }

    public function toArray(): array
    {
        $user = $this->user();

        return [
            'user' => $user ? ['id' => $user->id, 'name' => $user->name, 'email' => $user->email] : null,
            'name' => $this->name(),
            'baseRole' => $this->baseRole(),
            'role' => $this->role(),
            'roleLabel' => Permissions::ROLE_LABELS[$this->role()],
            'restricted' => $this->restricted(),
            'guestSession' => $this->isGuestSession(),
            'permissions' => Permissions::for($this->role()),
            'settings' => $this->settings(),
        ];
    }
}
