<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\FileSystem;
use App\Support\OsSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * «Системні виклики» файлової системи: кожна зміна повертає оновлений знімок дерева,
 * тож інтерфейс завжди показує те, що реально дозволив сервер.
 */
class FileSystemController extends Controller
{
    private const MESSAGES = [
        'content.max' => 'Файл завеликий: не більше 200 000 символів.',
        'mode.regex' => 'Права задаються вісімковим числом, наприклад 644, 755 або 1777.',
    ];

    public function index(Request $request): JsonResponse
    {
        return response()->json($this->fs($request)->snapshot());
    }

    public function show(Request $request, int $node): JsonResponse
    {
        $fs = $this->fs($request);
        $file = $fs->find($node);

        return response()->json(['id' => $file->id, 'content' => $fs->read($file)]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'parent' => ['required', 'integer'],
            'name' => ['required', 'string', 'max:64'],
            'type' => ['required', Rule::in(['dir', 'file'])],
            'content' => ['nullable', 'string', 'max:200000'],
        ], self::MESSAGES);
        $fs = $this->fs($request);
        $node = $fs->create($fs->find($data['parent']), $data['name'], $data['type'], $data['content'] ?? '');

        return $this->respond($fs, ['id' => $node->id], 201);
    }

    public function update(Request $request, int $node): JsonResponse
    {
        $data = $request->validate(['content' => ['present', 'nullable', 'string', 'max:200000']], self::MESSAGES);
        $fs = $this->fs($request);
        $fs->write($fs->find($node), $data['content'] ?? '');

        return $this->respond($fs, ['id' => $node]);
    }

    public function move(Request $request, int $node): JsonResponse
    {
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:64'],
            'parent' => ['nullable', 'integer'],
        ]);
        $fs = $this->fs($request);
        $target = isset($data['parent']) ? $fs->find($data['parent']) : null;
        $fs->move($fs->find($node), $target, $data['name'] ?? null);

        return $this->respond($fs, ['id' => $node]);
    }

    public function destroy(Request $request, int $node): JsonResponse
    {
        $fs = $this->fs($request);
        $purged = $fs->trash($fs->find($node));

        return $this->respond($fs, ['id' => $node, 'purged' => $purged]);
    }

    public function restore(Request $request, int $node): JsonResponse
    {
        $fs = $this->fs($request);
        $restored = $fs->restore($fs->find($node));

        return $this->respond($fs, ['id' => $restored->id, 'parent' => $restored->parent_id]);
    }

    public function emptyTrash(Request $request): JsonResponse
    {
        $fs = $this->fs($request);

        return $this->respond($fs, ['purged' => $fs->emptyTrash()]);
    }

    public function chmod(Request $request, int $node): JsonResponse
    {
        $data = $request->validate(['mode' => ['required', 'string', 'regex:/^[01]?[0-7]{3}$/']], self::MESSAGES);
        $fs = $this->fs($request);
        $fs->chmod($fs->find($node), octdec($data['mode']));

        return $this->respond($fs, ['id' => $node]);
    }

    public function chown(Request $request, int $node): JsonResponse
    {
        $data = $request->validate([
            'owner' => ['required', 'integer', Rule::exists('users', 'id')],
            'recursive' => ['boolean'],
        ]);
        $fs = $this->fs($request);
        $count = $fs->chown($fs->find($node), User::findOrFail($data['owner']), $request->boolean('recursive'));

        return $this->respond($fs, ['id' => $node, 'changed' => $count]);
    }

    private function fs(Request $request): FileSystem
    {
        return FileSystem::for(OsSession::from($request));
    }

    private function respond(FileSystem $fs, array $result, int $status = 200): JsonResponse
    {
        return response()->json(['result' => $result, 'fs' => $fs->snapshot()], $status);
    }
}
