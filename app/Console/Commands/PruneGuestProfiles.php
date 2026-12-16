<?php

namespace App\Console\Commands;

use App\Models\FsNode;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Прибирання тимчасових профілів гостей, які не вийшли із сеансу явно
 * (закрили браузер, сесія завершилась) — аналог очищення /tmp під час роботи ОС.
 */
#[Signature('fs:prune-guests {--hours=24 : Видалити профілі гостей, старші за вказану кількість годин}')]
#[Description('Видаляє тимчасові профілі гостей (домашні папки й файли гостьових сеансів)')]
class PruneGuestProfiles extends Command
{
    public function handle(): int
    {
        $keys = FsNode::where('home', true)
            ->whereNotNull('guest_key')
            ->where('created_at', '<', now()->subHours(max(1, (int) $this->option('hours'))))
            ->pluck('guest_key');

        $deleted = $keys->isEmpty() ? 0 : FsNode::deleteWithDescendants(FsNode::whereIn('guest_key', $keys)->pluck('id'));
        $this->info("Видалено гостьових профілів: {$keys->count()} (записів: {$deleted}).");

        return self::SUCCESS;
    }
}
