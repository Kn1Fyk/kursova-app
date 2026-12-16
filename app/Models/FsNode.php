<?php

namespace App\Models;

use Database\Factories\FsNodeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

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

    /**
     * Видаляє вузли разом з усіма нащадками — знизу вгору, починаючи з листків.
     *
     * На каскад parent_id → fs_nodes покладатися не можна: MySQL 9 перевіряє зовнішні ключі на рівні SQL
     * і обриває каскадне видалення вже на розгалуженій папці (помилка 6575, «max tables limit of 30»),
     * а дерево, глибше за 15 рівнів, не видаляє взагалі (3008). Листок не має дітей, тож каскаду немає.
     *
     * @param  iterable<int>  $ids
     * @return int кількість видалених вузлів
     */
    public static function deleteWithDescendants(iterable $ids): int
    {
        return DB::transaction(function () use ($ids) {
            /** @var array<int, int|null> $tree id => parent_id для всього піддерева */
            $tree = self::whereKey(collect($ids)->all())->pluck('parent_id', 'id')->all();
            for ($level = $tree; $level !== [];) {
                $level = array_diff_key(self::whereIn('parent_id', array_keys($level))->pluck('parent_id', 'id')->all(), $tree);
                $tree += $level;
            }

            $deleted = 0;
            while ($tree !== []) {
                $leaves = array_keys(array_diff_key($tree, array_flip(array_filter($tree))));
                if ($leaves === []) {
                    break; // лише за циклу parent_id, якого move() не допускає
                }
                $deleted += self::whereKey($leaves)->delete();
                $tree = array_diff_key($tree, array_flip($leaves));
            }

            return $deleted;
        });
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
