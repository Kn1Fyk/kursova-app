<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\FileSystem;
use App\Support\OsSession;
use App\Support\WebAppInstaller;
use App\Support\WebApps;
use App\Support\WebPackage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/**
 * Інсталятор сторонніх веб-програм: план встановлення, передача файлів частинами, атомарна фіксація,
 * запуск встановленої програми (видача дескриптора для пісочниці /vapp/…).
 */
class SoftwareController extends Controller
{
    public function begin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'app' => ['required', 'array'],
            'app.id' => ['required', 'string', 'max:64'],
            'app.name' => ['required', 'string', 'max:200'],
            'app.version' => ['nullable', 'string', 'max:40'],
            'app.author' => ['nullable', 'string', 'max:200'],
            'app.description' => ['nullable', 'string', 'max:2000'],
            'app.entry' => ['required', 'string', 'max:255'],
            'app.icon' => ['nullable', 'string', 'max:255'],
            'app.width' => ['nullable', 'integer'],
            'app.height' => ['nullable', 'integer'],
            'app.resizable' => ['nullable', 'boolean'],
            'app.singleton' => ['nullable', 'boolean'],
            'app.permissions' => ['nullable', 'array', 'max:10'],
            'app.permissions.*' => ['string', 'max:32'],
            'files' => ['required', 'array', 'min:1'],
            'files.*.path' => ['required', 'string', 'max:255'],
            'files.*.size' => ['required', 'integer', 'min:0'],
            'source' => ['nullable', 'string', 'max:255'],
        ], [
            'files.required' => 'Пакет порожній: у ньому немає жодного файла.',
            'app.entry.required' => 'У пакеті немає стартової HTML-сторінки (index.html).',
        ]);

        $begin = WebAppInstaller::for(OsSession::from($request))->begin($data['app'], array_values($data['files']), $data['source'] ?? null);

        return response()->json($begin + ['limits' => WebPackage::limits()], 201);
    }

    public function append(Request $request, string $upload): JsonResponse
    {
        $data = $request->validate([
            'parts' => ['required', 'array', 'min:1', 'max:1000'],
            'parts.*.index' => ['required', 'integer', 'min:0'],
            'parts.*.data' => ['present', 'nullable', 'string'],
        ]);
        $parts = array_map(fn (array $p) => ['index' => (int) $p['index'], 'data' => (string) ($p['data'] ?? '')], $data['parts']);

        return response()->json(['received' => WebAppInstaller::for(OsSession::from($request))->append($upload, $parts)]);
    }

    public function commit(Request $request, string $upload): JsonResponse
    {
        $data = $request->validate([
            'scope' => ['required', Rule::in(['all', 'user'])],
            'shortcut' => ['boolean'],
            'replace' => ['boolean'],
        ]);

        return response()->json(WebAppInstaller::for(OsSession::from($request))
            ->commit($upload, $data['scope'], $request->boolean('shortcut'), $request->boolean('replace')), 201);
    }

    public function cancel(Request $request, string $upload): Response
    {
        WebAppInstaller::for(OsSession::from($request))->cancel($upload);

        return response()->noContent();
    }

    /**
     * Запуск: права перевіряються зараз (папка програми — у C:\Програми або ~\Програми; r на маніфест і стартову
     * сторінку, r і x на папку програми), а файли програми далі читаються за дескриптором — як після open().
     */
    public function launch(Request $request, int $node): JsonResponse
    {
        $fs = FileSystem::for(OsSession::from($request));
        $manifest = $fs->find($node);
        $data = WebPackage::parseManifest($fs->read($manifest));
        abort_if($data === null, 422, 'Цей файл не є маніфестом веб-програми Vikno.');

        $folder = WebApps::resolve((int) $manifest->parent_id, '');
        abort_if($folder === null, 404, 'Папку програми не знайдено.');
        abort_unless(WebApps::isAppFolder($folder, $fs), 403, 'Запускати можна лише програми, встановлені в C:\\Програми або у вашій папці Програми.');
        abort_unless($fs->allows($folder, 'r') && $fs->allows($folder, 'x'), 403, 'Доступ заборонено: немає прав r-x на папку програми.');
        $entry = WebApps::resolve($folder->id, $data['entry']);
        abort_if($entry === null || $entry->isDir(), 404, 'Стартову сторінку «'.$data['entry'].'» не знайдено. Перевстановіть програму.');
        abort_unless($fs->allows($entry, 'r'), 403, 'Доступ заборонено: немає права r на стартову сторінку програми.');

        $ticket = WebApps::issueTicket($folder->id);

        return response()->json([
            'url' => WebApps::url($ticket, $data['entry']),
            'base' => '/vapp/'.$ticket.'/',
            'expires' => now()->addSeconds((int) config('app.webapps.ticket_ttl'))->toIso8601String(),
        ]);
    }
}
