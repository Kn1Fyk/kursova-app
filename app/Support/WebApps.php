<?php

namespace App\Support;

use App\Models\FsNode;
use Illuminate\Support\Str;

/**
 * Реєстр встановлених веб-програм і «дескриптори» їх запуску.
 *
 * Програма встановлена, якщо в C:\Програми\<папка> (для всіх) або ~\Програми\<папка> (лише для себе)
 * лежить її маніфест <id>.app з type = "web". Файли програми — звичайні вузли fs_nodes, тож права rwx,
 * власник і квота діють і на них.
 *
 * Запуск: сервер перевіряє права сеансу (r і x на папку, r на стартову сторінку) і видає дескриптор —
 * підписаний HMAC рядок з номером папки й терміном дії. Далі браузер вантажить файли програми за адресою
 * /vapp/{дескриптор}/… без cookie сеансу (програма працює в пісочниці з непрозорим origin), як процес,
 * що отримав дескриптор файлу під час open() і далі читає його без повторної перевірки прав.
 */
final class WebApps
{
    /**
     * Веб-програми, видимі сеансу: з C:\Програми і з власної ~\Програми.
     *
     * @param  array<int, FsNode>  $visible  вузли зі знімка дерева (лише досяжні сеансу)
     * @return list<array<string, mixed>>
     */
    public static function registry(FileSystem $fs, array $visible, FsNode $root, FsNode $home): array
    {
        $byParent = [];
        foreach ($visible as $node) {
            $byParent[$node->parent_id ?? 0][] = $node;
        }
        $bases = [];
        foreach (['all' => $root, 'user' => $home] as $scope => $owner) {
            foreach ($byParent[$owner->id] ?? [] as $node) {
                if ($node->isDir() && $node->name === FileSystem::PROGRAMS) {
                    $bases[$scope] = $node;
                }
            }
        }

        $candidates = [];
        foreach ($bases as $scope => $base) {
            foreach ($byParent[$base->id] ?? [] as $folder) {
                if (! $folder->isDir()) {
                    continue;
                }
                foreach ($byParent[$folder->id] ?? [] as $file) {
                    if (! $file->isDir() && str_ends_with(mb_strtolower($file->name), WebPackage::MANIFEST_EXT)
                        && $file->size < 256 * 1024 && $fs->allows($file, 'r')) {
                        $candidates[$file->id] = [$scope, $folder, $file];
                    }
                }
            }
        }
        if ($candidates === []) {
            return [];
        }

        $apps = [];
        foreach (FsNode::whereKey(array_keys($candidates))->pluck('content', 'id') as $id => $content) {
            $data = WebPackage::parseManifest($content);
            if ($data === null) {
                continue;
            }
            [$scope, $folder, $file] = $candidates[$id];
            $apps[] = [
                'id' => $file->id,
                'folder' => $folder->id,
                'scope' => $scope,
                'slug' => $data['package'],
                'title' => (string) ($data['title'] ?? $folder->name),
                'version' => (string) ($data['version'] ?? ''),
                'publisher' => (string) ($data['publisher'] ?? ''),
                'description' => (string) ($data['description'] ?? ''),
                'icon' => self::iconOrNull($data['icon'] ?? null),
                'entry' => $data['entry'],
                'width' => (int) ($data['window']['width'] ?? 820),
                'height' => (int) ($data['window']['height'] ?? 580),
                'resizable' => (bool) ($data['window']['resizable'] ?? true),
                'singleton' => (bool) ($data['singleton'] ?? false),
                'permissions' => array_values((array) ($data['permissions'] ?? [])),
                'path' => $fs->path($folder),
                'runnable' => $fs->allows($folder, 'r') && $fs->allows($folder, 'x'),
            ];
        }
        usort($apps, fn (array $a, array $b) => strcmp($a['scope'], $b['scope']) ?: strcmp($a['title'], $b['title']));

        return $apps;
    }

    /** Значок у маніфесті — лише data URL зображення (вбудований у меню «Пуск» без окремих запитів). */
    public static function iconOrNull(mixed $icon): ?string
    {
        return is_string($icon) && strlen($icon) <= 96 * 1024
            && preg_match('#^data:image/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/]+=*$#', $icon) ? $icon : null;
    }

    /**
     * Папка встановленої програми лежить безпосередньо в C:\Програми або у власній ~\Програми сеансу — там, де
     * її шукає реєстр. Маніфест з іншої папки (наприклад, з C:\Спільні) не запускається: дескриптор відкрив би
     * всю ту папку разом із чужими файлами, зокрема закритими правами rwx.
     */
    public static function isAppFolder(FsNode $folder, FileSystem $fs): bool
    {
        $base = $folder->parent_id === null ? null
            : FsNode::query()->whereKey($folder->parent_id)->whereNull('trashed_at')->first(['id', 'parent_id', 'type', 'name']);
        if ($base === null || ! $base->isDir() || $base->name !== FileSystem::PROGRAMS || $base->parent_id === null) {
            return false;
        }

        return $base->parent_id === $fs->home()->id
            || FsNode::query()->whereKey($base->parent_id)->whereNull('parent_id')->exists();
    }

    /**
     * Файл або папка за відносним шляхом усередині папки програми (регістр літер не важливий, як у Windows).
     * Дескриптор відкриває лише файли самої програми — ті, що належать власнику її папки. Права rwx тут перевірити
     * нема для кого (запит до /vapp/ іде без сеансу), тож чужий файл, перенесений у папку програми, не віддається.
     */
    public static function resolve(int $folderId, string $path): ?FsNode
    {
        $columns = ['id', 'parent_id', 'type', 'name', 'mode', 'owner_id', 'guest_key', 'system', 'home'];
        $node = FsNode::query()->whereKey($folderId)->whereNull('trashed_at')->first($columns);
        foreach (array_filter(explode('/', $path), fn (string $s) => $s !== '') as $segment) {
            if ($node === null || ! $node->isDir()) {
                return null;
            }
            // Точний збіг — один запит за індексом (parent_id, name); перелік папки (у збірці Vite це сотні
            // файлів assets/) читаємо лише тоді, коли регістр літер у посиланні інший. Ім’я звіряємо ще й у PHP:
            // порівняння в MySQL (utf8mb4_unicode_ci) не розрізняє регістр і діакритику
            $children = FsNode::query()->where('parent_id', $node->id)->whereNull('trashed_at')
                ->where('owner_id', $node->owner_id)->where('guest_key', $node->guest_key);
            $node = (clone $children)->where('name', $segment)->get($columns)->first(fn (FsNode $n) => $n->name === $segment)
                ?? $children->get($columns)->first(fn (FsNode $n) => mb_strtolower($n->name) === mb_strtolower($segment));
        }

        return $node;
    }

    // ------------------------------------------------------------------ дескриптори запуску

    public static function issueTicket(int $folderId, ?int $ttl = null): string
    {
        $payload = self::base64url($folderId.':'.(time() + ($ttl ?? (int) config('app.webapps.ticket_ttl'))));

        return $payload.'.'.self::signature($payload);
    }

    /** Номер папки програми з дійсного дескриптора або null (підробка, пошкодження, минув термін). */
    public static function folderFromTicket(string $ticket): ?int
    {
        [$payload, $signature] = array_pad(explode('.', $ticket, 2), 2, '');
        if ($payload === '' || ! hash_equals(self::signature($payload), $signature)) {
            return null;
        }
        $decoded = base64_decode(strtr($payload, '-_', '+/'), true);
        if ($decoded === false || ! preg_match('/^(\d+):(\d+)$/', $decoded, $m) || (int) $m[2] < time()) {
            return null;
        }

        return (int) $m[1];
    }

    /** Адреса файла програми для iframe: кожна частина шляху кодується окремо (кирилиця, пробіли). */
    public static function url(string $ticket, string $path): string
    {
        return '/vapp/'.$ticket.'/'.implode('/', array_map('rawurlencode', explode('/', $path)));
    }

    private static function signature(string $payload): string
    {
        return self::base64url(hash_hmac('sha256', 'vapp|'.$payload, (string) config('app.key'), true));
    }

    private static function base64url(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    /** Випадковий ідентифікатор сеансу встановлення (папка з частинами файлів). */
    public static function uploadToken(): string
    {
        return Str::random(40);
    }
}
