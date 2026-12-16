<?php

namespace App\Support;

use App\Models\FsNode;
use App\Models\SystemEvent;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Файлова система Vikno OS: дерево fs_nodes з правами доступу в стилі Unix.
 *
 * Класи доступу (аналог owner / group / others):
 *  - власник — обліковий запис-власник або гостьовий профіль з тим самим ключем;
 *  - «користувачі» — обліковий запис з ефективною роллю admin або user;
 *  - «гості» — гостьовий сеанс, гостьовий режим, обліковий запис з роллю guest.
 * Адміністратор — суперкористувач (root): обходить біти rwx, але системні вузли не можна
 * видаляти, перейменовувати чи змінювати їм права, а системний файл без біта w не може записати ніхто.
 * Над бітами rwx діють права ролі (files.write, files.delete) — як привілеї у Windows.
 */
final class FileSystem
{
    public const USERS = 'Користувачі';

    public const SHARED = 'Спільні';

    public const SYSTEM = 'Система';

    public const DOCUMENTS = 'Документи';

    public const PROGRAMS = 'Програми';

    public const DISTRIBUTIVES = 'Дистрибутиви';

    /** Дистрибутиви програм для майстра встановлення (вміст setup.exe — маніфест пакета). */
    private const SETUP_FILES = [
        'Vikno Paint 1.0 — setup.exe' => ['setup' => 'paint', 'title' => 'Vikno Paint', 'version' => '1.0', 'media' => '3 дискети 3,5"'],
        'Калькулятор 2.1 — setup.exe' => ['setup' => 'calc', 'title' => 'Калькулятор', 'version' => '2.1', 'media' => '1 дискета 3,5"'],
    ];

    private const FORBIDDEN = '/[\\\\\/:*?"<>|]/u';

    private const BOOT_INI = <<<'INI'
        ; Параметри завантажувача Vikno OS (змінювати може лише адміністратор).
        ; timeout — секунди очікування в меню завантаження, ram — модель фізичної пам'яті в КБ.
        [boot loader]
        timeout=3
        default=vikno
        ram=4096

        [operating systems]
        vikno="Vikno OS 2.0" /normal
        verbose="Vikno OS 2.0 — докладне завантаження" /verbose
        safe="Vikno OS 2.0 — безпечний режим" /safemode

        INI;

    private const OS_NOTES = [
        'Windows.txt' => "Windows — ОС корпорації Microsoft. Ядро NT гібридне; планувальник витісняючий, з 32 рівнями пріоритету.\nВіконний інтерфейс, панель задач і меню «Пуск» з’явилися у Windows 95.\n",
        'Linux.txt' => "Linux — монолітне ядро з відкритим кодом. Права файлів — rwx для власника, групи та інших.\nПланувальник EEVDF (раніше CFS) розподіляє час ЦП пропорційно вагам процесів (nice).\n",
        'Мобільні ОС.txt' => "Android (ядро Linux) та iOS (ядро XNU) — найпоширеніші мобільні ОС.\nОбидві ізолюють застосунки в «пісочницях» і агресивно вивантажують фонові процеси з пам’яті.\n",
        'Корисні посилання.txt' => "https://learn.microsoft.com/windows/\nhttps://www.kernel.org/\nhttps://developer.android.com/\nhttps://pages.cs.wisc.edu/~remzi/OSTEP/\n",
    ];

    private const WELCOME = <<<'TXT'
        Ласкаво просимо до Vikno OS 2.0!

        Файли зберігаються на сервері (таблиця fs_nodes), а права перевіряє сервер — як ядро
        багатокористувацької ОС. Ця папка доступна лише вам (права rwx------).

        - Права як у Unix: rwx для власника, користувачів і гостей (Провідник → Властивості або chmod).
        - C:\Спільні — папка для всіх зі sticky-бітом: змінювати можна лише власні файли.
        - C:\Система\boot.ini — параметри завантажувача (змінює лише адміністратор).
        - Диспетчер завдань: сигнали SIGTERM / SIGKILL / SIGSTOP, стани, пріоритети, дерево процесів.
        - Лабораторія ОС: потоки, планувальник ЦП, заміщення сторінок, синхронізація, дефрагментація.

        TXT;

    private const WELCOME_GUEST = <<<'TXT'
        Це тимчасовий профіль гостя. Його буде видалено після виходу із сеансу.

        Гість може створювати й редагувати власні файли, але не може їх видаляти
        і не має доступу до домашніх папок інших користувачів (права rwx------).

        TXT;

    private const TODO = <<<'TXT'
        План демонстрації на захисті:
        1. Пуск → Перезавантаження: POST, меню завантажувача з boot.ini, журнал ядра.
        2. Тест продуктивності: головний потік (зависання) / кооперативно / Web Worker.
        3. Диспетчер завдань: SIGTERM проти SIGKILL, SIGSTOP, пріоритети, дерево процесів.
        4. Права: chmod 600 на файлі в C:\Спільні — інший користувач отримує відмову.
        5. Гостьовий режим: тимчасовий профіль, видалення заборонене.
        6. Лабораторія ОС: FCFS/SJF/RR, FIFO/LRU/OPT (аномалія Белади), філософи, дефрагментація.
        7. Термінал: команда panic — «синій екран» (kernel panic).

        TXT;

    /** @var Collection<int, FsNode>|null */
    private ?Collection $cache = null;

    /** @var Collection<int|string, Collection<int, FsNode>>|null */
    private ?Collection $childMap = null;

    private bool $installed = false;

    /**
     * Суб'єкт доступу, обчислений один раз: знімок дерева перевіряє права тисяч вузлів, а кожне звернення
     * до сеансу (користувач, роль, гостьовий режим) коштує кількох викликів контейнера й сесії.
     * Екземпляр FileSystem живе один запит, а суб'єкт за цей час не змінюється.
     *
     * @var array{uid: ?int, root: bool, member: bool}|null
     */
    private ?array $subject = null;

    private ?string $guestKey = null;

    private bool $guestKeyKnown = false;

    /** @var array<string, string> дата з БД → ISO 8601 (файли однієї програми мають однакові позначки часу) */
    private array $isoDates = [];

    public function __construct(private OsSession $session) {}

    public static function for(OsSession $session): self
    {
        return new self($session);
    }

    // ------------------------------------------------------------------ суб'єкт доступу

    /** @return array{uid: ?int, root: bool, member: bool} */
    private function subject(): array
    {
        if ($this->subject === null) {
            $role = $this->session->role();
            $this->subject = [
                'uid' => $this->session->restricted() ? null : $this->session->user()?->id,
                'root' => $role === 'admin',
                'member' => in_array($role, ['admin', 'user'], true),
            ];
        }

        return $this->subject;
    }

    /** Обліковий запис, від імені якого діє сеанс (null — гість або гостьовий режим). */
    public function userId(): ?int
    {
        return $this->subject()['uid'];
    }

    public function guestKey(): ?string
    {
        if (! $this->guestKeyKnown) {
            $this->guestKey = $this->userId() === null ? $this->session->guestKey() : null;
            $this->guestKeyKnown = true;
        }

        return $this->guestKey;
    }

    public function isRoot(): bool
    {
        return $this->subject()['root'];
    }

    /** @return 'owner'|'group'|'other' */
    public function accessClass(FsNode $node): string
    {
        return $this->classOf($node->owner_id, $node->guest_key);
    }

    /** @return 'owner'|'group'|'other' */
    private function classOf(?int $ownerId, ?string $guestKey): string
    {
        $uid = $this->userId();
        $key = $this->guestKey();
        if (($uid !== null && $ownerId === $uid) || ($key !== null && $guestKey === $key)) {
            return 'owner';
        }

        return $this->subject()['member'] ? 'group' : 'other';
    }

    /** Перевірка одного біта прав (r, w або x) для поточного сеансу. */
    public function allows(FsNode $node, string $bit): bool
    {
        $class = $this->isRoot() ? 'owner' : $this->accessClass($node);

        return $this->bits($node->mode, $node->system, $node->isDir(), $class)[$bit];
    }

    /**
     * Права r, w, x сеансу на вузол. Незмінний системний файл (без біта w у власника, як kernel.sys)
     * не може змінити ніхто, навіть адміністратор; решту адміністратор (root) може все.
     *
     * @return array{r: bool, w: bool, x: bool}
     */
    private function bits(int $mode, bool $system, bool $dir, string $class): array
    {
        $writable = ! ($system && ! $dir && ! ($mode & 0o200));
        if ($this->isRoot()) {
            return ['r' => true, 'w' => $writable, 'x' => true];
        }
        $bits = ($mode >> ['owner' => 6, 'group' => 3, 'other' => 0][$class]) & 7;

        return ['r' => (bool) ($bits & 4), 'w' => $writable && (bool) ($bits & 2), 'x' => (bool) ($bits & 1)];
    }

    // ------------------------------------------------------------------ встановлення та домашні папки

    /** Створює кореневе дерево C:\ (один раз для нової бази даних). */
    public static function install(): void
    {
        if (FsNode::whereNull('parent_id')->exists()) {
            return;
        }

        DB::transaction(function () {
            $root = self::make(null, 'dir', 'C:', mode: 0o755, system: true);
            self::make($root, 'dir', self::USERS, mode: 0o755, system: true);
            $shared = self::make($root, 'dir', self::SHARED, mode: 0o1777, system: true);
            $system = self::make($root, 'dir', self::SYSTEM, mode: 0o755, system: true);
            self::make($system, 'file', 'boot.ini', self::BOOT_INI, 0o644, true);
            self::make($system, 'file', 'kernel.sys', "Vikno kernel 2.0 — незмінний системний файл (r--r--r--): його не може змінити навіть адміністратор.\n", 0o444, true);
            $notes = self::make($shared, 'dir', 'Операційні системи', mode: 0o755);
            foreach (self::OS_NOTES as $name => $text) {
                self::make($notes, 'file', $name, $text);
            }
            self::make($shared, 'file', 'Дошка оголошень.txt', "Цей файл може редагувати будь-хто: права rw-rw-rw-.\n", 0o666);
            self::installSoftwareSources();
        });
    }

    /**
     * C:\Програми (системна тека: «для всіх користувачів» встановлює лише root) і дистрибутиви в
     * C:\Спільні\Дистрибутиви. Ідемпотентно — викликається і для нового дерева, і міграцією для наявного.
     */
    public static function installSoftwareSources(): void
    {
        $root = FsNode::whereNull('parent_id')->first();
        $shared = $root ? FsNode::where('parent_id', $root->id)->where('name', self::SHARED)->first() : null;
        if (! $root || ! $shared) {
            return;
        }

        if (! FsNode::where('parent_id', $root->id)->where('name', self::PROGRAMS)->exists()) {
            self::make($root, 'dir', self::PROGRAMS, mode: 0o755, system: true);
        }
        $sources = FsNode::where('parent_id', $shared->id)->where('name', self::DISTRIBUTIVES)->first()
            ?? self::make($shared, 'dir', self::DISTRIBUTIVES, mode: 0o755);
        foreach (self::SETUP_FILES as $name => $manifest) {
            if (! FsNode::where('parent_id', $sources->id)->where('name', $name)->exists()) {
                self::make($sources, 'file', $name, json_encode($manifest, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)."\n", 0o644);
            }
        }
    }

    public function home(): FsNode
    {
        $this->ensureInstalled();
        $uid = $this->userId();
        $key = $this->guestKey();
        $home = $this->all()->first(fn (FsNode $n) => $n->home
            && (($uid !== null && $n->owner_id === $uid) || ($key !== null && $n->guest_key === $key)));

        return $home ?? $this->createHome();
    }

    private function createHome(): FsNode
    {
        $uid = $this->userId();
        $owner = ['owner_id' => $uid, 'guest_key' => $this->guestKey()];
        $base = $uid !== null
            ? (trim((string) preg_replace(self::FORBIDDEN, '', Str::limit($this->session->name(), 48, ''))) ?: 'Користувач '.$uid)
            : 'Гість-'.Str::upper(Str::substr((string) $this->guestKey(), 0, 4));
        $users = $this->childNamed($this->root(), self::USERS);
        $name = $this->uniqueName($users, $base);

        $home = DB::transaction(function () use ($users, $name, $owner, $uid) {
            $home = self::make($users, 'dir', $name, mode: 0o700, extra: $owner + ['home' => true]);
            $docs = self::make($home, 'dir', self::DOCUMENTS, mode: 0o755, extra: $owner);
            self::make($home, 'dir', 'Завантаження', mode: 0o755, extra: $owner);
            self::make($docs, 'file', 'Ласкаво просимо.txt', $uid !== null ? self::WELCOME : self::WELCOME_GUEST, extra: $owner);
            if ($uid !== null) {
                self::make($docs, 'file', 'Нотатки до курсової.txt', self::TODO, extra: $owner);
            }

            return $home;
        });
        $this->refresh();

        return $home;
    }

    /** Видаляє тимчасовий профіль гостя: домашню папку і всі файли з цим ключем. */
    public static function removeGuestProfile(?string $key): int
    {
        return $key ? FsNode::deleteWithDescendants(FsNode::where('guest_key', $key)->pluck('id')) : 0;
    }

    /** Вміст C:\Система\boot.ini для завантажувача. */
    public function bootIni(): string
    {
        $this->ensureInstalled();
        // Три запити за індексом (parent_id, name) замість завантаження всього дерева, як у знімку
        $child = fn (?int $parent, string $name) => $parent === null ? null
            : FsNode::where('parent_id', $parent)->where('name', $name)->whereNull('trashed_at')->value('id');
        $file = $child($child(FsNode::whereNull('parent_id')->value('id'), self::SYSTEM), 'boot.ini');

        return $file ? (string) FsNode::whereKey($file)->value('content') : self::BOOT_INI;
    }

    // ------------------------------------------------------------------ знімок дерева для інтерфейсу

    /** Видиме поточному сеансу дерево (без вмісту файлів) і власний кошик. */
    public function snapshot(): array
    {
        $home = $this->home();
        $root = $this->root();
        $visible = [];
        $queue = [$root];
        // Черга з покажчиком: array_shift переіндексовує масив, і обхід папки з сотнями файлів ставав квадратичним
        for ($i = 0; $i < count($queue); $i++) {
            $dir = $queue[$i];
            $visible[$dir->id] = $dir;
            if (! $dir->isDir() || ! $this->allows($dir, 'r') || ! $this->allows($dir, 'x')) {
                continue;
            }
            foreach ($this->childrenOf($dir->id) as $child) {
                if ($child->trashed_at === null) {
                    $queue[] = $child;
                }
            }
        }

        $trash = [];
        if (($uid = $this->userId()) !== null) {
            foreach ($this->all()->filter(fn (FsNode $n) => $n->trashed_at !== null && $n->trashed_by === $uid) as $top) {
                foreach ($this->descendants($top) as $node) {
                    $trash[$node->id] = [$node, $node->id === $top->id];
                }
            }
        }

        $ownerIds = collect($visible)->merge(collect($trash)->map(fn ($t) => $t[0]))->pluck('owner_id')->filter()->unique();
        $names = User::whereIn('id', $ownerIds)->pluck('name', 'id');
        $nodes = array_values(array_map(fn (FsNode $n) => $this->present($n, $names), $visible));
        foreach ($trash as [$node, $top]) {
            $nodes[] = $this->present($node, $names, true, $top);
        }

        return [
            'root' => $root->id,
            'home' => $home->id,
            'docs' => $this->childNamed($home, self::DOCUMENTS)?->id ?? $home->id,
            'shared' => $this->childNamed($root, self::SHARED)?->id,
            'nodes' => $nodes,
            'quota' => $this->quota(),
            'subject' => ['uid' => $this->userId(), 'guest' => $this->userId() === null, 'root' => $this->isRoot(), 'home' => $this->path($home)],
            // Встановлені веб-програми (маніфести <id>.app у C:\Програми і ~\Програми) — для меню «Пуск» і ярликів
            'apps' => WebApps::registry($this, $visible, $root, $home),
        ];
    }

    /**
     * Дискова квота поточного сеансу (власні файли облікового запису або тимчасового профілю гостя).
     *
     * @return array{used: int, limit: int}
     */
    public function quota(): array
    {
        return ['used' => $this->usageFor($this->userId(), $this->guestKey()), 'limit' => $this->quotaFor($this->userId() === null)];
    }

    /** @param  Collection<int, string>  $names */
    /**
     * Вузол для інтерфейсу. Значення беруться із сирих атрибутів моделі: у знімку тисячі вузлів по ~20 полів,
     * а кожне звернення до атрибута Eloquent (касти, мутатори) коштувало більше, ніж уся вибірка з БД.
     */
    private function present(FsNode $node, Collection $names, bool $trashed = false, bool $top = false): array
    {
        $a = $node->getAttributes();
        $mode = (int) $a['mode'];
        $dir = $a['type'] === 'dir';
        $system = (bool) $a['system'];
        $ownerId = $a['owner_id'] === null ? null : (int) $a['owner_id'];
        $class = $this->classOf($ownerId, $a['guest_key']);
        $from = $top && $a['trashed_from'] ? $this->node((int) $a['trashed_from']) : null;

        return [
            'id' => (int) $a['id'],
            'parent' => $a['parent_id'] === null ? null : (int) $a['parent_id'],
            'type' => $a['type'],
            'name' => $a['name'],
            'size' => (int) $a['size'],
            'mode' => $mode,
            'modeText' => FsNode::modeText($mode, $dir),
            'owner' => $a['guest_key'] !== null ? 'Гість' : ($ownerId === null ? 'system' : ($names[$ownerId] ?? '#'.$ownerId)),
            'ownerId' => $ownerId,
            'class' => $class,
            'system' => $system,
            'home' => (bool) $a['home'],
            'created' => $this->iso($a['created_at']),
            'modified' => $this->iso($a['updated_at']),
            'trashed' => $trashed,
            'trashTop' => $top,
            'trashedAt' => $top ? $node->trashed_at?->toIso8601String() : null,
            'trashedFrom' => $from ? $this->path($from) : null,
            'perms' => $this->bits($mode, $system, $dir, $class),
        ];
    }

    /** Дата з БД у форматі ISO 8601; перетворення кешується (файли однієї програми мають однакові позначки часу). */
    private function iso(mixed $raw): ?string
    {
        return $raw === null ? null : ($this->isoDates[(string) $raw] ??= Date::parse($raw)->toIso8601String());
    }

    // ------------------------------------------------------------------ операції (системні виклики)

    /** Пошук вузла, доступного сеансу; чужі й недосяжні вузли повертають 404 (не розкриваємо їх існування). */
    public function find(int $id): FsNode
    {
        $this->ensureInstalled();
        $node = $this->node($id);
        abort_if($node === null, 404, 'Об’єкт не знайдено.');
        $top = $this->trashTop($node);
        $reachable = $top
            ? $this->userId() !== null && $top->trashed_by === $this->userId()
            : $this->canTraverse($node);
        abort_unless($reachable, 404, 'Об’єкт не знайдено.');

        return $node;
    }

    public function read(FsNode $node): string
    {
        if ($node->isDir()) {
            $this->invalid('Це папка, а не файл.');
        }
        if ($this->trashTop($node)) {
            $this->invalid('Файл у кошику. Спочатку відновіть його.');
        }
        if (! $this->allows($node, 'r')) {
            $this->deny('Доступ заборонено: немає права на читання (r).', 'читання '.$this->path($node));
        }

        return (string) FsNode::whereKey($node->id)->value('content');
    }

    public function create(FsNode $parent, string $name, string $type, string $content = ''): FsNode
    {
        $this->requireCapability('files.write', 'створення «'.$name.'»');
        $this->assertLive($parent);
        if (! $parent->isDir()) {
            $this->invalid('Створювати об’єкти можна лише в папці.');
        }
        $this->requireBits($parent, 'wx', 'створення в '.$this->path($parent));
        $clean = $this->validateName($parent, $name);
        $owner = ['owner_id' => $this->userId(), 'guest_key' => $this->guestKey()];
        $this->assertQuota($type === 'file' ? strlen($content) : 0, $owner['owner_id'], $owner['guest_key']);

        $node = self::make($parent, $type, $clean, $content, $type === 'dir' ? 0o755 : 0o644, extra: $owner);
        $this->refresh();
        $this->log('fs.created', ($type === 'dir' ? 'Папка ' : 'Файл ').$this->path($node));

        return $node;
    }

    public function write(FsNode $node, string $content): FsNode
    {
        $this->requireCapability('files.write', 'запис у «'.$node->name.'»');
        $this->assertLive($node);
        if ($node->isDir()) {
            $this->invalid('Не можна записати текст у папку.');
        }
        if (! $this->allows($node, 'w')) {
            $this->deny($node->system
                ? 'Доступ заборонено: системний файл доступний лише для читання.'
                : 'Доступ заборонено: немає права на запис (w) у цей файл.', 'запис у '.$this->path($node));
        }
        $this->assertQuota(strlen($content) - $node->size, $node->owner_id, $node->guest_key);

        $node->forceFill(['content' => $content, 'size' => strlen($content)])->save();
        if ($node->system) {
            $this->log('fs.modified', 'Змінено системний файл '.$this->path($node));
        }
        $this->refresh();

        return $node;
    }

    /** Перейменування та переміщення (rename / mv). */
    public function move(FsNode $node, ?FsNode $target, ?string $name): FsNode
    {
        $this->requireCapability('files.write', 'перейменування «'.$node->name.'»');
        $this->assertLive($node);
        if ($node->parent_id === null || $node->system || $node->home) {
            $this->deny('Доступ заборонено: системні об’єкти й домашні папки не можна перейменовувати чи переміщувати.', 'перейменування '.$this->path($node));
        }
        $parent = $this->node($node->parent_id);
        $this->assertCanUnlink($parent, $node, 'перейменування');
        $target ??= $parent;
        if ($target->id !== $parent->id) {
            $this->assertLive($target);
            if (! $target->isDir()) {
                $this->invalid('Переміщувати можна лише в папку.');
            }
            if ($target->id === $node->id || $this->isAncestor($node, $target)) {
                $this->invalid('Не можна перемістити папку саму в себе.');
            }
            $this->requireBits($target, 'wx', 'переміщення в '.$this->path($target));
        }
        $clean = $this->validateName($target, $name ?? $node->name, $node->id);
        $from = $this->path($node);

        $node->forceFill(['parent_id' => $target->id, 'name' => $clean])->save();
        $this->refresh();
        if ($target->id !== $parent->id) {
            $this->log('fs.moved', $from.' → '.$this->path($node));
        }

        return $node;
    }

    /** Видалення: у кошик, а з кошика — назавжди. Повертає кількість остаточно видалених об’єктів. */
    public function trash(FsNode $node): int
    {
        if ($this->trashTop($node)) {
            return $this->purge($node);
        }
        $this->requireCapability('files.delete', 'видалення «'.$node->name.'»');
        if ($node->parent_id === null || $node->home || $node->system || $this->hasSystemDescendant($node)) {
            $this->deny('Доступ заборонено: системні файли та домашні папки не можна видаляти.', 'видалення '.$this->path($node));
        }
        $this->assertCanUnlink($this->node($node->parent_id), $node, 'видалення');
        $path = $this->path($node);

        // Об’єкт у кошику «живе» в домашній папці того, хто видалив, тому не зникне разом із вихідною папкою
        $node->forceFill([
            'trashed_from' => $node->parent_id, 'parent_id' => $this->home()->id,
            'trashed_by' => $this->userId(), 'trashed_at' => now(),
        ])->save();
        $this->refresh();
        $this->log('fs.deleted', 'У кошик: '.$path);

        return 0;
    }

    public function restore(FsNode $node): FsNode
    {
        $this->requireCapability('files.write', 'відновлення «'.$node->name.'»');
        if ($node->trashed_at === null) {
            $this->invalid('Відновити можна лише об’єкт з кошика.');
        }
        $target = $node->trashed_from ? $this->node($node->trashed_from) : null;
        if (! $target || $this->trashTop($target) || ! $this->canTraverse($target) || ! $this->allows($target, 'w') || ! $this->allows($target, 'x')) {
            $target = $this->home();
        }

        $node->forceFill([
            'parent_id' => $target->id, 'name' => $this->uniqueName($target, $node->name),
            'trashed_at' => null, 'trashed_by' => null, 'trashed_from' => null,
        ])->save();
        $this->refresh();
        $this->log('fs.restored', 'Відновлено: '.$this->path($node));

        return $node;
    }

    public function purge(FsNode $node): int
    {
        $this->requireCapability('files.delete', 'остаточне видалення «'.$node->name.'»');
        $count = count($this->descendants($node));
        FsNode::deleteWithDescendants([$node->id]);
        $this->refresh();
        $this->log('fs.purged', 'Остаточно видалено: '.$node->name.' ('.$count.' об’єкт(ів))');

        return $count;
    }

    public function emptyTrash(): int
    {
        $this->requireCapability('files.delete', 'очищення кошика');
        $tops = $this->all()->filter(fn (FsNode $n) => $n->trashed_at !== null && $n->trashed_by === $this->userId());
        $count = $tops->sum(fn (FsNode $n) => count($this->descendants($n)));
        FsNode::deleteWithDescendants($tops->keys());
        $this->refresh();
        $this->log('fs.trash_emptied', 'Кошик очищено: '.$count.' об’єкт(ів)');

        return $count;
    }

    public function chmod(FsNode $node, int $mode): FsNode
    {
        $this->assertLive($node);
        if ($node->system || $node->parent_id === null) {
            $this->deny('Доступ заборонено: права системних об’єктів змінювати не можна.', 'chmod '.$this->path($node));
        }
        if (! $this->isRoot() && $this->accessClass($node) !== 'owner') {
            $this->deny('Доступ заборонено: змінювати права може лише власник або адміністратор.', 'chmod '.$this->path($node));
        }

        $node->forceFill(['mode' => $mode])->save();
        $this->refresh();
        $this->log('fs.chmod', sprintf('chmod %o %s (%s)', $mode, $this->path($node), $node->modeString()));

        return $node;
    }

    public function chown(FsNode $node, User $owner, bool $recursive = false): int
    {
        if (! $this->session->can('files.chown')) {
            $this->deny('Доступ заборонено: змінювати власника може лише адміністратор (root).', 'chown '.$this->path($node));
        }
        $this->assertLive($node);
        if ($node->system || $node->home || $node->parent_id === null) {
            $this->deny('Доступ заборонено: власника системних об’єктів і домашніх папок змінювати не можна.', 'chown '.$this->path($node));
        }

        $ids = $recursive ? array_map(fn (FsNode $n) => $n->id, $this->descendants($node)) : [$node->id];
        FsNode::whereKey($ids)->update(['owner_id' => $owner->id, 'guest_key' => null]);
        $this->refresh();
        $this->log('fs.chown', 'chown '.$owner->name.' '.$this->path($node).($recursive ? ' (рекурсивно, '.count($ids).' об’єкт(ів))' : ''));

        return count($ids);
    }

    // ------------------------------------------------------------------ перевірки

    private function requireCapability(string $permission, string $action): void
    {
        if (! $this->session->can($permission)) {
            $this->deny($permission === 'files.delete'
                ? 'Доступ заборонено: роль «Гість» не може видаляти файли.'
                : 'Доступ заборонено: недостатньо прав для цієї дії.', $action);
        }
    }

    private function requireBits(FsNode $node, string $bits, string $action): void
    {
        foreach (str_split($bits) as $bit) {
            if (! $this->allows($node, $bit)) {
                $label = ['r' => 'читання (r)', 'w' => 'запис (w)', 'x' => 'вхід (x)'][$bit];
                $this->deny("Доступ заборонено: немає права на {$label} у папці «{$node->name}».", $action);
            }
        }
    }

    /** Видалення/перейменування: потрібні w і x на батьківській папці, а в папці зі sticky-бітом — бути власником. */
    private function assertCanUnlink(FsNode $parent, FsNode $node, string $action): void
    {
        $this->requireBits($parent, 'wx', $action.' '.$this->path($node));
        if (($parent->mode & FsNode::STICKY) && ! $this->isRoot()
            && $this->accessClass($node) !== 'owner' && $this->accessClass($parent) !== 'owner') {
            $this->deny('Доступ заборонено: у папці зі sticky-бітом (t) змінювати можна лише власні файли.', $action.' '.$this->path($node));
        }
    }

    private function assertLive(FsNode $node): void
    {
        if ($this->trashTop($node)) {
            $this->invalid('Об’єкт у кошику. Спочатку відновіть його.');
        }
    }

    private function assertQuota(int $delta, ?int $ownerId, ?string $guestKey): void
    {
        if ($delta <= 0 || ($ownerId === null && $guestKey === null)) {
            return;
        }
        $limit = $this->quotaFor($guestKey !== null);
        $used = $this->usageFor($ownerId, $guestKey);
        if ($used + $delta > $limit) {
            $this->invalid('Диск заповнено: квота '.self::bytes($limit).', використано '.self::bytes($used).', потрібно ще '.self::bytes($delta).'.');
        }
    }

    private function validateName(FsNode $parent, string $name, ?int $exceptId = null): string
    {
        $clean = trim($name);
        if ($clean === '') {
            $this->invalid('Ім’я не може бути порожнім.');
        }
        if (mb_strlen($clean) > 64) {
            $this->invalid('Ім’я довше за 64 символи.');
        }
        if (preg_match(self::FORBIDDEN, $clean)) {
            $this->invalid('Ім’я не може містити символи \\ / : * ? " < > |');
        }
        if ($clean === '.' || $clean === '..') {
            $this->invalid('Недопустиме ім’я.');
        }
        $clash = $this->childrenOf($parent->id)->first(fn (FsNode $n) => $n->trashed_at === null
            && $n->id !== $exceptId && mb_strtolower($n->name) === mb_strtolower($clean));
        if ($clash) {
            $this->invalid("У цій папці вже є «{$clash->name}».");
        }

        return $clean;
    }

    private function deny(string $message, string $action): never
    {
        $this->log('fs.denied', 'Відмовлено: '.$action);
        abort(403, $message);
    }

    private function invalid(string $message): never
    {
        throw ValidationException::withMessages(['fs' => $message]);
    }

    private function log(string $type, string $message): void
    {
        SystemEvent::log($type, $message, $this->session->user(), $this->session->name());
    }

    // ------------------------------------------------------------------ дерево в пам'яті

    private function ensureInstalled(): void
    {
        if (! $this->installed) {
            self::install();
            $this->installed = true;
        }
    }

    /** @return Collection<int, FsNode> */
    private function all(): Collection
    {
        return $this->cache ??= FsNode::query()
            ->select(['id', 'parent_id', 'owner_id', 'guest_key', 'type', 'name', 'size', 'mode', 'system', 'home', 'trashed_from', 'trashed_by', 'trashed_at', 'created_at', 'updated_at'])
            ->orderBy('id')->get()->keyBy('id');
    }

    private function refresh(): void
    {
        $this->cache = null;
        $this->childMap = null;
    }

    private function node(?int $id): ?FsNode
    {
        return $id === null ? null : $this->all()->get($id);
    }

    /** @return Collection<int, FsNode> */
    private function childrenOf(int $id): Collection
    {
        $this->childMap ??= $this->all()->groupBy(fn (FsNode $n) => $n->parent_id ?? 0);

        return $this->childMap->get($id, collect());
    }

    private function root(): FsNode
    {
        return $this->all()->first(fn (FsNode $n) => $n->parent_id === null);
    }

    private function childNamed(?FsNode $parent, string $name): ?FsNode
    {
        return $parent ? $this->childrenOf($parent->id)->first(fn (FsNode $n) => $n->name === $name && $n->trashed_at === null) : null;
    }

    /** Право «x» (пошук) на всіх папках-предках — як обхід шляху в Unix. */
    private function canTraverse(FsNode $node): bool
    {
        for ($n = $this->node($node->parent_id); $n; $n = $this->node($n->parent_id)) {
            if (! $this->allows($n, 'x')) {
                return false;
            }
        }

        return true;
    }

    private function trashTop(FsNode $node): ?FsNode
    {
        for ($n = $node; $n; $n = $this->node($n->parent_id)) {
            if ($n->trashed_at !== null) {
                return $n;
            }
        }

        return null;
    }

    private function isAncestor(FsNode $ancestor, FsNode $node): bool
    {
        for ($n = $this->node($node->parent_id); $n; $n = $this->node($n->parent_id)) {
            if ($n->id === $ancestor->id) {
                return true;
            }
        }

        return false;
    }

    /** @return list<FsNode> вузол і всі його нащадки (без окремо видалених у кошик) */
    private function descendants(FsNode $node): array
    {
        $out = [$node];
        foreach ($this->childrenOf($node->id) as $child) {
            if ($child->trashed_at === null || $child->id === $node->id) {
                array_push($out, ...$this->descendants($child));
            }
        }

        return $out;
    }

    private function hasSystemDescendant(FsNode $node): bool
    {
        return collect($this->descendants($node))->contains(fn (FsNode $n) => $n->system);
    }

    public function path(FsNode $node): string
    {
        $parts = [];
        for ($n = $node; $n; $n = $this->node($n->parent_id)) {
            if ($n->trashed_at !== null && $n->id !== $node->id) {
                array_unshift($parts, $n->name);
                array_unshift($parts, 'Кошик');
                break;
            }
            array_unshift($parts, $n->name);
            if ($n->trashed_at !== null) {
                array_unshift($parts, 'Кошик');
                break;
            }
        }

        return count($parts) === 1 ? $parts[0].'\\' : implode('\\', $parts);
    }

    private function uniqueName(FsNode $parent, string $name): string
    {
        $taken = $this->childrenOf($parent->id)->filter(fn (FsNode $n) => $n->trashed_at === null)
            ->map(fn (FsNode $n) => mb_strtolower($n->name))->all();
        if (! in_array(mb_strtolower($name), $taken, true)) {
            return $name;
        }
        preg_match('/^(.*?)(\.[^.]*)?$/u', $name, $m);
        for ($i = 2; ; $i++) {
            $candidate = ($m[1] ?? $name)." ({$i})".($m[2] ?? '');
            if (! in_array(mb_strtolower($candidate), $taken, true)) {
                return $candidate;
            }
        }
    }

    private function usageFor(?int $ownerId, ?string $guestKey): int
    {
        return match (true) {
            $ownerId !== null => (int) FsNode::where('owner_id', $ownerId)->sum('size'),
            $guestKey !== null => (int) FsNode::where('guest_key', $guestKey)->sum('size'),
            default => 0,
        };
    }

    private function quotaFor(bool $guest): int
    {
        return (int) config($guest ? 'app.fs_guest_quota' : 'app.fs_quota');
    }

    private static function make(?FsNode $parent, string $type, string $name, ?string $content = null, int $mode = 0o644, bool $system = false, array $extra = []): FsNode
    {
        $isFile = $type === 'file';

        return FsNode::create([
            'parent_id' => $parent?->id, 'type' => $type, 'name' => $name,
            'content' => $isFile ? (string) $content : null, 'size' => $isFile ? strlen((string) $content) : 0,
            'mode' => $mode, 'system' => $system,
        ] + $extra);
    }

    public static function bytes(int $bytes): string
    {
        return match (true) {
            $bytes < 1024 => $bytes.' Б',
            $bytes < 1048576 => str_replace('.', ',', number_format($bytes / 1024, 1, '.', '')).' КБ',
            default => str_replace('.', ',', number_format($bytes / 1048576, 2, '.', '')).' МБ',
        };
    }
}
