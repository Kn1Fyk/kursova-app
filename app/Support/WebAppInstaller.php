<?php

namespace App\Support;

use App\Models\FsNode;
use App\Models\SystemEvent;
use Illuminate\Contracts\Filesystem\Filesystem as Disk;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * Інсталятор сторонніх веб-програм Vikno OS.
 *
 * 1. begin()  — перевірка маніфесту й переліку файлів, план встановлення (куди, скільки місця, чи є стара версія).
 * 2. append() — вміст файлів частинами (кожен запит менший за post_max_size), у тимчасову папку storage/app/private.
 * 3. commit() — одна транзакція БД: папка програми, її файли, маніфест <id>.app і ярлик. Або все, або нічого:
 *    перерване встановлення не лишає на диску C: «половинки» програми (на відміну від SIGKILL майстра з дискет).
 */
final class WebAppInstaller
{
    private const DIR = 'vikno/installs';

    private const TTL = 3600;

    private const DESKTOP = 'Робочий стіл';

    private const ICON_LIMIT = 64 * 1024;

    public function __construct(private OsSession $session) {}

    public static function for(OsSession $session): self
    {
        return new self($session);
    }

    /**
     * @param  array<string, mixed>  $app
     * @param  list<array<string, mixed>>  $files
     * @return array{upload: string, plan: array<string, mixed>}
     */
    public function begin(array $app, array $files, ?string $source): array
    {
        $this->prune();
        $files = WebPackage::files($files);
        $manifest = WebPackage::manifest($app, $files);
        $token = WebApps::uploadToken();
        $this->disk()->put($this->dir($token).'/meta.json', json_encode([
            'owner' => $this->owner(), 'created' => time(), 'app' => $manifest, 'files' => $files,
            'source' => mb_substr(trim((string) $source), 0, 120),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return ['upload' => $token, 'plan' => $this->plan($manifest, $files)];
    }

    /**
     * Чергова частина вмісту: текст файла як є або base64 двійкового файла, дописується в кінець.
     *
     * @param  list<array{index: int, data: string}>  $parts
     */
    public function append(string $token, array $parts): int
    {
        $meta = $this->meta($token);
        $received = 0;
        foreach ($parts as $part) {
            $index = (int) $part['index'];
            $file = $meta['files'][$index] ?? null;
            if ($file === null) {
                $this->fail('Невідомий файл у частині пакета.');
            }
            $data = (string) $part['data'];
            $target = $this->disk()->path($this->dir($token)."/{$index}.part");
            $current = is_file($target) ? (int) filesize($target) : 0;
            if ($current + strlen($data) > $this->encodedLength($file)) {
                $this->fail("Для «{$file['path']}» отримано більше даних, ніж заявлено в переліку файлів.");
            }
            file_put_contents($target, $data, FILE_APPEND | LOCK_EX);
            $received += strlen($data);
        }

        return $received;
    }

    /**
     * @return array{result: array<string, mixed>, fs: array<string, mixed>}
     */
    public function commit(string $token, string $scope, bool $shortcut, bool $replace): array
    {
        $meta = $this->meta($token);
        $app = $meta['app'];
        if ($scope === 'all' && ! $this->isRoot()) {
            SystemEvent::log('fs.denied', 'Відмовлено: встановлення «'.$app['name'].'» для всіх користувачів', $this->session->user(), $this->session->name());
            abort(403, 'Встановлювати програми для всіх користувачів (у C:\\Програми) може лише адміністратор (root). Виберіть «Лише для мене».');
        }

        [$contents, $total] = $this->contents($token, $meta['files']);
        $icon = $this->icon($app, $meta['files'], $contents);

        $result = DB::transaction(function () use ($app, $meta, $contents, $total, $icon, $scope, $shortcut, $replace) {
            $fs = FileSystem::for($this->session);
            $home = $fs->home();
            $root = FsNode::whereNull('parent_id')->firstOrFail();
            $owner = $scope === 'all'
                ? ['owner_id' => null, 'guest_key' => null]
                : ['owner_id' => $this->session->user()?->id, 'guest_key' => null];
            $base = $scope === 'all'
                ? $this->child($root, FileSystem::PROGRAMS)
                : ($this->child($home, FileSystem::PROGRAMS) ?? $this->make($home, 'dir', FileSystem::PROGRAMS, $owner));
            if ($base === null) {
                $this->fail('Папку C:\\Програми не знайдено. Виконайте php artisan migrate.');
            }

            $existing = $this->installed($base, $app['id']);
            $freed = 0;
            if ($existing !== null) {
                if (! $replace) {
                    abort(409, "Програму «{$app['name']}» уже встановлено (версія {$existing['data']['version']}) у {$fs->path($existing['folder'])}.");
                }
                $freed = $scope === 'user' ? $this->subtreeSize($existing['folder']) : 0;
                FsNode::deleteWithDescendants([$existing['folder']->id]);
            }
            if ($scope === 'user') {
                $quota = $fs->quota();
                if ($quota['limit'] < $quota['used'] - $freed + $total + 2048) {
                    $this->fail('Недостатньо місця у вашій квоті: програма займає '.FileSystem::bytes($total)
                        .', вільно '.FileSystem::bytes(max(0, $quota['limit'] - $quota['used'] + $freed)).' з '.FileSystem::bytes($quota['limit'])
                        .'. Звільніть місце або попросіть адміністратора встановити програму для всіх користувачів.');
                }
            }

            $folderName = $existing['folder']->name ?? $this->uniqueName($base, $app['name']);
            $folder = $this->make($base, 'dir', $folderName, $owner);
            $dirs = ['' => $folder];
            foreach ($meta['files'] as $index => $file) {
                $segments = explode('/', $file['path']);
                $name = array_pop($segments);
                $parent = $folder;
                $key = '';
                foreach ($segments as $segment) {
                    $key .= '/'.mb_strtolower($segment);
                    $parent = $dirs[$key] ??= $this->make($parent, 'dir', $segment, $owner);
                }
                $this->make($parent, 'file', $name, $owner, $contents[$index]);
            }

            $folderPath = $this->pathOf($folder);
            $link = $shortcut ? $this->shortcut($home, $app, $folderPath) : null;
            $data = [
                'type' => 'web', 'package' => $app['id'], 'title' => $app['name'], 'version' => $app['version'],
                'publisher' => $app['author'], 'description' => $app['description'], 'entry' => $app['entry'], 'icon' => $icon,
                'window' => ['width' => $app['width'], 'height' => $app['height'], 'resizable' => $app['resizable']],
                'singleton' => $app['singleton'], 'permissions' => $app['permissions'],
                'scope' => $scope, 'folder' => $folderPath, 'files' => count($meta['files']), 'size' => $total,
                'shortcut' => $link, 'source' => $meta['source'], 'installedAt' => now()->toIso8601String(), 'installedBy' => $this->session->name(),
            ];
            $manifest = $this->make($folder, 'file', WebPackage::manifestName($app['id']), $owner,
                json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT)."\n");

            SystemEvent::log('app.installed', mb_substr("{$app['name']} {$app['version']} ({$app['author']}) → {$folderPath}, "
                .($scope === 'all' ? 'для всіх користувачів' : 'для себе').', '.count($meta['files']).' файл(ів), '.FileSystem::bytes($total)
                .($existing ? ', замість версії '.$existing['data']['version'] : ''), 0, 255), $this->session->user(), $this->session->name());

            return [
                'manifest' => $manifest->id, 'folder' => $folder->id, 'path' => $folderPath, 'slug' => $app['id'],
                'title' => $app['name'], 'version' => $app['version'], 'shortcut' => $link, 'replaced' => $existing !== null,
                'files' => count($meta['files']), 'size' => $total,
            ];
        });

        $this->disk()->deleteDirectory($this->dir($token));

        return ['result' => $result, 'fs' => FileSystem::for($this->session)->snapshot()];
    }

    public function cancel(string $token): void
    {
        $this->meta($token);
        $this->disk()->deleteDirectory($this->dir($token));
    }

    // ------------------------------------------------------------------ план

    /**
     * Куди встановлювати («для всіх» / «лише для мене»), чи є вже ця програма, скільки місця потрібно.
     *
     * @param  array<string, mixed>  $app
     * @param  list<array<string, mixed>>  $files
     * @return array<string, mixed>
     */
    private function plan(array $app, array $files): array
    {
        $fs = FileSystem::for($this->session);
        $home = $fs->home();
        $root = FsNode::whereNull('parent_id')->firstOrFail();
        $size = array_sum(array_map(fn (array $f) => $this->storedLength($f), $files));
        $targets = [];
        foreach (['all' => $this->child($root, FileSystem::PROGRAMS), 'user' => $this->child($home, FileSystem::PROGRAMS)] as $scope => $base) {
            $existing = $base ? $this->installed($base, $app['id']) : null;
            $prefix = $base ? $this->pathOf($base) : $this->pathOf($home).'\\'.FileSystem::PROGRAMS;
            $targets[$scope] = [
                'path' => $prefix.'\\'.($existing['folder']->name ?? ($base ? $this->uniqueName($base, $app['name']) : $app['name'])),
                'existing' => $existing ? ['version' => (string) ($existing['data']['version'] ?? ''), 'path' => $this->pathOf($existing['folder'])] : null,
            ];
        }

        return [
            'app' => $app,
            'files' => count($files),
            'size' => $size,
            'canAll' => $this->isRoot(),
            'quota' => $fs->quota(),
            'targets' => $targets,
            'permissions' => array_map(fn (string $p) => WebPackage::PERMISSIONS[$p], $app['permissions']),
        ];
    }

    // ------------------------------------------------------------------ вміст файлів

    /**
     * @param  list<array<string, mixed>>  $files
     * @return array{0: array<int, string>, 1: int}
     */
    private function contents(string $token, array $files): array
    {
        $contents = [];
        $total = 0;
        foreach ($files as $index => $file) {
            $part = $this->disk()->path($this->dir($token)."/{$index}.part");
            $raw = is_file($part) ? (string) file_get_contents($part) : '';
            if ($file['binary']) {
                $bytes = base64_decode($raw, true);
                if ($bytes === false || strlen($bytes) !== $file['size']) {
                    $this->fail("Файл «{$file['path']}» передано не повністю. Почніть встановлення знову.");
                }
                $content = 'data:'.$file['mime'].';base64,'.base64_encode($bytes);
            } else {
                if (strlen($raw) !== $file['size'] || ! mb_check_encoding($raw, 'UTF-8')) {
                    $this->fail("Файл «{$file['path']}» передано не повністю або він не в кодуванні UTF-8. Почніть встановлення знову.");
                }
                $content = $raw;
            }
            $contents[$index] = $content;
            $total += strlen($content);
        }

        return [$contents, $total];
    }

    /**
     * Значок програми вбудовується в маніфест як data URL — меню «Пуск» і робочий стіл не роблять зайвих запитів.
     *
     * @param  array<string, mixed>  $app
     * @param  list<array<string, mixed>>  $files
     * @param  array<int, string>  $contents
     */
    private function icon(array $app, array $files, array $contents): ?string
    {
        foreach ($files as $index => $file) {
            if ($app['icon'] === null || $file['path'] !== $app['icon']) {
                continue;
            }
            $content = $file['binary'] ? $contents[$index] : 'data:image/svg+xml;base64,'.base64_encode($contents[$index]);

            return strlen($content) <= self::ICON_LIMIT ? WebApps::iconOrNull($content) : null;
        }

        return null;
    }

    /** @param  array<string, mixed>  $file */
    private function encodedLength(array $file): int
    {
        return $file['binary'] ? 4 * (int) ceil($file['size'] / 3) : $file['size'];
    }

    /** @param  array<string, mixed>  $file */
    private function storedLength(array $file): int
    {
        return $file['binary'] ? strlen('data:'.$file['mime'].';base64,') + $this->encodedLength($file) : $file['size'];
    }

    // ------------------------------------------------------------------ дерево fs_nodes

    /** @return array{folder: FsNode, manifest: FsNode, data: array<string, mixed>}|null */
    private function installed(FsNode $base, string $id): ?array
    {
        foreach (FsNode::where('parent_id', $base->id)->where('type', 'dir')->whereNull('trashed_at')->get() as $folder) {
            $manifest = FsNode::where('parent_id', $folder->id)->where('type', 'file')->whereNull('trashed_at')
                ->get(['id', 'name'])->first(fn (FsNode $n) => mb_strtolower($n->name) === WebPackage::manifestName($id));
            $data = $manifest ? WebPackage::parseManifest(FsNode::whereKey($manifest->id)->value('content')) : null;
            if ($data !== null && $data['package'] === $id) {
                return ['folder' => $folder, 'manifest' => $manifest, 'data' => $data];
            }
        }

        return null;
    }

    /** Ярлик ~\Робочий стіл\<Назва>.lnk; ярлик тієї самої програми (перевстановлення) оновлюється. */
    private function shortcut(FsNode $home, array $app, string $folderPath): string
    {
        $owner = ['owner_id' => $home->owner_id, 'guest_key' => $home->guest_key];
        $desktop = $this->child($home, self::DESKTOP) ?? $this->make($home, 'dir', self::DESKTOP, $owner);
        $content = json_encode(['target' => 'web:'.$app['id'], 'path' => $folderPath.'\\'.str_replace('/', '\\', $app['entry'])],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT)."\n";
        $name = $app['name'].'.lnk';
        $same = FsNode::where('parent_id', $desktop->id)->whereNull('trashed_at')->get(['id', 'name'])
            ->first(fn (FsNode $n) => mb_strtolower($n->name) === mb_strtolower($name));
        if ($same && str_contains((string) FsNode::whereKey($same->id)->value('content'), '"web:'.$app['id'].'"')) {
            FsNode::whereKey($same->id)->update(['content' => $content, 'size' => strlen($content), 'updated_at' => now()]);

            return $this->pathOf($desktop).'\\'.$same->name;
        }
        $node = $this->make($desktop, 'file', $this->uniqueName($desktop, $name), $owner, $content);

        return $this->pathOf($node);
    }

    private function child(FsNode $parent, string $name): ?FsNode
    {
        return FsNode::where('parent_id', $parent->id)->where('name', $name)->whereNull('trashed_at')->first();
    }

    private function uniqueName(FsNode $parent, string $name): string
    {
        $taken = FsNode::where('parent_id', $parent->id)->whereNull('trashed_at')->pluck('name')->map(fn ($n) => mb_strtolower($n))->all();
        if (! in_array(mb_strtolower($name), $taken, true)) {
            return $name;
        }
        preg_match('/^(.*?)(\.[^.]*)?$/u', $name, $m);
        for ($i = 2; ; $i++) {
            $candidate = ($m[1] ?? $name)." ({$i})".($m[2] ?? '');
            if (! in_array(mb_strtolower($candidate), $taken, true)) {
                return $candidate;
            }
        }
    }

    private function subtreeSize(FsNode $folder): int
    {
        $total = 0;
        $queue = [$folder->id];
        while ($queue) {
            $children = FsNode::whereIn('parent_id', $queue)->get(['id', 'type', 'size']);
            $total += (int) $children->sum('size');
            $queue = $children->where('type', 'dir')->pluck('id')->all();
        }

        return $total;
    }

    private function pathOf(FsNode $node): string
    {
        $parts = [];
        for ($n = $node; $n; $n = $n->parent_id ? FsNode::find($n->parent_id, ['id', 'parent_id', 'name']) : null) {
            array_unshift($parts, $n->name);
        }

        return implode('\\', $parts);
    }

    /** @param  array{owner_id: ?int, guest_key: ?string}  $owner */
    private function make(FsNode $parent, string $type, string $name, array $owner, ?string $content = null): FsNode
    {
        $isFile = $type === 'file';

        return FsNode::create([
            'parent_id' => $parent->id, 'type' => $type, 'name' => $name,
            'content' => $isFile ? (string) $content : null, 'size' => $isFile ? strlen((string) $content) : 0,
            'mode' => $isFile ? 0o644 : 0o755, 'system' => false,
        ] + $owner);
    }

    // ------------------------------------------------------------------ тимчасові файли встановлення

    /** @return array<string, mixed> */
    private function meta(string $token): array
    {
        $raw = preg_match('/^[A-Za-z0-9]{40}$/', $token) ? $this->disk()->get($this->dir($token).'/meta.json') : null;
        $meta = $raw ? json_decode($raw, true) : null;
        if (! is_array($meta) || ($meta['owner'] ?? null) !== $this->owner() || ($meta['created'] ?? 0) + self::TTL < time()) {
            abort(404, 'Сеанс встановлення не знайдено або він застарів. Почніть встановлення знову.');
        }

        return $meta;
    }

    /** Незавершені встановлення старші за годину (закрита вкладка, обрив зв’язку) прибираються. */
    private function prune(): void
    {
        foreach ($this->disk()->directories(self::DIR) as $dir) {
            $meta = $dir.'/meta.json';
            if (! $this->disk()->exists($meta) || $this->disk()->lastModified($meta) + self::TTL < time()) {
                $this->disk()->deleteDirectory($dir);
            }
        }
    }

    private function owner(): string
    {
        return 'u:'.($this->session->user()?->id ?? 'guest:'.$this->session->guestKey());
    }

    private function isRoot(): bool
    {
        return $this->session->role() === 'admin';
    }

    private function dir(string $token): string
    {
        return self::DIR.'/'.$token;
    }

    private function disk(): Disk
    {
        return Storage::disk('local');
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['package' => $message]);
    }
}
