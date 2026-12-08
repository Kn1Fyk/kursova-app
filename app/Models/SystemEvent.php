<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['user_id', 'actor', 'type', 'message', 'ip'])]
class SystemEvent extends Model
{
    /**
     * Типи подій, які дозволено надсилати з інтерфейсу: лише події «ядра» в браузері.
     * Події файлової системи (fs.*) записує сервер, тому підробити їх з клієнта не можна.
     */
    public const CLIENT_TYPES = ['app.killed', 'app.crashed', 'app.installed', 'app.removed', 'system.panic'];

    public const GROUPS = [
        'auth' => 'Вхід і вихід',
        'session' => 'Сеанси',
        'settings' => 'Налаштування',
        'user' => 'Користувачі',
        'fs' => 'Файлова система',
        'catalog' => 'Практикуми й заявки',
        'app' => 'Програми',
        'system' => 'Система',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public static function log(string $type, string $message, ?User $user = null, ?string $actor = null): self
    {
        return self::create([
            'user_id' => $user?->id,
            'actor' => mb_substr($actor ?? $user?->name ?? 'Гість', 0, 100),
            'type' => $type,
            'message' => mb_substr($message, 0, 255),
            'ip' => request()?->ip(),
        ]);
    }
}
