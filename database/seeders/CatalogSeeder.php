<?php

namespace Database\Seeders;

use App\Enums\ApplicationStatus;
use App\Enums\ItemStatus;
use App\Models\Application;
use App\Models\Category;
use App\Models\Item;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;

/**
 * Каталог практикумів з операційних систем: 5 категорій, 20 практикумів (16 опублікованих, 2 чернетки, 2 в архіві),
 * заявки зі статусами active / cancelled, повністю заповнений практикум і контрольний приклад «20 місць, 15 заявок».
 * Дати відносні (від поточного моменту), тож після повторного розгортання актуальні практикуми знову в майбутньому.
 */
class CatalogSeeder extends Seeder
{
    private const CATEGORIES = [
        'linux' => ['Linux', ['#b45309', '#f97316']],
        'windows' => ['Windows', ['#000080', '#1084d0']],
        'mobile' => ['Мобільні ОС', ['#047857', '#14b8a6']],
        'theory' => ['Теорія ОС', ['#6d28d9', '#d946ef']],
        'security' => ['Безпека та віртуалізація', ['#be123c', '#f43f5e']],
    ];

    /** ключ => [назва, категорія, днів від сьогодні, година початку, тривалість (год), місць, статус, опис] */
    private const ITEMS = [
        'linux-start' => ['Linux з нуля: термінал і файлова система', 'linux', 5, 10, 3, 16, 'published',
            'Перше знайомство з Linux без страху перед терміналом. Навігація файловою системою (cd, ls, pwd), створення й копіювання файлів, перегляд вмісту, пошук за допомогою find і grep. Розберемо ієрархію каталогів FHS: навіщо потрібні /etc, /var, /home і /proc.'],
        'linux-perms' => ['Права доступу в Linux: chmod, chown і ACL', 'linux', 8, 14, 2, 3, 'published',
            'Камерний практикум на три місця: користувачі й групи, біти rwx для власника, групи та інших, вісімковий запис прав, sticky-біт і setuid. Наприкінці налаштуємо спільну папку з ACL. Ці ж механізми працюють у файловій системі Vikno OS — їх можна випробувати у вбудованому терміналі.'],
        'bash' => ['Bash-скрипти для автоматизації рутинних задач', 'linux', 12, 10, 4, 20, 'published',
            'Змінні, умови, цикли й функції в Bash. Обробка аргументів командного рядка, перенаправлення потоків і конвеєри, коди завершення. Напишемо скрипт резервного копіювання з ротацією архівів і запустимо його за розкладом через cron.'],
        'systemd' => ['systemd: служби, таймери й журнали Linux', 'linux', 19, 15, 3, 18, 'published',
            'Як Linux завантажується від ядра до вашої служби: юніти, цілі, залежності. Створимо власну службу, налаштуємо автоматичний перезапуск після збою, замінимо cron таймерами systemd і навчимося читати журнал journalctl.'],
        'arch' => ['Встановлення Arch Linux вручну', 'linux', 30, 10, 6, 10, 'draft',
            'Повне ручне встановлення: розмітка диска, файлові системи, завантажувач, мережа, користувачі. Практикум у підготовці — програма ще уточнюється.'],
        'powershell' => ['PowerShell для адміністратора Windows', 'windows', 6, 11, 3, 20, 'published',
            'Конвеєр об’єктів замість тексту: командлети, фільтрація й сортування, віддалене керування. Автоматизуємо створення облікових записів, аналіз журналів подій і звіт про стан дисків у CSV.'],
        'active-directory' => ['Active Directory: розгортаємо перший домен', 'windows', 15, 10, 5, 12, 'published',
            'Контролер домену, організаційні одиниці, групова політика. Підключимо робочі станції до домену, налаштуємо політику паролів і перевіримо, як права доступу NTFS поєднуються з групами безпеки.'],
        'bsod' => ['Синій екран і журнал подій: діагностика збоїв Windows', 'windows', 23, 14, 3, 15, 'published',
            'Що означають коди зупинки STOP, де шукати дамп пам’яті і як читати журнал подій. Відтворимо типові збої драйверів у віртуальній машині та знайдемо причину. Демонстрацію kernel panic можна побачити у Vikno OS командою panic.'],
        'win95' => ['Ретро-практикум: як працювала Windows 95', 'windows', -20, 12, 3, 25, 'archived',
            'Кооперативна й витісняльна багатозадачність, меню «Пуск» і панель задач, реєстр. Практикум відбувся — переведено в архів.'],
        'android' => ['Android під капотом: ядро Linux і пісочниці застосунків', 'mobile', 9, 16, 2, 25, 'published',
            'Архітектура Android: ядро Linux, Binder, ART, система дозволів. Розберемо, як кожен застосунок отримує окремого користувача Linux і чому фонові процеси агресивно вивантажуються з пам’яті.'],
        'ios' => ['iOS і XNU: безпека мобільної платформи', 'mobile', 26, 16, 2, 20, 'published',
            'Гібридне ядро XNU, Secure Enclave, підписування коду й пісочниці. Порівняємо моделі безпеки iOS та Android і обговоримо, чому оновлення ОС такі важливі для захисту користувачів.'],
        'scheduling' => ['Планування процесів: від FCFS до Round Robin', 'theory', 4, 10, 3, 30, 'published',
            'Стани процесу, черги готовності, витіснення. Порахуємо час очікування й обороту для FCFS, SJF, SRTF та Round Robin і порівняємо результати в лабораторії «Планувальник ЦП» Vikno OS з діаграмою Ганта.'],
        'memory' => ['Віртуальна пам’ять і сторінкові збої на практиці', 'theory', 11, 10, 3, 30, 'published',
            'Сторінкова організація пам’яті, таблиці сторінок, TLB. Змоделюємо алгоритми заміщення FIFO, LRU, OPT та Clock і на власні очі побачимо аномалію Белади: більше пам’яті — більше збоїв.'],
        'deadlock' => ['Взаємоблокування і синхронізація потоків', 'theory', 17, 13, 3, 25, 'published',
            'Гонки даних, критичні секції, м’ютекси й семафори. Задача про обідаючих філософів: як виникає взаємоблокування, умови Коффмана і три способи його уникнути — з наочною симуляцією.'],
        'filesystems' => ['Файлові системи ext4, NTFS і APFS: порівняння', 'theory', 34, 10, 3, 30, 'draft',
            'Журналювання, екстенти, copy-on-write, фрагментація. Програма практикуму готується.'],
        'os-history' => ['Вступ до операційних систем: від UNIX до Linux', 'theory', -10, 10, 2, 40, 'published',
            'Оглядове заняття для новачків: що таке ядро, процес і файлова система, як з’явилися UNIX, Windows і Linux. Практикум уже відбувся — запис закрито, але матеріали доступні.'],
        'docker' => ['Docker і контейнеризація для початківців', 'security', 14, 10, 4, 20, 'published',
            'Чим контейнер відрізняється від віртуальної машини: простори імен і cgroups ядра Linux. Образи, контейнери, томи й мережі; напишемо Dockerfile для вебзастосунку і запустимо його разом із базою даних через Docker Compose.'],
        'virtual-machines' => ['Лабораторія віртуальних машин: VirtualBox і Hyper-V', 'security', 21, 11, 4, 14, 'published',
            'Гіпервізори першого й другого типу, апаратна віртуалізація, знімки стану. Розгорнемо невелику мережу з трьох віртуальних машин і протестуємо на ній налаштування безпеки.'],
        'hardening' => ['Захист Linux-сервера: SSH, firewall і fail2ban', 'security', 28, 10, 4, 16, 'published',
            'Вимикаємо вхід за паролем, налаштовуємо ключі SSH, мінімальний набір відкритих портів у firewall і автоматичне блокування підбору паролів. Перевіримо журнали автентифікації й оновлення безпеки.'],
        'secure-boot' => ['Secure Boot і UEFI: безпечне завантаження', 'security', -40, 14, 3, 20, 'archived',
            'Ланцюжок довіри від прошивки до ядра, підписані завантажувачі, TPM. Практикум відбувся й переведений в архів.'],
    ];

    public function run(): void
    {
        $admin = User::where('role', 'admin')->orderBy('id')->firstOrFail();

        $categories = [];
        foreach (self::CATEGORIES as $slug => [$name]) {
            $categories[$slug] = Category::updateOrCreate(['slug' => $slug], ['name' => $name]);
        }

        $items = [];
        foreach (self::ITEMS as $key => [$title, $category, $days, $hour, $hours, $capacity, $status, $description]) {
            $starts = now()->startOfDay()->addDays($days)->setTime($hour, 0);
            $items[$key] = Item::updateOrCreate(['title' => $title], [
                'category_id' => $categories[$category]->id,
                'created_by' => $admin->id,
                'description' => $description,
                'starts_at' => $starts,
                'ends_at' => $starts->copy()->addHours($hours),
                'capacity' => $capacity,
                'status' => ItemStatus::from($status),
                'image_path' => $this->demoImage($key, self::CATEGORIES[$category][1], crc32($key)),
            ]);
        }

        $this->seedApplications($items);
    }

    /** @param  array<string, Item>  $items */
    private function seedApplications(array $items): void
    {
        $olena = User::where('email', 'user@vikno.test')->firstOrFail();
        $taras = User::where('email', 'taras@vikno.test')->firstOrFail();
        $intern = User::where('email', 'intern@vikno.test')->firstOrFail();
        $students = User::where('email', 'like', 'student%@vikno.test')->orderBy('email')->get()->values();

        $plan = [
            // Повністю заповнений практикум: 3 місця — 3 активні заявки
            'linux-perms' => [[$olena, 'active'], [$taras, 'active'], [$intern, 'active']],
            // Контрольний приклад із завдання: 20 місць, 15 активних заявок → 5 вільних
            'docker' => [[$taras, 'active'], [$intern, 'active'], ...$students->take(13)->map(fn ($s) => [$s, 'active'])->all()],
            'scheduling' => [[$olena, 'active'], ...$students->slice(0, 6)->map(fn ($s) => [$s, 'active'])->all()],
            'memory' => [[$olena, 'cancelled'], [$taras, 'active'], ...$students->slice(6, 3)->map(fn ($s) => [$s, 'active'])->all()],
            'linux-start' => [[$taras, 'cancelled'], [$intern, 'active'], [$students[9], 'active'], [$students[10], 'active']],
            'powershell' => [[$olena, 'active'], [$students[11], 'active']],
            'android' => [[$students[12], 'active'], [$students[13], 'active'], [$students[2], 'cancelled']],
            // Архівний практикум із заявками — його не можна видалити, лише архівувати
            'win95' => [[$olena, 'active'], [$students[0], 'active'], [$students[1], 'active']],
            'os-history' => [[$taras, 'active'], [$students[3], 'active'], [$students[4], 'active']],
        ];

        foreach ($plan as $key => $entries) {
            foreach ($entries as [$user, $status]) {
                Application::updateOrCreate(
                    ['user_id' => $user->id, 'item_id' => $items[$key]->id],
                    ['status' => ApplicationStatus::from($status)],
                );
            }
        }
    }

    /**
     * Демонстраційне зображення (GD): градієнт кольорів категорії і стилізоване вікно Vikno з «терміналом».
     * Повертає шлях на диску public або null, якщо GD недоступне.
     *
     * @param  array{0: string, 1: string}  $colors
     */
    private function demoImage(string $key, array $colors, int $seed): ?string
    {
        if (! function_exists('imagecreatetruecolor')) {
            return null;
        }
        mt_srand($seed);
        [$w, $h] = [1200, 675];
        $img = imagecreatetruecolor($w, $h);
        [$from, $to] = array_map(fn (string $hex) => sscanf($hex, '#%02x%02x%02x'), $colors);

        // Діагональний градієнт
        for ($x = 0; $x < $w + $h; $x += 2) {
            $t = $x / ($w + $h);
            $c = imagecolorallocate($img, ...array_map(fn ($a, $b) => (int) ($a + ($b - $a) * $t), $from, $to));
            imageline($img, $x, 0, $x - $h, $h, $c);
            imageline($img, $x + 1, 0, $x + 1 - $h, $h, $c);
        }
        // Піксельна сітка «робочого столу»
        $dot = imagecolorallocatealpha($img, 255, 255, 255, 110);
        for ($y = 12; $y < $h; $y += 24) {
            for ($x = 12; $x < $w; $x += 24) {
                imagefilledrectangle($img, $x, $y, $x + 1, $y + 1, $dot);
            }
        }

        // Вікно
        [$x0, $y0, $x1, $y1] = [170 + mt_rand(-40, 40), 120 + mt_rand(-20, 20), 1030 + mt_rand(-40, 40), 560 + mt_rand(-20, 20)];
        imagefilledrectangle($img, $x0 + 14, $y0 + 14, $x1 + 14, $y1 + 14, imagecolorallocatealpha($img, 0, 0, 0, 90));
        imagefilledrectangle($img, $x0, $y0, $x1, $y1, imagecolorallocate($img, 18, 20, 28));
        imagefilledrectangle($img, $x0, $y0, $x1, $y0 + 44, imagecolorallocate($img, ...$from));
        foreach ([[255, 95, 86], [255, 189, 46], [39, 201, 63]] as $i => $rgb) {
            imagefilledrectangle($img, $x1 - 40 - $i * 30, $y0 + 14, $x1 - 24 - $i * 30, $y0 + 30, imagecolorallocate($img, ...$rgb));
        }
        imagefilledrectangle($img, $x0 + 16, $y0 + 15, $x0 + 32, $y0 + 31, imagecolorallocate($img, 255, 255, 255));

        // «Рядки терміналу»: запрошення та текст різної довжини
        $green = imagecolorallocate($img, 39, 201, 63);
        $text = imagecolorallocate($img, 198, 247, 198);
        $muted = imagecolorallocate($img, 110, 120, 140);
        for ($line = 0, $y = $y0 + 74; $y < $y1 - 40; $line++, $y += 38) {
            imagefilledrectangle($img, $x0 + 30, $y, $x0 + 48, $y + 14, $green);
            $len = mt_rand(120, $x1 - $x0 - 140);
            imagefilledrectangle($img, $x0 + 64, $y, $x0 + 64 + $len, $y + 14, $line % 3 === 2 ? $muted : $text);
        }
        imagefilledrectangle($img, $x0 + 64, $y - 38 + 18, $x0 + 82, $y - 38 + 20, $green);

        ob_start();
        function_exists('imagewebp') ? imagewebp($img, null, 82) : imagepng($img);
        $binary = ob_get_clean();

        $path = 'items/demo-'.$key.(function_exists('imagewebp') ? '.webp' : '.png');
        Storage::disk('public')->put($path, $binary);

        return $path;
    }
}
