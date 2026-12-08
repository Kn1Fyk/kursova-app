<?php

namespace App\Enums;

/** Статус практикуму: чернетка бачить лише адміністратор, опублікований — у каталозі, архівний — закритий для заявок. */
enum ItemStatus: string
{
    case Draft = 'draft';
    case Published = 'published';
    case Archived = 'archived';

    public function label(): string
    {
        return match ($this) {
            self::Draft => 'Чернетка',
            self::Published => 'Опубліковано',
            self::Archived => 'Архів',
        };
    }

    /** @return array<string, string> значення => назва для списків у формах */
    public static function options(): array
    {
        return array_combine(
            array_map(fn (self $s) => $s->value, self::cases()),
            array_map(fn (self $s) => $s->label(), self::cases()),
        );
    }
}
