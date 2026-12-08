<?php

namespace Tests\Feature;

use App\Models\SystemEvent;
use App\Models\User;
use App\Models\UserSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminUsersTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_admin_can_list_users(): void
    {
        $admin = User::factory()->admin()->create();
        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/users')->assertForbidden();
        $this->actingAs($admin)->getJson('/api/users')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('counts.admin', 1)->assertJsonPath('counts.user', 1)
            ->assertJsonMissingPath('data.0.password');
    }

    public function test_admin_changes_role_with_validation(): void
    {
        $admin = User::factory()->admin()->create();
        $user = User::factory()->create();
        $this->actingAs($admin);

        $this->patchJson("/api/users/{$user->id}", ['role' => 'admin'])->assertOk()->assertJsonPath('role', 'admin');
        $this->assertSame('admin', $user->fresh()->role);
        // За завданням роль облікового запису — лише user або admin
        $this->patchJson("/api/users/{$user->id}", ['role' => 'guest'])->assertUnprocessable()
            ->assertJsonValidationErrors(['role' => 'Роль облікового запису має бути admin або user.']);
        $this->patchJson("/api/users/{$user->id}", ['role' => 'root'])->assertUnprocessable()->assertJsonValidationErrors('role');
        $this->patchJson("/api/users/{$admin->id}", ['role' => 'user'])->assertUnprocessable();
        $this->assertSame('admin', $admin->fresh()->role);
        $this->assertDatabaseHas('system_events', ['type' => 'user.role_changed', 'user_id' => $admin->id]);
    }

    public function test_demoted_user_loses_rights_immediately(): void
    {
        $admin = User::factory()->admin()->create();
        $second = User::factory()->admin()->create();
        $this->actingAs($admin)->patchJson("/api/users/{$second->id}", ['role' => 'user'])->assertOk();
        $this->actingAs($second->fresh())->getJson('/api/users')->assertForbidden();
    }

    public function test_delete_user_keeps_events_and_removes_settings_and_home(): void
    {
        $admin = User::factory()->admin()->create();
        $user = User::factory()->create();
        $user->settings()->create(UserSetting::DEFAULTS);
        SystemEvent::log('auth.login', 'Вхід у систему', $user);
        $home = $this->actingAs($user)->getJson('/api/fs')->json('home');

        $this->actingAs($admin)->deleteJson("/api/users/{$admin->id}")->assertUnprocessable();
        $this->deleteJson("/api/users/{$user->id}")->assertOk();

        $this->assertModelMissing($user);
        $this->assertSame(0, UserSetting::where('user_id', $user->id)->count());
        $this->assertDatabaseMissing('fs_nodes', ['id' => $home]);
        $this->assertDatabaseMissing('fs_nodes', ['parent_id' => $home]);
        $this->assertDatabaseHas('system_events', ['type' => 'auth.login', 'user_id' => null, 'actor' => $user->name]);
    }
}
