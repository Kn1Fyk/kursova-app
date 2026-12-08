<?php

namespace App\Models;

use Database\Factories\FsNodeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Вузол файлової системи (папка або файл). Права — 9 бітів rwx (власник / користувачі / гості)
 * і sticky-біт (01000): у такій папці видаляти й перейменовувати можна лише власні файли.
 */
#[Fillable(['parent_id', 'owner_id', 'guest_key', 'type', 'name', 'content', 'size', 'mode', 'system', 'home', 'trashed_from', 'trashed_by', 'trashed_at'])]
#[Hidden(['content'])]
class FsNode extends Model
{
    /** @use HasFactory<FsNodeFactory> */
    use HasFactory;

    public const STICKY = 0o1000;

    protected $attributes = ['mode' => 0o644, 'size' => 0, 'system' => false, 'home' => false];

    protected function casts(): array
    {
        return [
            'parent_id' => 'integer',
            'owner_id' => 'integer',
            'trashed_by' => 'integer',
            'trashed_from' => 'integer',
            'mode' => 'integer',
            'size' => 'integer',
            'system' => 'boolean',
            'home' => 'boolean',
            'trashed_at' => 'datetime',
        ];
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_id');
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function isDir(): bool
    {
        return $this->type === 'dir';
    }

    /** @var array<string, string> різних комбінацій «тип + права» на диску лічені одиниці */
    private static array $modeStrings = [];

    /** Рядок прав у стилі `ls -l`: drwxr-xr-t */
    public function modeString(): string
    {
        return self::modeText($this->mode, $this->isDir());
    }

    public static function modeText(int $mode, bool $dir): string
    {
        return self::$modeStrings[($dir ? 'd' : '-').$mode] ??= self::formatMode($mode, $dir);
    }

    private static function formatMode(int $mode, bool $dir): string
    {
        $out = $dir ? 'd' : '-';
        foreach ([6, 3, 0] as $shift) {
            $bits = ($mode >> $shift) & 7;
            $out .= ($bits & 4 ? 'r' : '-').($bits & 2 ? 'w' : '-').($bits & 1 ? 'x' : '-');
        }
        if ($mode & self::STICKY) {
            $out[9] = $out[9] === 'x' ? 't' : 'T';
        }

        return $out;
    }
}
