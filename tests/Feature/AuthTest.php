<?php

namespace Tests\Feature;

use App\Models\SystemEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Сценарії 5, 6, 10: реєстрація з роллю user, вхід користувача й адміністратора, вихід, захищені сторінки. */
class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_pages_are_open_and_protected_pages_require_login(): void
    {
        $this->get('/')->assertOk();
        $this->get('/login')->assertOk()->assertSee('Вхід у Vikno Academy');
        $this->get('/register')->assertOk();

        $this->get('/desktop')->assertRedirect(route('login'));
        $this->get('/cabinet')->assertRedirect(route('login'));
        $this->getJson('/api/session')->assertUnauthorized();
    }

    public function test_registration_creates_user_with_role_user_and_opens_cabinet(): void
    {
        $this->post('/register', [
            'name' => 'Тарас', 'email' => 'taras@vikno.test', 'role' => 'admin',
            'password' => 'Secret123', 'password_confirmation' => 'Secret123',
        ])->assertRedirect(route('cabinet'));

        $user = User::where('email', 'taras@vikno.test')->firstOrFail();
        $this->assertSame('user', $user->fresh()->role, 'роль з форми реєстрації ігнорується');
        $this->assertTrue(Hash::check('Secret123', $user->password));
        $this->assertSame('retro', $user->settings->theme);
        $this->assertAuthenticatedAs($user);
        $this->get('/cabinet')->assertOk()->assertSee('taras@vikno.test');
        $this->assertDatabaseHas('system_events', ['type' => 'auth.register', 'user_id' => $user->id]);
    }

    public function test_registration_validation(): void
    {
        User::factory()->create(['email' => 'busy@vikno.test']);
        $this->post('/register', ['name' => 'Т', 'email' => 'busy@vikno.test', 'password' => '123', 'password_confirmation' => '321'])
            ->assertSessionHasErrors(['name', 'email', 'password']);
        $this->assertGuest();
    }

    public function test_user_login_opens_cabinet_and_returns_to_intended_page(): void
    {
        $user = User::factory()->create(['password' => Hash::make('Vikno2026!')]);

        $this->post('/login', ['email' => $user->email, 'password' => 'Vikno2026!'])->assertRedirect(route('cabinet'));
        $this->post('/logout')->assertRedirect(route('home'));

        $this->get('/desktop')->assertRedirect(route('login'));
        $this->post('/login', ['email' => $user->email, 'password' => 'Vikno2026!'])->assertRedirect(route('desktop'));
    }

    public function test_admin_login_opens_admin_panel_and_failed_attempt_is_logged(): void
    {
        $admin = User::factory()->admin()->create(['password' => Hash::make('Vikno2026!')]);

        $this->post('/login', ['email' => $admin->email, 'password' => 'wrong'])->assertSessionHasErrors('email');
        $this->assertDatabaseHas('system_events', ['type' => 'auth.failed', 'actor' => $admin->email]);

        $this->post('/login', ['email' => $admin->email, 'password' => 'Vikno2026!'])->assertRedirect(route('admin.dashboard'));
        $this->get(route('admin.dashboard'))->assertOk()->assertSee('Адміністративна панель');
        $this->get('/desktop')->assertOk()->assertSee('os-boot', false)->assertSee('"role":"admin"', false);

        $this->post('/logout')->assertRedirect(route('home'));
        $this->assertGuest();
        $this->assertSame(1, SystemEvent::where('type', 'auth.logout')->count());
    }
}
