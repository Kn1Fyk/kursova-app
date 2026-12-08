<?php

namespace App\Models;

use App\Enums\ApplicationStatus;
use Database\Factories\ApplicationFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Заявка користувача на практикум (запис). Пара user_id + item_id унікальна. */
#[Fillable(['user_id', 'item_id', 'status'])]
class Application extends Model
{
    /** @use HasFactory<ApplicationFactory> */
    use HasFactory;

    protected $attributes = ['status' => 'active'];

    protected function casts(): array
    {
        return ['status' => ApplicationStatus::class];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class);
    }

    public function isActive(): bool
    {
        return $this->status === ApplicationStatus::Active;
    }

    /**
     * Заявку подали знову після скасування. У заявки змінюється лише статус, тож активна заявка,
     * оновлена пізніше за створення, пройшла шлях «активна → скасована → активна».
     */
    public function wasResubmitted(): bool
    {
        return $this->isActive() && $this->updated_at->gt($this->created_at);
    }
}
