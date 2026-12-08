<?php

namespace App\Support;

use Illuminate\Validation\ValidationException;

/**
 * Пакет сторонньої веб-програми для інсталятора Vikno OS: перевірка маніфесту й переліку файлів.
 *
 * Пакет — це звичайний статичний сайт (HTML, CSS, JavaScript, зображення, шрифти), який браузер
 * розпакував із .zip, узяв з однієї .html-сторінки або з папки. Сервер нічого не виконує з пакета:
 * серверні сценарії (.php тощо) та невідомі типи файлів не приймаються, шляхи не можуть вийти за межі
 * папки програми (../), а імена мають бути припустимими для файлової системи Vikno.
 */
final class WebPackage
{
    /** Текстові файли зберігаються у fs_nodes як є (UTF-8). */
    public const TEXT_TYPES = [
        'html' => 'text/html', 'htm' => 'text/html', 'css' => 'text/css',
        'js' => 'text/javascript', 'mjs' => 'text/javascript', 'cjs' => 'text/javascript',
        'json' => 'application/json', 'map' => 'application/json', 'webmanifest' => 'application/manifest+json',
        'txt' => 'text/plain', 'md' => 'text/markdown', 'csv' => 'text/csv', 'xml' => 'application/xml',
        'svg' => 'image/svg+xml',
    ];

    /** Двійкові файли зберігаються як data URL (base64) — так само, як малюнки Vikno Paint. */
    public const BINARY_TYPES = [
        'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif',
        'webp' => 'image/webp', 'avif' => 'image/avif', 'bmp' => 'image/bmp', 'ico' => 'image/x-icon',
        'woff' => 'font/woff', 'woff2' => 'font/woff2', 'ttf' => 'font/ttf', 'otf' => 'font/otf',
        'mp3' => 'audio/mpeg', 'wav' => 'audio/wav', 'ogg' => 'audio/ogg', 'oga' => 'audio/ogg', 'm4a' => 'audio/mp4',
        'mp4' => 'video/mp4', 'webm' => 'video/webm', 'wasm' => 'application/wasm', 'pdf' => 'application/pdf',
    ];

    /** Дозволи, які програма може запитати у vikno.json (показуються користувачу перед встановленням). */
    public const PERMISSIONS = [
        'files' => 'Відкривати й зберігати файли на диску C: через діалоги «Відкрити» / «Зберегти»',
    ];

    /** Ідентифікатори вбудованих пакетів: їхні маніфести <id>.app розпізнає реєстр програм Vikno. */
    public const RESERVED_IDS = ['paint', 'calc'];

    public const MANIFEST_EXT = '.app';

    private const FORBIDDEN = '/[\\\\\/:*?"<>|\x00-\x1F]/u';

    private const ID_PATTERN = '/^[a-z0-9](?:[a-z0-9._-]{0,46}[a-z0-9])?$/';

    /** @return array{max_files: int, max_bytes: int, max_file_bytes: int, chunk: int} */
    public static function limits(): array
    {
        $config = config('app.webapps');
        // Частина запиту із вмістом файлів має вміститися в post_max_size PHP (у Herd типово кілька МБ)
        $post = self::iniBytes((string) ini_get('post_max_size'));
        $chunk = (int) floor(min($post > 0 ? $post : 8 * 1024 * 1024, 4 * 1024 * 1024) * 0.4);

        return [
            'max_files' => (int) $config['max_files'],
            'max_bytes' => (int) $config['max_bytes'],
            'max_file_bytes' => (int) $config['max_file_bytes'],
            'chunk' => max(64 * 1024, min($chunk, 1024 * 1024)),
        ];
    }

    public static function extension(string $path): string
    {
        $name = basename($path);

        return str_contains($name, '.') ? mb_strtolower(substr($name, strrpos($name, '.') + 1)) : '';
    }

    public static function mime(string $path): ?string
    {
        $ext = self::extension($path);

        return self::TEXT_TYPES[$ext] ?? self::BINARY_TYPES[$ext] ?? null;
    }

    public static function isBinary(string $path): bool
    {
        return isset(self::BINARY_TYPES[self::extension($path)]);
    }

    public static function isHtml(string $path): bool
    {
        return in_array(self::extension($path), ['html', 'htm'], true);
    }

    /**
     * Маніфест програми з vikno.json (браузер уже зібрав його з vikno.json, manifest.json, package.json
     * чи <title> сторінки). Повертає нормалізовані значення або кидає помилку перевірки.
     *
     * @param  array<string, mixed>  $app
     * @param  list<array{path: string, size: int}>  $files
     * @return array{id: string, name: string, version: string, author: string, description: string, entry: string, icon: ?string, width: int, height: int, resizable: bool, singleton: bool, permissions: list<string>}
     */
    public static function manifest(array $app, array $files): array
    {
        $paths = array_map(fn (array $f) => $f['path'], $files);
        $id = mb_strtolower(trim((string) ($app['id'] ?? '')));
        if (! preg_match(self::ID_PATTERN, $id)) {
            self::fail('Ідентифікатор програми (id у vikno.json) може містити лише латинські літери, цифри, крапки, дефіси й підкреслення (до 48 символів), наприклад teacher.todo.');
        }
        if (in_array($id, self::RESERVED_IDS, true)) {
            self::fail("Ідентифікатор «{$id}» зарезервовано вбудованою програмою Vikno. Змініть id у vikno.json.");
        }

        $name = trim((string) preg_replace(self::FORBIDDEN, '', (string) ($app['name'] ?? '')));
        $name = trim((string) preg_replace('/\s+/u', ' ', mb_substr($name, 0, 48)), " .\t");
        if ($name === '') {
            self::fail('Не вказано назву програми (name у vikno.json або <title> сторінки).');
        }

        $entry = self::path((string) ($app['entry'] ?? ''));
        if (! in_array($entry, $paths, true) || ! self::isHtml($entry)) {
            self::fail("Стартову сторінку «{$entry}» не знайдено в пакеті (entry у vikno.json має вказувати на .html-файл).");
        }
        $icon = isset($app['icon']) && $app['icon'] !== '' ? self::path((string) $app['icon']) : null;
        if ($icon !== null && (! in_array($icon, $paths, true) || ! in_array(self::extension($icon), ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'], true))) {
            $icon = null; // значок необов’язковий — програма отримає стандартний
        }

        $permissions = array_values(array_intersect(array_keys(self::PERMISSIONS), (array) ($app['permissions'] ?? [])));
        $version = (string) preg_replace('/[^0-9A-Za-z.+\-]/', '', (string) ($app['version'] ?? ''));

        return [
            'id' => $id,
            'name' => $name,
            'version' => mb_substr($version, 0, 20) ?: '1.0',
            'author' => mb_substr(trim(strip_tags((string) ($app['author'] ?? ''))), 0, 64) ?: 'Невідомий автор',
            'description' => mb_substr(trim(strip_tags((string) ($app['description'] ?? ''))), 0, 300),
            'entry' => $entry,
            'icon' => $icon,
            'width' => self::clamp($app['width'] ?? null, 240, 1600, 820),
            'height' => self::clamp($app['height'] ?? null, 160, 1100, 580),
            'resizable' => filter_var($app['resizable'] ?? true, FILTER_VALIDATE_BOOL),
            'singleton' => filter_var($app['singleton'] ?? false, FILTER_VALIDATE_BOOL),
            'permissions' => $permissions,
        ];
    }

    /**
     * Перелік файлів: шляхи відносно кореня пакета, розміри (байти після розпакування) і обмеження.
     *
     * @param  list<array<string, mixed>>  $files
     * @return list<array{path: string, size: int, binary: bool, mime: string}>
     */
    public static function files(array $files): array
    {
        $limits = self::limits();
        if ($files === []) {
            self::fail('Пакет порожній.');
        }
        if (count($files) > $limits['max_files']) {
            self::fail('Забагато файлів у пакеті: '.count($files).' (не більше '.$limits['max_files'].').');
        }

        $out = [];
        $seen = [];
        $dirs = [];
        $total = 0;
        foreach ($files as $file) {
            $path = self::path((string) ($file['path'] ?? ''));
            $mime = self::mime($path);
            if ($mime === null) {
                self::fail("Файл «{$path}» має непідтримуваний тип. Дозволено: HTML, CSS, JavaScript, JSON, тексти, зображення, шрифти, аудіо й відео.");
            }
            $size = (int) ($file['size'] ?? -1);
            if ($size < 0 || $size > $limits['max_file_bytes']) {
                self::fail("Файл «{$path}» завеликий (не більше ".FileSystem::bytes($limits['max_file_bytes']).').');
            }
            $key = mb_strtolower($path);
            if (isset($seen[$key])) {
                self::fail("Файл «{$path}» трапляється в пакеті двічі (імена в Vikno не розрізняють регістр).");
            }
            $seen[$key] = true;
            $parts = explode('/', $key);
            for ($i = 1; $i < count($parts); $i++) {
                $dirs[implode('/', array_slice($parts, 0, $i))] = true;
            }
            $total += $size;
            $out[] = ['path' => $path, 'size' => $size, 'binary' => self::isBinary($path), 'mime' => $mime];
        }
        foreach (array_keys($dirs) as $dir) {
            if (isset($seen[$dir])) {
                self::fail("«{$dir}» у пакеті є і файлом, і папкою.");
            }
        }
        if ($total > $limits['max_bytes']) {
            self::fail('Пакет завеликий: '.FileSystem::bytes($total).' (не більше '.FileSystem::bytes($limits['max_bytes']).').');
        }

        return $out;
    }

    /** Нормалізований відносний шлях усередині пакета: без ../, порожніх і прихованих частин, з припустимими іменами. */
    public static function path(string $path): string
    {
        $path = str_replace('\\', '/', trim($path));
        $segments = array_values(array_filter(explode('/', $path), fn (string $s) => $s !== ''));
        if ($segments === [] || count($segments) > 10 || mb_strlen($path) > 255) {
            self::fail('Неприпустимий шлях у пакеті: «'.mb_substr($path, 0, 80).'».');
        }
        foreach ($segments as $segment) {
            if ($segment === '.' || $segment === '..' || str_starts_with($segment, '.')
                || mb_strlen($segment) > 64 || preg_match(self::FORBIDDEN, $segment) || trim($segment) !== $segment) {
                self::fail("Неприпустиме ім’я «{$segment}» у шляху «".mb_substr($path, 0, 80).'».');
            }
        }

        return implode('/', $segments);
    }

    /** Ім’я маніфесту програми в її папці: <id>.app (аналог запису в реєстрі). */
    public static function manifestName(string $id): string
    {
        return $id.self::MANIFEST_EXT;
    }

    /**
     * Розбір вмісту маніфесту <id>.app встановленої веб-програми (для вбудованих пакетів — null).
     *
     * @return array<string, mixed>|null
     */
    public static function parseManifest(?string $content): ?array
    {
        $data = json_decode((string) $content, true);

        return is_array($data) && ($data['type'] ?? null) === 'web' && is_string($data['package'] ?? null)
            && is_string($data['entry'] ?? null) ? $data : null;
    }

    public static function iniBytes(string $value): int
    {
        $value = trim($value);
        if ($value === '' || $value === '-1') {
            return 0;
        }
        $number = (int) $value;

        return match (strtolower(substr($value, -1))) {
            'g' => $number * 1024 * 1024 * 1024,
            'm' => $number * 1024 * 1024,
            'k' => $number * 1024,
            default => $number,
        };
    }

    private static function clamp(mixed $value, int $min, int $max, int $default): int
    {
        return is_numeric($value) ? max($min, min($max, (int) $value)) : $default;
    }

    private static function fail(string $message): never
    {
        throw ValidationException::withMessages(['package' => $message]);
    }
}
