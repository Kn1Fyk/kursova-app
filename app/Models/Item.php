<?php

namespace App\Models;

use App\Enums\ApplicationStatus;
use App\Enums\ItemStatus;
use Database\Factories\ItemFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * Практикум — основний об’єкт предметної області. Адміністратор створює й публікує практикуми,
 * відвідувачі переглядають каталог, зареєстровані користувачі записуються (подають заявки).
 */
#[Fillable(['category_id', 'created_by', 'title', 'description', 'starts_at', 'ends_at', 'capacity', 'image_path', 'status'])]
class Item extends Model
{
    /** @use HasFactory<ItemFactory> */
    use HasFactory;

    public const PER_PAGE = 9;

    protected $attributes = ['status' => 'draft'];

    private ?int $activeCount = null;

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'capacity' => 'integer',
            'status' => ItemStatus::class,
        ];
    }

    // ------------------------------------------------------------------ зв’язки

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function applications(): HasMany
    {
        return $this->hasMany(Application::class);
    }

    public function activeApplications(): HasMany
    {
        return $this->applications()->where('status', ApplicationStatus::Active);
    }

    // ------------------------------------------------------------------ скоупи запитів

    #[Scope]
    protected function published(Builder $query): void
    {
        $query->where('status', ItemStatus::Published);
    }

    /** Актуальні — з майбутньою датою початку. */
    #[Scope]
    protected function upcoming(Builder $query): void
    {
        $query->where('starts_at', '>', now());
    }

    /** Додає active_applications_count одним підзапитом (без N+1 у каталозі й таблицях). */
    #[Scope]
    protected function withActiveCount(Builder $query): void
    {
        $query->withCount(['applications as active_applications_count' => fn (Builder $q) => $q->where('status', ApplicationStatus::Active)]);
    }

    /**
     * Пошук за назвою, фільтр за категорією (slug) і діапазоном дат початку — працюють разом.
     *
     * @param  array{q?: ?string, category?: ?string, from?: ?string, to?: ?string}  $filters
     */
    #[Scope]
    protected function filter(Builder $query, array $filters): void
    {
        $query
            ->when($filters['q'] ?? null, function (Builder $q, string $text) {
                // «!» — символ екранування для LIKE, однаково працює в MySQL і SQLite
                $escaped = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $text);
                $q->whereRaw("title LIKE ? ESCAPE '!'", ['%'.$escaped.'%']);
            })
            ->when($filters['category'] ?? null, fn (Builder $q, string $slug) => $q->whereHas('category', fn (Builder $c) => $c->where('slug', $slug)))
            ->when($filters['from'] ?? null, fn (Builder $q, string $from) => $q->where('starts_at', '>=', Carbon::parse($from)->startOfDay()))
            ->when($filters['to'] ?? null, fn (Builder $q, string $to) => $q->where('starts_at', '<=', Carbon::parse($to)->endOfDay()));
    }

    // ------------------------------------------------------------------ місця та доступність запису

    public function activeApplicationsCount(): int
    {
        // Значення з withActiveCount(), інакше — один запит, закешований у властивості (не в атрибутах моделі,
        // щоб save() не намагався записати неіснуючу колонку)
        if (array_key_exists('active_applications_count', $this->attributes)) {
            return (int) $this->attributes['active_applications_count'];
        }

        return $this->activeCount ??= $this->activeApplications()->count();
    }

    /** Скидає кеш лічильника після зміни заявок. */
    public function forgetActiveCount(): static
    {
        unset($this->attributes['active_applications_count']);
        $this->activeCount = null;

        return $this;
    }

    /** Вільні місця = місткість − активні заявки (не менше нуля). */
    public function availableSeats(): int
    {
        return max(0, $this->capacity - $this->activeApplicationsCount());
    }

    public function isFull(): bool
    {
        return $this->availableSeats() === 0;
    }

    public function hasStarted(): bool
    {
        return $this->starts_at->isPast();
    }

    /** Причина, з якої запис закрито, або null, якщо записатися можна. */
    public function closedReason(): ?string
    {
        return match (true) {
            $this->status === ItemStatus::Archived => 'Практикум в архіві — запис закрито.',
            $this->status === ItemStatus::Draft => 'Практикум ще не опубліковано.',
            $this->hasStarted() => 'Практикум уже розпочався — запис закрито.',
            $this->isFull() => 'Усі місця зайняті.',
            default => null,
        };
    }

    public function isOpen(): bool
    {
        return $this->closedReason() === null;
    }

    // ------------------------------------------------------------------ відображення

    public function imageUrl(): ?string
    {
        return $this->image_path ? asset('storage/'.$this->image_path) : null;
    }

    public function excerpt(int $limit = 140): string
    {
        return Str::limit(preg_replace('/\s+/u', ' ', $this->description), $limit);
    }

    /** Заповненість у відсотках — для смужки місць. */
    public function occupancyPercent(): int
    {
        return $this->capacity ? (int) min(100, round($this->activeApplicationsCount() / $this->capacity * 100)) : 0;
    }
}
