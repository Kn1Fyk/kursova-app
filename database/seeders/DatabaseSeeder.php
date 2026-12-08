<?php

namespace Database\Seeders;

use App\Models\SystemEvent;
use App\Models\User;
use App\Models\UserSetting;
use App\Support\FileSystem;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

/**
 * Демонстраційні дані для захисту: облікові записи, слухачі, каталог практикумів і заявки.
 * Відтворюються командою php artisan migrate:fresh --seed (паролі лише для локального навчання).
 */
class DatabaseSeeder extends Seeder
{
    public const PASSWORD = 'Vikno2026!';

    /** Слухачі практикумів — щоб заявок вистачило на контрольний приклад «20 місць, 15 заявок». */
    private const LISTENERS = [
        'Андрій Бондар', 'Марія Ткаченко', 'Іван Кравчук', 'Софія Мороз', 'Дмитро Савчук', 'Анна Лисенко', 'Максим Руденко',
        'Юлія Гнатюк', 'Богдан Шевчук', 'Ірина Павленко', 'Олег Марченко', 'Катерина Зайченко', 'Назар Поліщук', 'Вікторія Клименко',
    ];

    public function run(): void
    {
        $accounts = [
            ['Адміністратор', 'admin@vikno.test', 'admin', ['theme' => 'retro', 'wallpaper' => 'teal', 'accent' => '#000080']],
            ['Олена Коваль', 'user@vikno.test', 'user', ['theme' => 'minimal', 'wallpaper' => 'clouds', 'accent' => '#2563eb']],
            ['Тарас Мельник', 'taras@vikno.test', 'user', ['theme' => 'minimal-dark', 'wallpaper' => 'grid', 'accent' => '#22d3ee']],
            ['Стажер', 'intern@vikno.test', 'user', ['theme' => 'retro', 'wallpaper' => 'sunset', 'accent' => '#7c3aed']],
        ];
        foreach (self::LISTENERS as $i => $name) {
            $accounts[] = [$name, sprintf('student%02d@vikno.test', $i + 1), 'user', []];
        }

        $password = Hash::make(self::PASSWORD);
        foreach ($accounts as [$name, $email, $role, $settings]) {
            $user = User::firstOrNew(['email' => $email]);
            $user->forceFill(['name' => $name, 'role' => $role, 'password' => $password])->save();
            $user->settings()->updateOrCreate([], $settings + UserSetting::DEFAULTS);
        }

        $this->call(CatalogSeeder::class);

        // Дерево C:\ Vikno OS (Користувачі, Спільні, Система\boot.ini); домашні папки створюються під час першого входу
        FileSystem::install();

        SystemEvent::log('system.install', 'Систему встановлено: '.count($accounts).' облікових записів, каталог практикумів', actor: 'Система');
    }
}
