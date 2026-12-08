<?php

namespace App\Enums;

/** Статус заявки: активна займає місце, скасована його звільняє (і може бути активована повторно). */
enum ApplicationStatus: string
{
    case Active = 'active';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Active => 'Активна',
            self::Cancelled => 'Скасована',
        };
    }
}
