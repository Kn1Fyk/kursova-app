# Vikno Academy — запис на практикуми з операційних систем

Курсова робота з дисципліни «WEB-орієнтована розробка програмного забезпечення»: «Розроблення WEB-застосунку
«Vikno Academy» для запису на практикуми з операційних систем з використанням фреймворку Laravel».

**Vikno Academy** — WEB-застосунок для запису на практичні заняття з операційних систем (Linux, Windows, мобільні ОС,
теорія ОС, безпека й віртуалізація). Адміністратор створює й публікує практикуми, відвідувачі переглядають каталог,
а зареєстровані користувачі подають заявки з контролем кількості місць і стежать за ними в особистому кабінеті.

| Предметна область | Основний об’єкт | Дія користувача |
|---|---|---|
| Навчальні практикуми з ОС | Практикум (`items`) | Запис на практикум — заявка (`applications`) |

Окрім обов’язкової частини, у застосунку є **Vikno OS** (`/desktop`) — віртуальний лабораторний стенд у браузері
в стилі Windows 95 (див. розділ [Vikno OS](#vikno-os--лабораторний-стенд)).

## Зміст

- [Технології](#технології)
- [Встановлення та запуск](#встановлення-та-запуск)
- [Демонстраційні облікові записи](#демонстраційні-облікові-записи)
- [Ролі та права](#ролі-та-права)
- [Сторінки та маршрути](#сторінки-та-маршрути)
- [База даних і бізнес-правила](#база-даних-і-бізнес-правила)
- [Vikno OS — лабораторний стенд](#vikno-os--лабораторний-стенд)
- [Інсталятор сторонніх програм](#інсталятор-сторонніх-програм)
- [Тестування](#тестування)
- [Структура проєкту](#структура-проєкту)

## Технології

| Шар | Технології |
|---|---|
| Сервер | PHP 8.3+, Laravel 13 (MVC), Eloquent ORM, Form Request, middleware, політики |
| Інтерфейс | Blade, Tailwind CSS 4, JavaScript (ES-модулі), Vite 8 |
| База даних | MySQL (перевірено на 9.7) або MariaDB; у тестах — SQLite в пам’яті |
| Тести | PHPUnit 12 (Feature-тести), `node:test` (тести JavaScript) |
| Середовище | Laravel Herd (Windows), Composer, Node.js, Git |

## Встановлення та запуск

Репозиторій: https://github.com/Kn1Fyk/kursova-app

Потрібні PHP 8.3 або новіший (розширення `pdo_mysql`, `gd`, `fileinfo`, `mbstring`), Composer, Node.js
і MySQL або MariaDB.

```powershell
git clone https://github.com/Kn1Fyk/kursova-app.git
cd kursova-app
composer install
npm install
copy .env.example .env           # база kursova_db, користувач root (за потреби змініть DB_*)
mysql -u root -e "CREATE DATABASE kursova_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
php artisan key:generate
php artisan migrate --seed       # таблиці й демонстраційні дані (разом із зображеннями практикумів)
php artisan storage:link         # доступ до завантажених зображень через /storage
npm run build                    # production-збірка ресурсів (або npm run dev під час розробки)
```

Сайт відкривається за адресою http://kursova-app.test (Laravel Herd) або після `php artisan serve` —
за адресою http://127.0.0.1:8000.

Корисні команди:

| Команда | Що робить |
|---|---|
| `php artisan migrate:fresh --seed` | Відтворює демонстраційні дані з нуля (усі поточні дані БД видаляються) |
| `php artisan fs:prune-guests` | Прибирає застарілі тимчасові профілі гостей Vikno OS (запланована щогодини) |
| `php artisan schedule:work` | Запускає планувальник локально (на сервері — cron із `schedule:run`) |

## Демонстраційні облікові записи

Пароль для всіх записів: `Vikno2026!`

| Роль | Email | Що можна показати |
|---|---|---|
| Адміністратор | admin@vikno.test | адміністративна панель, CRUD, статистика, заявки, користувачі |
| Користувач | user@vikno.test (Олена Коваль) | кабінет з активними, скасованою й архівною заявками |
| Користувач | taras@vikno.test (Тарас Мельник) | заявки, повторне подання після скасування |
| Користувач | intern@vikno.test, student01…14@vikno.test | слухачі заповнених практикумів |

Сідери (`database/seeders`) створюють 1 адміністратора, 17 користувачів, 5 категорій, 20 практикумів
(16 опублікованих, 2 чернетки, 2 в архіві), 42 активні та 3 скасовані заявки. Серед них — повністю заповнений
практикум «Права доступу в Linux» і контрольний приклад «Docker…»: 20 місць, 15 заявок, тобто 5 вільних.
Дати задано відносно поточної, тож після повторного розгортання актуальні практикуми знову в майбутньому.

## Ролі та права

| Гість (без входу) | Користувач (`user`) | Адміністратор (`admin`) |
|---|---|---|
| головна, каталог, детальна сторінка, пошук і фільтри, реєстрація, вхід | усе, що гість, а також подання й скасування власних заявок, особистий кабінет, вихід | створення, редагування, публікація, архівування й видалення (за правилами) практикумів, заявки на практикум, статистика, користувачі |

Права перевіряються **на сервері**, а не лише прихованням кнопок: middleware `auth`, `admin` (`EnsureAdmin`)
і `account` (`EnsureAccountSession`), політика `ApplicationPolicy` (чужу заявку скасувати не можна — відповідь 404).
Новий обліковий запис завжди отримує роль `user`: поле `role` не входить у `$fillable` і з форми не приймається.
Форми входу й реєстрації обмежені 6 спробами на хвилину, кожна невдала спроба входу записується в журнал подій.

## Сторінки та маршрути

| № | Сторінка | Маршрут |
|---|---|---|
| 1 | Головна (найближчі практикуми, категорії) | `GET /` |
| 2 | Каталог: картки, пошук, категорія, діапазон дат, пагінація по 9 | `GET /items` |
| 3 | Детальна сторінка практикуму, подання й скасування заявки | `GET /items/{item}` |
| 4 | Реєстрація | `GET /register` |
| 5 | Вхід | `GET /login` |
| 6 | Особистий кабінет | `GET /cabinet` |
| 7 | Адміністративна панель | `GET /admin` |
| 8 | Список практикумів: пошук, фільтр статусу, кнопки дій | `GET /admin/items` |
| 9 | Створення практикуму | `GET /admin/items/create` |
| 10 | Редагування практикуму | `GET /admin/items/{item}/edit` |
| 11 | Перегляд практикуму в панелі | `GET /admin/items/{item}` |
| 12 | Заявки на практикум | `GET /admin/items/{item}/applications` |
| 13 | Статистика | `GET /admin/statistics` |
| 14 | Користувачі | `GET /admin/users` |
| 15 | Vikno OS — лабораторний стенд | `GET /desktop` |

Інші маршрути:

- заявки: `POST /items/{item}/applications`, `DELETE /applications/{application}`;
- зміна статусу практикуму: `PATCH /admin/items/{item}/status`;
- гостьовий вхід у Vikno OS: `POST /guest`;
- API Vikno OS: `/api/session`, `/api/settings`, `/api/events`, `/api/users`, `/api/sessions`, `/api/fs/…`, `/api/software/…`;
- файли встановленої веб-програми: `GET /vapp/{дескриптор}/{шлях}` (без сеансу, у пісочниці).

## База даних і бізнес-правила

| Таблиця | Поля | Зв’язки та обмеження |
|---|---|---|
| `users` | id, name, email, password (хеш), role (`user` / `admin`), timestamps | 1:N items (`created_by`), 1:N applications |
| `categories` | id, name, slug (унікальний), timestamps | 1:N items |
| `items` | id, category_id, created_by, title, description, starts_at, ends_at, capacity, image_path, status (`draft` / `published` / `archived`), timestamps | FK на категорію (restrict) і автора; індекс (status, starts_at) |
| `applications` | id, user_id, item_id, status (`active` / `cancelled`), timestamps | **унікальна пара (user_id, item_id)**; FK на практикум — restrict |

Таблиці Vikno OS: `user_settings`, `system_events` (журнал подій, ним користується й основна частина), `fs_nodes`
(файлова система), `sessions`.

**Заявки.** Клас `App\Support\Enrollment` перевіряє правила й записує заявку **в одній транзакції з блокуванням
рядка практикуму** (`SELECT … FOR UPDATE`), тож паралельні заявки обробляються по черзі й місткість не
перевищується. Заявку можна подати, якщо практикум опублікований, ще не розпочався, має вільні місця і в користувача
немає активної заявки на нього. Скасування звільняє місце, а повторне подання відновлює ту саму заявку без дубліката.

**Валідація.** `StoreItemRequest` і `UpdateItemRequest`: назва 5–150 символів, опис 20–5000, категорія існує,
початок у майбутньому (під час редагування незмінену минулу дату можна залишити), завершення пізніше за початок,
від 1 до 10 000 місць, зображення JPEG, PNG або WebP до 2 МБ (тип перевіряється за вмістом файлу). Повідомлення
про помилки українською, введені дані зберігаються у формі.

**Редагування та видалення.** Зображення зберігаються через Laravel Storage (диск `public`); старий файл
видаляється лише після успішного збереження. Метод `update` під тим самим блокуванням, що й механізм заявок,
повторно перевіряє, що місткість не менша за кількість активних заявок і що практикум, на який уже подавали заявки,
не повертається в чернетку: заявка могла надійти між перевіркою форми й збереженням. Практикум без заявок
видаляється разом із зображенням, а із заявками переводиться в архів, щоб зберегти історію; заявки на архівні
практикуми заборонені.

## Vikno OS — лабораторний стенд

Віртуальна ОС у браузері, де можна на практиці побачити теми курсу:

- **ядро** з процесами й сигналами (SIGTERM, SIGKILL, SIGSTOP / SIGCONT), пріоритетами й зваженим Round Robin,
  Диспетчер завдань і Термінал;
- **багатокористувацька файлова система** з правами rwx, sticky-бітом, квотами, кошиком і тимчасовими профілями
  гостей; піддерево видаляється від листків (`FsNode::deleteWithDescendants`), без каскаду, бо MySQL 9 обриває
  каскадне видалення на розгалужених і глибоких папках;
- **завантажувач** із `boot.ini` і **лабораторія алгоритмів ОС**: планування ЦП (FCFS, SJF, SRTF, RR, пріоритетне),
  заміщення сторінок (FIFO, LRU, OPT, аномалія Белади), синхронізація (філософи, гонка даних), дефрагментація, потоки;
- **встановлення програм у стилі Windows 95**: дистрибутиви в `C:\Спільні\Дистрибутиви`, майстер (ліцензія,
  компоненти, квота, заміна дискет, відкат), Vikno Paint і Калькулятор, «Встановлення й видалення програм»;
- **вікна як у Windows 95**: зміна розміру за будь-який край, системне меню, перетягування контуру; нове вікно
  не заходить під панель задач;
- **Панель керування**: Екран (візерунки, шпалери, заставки, колірні схеми, 16 / 256 кольорів, шрифт), Миша, Панель
  задач, Дата й час, Звуки (синтез через Web Audio API). Значки робочого столу перетягуються по одному чи групою
  й стають у клітинки сітки. Усе зберігається в `user_settings`.

Гостьовий режим стенда дає обмежені права; поки він увімкнений, дії облікового запису на сайті (заявки, кабінет)
тимчасово заблоковані.

### Продуктивність

- Знімок дерева `GET /api/fs` будується без зайвих запитів і перетворень Eloquent: ~520 → ~140 мс на диску з 1250
  вузлами. Файли веб-програм шукаються за індексом `(parent_id, name)`: 16 → 3 мс на файл.
- Лічильник кадрів працює, лише поки відкрито Диспетчер завдань, а годинник оновлює DOM раз на хвилину: у простої
  робочий стіл займає ~0,2 % ЦП замість ~1,5 %.
- Карта кластерів блочного пристрою не перераховується, якщо розміри файлів не змінилися, і пишеться в
  `localStorage` раз на 2 с (і негайно під час закриття вкладки).

## Інсталятор сторонніх програм

Пуск → **Інсталятор програм** (або «Встановлення програм» → «З комп’ютера…», або перетягнути файл на робочий стіл).
Підходить будь-яка статична веб-програма — HTML, CSS, JavaScript, JSON, зображення, шрифти, аудіо й відео:

- **ZIP-архів** з `index.html` у корені або в одній вкладеній папці (`my-app/index.html`, `dist/index.html`);
- **одна HTML-сторінка** — назва програми береться з `<title>`;
- **папка** з `index.html` (кнопка «Папку…»).

Майстер показує назву, автора, кількість і розмір файлів, запитані дозволи й пропонує встановити програму
«Для всіх користувачів» (`C:\Програми\<Назва>`, власник root, лише адміністратор) або «Лише для мене»
(`~\Програми\<Назва>`, у межах квоти). Браузер сам розпаковує пакет (ZIP читається через центральний каталог
і `DecompressionStream`) і передає файли частинами. Сервер (`App\Support\WebPackage`, `WebAppInstaller`) перевіряє
імена, шляхи (без `../`), типи (жодних `.php`), розміри й квоту і записує програму **однією транзакцією**: папку,
файли, маніфест `<id>.app` і ярлик. Програма з’являється в меню «Пуск», у «Встановленні програм» і в Терміналі
(`apps`, `open <id>`). Повторне встановлення того самого `id` пропонує замінити версію.

Необов’язковий `vikno.json` у корені пакета (без нього назва й значок визначаються з `manifest.json`,
`package.json`, `<title>` і favicon):

```json
{
    "id": "teacher.todo",
    "name": "Список задач",
    "version": "1.2.0",
    "author": "Викладач кафедри",
    "description": "Короткий опис",
    "entry": "index.html",
    "icon": "icon.svg",
    "window": { "width": 560, "height": 520, "resizable": true },
    "singleton": false,
    "permissions": ["files"]
}
```

**Запуск і безпека.** Програма запускається, лише якщо її папка лежить у `C:\Програми` або у власній `~\Програми`:
маніфест, підкладений в іншу папку (наприклад, `C:\Спільні`), не запуститься. Сервер перевіряє права (r і x на папку
програми, r на стартову сторінку) і видає «дескриптор» — підписаний HMAC рядок на 12 годин. Дескриптор віддає лише
файли власника папки програми: чужий файл, перенесений у неї, не прочитати. Файли вантажаться з `/vapp/…` в
`iframe sandbox` без `allow-same-origin` (плюс заголовок `Content-Security-Policy: sandbox`), тож програма не бачить
сеансу, CSRF-токена й вікон Vikno OS.

У кожну HTML-сторінку вбудовується **Vikno SDK** (`resources/js/os/sdk/vikno-sdk.js`): `localStorage`,
`sessionStorage` і `document.cookie` працюють, а дані зберігаються в `~\Дані програм\<id>\localStorage.json`.
Диспетчер завдань показує ЦП і пам’ять програми, SIGSTOP / SIGCONT призупиняють її таймери, анімації й медіа,
SIGTERM питає дозволу (`Vikno.onClose`), SIGKILL знищує пісочницю. Необов’язкове API: `Vikno.user`, `Vikno.theme`,
`Vikno.setTitle()`, `Vikno.notify()`, `Vikno.close()`, `Vikno.onClose()`, `Vikno.files.open()` / `Vikno.files.save()`
(потрібен дозвіл `files`).

**Обмеження.** У пісочниці немає IndexedDB, Service Worker і `new Worker('файл.js')`; `fetch` до API сайту
працює без cookie. Виконувані файли інших ОС (`.exe`, `.msi`, ELF, Mach-O) не встановлюються: інсталятор розпізнає
їх за заголовком (формат, процесор, тип програми, NSIS / Inno Setup) і пояснює, чому машинний код не запуститься
в браузері. Межі пакета (`config/app.php`, ключ `webapps`): 400 файлів, 12 МБ разом, 5 МБ на файл.

Приклади пакетів лежать у `public/samples/apps` (кнопка «Приклади пакетів на сервері» в інсталяторі):
«Список задач» (ZIP з `vikno.json`), «Кредитний калькулятор» (одна HTML-сторінка), «Секундомір» (ZIP без маніфесту).

## Тестування

```powershell
php artisan test        # 120 тестів PHPUnit, 786 перевірок
npm run test:js         # 62 тести JavaScript
```

Тести PHPUnit працюють з окремою базою SQLite в оперативній пам’яті (`phpunit.xml`) і не змінюють робочу базу.
Базовий клас `TestCase` додає в тестову SQLite тригер, який, як і MySQL 9, не дає видалити вузол файлової системи
з вкладеними вузлами, тож код, що покладається на каскад, не пройде тести.

- **Основна частина** (56 тестів, 333 перевірки): `CatalogTest`, `ApplicationTest`, `AuthTest`, `CabinetTest`,
  `AdminUsersTest`, `Admin/ItemManagementTest`, `Admin/StatisticsTest`, `DemoDataTest`.
- **Vikno OS**: `FileSystemTest` (права, кошик, видалення розгалужених папок), `GuestSessionTest`, `RestrictedModeTest`,
  `SettingsAndEventsTest`, `WebAppInstallerTest` (встановлення для себе й для всіх, пісочниця й дескриптор, небезпечні
  пакети, заміна версії, квота, запуск лише з папок «Програми»).
- **JavaScript** (`tests/js`): ядро Vikno OS, алгоритми лабораторії, клієнт файлової системи, блочний пристрій,
  встановлення програм, інсталятор веб-програм (ZIP, маніфест, передача частинами, розпізнавання `.exe`), вікна,
  Панель керування й значки робочого столу.

Обов’язкові сценарії перевірки із завдання та тести, що їх підтверджують:

| № | Сценарій перевірки | Тест |
|---|---|---|
| 1 | Головна з актуальними практикумами | `CatalogTest::test_home_page_shows_upcoming_published_items_only` |
| 2 | У каталозі лише опубліковані | `CatalogTest::test_catalog_lists_only_published_items` |
| 3–4 | Пошук і фільтр категорії (разом із датами) | `CatalogTest::test_search_category_and_date_filters_work_together` |
| 5 | Реєстрація з роллю user | `AuthTest::test_registration_creates_user_with_role_user_and_opens_cabinet` |
| 6 | Вхід → особистий кабінет | `AuthTest::test_user_login_opens_cabinet_and_returns_to_intended_page` |
| 7–8 | Заявка створюється, дублікат — ні | `ApplicationTest::test_user_applies_once_and_duplicate_is_not_created` |
| 9 | Скасування звільняє місце | `ApplicationTest::test_cancel_frees_seat_and_reapply_reactivates_same_application` |
| 10 | Адміністратор → адміністративна панель | `AuthTest::test_admin_login_opens_admin_panel_and_failed_attempt_is_logged` |
| 11, 14 | Створення практикуму із зображенням | `ItemManagementTest::test_admin_creates_item_with_image` |
| 12 | Публікація → практикум у каталозі | `ItemManagementTest::test_publishing_and_archiving_controls_catalog_visibility` |
| 13 | Помилки валідації | `ItemManagementTest::test_invalid_data_is_rejected_with_message` та ін. |
| 15 | Статистика збігається з даними БД | `StatisticsTest::test_statistics_match_database` |
| 16 | Користувачу адміністративна панель заборонена | `ItemManagementTest::test_guest_is_redirected_to_login_and_regular_user_is_forbidden` |
| 17 | Усі місця зайняті → запис закрито | `ApplicationTest::test_full_item_blocks_new_applications` |
| 18 | Неіснуючий практикум → 404 | `CatalogTest::test_missing_or_draft_item_returns_404` |

## Структура проєкту

```
app/Enums/                      ItemStatus, ApplicationStatus
app/Models/                     User, Category, Item, Application (+ Vikno OS: UserSetting, SystemEvent, FsNode)
app/Http/Controllers/           HomeController, ItemController, ApplicationController, CabinetController, AuthController
app/Http/Controllers/Admin/     Dashboard, Item (CRUD і статус), ItemApplication, Statistics, User
app/Http/Controllers/Api/       API Vikno OS: сеанс, налаштування, події, користувачі, файлова система, програми
app/Http/Requests/              StoreItemRequest, UpdateItemRequest
app/Http/Middleware/            EnsureAdmin, EnsureAccountSession (+ Vikno OS: EnsureOsSession, EnsureOsPermission)
app/Policies/                   ApplicationPolicy
app/Support/                    Enrollment (заявки), FileSystem, OsSession, Permissions, WebPackage, WebApps, WebAppInstaller
app/Console/Commands/           PruneGuestProfiles (fs:prune-guests)
database/migrations, seeders    схема БД і демонстраційні дані (CatalogSeeder малює зображення через GD)
resources/views/                layouts (site, admin, os), home, items, auth, cabinet, admin, components, errors
resources/css/                  app.css — Tailwind CSS сайту; os.css — теми Vikno OS
resources/js/                   site.js — сценарії сайту; os/ — Vikno OS (ядро, вікна, програми, інсталятор, SDK)
public/samples/apps/            приклади пакетів сторонніх програм
tests/Feature, tests/Unit       тести PHPUnit
tests/js                        тести JavaScript (node --test)
```
