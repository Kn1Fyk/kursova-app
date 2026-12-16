<?php

namespace Tests\Feature;

use App\Models\FsNode;
use App\Models\User;
use App\Support\WebApps;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class WebAppInstallerTest extends TestCase
{
    use RefreshDatabase;

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    public function test_user_installs_web_app_for_himself_and_it_appears_in_registry(): void
    {
        $user = User::factory()->create(['name' => 'Олена']);
        $this->actingAs($user)->getJson('/api/fs')->assertOk();

        $result = $this->install($this->package(), 'user')->assertCreated()
            ->assertJsonPath('result.path', 'C:\\Користувачі\\Олена\\Програми\\Список задач')
            ->assertJsonPath('result.shortcut', 'C:\\Користувачі\\Олена\\Робочий стіл\\Список задач.lnk')
            ->assertJsonPath('fs.apps.0.slug', 'teacher.todo')
            ->assertJsonPath('fs.apps.0.scope', 'user')
            ->assertJsonPath('fs.apps.0.title', 'Список задач')
            ->json('result');

        $folder = FsNode::findOrFail($result['folder']);
        $this->assertSame($user->id, $folder->owner_id);
        $this->assertDatabaseHas('fs_nodes', ['parent_id' => $folder->id, 'name' => 'teacher.todo.app', 'owner_id' => $user->id]);
        $js = FsNode::where('name', 'js')->where('parent_id', $folder->id)->firstOrFail();
        $this->assertSame("export const x = 1;\n", FsNode::where('parent_id', $js->id)->value('content'));
        $this->assertStringStartsWith('data:image/png;base64,', FsNode::where('name', 'icon.png')->value('content'));
        $manifest = json_decode(FsNode::whereKey($result['manifest'])->value('content'), true);
        $this->assertSame('web', $manifest['type']);
        $this->assertStringStartsWith('data:image/png;base64,', $manifest['icon']);
        $this->assertDatabaseHas('system_events', ['type' => 'app.installed', 'user_id' => $user->id]);
        Storage::disk('local')->assertMissing('vikno/installs/'.$result['slug']);
    }

    public function test_launch_ticket_serves_files_in_sandbox_without_session(): void
    {
        $user = User::factory()->create();
        $manifest = $this->actingAs($user)->install($this->package(), 'user')->json('result.manifest');

        $launch = $this->postJson("/api/software/apps/{$manifest}/launch")->assertOk()->json();
        $this->assertMatchesRegularExpression('#^/vapp/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/index\.html$#', $launch['url']);

        $this->app['auth']->forgetGuards();
        $html = $this->get($launch['url'])->assertOk()
            ->assertHeader('Content-Security-Policy', 'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock')
            ->assertHeader('Access-Control-Allow-Origin', '*')
            ->assertHeader('Content-Type', 'text/html; charset=utf-8')
            ->getContent();
        $this->assertMatchesRegularExpression('/<head>\s*<script data-vikno-sdk>/', $html);
        $this->assertStringContainsString('window.Vikno', $html);
        // Шляхи від кореня (/js/app.js — збірки Vite, CRA) ведуть у папку програми, адреси //cdn… — ні
        $this->assertStringContainsString('src="'.$launch['base'].'js/app.js"', $html);
        $this->assertStringContainsString('href="//cdn.example.com/x"', $html);
        $this->assertStringContainsString('url('.$launch['base'].'icon.png)', $this->get($launch['base'].'css/app.css')->assertOk()->getContent());

        $this->get($launch['base'].'icon.png')->assertOk()->assertHeader('Content-Type', 'image/png')
            ->assertContent(base64_decode(self::PNG));
        $this->get($launch['base'].'JS/App.js')->assertOk()->assertHeader('Content-Type', 'text/javascript; charset=utf-8');
        $this->get($launch['base'].'js')->assertRedirect($launch['base'].'js/');
        $this->get($launch['base'].'../teacher.todo.app')->assertNotFound();
        $this->get($launch['base'].'missing.css')->assertNotFound()->assertHeader('Access-Control-Allow-Origin', '*');

        $this->get($launch['base'].'teacher.todo.app')->assertNotFound();
        [$payload] = explode('.', explode('/', $launch['url'])[2]);
        $this->get('/vapp/'.$payload.'.forged/index.html')->assertStatus(410);
        $this->assertNull(WebApps::folderFromTicket(WebApps::issueTicket(1, -10)));
    }

    public function test_only_root_installs_for_all_users_and_everyone_can_run_it(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->install($this->package(), 'all')->assertForbidden();
        $this->assertDatabaseHas('system_events', ['type' => 'fs.denied', 'user_id' => $user->id]);

        $admin = User::factory()->admin()->create();
        $result = $this->actingAs($admin)->install($this->package(), 'all', shortcut: false)->assertCreated()
            ->assertJsonPath('result.path', 'C:\\Програми\\Список задач')->assertJsonPath('result.shortcut', null)->json('result');
        $this->assertNull(FsNode::findOrFail($result['folder'])->owner_id);
        $this->getJson('/api/fs')->assertJsonPath('quota.used', FsNode::where('owner_id', $admin->id)->sum('size'));

        $this->actingAs($user)->getJson('/api/fs')->assertJsonPath('apps.0.scope', 'all')->assertJsonPath('apps.0.runnable', true);
        $this->postJson("/api/software/apps/{$result['manifest']}/launch")->assertOk();

        // Гість (без облікового запису) запускає встановлену програму, але встановлювати не може
        $this->app['auth']->forgetGuards();
        $this->flushSession();
        $this->post('/guest');
        $this->getJson('/api/fs')->assertJsonPath('apps.0.slug', 'teacher.todo');
        $this->postJson("/api/software/apps/{$result['manifest']}/launch")->assertOk();
        $this->postJson('/api/software/uploads', $this->beginPayload($this->package()))->assertForbidden();
    }

    public function test_dangerous_or_broken_packages_are_rejected(): void
    {
        $this->actingAs(User::factory()->create())->getJson('/api/fs');
        $begin = fn (array $files, array $app = []) => $this->postJson('/api/software/uploads', [
            'app' => $app + ['id' => 'test.app', 'name' => 'Тест', 'entry' => 'index.html'],
            'files' => array_map(fn ($p) => ['path' => $p, 'size' => 10], $files),
        ]);

        $begin(['index.html', 'shell.php'])->assertUnprocessable()->assertJsonValidationErrors(['package' => 'непідтримуваний тип']);
        $begin(['index.html', '../../evil.js'])->assertUnprocessable()->assertJsonValidationErrors(['package' => 'Неприпустиме ім’я «..»']);
        $begin(['index.html', '.htaccess'])->assertUnprocessable()->assertJsonValidationErrors(['package']);
        $begin(['index.html', 'INDEX.HTML'])->assertUnprocessable()->assertJsonValidationErrors(['package' => 'двічі']);
        $begin(['app.js'], ['entry' => 'app.js'])->assertUnprocessable()->assertJsonValidationErrors(['package' => 'Стартову сторінку']);
        $begin(['index.html'], ['id' => 'paint'])->assertUnprocessable()->assertJsonValidationErrors(['package' => 'зарезервовано']);
        $begin(['index.html'], ['id' => 'Bad Id!'])->assertUnprocessable()->assertJsonValidationErrors(['package' => 'Ідентифікатор']);
        $this->assertSame([], Storage::disk('local')->directories('vikno/installs'));
    }

    public function test_upload_is_checked_byte_for_byte_and_bound_to_its_owner(): void
    {
        $owner = User::factory()->create();
        $text = "  відступи й порожній рядок зберігаються  \n\n";
        $files = ['index.html' => '<!doctype html><title>Т</title>', 'notes.txt' => $text];
        $upload = $this->actingAs($owner)->postJson('/api/software/uploads', $this->beginPayload($files))->assertCreated()->json('upload');

        $this->actingAs(User::factory()->create())->postJson("/api/software/uploads/{$upload}", ['parts' => [['index' => 0, 'data' => 'x']]])->assertNotFound();

        $this->actingAs($owner)->postJson("/api/software/uploads/{$upload}", ['parts' => [['index' => 0, 'data' => $files['index.html']]]])->assertOk();
        $this->postJson("/api/software/uploads/{$upload}/commit", ['scope' => 'user'])
            ->assertUnprocessable()->assertJsonValidationErrors(['package' => 'передано не повністю']);
        $this->postJson("/api/software/uploads/{$upload}", ['parts' => [['index' => 1, 'data' => $text.'зайве']]])
            ->assertUnprocessable()->assertJsonValidationErrors(['package' => 'більше даних']);

        $this->postJson("/api/software/uploads/{$upload}", ['parts' => [['index' => 1, 'data' => mb_substr($text, 0, 10)], ['index' => 1, 'data' => mb_substr($text, 10)]]])->assertOk();
        $this->postJson("/api/software/uploads/{$upload}/commit", ['scope' => 'user'])->assertCreated();
        $this->assertSame($text, FsNode::where('name', 'notes.txt')->value('content'));
    }

    public function test_reinstall_requires_confirmation_and_replaces_previous_version(): void
    {
        $this->actingAs(User::factory()->create(['name' => 'Тарас']))->getJson('/api/fs');
        $first = $this->install($this->package(), 'user')->assertCreated()->json('result');

        $this->install($this->package(['version' => '2.0']), 'user')->assertStatus(409)->assertJsonPath('message', fn ($m) => str_contains($m, 'уже встановлено (версія 1.0)'));
        $second = $this->install($this->package(['version' => '2.0']), 'user', replace: true)->assertCreated()
            ->assertJsonPath('result.replaced', true)->assertJsonPath('result.path', $first['path'])->json('result');

        $this->assertDatabaseMissing('fs_nodes', ['id' => $first['folder']]);
        $this->assertSame(1, FsNode::where('name', 'like', 'Список задач%.lnk')->count());
        $this->assertSame('2.0', json_decode(FsNode::whereKey($second['manifest'])->value('content'), true)['version']);
    }

    public function test_user_quota_limits_installation_for_himself(): void
    {
        config(['app.fs_quota' => 4000]);
        $this->actingAs(User::factory()->create())->getJson('/api/fs');

        $this->install(['index.html' => str_repeat('x', 5000)], 'user')
            ->assertUnprocessable()->assertJsonValidationErrors(['package' => 'Недостатньо місця у вашій квоті']);
        $this->assertDatabaseMissing('fs_nodes', ['name' => 'index.html']);
    }

    public function test_uninstalled_app_is_no_longer_served(): void
    {
        $user = User::factory()->create();
        $result = $this->actingAs($user)->install($this->package(), 'user')->json('result');
        $launch = $this->postJson("/api/software/apps/{$result['manifest']}/launch")->json();

        $this->deleteJson("/api/fs/{$result['folder']}")->assertOk();
        $this->deleteJson("/api/fs/{$result['folder']}")->assertOk();

        $this->get($launch['url'])->assertNotFound();
        $this->getJson('/api/fs')->assertJsonCount(0, 'apps');
    }

    public function test_manifest_outside_programs_folder_is_not_launched(): void
    {
        $author = User::factory()->create();
        $shared = $this->actingAs($author)->getJson('/api/fs')->json('shared');
        $secret = $this->postJson('/api/fs', ['parent' => $shared, 'name' => 'секрет.txt', 'type' => 'file', 'content' => 'таємниця'])->json('result.id');
        $this->postJson("/api/fs/{$secret}/chmod", ['mode' => '600'])->assertOk();

        // Саморобний маніфест у C:\Спільні дав би дескриптор на всю папку разом із чужим закритим файлом
        $this->actingAs(User::factory()->create());
        $this->postJson('/api/fs', ['parent' => $shared, 'name' => 'x.html', 'type' => 'file', 'content' => '<p>x</p>'])->assertCreated();
        $manifest = $this->postJson('/api/fs', ['parent' => $shared, 'name' => 'x.app', 'type' => 'file',
            'content' => json_encode(['type' => 'web', 'package' => 'x', 'entry' => 'x.html'])])->json('result.id');

        $this->postJson("/api/software/apps/{$manifest}/launch")->assertForbidden()
            ->assertJsonPath('message', 'Запускати можна лише програми, встановлені в C:\\Програми або у вашій папці Програми.');
    }

    public function test_ticket_does_not_serve_foreign_file_moved_into_app_folder(): void
    {
        $author = User::factory()->create();
        $shared = $this->actingAs($author)->getJson('/api/fs')->json('shared');
        $open = $this->postJson('/api/fs', ['parent' => $shared, 'name' => 'Відкрита', 'type' => 'dir'])->json('result.id');
        $this->postJson("/api/fs/{$open}/chmod", ['mode' => '777'])->assertOk();
        $secret = $this->postJson('/api/fs', ['parent' => $open, 'name' => 'секрет.txt', 'type' => 'file', 'content' => 'таємниця'])->json('result.id');
        $this->postJson("/api/fs/{$secret}/chmod", ['mode' => '600'])->assertOk();

        // Папка без sticky-біта дозволяє перемістити чужий файл, але не прочитати його
        $result = $this->actingAs(User::factory()->create())->install($this->package(), 'user')->json('result');
        $this->patchJson("/api/fs/{$secret}", ['parent' => $result['folder']])->assertOk();
        $this->getJson("/api/fs/{$secret}")->assertForbidden();
        $launch = $this->postJson("/api/software/apps/{$result['manifest']}/launch")->assertOk()->json();

        $this->app['auth']->forgetGuards();
        $this->get($launch['base'].rawurlencode('секрет.txt'))->assertNotFound();
        $this->get($launch['url'])->assertOk();
    }

    // ------------------------------------------------------------------ допоміжне

    /** @return array<string, string> шлях → вміст (двійкові файли — base64 з префіксом b64:) */
    private function package(array $app = []): array
    {
        return [
            '__app' => json_encode($app + ['id' => 'teacher.todo', 'name' => 'Список задач', 'version' => '1.0', 'author' => 'Викладач', 'entry' => 'index.html', 'icon' => 'icon.png', 'permissions' => ['files', 'camera']]),
            'index.html' => "<!doctype html>\n<html lang=\"uk\"><head>\n<title>Задачі</title><script type=\"module\" src=\"/js/app.js\"></script></head><body><a href=\"//cdn.example.com/x\">Привіт</a></body></html>",
            'js/app.js' => "export const x = 1;\n",
            'css/app.css' => 'body { background: url(/icon.png) }',
            'icon.png' => 'b64:'.self::PNG,
        ];
    }

    private function beginPayload(array $files): array
    {
        $app = isset($files['__app']) ? json_decode($files['__app'], true) : ['id' => 'test.app', 'name' => 'Тест', 'entry' => 'index.html'];
        unset($files['__app']);

        return [
            'app' => $app,
            'files' => array_map(fn (string $path, string $content) => [
                'path' => $path,
                'size' => str_starts_with($content, 'b64:') ? strlen(base64_decode(substr($content, 4))) : strlen($content),
            ], array_keys($files), $files),
            'source' => 'test.zip',
        ];
    }

    private function install(array $files, string $scope, bool $shortcut = true, bool $replace = false): TestResponse
    {
        $begin = $this->postJson('/api/software/uploads', $this->beginPayload($files));
        if ($begin->status() !== 201) {
            return $begin;
        }
        unset($files['__app']);
        $parts = [];
        foreach (array_values($files) as $index => $content) {
            $parts[] = ['index' => $index, 'data' => str_starts_with($content, 'b64:') ? substr($content, 4) : $content];
        }
        $upload = $begin->json('upload');
        $this->postJson("/api/software/uploads/{$upload}", ['parts' => $parts])->assertOk();

        return $this->postJson("/api/software/uploads/{$upload}/commit", ['scope' => $scope, 'shortcut' => $shortcut, 'replace' => $replace]);
    }
}
