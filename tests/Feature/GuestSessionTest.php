<?php

namespace Tests\Feature;

use App\Models\UserSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class GuestSessionTest extends TestCase
{
    use RefreshDatabase;

    public function test_guest_session_has_limited_permissions(): void
    {
        $this->post('/guest')->assertRedirect(route('desktop'));
        $this->get('/desktop')->assertOk();

        $this->getJson('/api/session')->assertOk()
            ->assertJsonPath('role', 'guest')
            ->assertJsonPath('guestSession', true)
            ->assertJson(['permissions' => ['files.read' => true]])
            ->assertJson(['permissions' => ['files.write' => true]])
            ->assertJson(['permissions' => ['files.delete' => false]])
            ->assertJson(['permissions' => ['software.install' => false]])
            ->assertJson(['permissions' => ['users.manage' => false]]);

        $this->getJson('/api/users')->assertForbidden();
        $this->getJson('/api/events')->assertForbidden();
        $this->getJson('/api/sessions')->assertForbidden();
        $this->assertDatabaseHas('system_events', ['type' => 'session.guest', 'actor' => 'Гість']);
    }

    public function test_guest_settings_are_kept_only_in_session(): void
    {
        $this->post('/guest');
        $this->putJson('/api/settings', [
            'theme' => 'minimal-dark', 'wallpaper' => 'grid', 'accent' => '#22d3ee', 'icon_size' => 'large', 'show_seconds' => true,
        ])->assertOk()->assertJsonPath('storage', 'session')->assertJsonPath('settings.theme', 'minimal-dark');

        $this->assertSame(0, UserSetting::count());
        $this->getJson('/api/session')->assertJsonPath('settings.wallpaper', 'grid');
    }

    public function test_client_may_log_only_kernel_events(): void
    {
        $this->post('/guest');
        $this->postJson('/api/events', ['type' => 'app.killed', 'message' => 'kill -9 7 (Блокнот)'])->assertCreated();
        $this->postJson('/api/events', ['type' => 'app.installed', 'message' => 'Калькулятор 2.1 → ~\Програми'])->assertCreated();
        // Події файлової системи пише лише сервер — клієнт не може їх підробити
        $this->postJson('/api/events', ['type' => 'fs.deleted', 'message' => 'підробка'])->assertUnprocessable();
        $this->postJson('/api/events', ['type' => 'user.role_changed', 'message' => 'підробка'])->assertUnprocessable();
        $this->assertDatabaseHas('system_events', ['type' => 'app.killed', 'user_id' => null, 'actor' => 'Гість']);
        $this->assertDatabaseMissing('system_events', ['message' => 'підробка']);
    }
}
