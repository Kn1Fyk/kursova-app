<?php

namespace Tests\Feature;

use App\Models\FsNode;
use App\Models\User;
use App\Support\FileSystem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class FileSystemTest extends TestCase
{
    use RefreshDatabase;

    public function test_new_account_gets_private_home_with_documents(): void
    {
        $user = User::factory()->create(['name' => 'Олена']);

        $fs = $this->actingAs($user)->getJson('/api/fs')->assertOk()
            ->assertJsonPath('subject.home', 'C:\\Користувачі\\Олена')
            ->assertJsonPath('quota.limit', 2 * 1024 * 1024)->json();

        $home = $this->node($fs, 'Олена');
        $this->assertSame($fs['home'], $home['id']);
        $this->assertSame('drwx------', $home['modeText']);
        $this->assertSame('Олена', $home['owner']);
        $this->assertSame($fs['docs'], $this->node($fs, 'Документи', $home['id'])['id']);
        $this->node($fs, 'Ласкаво просимо.txt', $fs['docs']);
        $this->assertDatabaseHas('fs_nodes', ['home' => true, 'owner_id' => $user->id, 'mode' => 0o700]);
    }

    public function test_owner_creates_reads_writes_renames_and_moves_files(): void
    {
        $user = User::factory()->create();
        $fs = $this->actingAs($user)->getJson('/api/fs')->json();

        $id = $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'план.txt', 'type' => 'file', 'content' => 'перший'])
            ->assertCreated()->json('result.id');
        $this->putJson("/api/fs/{$id}", ['content' => 'оновлений текст'])->assertOk();
        $this->getJson("/api/fs/{$id}")->assertOk()->assertJsonPath('content', 'оновлений текст');

        $dir = $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'Курсова', 'type' => 'dir'])->json('result.id');
        $this->patchJson("/api/fs/{$id}", ['name' => 'план курсової.txt', 'parent' => $dir])->assertOk();

        $this->assertDatabaseHas('fs_nodes', ['id' => $id, 'parent_id' => $dir, 'name' => 'план курсової.txt', 'owner_id' => $user->id, 'size' => strlen('оновлений текст')]);
        $this->assertDatabaseHas('system_events', ['type' => 'fs.moved', 'user_id' => $user->id]);
    }

    public function test_names_are_validated(): void
    {
        $user = User::factory()->create();
        $fs = $this->actingAs($user)->getJson('/api/fs')->json();
        $folder = $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'A', 'type' => 'dir'])->json('result.id');
        $inner = $this->postJson('/api/fs', ['parent' => $folder, 'name' => 'B', 'type' => 'dir'])->json('result.id');

        $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'a/b.txt', 'type' => 'file'])
            ->assertUnprocessable()->assertJsonValidationErrors(['fs' => 'не може містити символи']);
        $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'ЛАСКАВО ПРОСИМО.TXT', 'type' => 'file'])
            ->assertUnprocessable()->assertJsonValidationErrors(['fs' => 'вже є «Ласкаво просимо.txt»']);
        $this->patchJson("/api/fs/{$folder}", ['parent' => $inner])
            ->assertUnprocessable()->assertJsonValidationErrors(['fs' => 'саму в себе']);
    }

    public function test_private_home_is_hidden_from_other_users_but_not_from_root(): void
    {
        $owner = User::factory()->create(['name' => 'Власник']);
        $fs = $this->actingAs($owner)->getJson('/api/fs')->json();
        $secret = $this->node($fs, 'Ласкаво просимо.txt', $fs['docs'])['id'];

        $other = $this->actingAs(User::factory()->create())->getJson('/api/fs')->json();
        $foreignHome = $this->node($other, 'Власник');
        $this->assertFalse($foreignHome['perms']['r']);
        $this->assertNotContains($secret, array_column($other['nodes'], 'id'));
        $this->getJson("/api/fs/{$secret}")->assertNotFound();
        $this->putJson("/api/fs/{$secret}", ['content' => 'x'])->assertNotFound();

        $this->actingAs(User::factory()->admin()->create())->getJson("/api/fs/{$secret}")->assertOk();
    }

    public function test_mode_bits_control_access_of_other_users(): void
    {
        $author = User::factory()->create();
        $reader = User::factory()->create();
        $fs = $this->actingAs($author)->getJson('/api/fs')->json();
        $file = $this->postJson('/api/fs', ['parent' => $fs['shared'], 'name' => 'спільний.txt', 'type' => 'file', 'content' => 'текст'])->json('result.id');

        $this->actingAs($reader)->getJson("/api/fs/{$file}")->assertOk();
        $this->putJson("/api/fs/{$file}", ['content' => 'чуже'])->assertForbidden()
            ->assertJsonPath('message', 'Доступ заборонено: немає права на запис (w) у цей файл.');
        $this->postJson("/api/fs/{$file}/chmod", ['mode' => '777'])->assertForbidden()
            ->assertJsonPath('message', 'Доступ заборонено: змінювати права може лише власник або адміністратор.');

        $this->actingAs($author)->postJson("/api/fs/{$file}/chmod", ['mode' => '666'])->assertOk();
        $this->actingAs($reader)->putJson("/api/fs/{$file}", ['content' => 'дописав'])->assertOk();

        $this->actingAs($author)->postJson("/api/fs/{$file}/chmod", ['mode' => '600'])->assertOk();
        $this->actingAs($reader)->getJson("/api/fs/{$file}")->assertForbidden()
            ->assertJsonPath('message', 'Доступ заборонено: немає права на читання (r).');
        $this->assertDatabaseHas('system_events', ['type' => 'fs.denied', 'user_id' => $reader->id]);
        $this->assertDatabaseHas('system_events', ['type' => 'fs.chmod', 'user_id' => $author->id]);

        $this->postJson("/api/fs/{$file}/chmod", ['mode' => '9z9'])->assertUnprocessable()->assertJsonValidationErrors('mode');
    }

    public function test_sticky_bit_in_shared_folder_protects_files_of_other_users(): void
    {
        $author = User::factory()->create();
        $fs = $this->actingAs($author)->getJson('/api/fs')->json();
        $this->assertSame('drwxrwxrwt', $this->node($fs, 'Спільні')['modeText']);
        $file = $this->postJson('/api/fs', ['parent' => $fs['shared'], 'name' => 'моє.txt', 'type' => 'file'])->json('result.id');

        $this->actingAs(User::factory()->create())->deleteJson("/api/fs/{$file}")->assertForbidden()
            ->assertJsonPath('message', 'Доступ заборонено: у папці зі sticky-бітом (t) змінювати можна лише власні файли.');
        $this->patchJson("/api/fs/{$file}", ['name' => 'чуже.txt'])->assertForbidden();

        $this->actingAs($author)->deleteJson("/api/fs/{$file}")->assertOk();
        $this->assertNotNull(FsNode::find($file)->trashed_at);
    }

    public function test_system_files_are_protected_even_from_root(): void
    {
        $admin = User::factory()->admin()->create();
        $user = User::factory()->create();
        $fs = $this->actingAs($user)->getJson('/api/fs')->json();
        $system = $this->node($fs, 'Система');
        $boot = $this->node($fs, 'boot.ini', $system['id'])['id'];
        $kernel = $this->node($fs, 'kernel.sys', $system['id'])['id'];
        $board = $this->node($fs, 'Дошка оголошень.txt', $fs['shared'])['id'];

        $this->putJson("/api/fs/{$board}", ['content' => 'оголошення'])->assertOk();
        $this->putJson("/api/fs/{$boot}", ['content' => 'timeout=0'])->assertForbidden()
            ->assertJsonPath('message', 'Доступ заборонено: системний файл доступний лише для читання.');

        $this->actingAs($admin)->putJson("/api/fs/{$boot}", ['content' => "[boot loader]\ntimeout=1\n"])->assertOk();
        $this->putJson("/api/fs/{$kernel}", ['content' => 'x'])->assertForbidden();
        $this->deleteJson("/api/fs/{$boot}")->assertForbidden();
        $this->deleteJson("/api/fs/{$system['id']}")->assertForbidden();
        $this->postJson("/api/fs/{$boot}/chmod", ['mode' => '666'])->assertForbidden();
        $this->assertDatabaseHas('system_events', ['type' => 'fs.modified', 'user_id' => $admin->id]);
    }

    public function test_trash_restore_purge_and_empty(): void
    {
        $user = User::factory()->create();
        $fs = $this->actingAs($user)->getJson('/api/fs')->json();
        $folder = $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'Чернетки', 'type' => 'dir'])->json('result.id');
        $file = $this->postJson('/api/fs', ['parent' => $folder, 'name' => 'a.txt', 'type' => 'file'])->json('result.id');

        $fs = $this->deleteJson("/api/fs/{$file}")->assertOk()->json('fs');
        $trashed = $this->node($fs, 'a.txt');
        $this->assertTrue($trashed['trashTop']);
        $this->assertStringEndsWith('Документи\\Чернетки', $trashed['trashedFrom']);
        $this->putJson("/api/fs/{$file}", ['content' => 'x'])->assertUnprocessable()->assertJsonValidationErrors(['fs' => 'у кошику']);

        $this->postJson("/api/fs/{$file}/restore")->assertOk()->assertJsonPath('result.parent', $folder);

        // Вихідна папка теж у кошику — відновлений файл потрапляє в домашню папку
        $this->deleteJson("/api/fs/{$file}");
        $this->deleteJson("/api/fs/{$folder}");
        $this->postJson("/api/fs/{$file}/restore")->assertOk()->assertJsonPath('result.parent', $fs['home']);

        $this->deleteJson("/api/fs/{$file}");
        $this->deleteJson("/api/fs/{$file}")->assertOk()->assertJsonPath('result.purged', 1);
        $this->assertNull(FsNode::find($file));

        $this->deleteJson('/api/fs/trash')->assertOk()->assertJsonPath('result.purged', 1);
        $this->assertNull(FsNode::find($folder));
        $this->assertDatabaseHas('system_events', ['type' => 'fs.trash_emptied', 'user_id' => $user->id]);
    }

    public function test_purge_and_empty_trash_delete_branched_folders_completely(): void
    {
        $user = User::factory()->create();
        $fs = $this->actingAs($user)->getJson('/api/fs')->json();
        $purged = $this->branchedFolder($fs['docs'], 'Чернетки');
        $emptied = $this->branchedFolder($fs['docs'], 'Курсова');
        $this->deleteJson("/api/fs/{$purged[0]}")->assertOk();
        $this->deleteJson("/api/fs/{$emptied[0]}")->assertOk();

        $this->deleteJson("/api/fs/{$purged[0]}")->assertOk()->assertJsonPath('result.purged', 7);
        $this->deleteJson('/api/fs/trash')->assertOk()->assertJsonPath('result.purged', 7);

        $this->assertSame(0, FsNode::whereKey([...$purged, ...$emptied])->count());
        $this->assertNotNull(FsNode::find($fs['docs']));
    }

    public function test_quota_limits_owner_usage(): void
    {
        config(['app.fs_quota' => 4096]);
        $fs = $this->actingAs(User::factory()->create())->getJson('/api/fs')->json();

        $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'великий.txt', 'type' => 'file', 'content' => str_repeat('я', 3000)])
            ->assertUnprocessable()->assertJsonValidationErrors(['fs' => 'Диск заповнено']);
        $this->assertDatabaseMissing('fs_nodes', ['name' => 'великий.txt']);
    }

    public function test_guest_session_gets_temporary_profile_without_delete_rights(): void
    {
        $this->post('/guest');
        $fs = $this->getJson('/api/fs')->assertOk()->assertJsonPath('subject.guest', true)
            ->assertJsonPath('quota.limit', 256 * 1024)->json();
        $this->assertSame('Гість', $this->node($fs, 'Документи', $fs['home'])['owner']);

        $file = $this->postJson('/api/fs', ['parent' => $fs['docs'], 'name' => 'гість.txt', 'type' => 'file', 'content' => 'текст'])
            ->assertCreated()->json('result.id');
        $this->deleteJson("/api/fs/{$file}")->assertForbidden()
            ->assertJsonPath('message', 'Доступ заборонено: роль «Гість» не може видаляти файли.');
        $this->assertDatabaseHas('system_events', ['type' => 'fs.denied', 'actor' => 'Гість']);

        $this->post('/logout');
        $this->assertDatabaseMissing('fs_nodes', ['id' => $file]);
        $this->assertSame(0, FsNode::whereNotNull('guest_key')->count());
    }

    public function test_restricted_mode_switches_to_guest_profile_and_hides_owner_files(): void
    {
        $user = User::factory()->create(['password' => Hash::make('Vikno2026!')]);
        $own = $this->actingAs($user)->getJson('/api/fs')->json();
        $ownFile = $this->node($own, 'Нотатки до курсової.txt', $own['docs'])['id'];

        $this->postJson('/api/session/restrict')->assertOk();
        $guest = $this->getJson('/api/fs')->assertJsonPath('subject.guest', true)->json();
        $this->assertNotSame($own['home'], $guest['home']);
        $this->getJson("/api/fs/{$ownFile}")->assertNotFound();
        $this->putJson("/api/fs/{$ownFile}", ['content' => ''])->assertNotFound();

        $this->postJson('/api/session/unlock', ['password' => 'Vikno2026!'])->assertOk();
        $this->assertDatabaseMissing('fs_nodes', ['id' => $guest['home']]);
        $this->getJson("/api/fs/{$ownFile}")->assertOk();
    }

    public function test_only_root_can_change_owner(): void
    {
        $alice = User::factory()->create();
        $bob = User::factory()->create(['name' => 'Боб']);
        $fs = $this->actingAs($alice)->getJson('/api/fs')->json();
        $file = $this->postJson('/api/fs', ['parent' => $fs['shared'], 'name' => 'звіт.txt', 'type' => 'file'])->json('result.id');

        $this->postJson("/api/fs/{$file}/chown", ['owner' => $bob->id])->assertForbidden();
        $this->postJson("/api/fs/{$fs['home']}/chown", ['owner' => $bob->id])->assertForbidden();

        $fs = $this->actingAs(User::factory()->admin()->create())->postJson("/api/fs/{$file}/chown", ['owner' => $bob->id])
            ->assertOk()->json('fs');
        $this->assertSame('Боб', $this->node($fs, 'звіт.txt')['owner']);
        $this->assertDatabaseHas('fs_nodes', ['id' => $file, 'owner_id' => $bob->id]);
    }

    public function test_prune_command_removes_only_stale_guest_profiles(): void
    {
        $this->post('/guest');
        $this->getJson('/api/fs');
        $this->post('/logout');
        $this->assertSame(0, FsNode::whereNotNull('guest_key')->count());

        // Профіль, з якого гість не вийшов (закрив браузер)
        $this->post('/guest');
        $stale = $this->getJson('/api/fs')->json('home');
        $this->travel(25)->hours();
        $this->flushSession();
        $this->post('/guest');
        $fresh = $this->getJson('/api/fs')->json('home');

        $this->artisan('fs:prune-guests')->assertSuccessful();
        $this->assertNull(FsNode::find($stale));
        $this->assertNotNull(FsNode::find($fresh));
    }

    public function test_software_sources_exist_and_program_files_are_root_only(): void
    {
        $fs = $this->actingAs(User::factory()->create())->getJson('/api/fs')->json();
        $programs = $this->node($fs, 'Програми', $fs['root']);
        $sources = $this->node($fs, 'Дистрибутиви', $fs['shared']);
        $setup = $this->node($fs, 'Vikno Paint 1.0 — setup.exe', $sources['id']);
        $this->node($fs, 'Калькулятор 2.1 — setup.exe', $sources['id']);
        $this->assertSame('drwxr-xr-x', $programs['modeText']);
        $this->assertTrue($programs['system']);
        $this->assertSame('paint', json_decode($this->getJson("/api/fs/{$setup['id']}")->json('content'), true)['setup']);

        // Встановлення «для всіх користувачів» — лише root; користувач встановлює у свою домашню папку
        $this->postJson('/api/fs', ['parent' => $programs['id'], 'name' => 'Vikno Paint', 'type' => 'dir'])->assertForbidden();
        $this->postJson('/api/fs', ['parent' => $fs['home'], 'name' => 'Програми', 'type' => 'dir'])->assertCreated();
        $this->putJson("/api/fs/{$setup['id']}", ['content' => 'підміна'])->assertForbidden();

        $this->actingAs(User::factory()->admin()->create())
            ->postJson('/api/fs', ['parent' => $programs['id'], 'name' => 'Vikno Paint', 'type' => 'dir'])->assertCreated();

        FileSystem::installSoftwareSources();
        $this->assertSame(1, FsNode::where('name', 'Vikno Paint 1.0 — setup.exe')->count(), 'повторний виклик нічого не дублює');
    }

    public function test_file_api_requires_session(): void
    {
        $this->getJson('/api/fs')->assertUnauthorized();
    }

    /**
     * Папка з двома підпапками по два файли — таке дерево MySQL 9 каскадом уже не видаляє.
     *
     * @return list<int> id папки, а за ним — усіх її нащадків
     */
    private function branchedFolder(int $parent, string $name): array
    {
        $ids = [$folder = $this->postJson('/api/fs', ['parent' => $parent, 'name' => $name, 'type' => 'dir'])->json('result.id')];
        foreach (['А', 'Б'] as $subfolder) {
            $ids[] = $dir = $this->postJson('/api/fs', ['parent' => $folder, 'name' => $subfolder, 'type' => 'dir'])->json('result.id');
            foreach (['1.txt', '2.txt'] as $file) {
                $ids[] = $this->postJson('/api/fs', ['parent' => $dir, 'name' => $file, 'type' => 'file'])->json('result.id');
            }
        }

        return $ids;
    }

    /** Вузол знімка за ім’ям (і, за потреби, батьківською папкою). */
    private function node(array $fs, string $name, ?int $parent = null): array
    {
        foreach ($fs['nodes'] as $node) {
            if ($node['name'] === $name && ($parent === null || $node['parent'] === $parent)) {
                return $node;
            }
        }
        $this->fail("У знімку немає «{$name}».");
    }
}
