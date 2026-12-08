<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class RestrictedModeTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_restrict_session_and_unlock_only_with_password(): void
    {
        $user = User::factory()->create(['password' => Hash::make('Vikno2026!')]);
        $user->settings()->create(UserSetting::DEFAULTS);
        $this->actingAs($user);

        $this->getJson('/api/session')->assertJsonPath('role', 'user')->assertJson(['permissions' => ['files.delete' => true]]);

        $this->postJson('/api/session/restrict')->assertOk()
            ->assertJsonPath('role', 'guest')->assertJsonPath('baseRole', 'user')
            ->assertJsonPath('restricted', true)->assertJson(['permissions' => ['files.delete' => false]]);

        // У гостьовому режимі налаштування не потрапляють у БД
        $this->putJson('/api/settings', ['theme' => 'minimal', 'wallpaper' => 'sunset', 'accent' => '#db2777', 'icon_size' => 'small', 'show_seconds' => false])
            ->assertJsonPath('storage', 'session');
        $this->assertSame('retro', $user->settings->fresh()->theme);

        $this->postJson('/api/session/unlock', ['password' => 'wrong'])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->getJson('/api/session')->assertJsonPath('restricted', true);

        $this->postJson('/api/session/unlock', ['password' => 'Vikno2026!'])->assertOk()
            ->assertJsonPath('role', 'user')->assertJsonPath('restricted', false)
            ->assertJsonPath('settings.theme', 'retro');

        $this->assertDatabaseHas('system_events', ['type' => 'session.restricted', 'user_id' => $user->id]);
        $this->assertDatabaseHas('system_events', ['type' => 'session.unlock_failed', 'user_id' => $user->id]);
        $this->assertDatabaseHas('system_events', ['type' => 'session.unlocked', 'user_id' => $user->id]);
    }

    public function test_restricting_session_forgets_remember_me_cookie(): void
    {
        $user = User::factory()->create(['password' => Hash::make('Vikno2026!')]);
        $this->post('/login', ['email' => $user->email, 'password' => 'Vikno2026!', 'remember' => '1'])
            ->assertCookie(Auth::guard()->getRecallerName());

        // Інакше після завершення сесії cookie «запам’ятати» повернуло б повні права без пароля
        $this->postJson('/api/session/restrict')->assertOk()
            ->assertCookieExpired(Auth::guard()->getRecallerName());
    }

    public function test_restricted_admin_loses_admin_rights(): void
    {
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->getJson('/api/users')->assertOk();
        $this->postJson('/api/session/restrict');
        $this->getJson('/api/users')->assertForbidden();
        $this->getJson('/api/events')->assertForbidden();
        // Гостьовий режим діє й на сайті: адміністративна панель недоступна до розблокування
        $this->get(route('admin.dashboard'))->assertForbidden();
    }
}
