<?php

namespace App\Models;

use Database\Factories\CategoryFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;

/** Категорія практикумів (Linux, Windows, теорія ОС…). */
#[Fillable(['name', 'slug'])]
class Category extends Model
{
    /** @use HasFactory<CategoryFactory> */
    use HasFactory;

    /** Кольори «заголовка вікна» на картках (повні назви класів — щоб їх знайшов Tailwind). */
    private const ACCENTS = [
        'linux' => 'from-amber-600 to-orange-500',
        'windows' => 'from-[#000080] to-[#1084d0]',
        'mobile' => 'from-emerald-700 to-teal-500',
        'theory' => 'from-violet-700 to-fuchsia-500',
        'security' => 'from-rose-700 to-red-500',
    ];

    public function items(): HasMany
    {
        return $this->hasMany(Item::class);
    }

    public function applications(): HasManyThrough
    {
        return $this->hasManyThrough(Application::class, Item::class);
    }

    public function accentClasses(): string
    {
        return self::ACCENTS[$this->slug] ?? 'from-slate-700 to-slate-500';
    }
}
