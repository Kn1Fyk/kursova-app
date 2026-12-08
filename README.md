# Vikno Academy — практикуми з операційних систем

Курсова робота «Розроблення WEB-застосунку з використанням фреймворку Laravel».

**Vikno Academy** — WEB-застосунок для запису на практичні заняття з операційних систем (Linux, Windows, мобільні ОС,
теорія ОС, безпека й віртуалізація). Адміністратор створює й публікує практикуми, відвідувачі переглядають каталог,
зареєстровані користувачі подають заявки (записуються) з контролем кількості місць і стежать за ними в особистому кабінеті.

Додатково застосунок містить **Vikno OS** (`/desktop`) — віртуальний лабораторний стенд у браузері: процеси й сигнали,
багатокористувацька файлова система з правами rwx, завантажувач із `boot.ini` і лабораторія алгоритмів ОС
(планування ЦП, заміщення сторінок, синхронізація, дефрагментація, потоки).
Є також симулятор встановлення програм у стилі Windows 95: дистрибутиви в `C:\Спільні\Дистрибутиви`,
майстер встановлення (ліцензія, «для всіх» лише для адміністратора, компоненти, квота, заміна дискет, відкат),
програми Vikno Paint і Калькулятор та панель «Встановлення й видалення програм». **Інсталятор програм** встановлює
й сторонні веб-програми — наприклад, створену викладачем: ZIP-архів, HTML-сторінку або папку з комп’ютера
(див. розділ «Інсталятор сторонніх програм»).
Вікна, як у Windows 95, розтягуються за будь-який край чи кут, мають системне меню (переміщення й зміна розміру
стрілками, Esc скасовує) і режим перетягування контуру. «Налаштування» побудовані як Панель керування: Екран
(візерунки, колір робочого столу, заставки-процеси, колірні схеми, 16/256 кольорів, розмір шрифту, ефекти), Миша
(швидкість подвійного клацання, слід вказівника), Панель задач (автоприховування, годинник), Дата і час (часові пояси,
12/24 год), Звуки (схеми, синтезовані Web Audio API). Значки робочого столу перетягуються мишею — по одному чи групою
(Ctrl+клацання, рамка виділення) — і стають у клітинки сітки; ярлик, кинутий на «Кошик», видаляється, на «Документи» —
переміщується; контекстне меню впорядковує значки за назвою чи типом. Усе зберігається в таблиці `user_settings`
(розташування значків — JSON-поле `desktop_icons`).

| Предметна область | Основний об’єкт | Дія користувача |
|---|---|---|
| Навчальні практикуми з ОС | Практикум (`items`) | Запис на практикум (заявка, `applications`) |

## Технології

PHP 8.3+ і Laravel 13 (MVC), Blade, Tailwind CSS 4, JavaScript (ES-модулі), Vite, MySQL / MariaDB, Eloquent ORM,
PHPUnit 12 (Feature-тести), `node:test` (тести JavaScript).

## Встановлення та запуск

Репозиторій (приватний, доступ — за запрошенням): https://github.com/Kn1Fyk/kursova-app

```powershell
git clone https://github.com/Kn1Fyk/kursova-app.git
cd kursova-app
composer install
npm install
copy .env.example .env           # MySQL / MariaDB: база kursova_db, користувач root (за потреби змінити DB_*)
mysql -u root -e "CREATE DATABASE kursova_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
php artisan key:generate
php artisan migrate --seed       # таблиці + демонстраційні дані (з зображеннями практикумів)
php artisan storage:link         # доступ до завантажених зображень через /storage
npm run build                    # production-збірка ресурсів (або npm run dev під час розробки)
```

Сайт: http://kursova-app.test (Laravel Herd) або `php artisan serve` → http://127.0.0.1:8000.
Відтворити демонстраційні дані з нуля: `php artisan migrate:fresh --seed` (видаляє всі дані БД).
Прибирання тимчасових профілів гостей Vikno OS — команда `php artisan fs:prune-guests`, запланована щогодини
(потрібен `php artisan schedule:work` або cron із `schedule:run`).

## Демонстраційні облікові записи

Пароль для всіх: `Vikno2026!`

| Роль | Email | Що показати |
|---|---|---|
| Адміністратор | admin@vikno.test | адмін-панель, CRUD, статистика |
| Користувач | user@vikno.test (Олена Коваль) | кабінет з активними, скасованою й архівною заявками |
| Користувач | taras@vikno.test (Тарас Мельник) | заявки, повторне подання після скасування |
| Користувач | intern@vikno.test, student01…14@vikno.test | слухачі для заповнених практикумів |

Демонстраційні дані (`database/seeders`): 1 адміністратор, 17 користувачів, 5 категорій, 20 практикумів
(16 опублікованих, 2 чернетки, 2 в архіві), 42 активні та 3 скасовані заявки, повністю заповнений практикум
«Права доступу в Linux» і контрольний приклад «Docker…»: 20 місць, 15 заявок → 5 вільних.
Дати відносні — після повторного розгортання актуальні практикуми знову в майбутньому.

## Ролі та права

| Гість (без входу) | Користувач (`user`) | Адміністратор (`admin`) |
|---|---|---|
| головна, каталог, детальна сторінка, пошук і фільтри, реєстрація, вхід | усе, що гість + подання та скасування власних заявок, особистий кабінет, вихід | створення, редагування, видалення (за правилами), публікація й архівування практикумів, заявки на практикум, статистика, користувачі |

Права перевіряються **на сервері**: middleware `auth`, `admin` (`EnsureAdmin`) і `account`, політика
`ApplicationPolicy` (чужу заявку не можна скасувати — відповідь 404), а не лише прихованням кнопок.
Роль нового користувача — завжди `user` (поле `role` не входить у `$fillable`, з форми реєстрації не приймається).

## Сторінки та маршрути

| № | Сторінка | Маршрут |
|---|---|---|
| 1 | Головна | `GET /` |
| 2 | Каталог (картки, пошук, категорія, діапазон дат, пагінація по 9) | `GET /items` |
| 3 | Детальна сторінка практикуму, подання / скасування заявки | `GET /items/{item}` |
| 4 | Реєстрація | `GET /register` |
| 5 | Вхід | `GET /login` |
| 6 | Особистий кабінет | `GET /cabinet` |
| 7 | Адміністративна панель | `GET /admin` |
| 8 | Список практикумів (таблиця, CRUD-кнопки, статус) | `GET /admin/items` |
| 9 | Створення практикуму | `GET /admin/items/create` |
| 10 | Редагування практикуму | `GET /admin/items/{item}/edit` |
| 11 | Заявки на практикум | `GET /admin/items/{item}/applications` |
| 12 | Статистика | `GET /admin/statistics` |
| 13 | Перегляд практикуму (адмін) | `GET /admin/items/{item}` |
| 14 | Користувачі | `GET /admin/users` |
| 15 | Vikno OS — лабораторний стенд | `GET /desktop` |

Заявки: `POST /items/{item}/applications`, `DELETE /applications/{application}`.
Керування статусом: `PATCH /admin/items/{item}/status`.
Інсталятор Vikno OS: `POST /api/software/uploads` (план), `POST /api/software/uploads/{upload}` (частини файлів),
`POST /api/software/uploads/{upload}/commit`, `DELETE /api/software/uploads/{upload}`, `POST /api/software/apps/{node}/launch`;
файли встановленої програми — `GET /vapp/{дескриптор}/{шлях}` (без сеансу, у пісочниці).

## База даних

| Таблиця | Поля | Зв’язки та обмеження |
|---|---|---|
| `users` | id, name, email, password (хеш), role (`user` / `admin`), timestamps | 1:N items (`created_by`), 1:N applications |
| `categories` | id, name, slug (унікальний), timestamps | 1:N items |
| `items` | id, category_id, created_by, title, description, starts_at, ends_at, capacity, image_path, status (`draft` / `published` / `archived`), timestamps | FK category (restrict), FK author; індекс (status, starts_at) |
| `applications` | id, user_id, item_id, status (`active` / `cancelled`), timestamps | **унікальна пара (user_id, item_id)**; FK item — restrict (практикум із заявками не видаляється) |

Таблиці Vikno OS: `user_settings`, `system_events` (журнал подій), `fs_nodes` (файлова система), `sessions`.

### Механізм заявок

`App\Support\Enrollment` виконує перевірку й запис **в одній транзакції з блокуванням рядка практикуму**
(`SELECT … FOR UPDATE`): паралельні заявки на той самий практикум обробляються по черзі, тож місткість не
перевищується. Перевіряється: користувач увійшов, практикум опублікований, ще не розпочався, є вільні місця, немає
активної заявки. Скасована заявка при повторному поданні активується знову (без дубліката). Скасування звільняє місце.

### Валідація (Form Request)

`StoreItemRequest` / `UpdateItemRequest`: назва 5–150, опис 20–5000 символів, категорія існує, початок у майбутньому
(під час редагування незмінену минулу дату можна залишити), завершення пізніше за початок, місць 1–10000 і не менше за
кількість активних заявок, зображення JPEG / PNG / WebP до 2 МБ (MIME-тип перевіряється за вмістом файлу).
Зображення зберігаються через Laravel Storage (диск `public`), під час заміни старий файл видаляється.
Практикум із заявками не видаляється фізично — переводиться в архів; заявки на архівні практикуми заборонені.

## Інсталятор сторонніх програм

Пуск → **Інсталятор програм** (або «Встановлення програм» → «З комп’ютера…», або перетягнути файл на робочий стіл).
Підходить будь-яка статична веб-програма (HTML, CSS, JavaScript, JSON, зображення, шрифти, аудіо/відео):

* **ZIP-архів** — з `index.html` у корені або в одній вкладеній папці (`my-app/index.html`, `dist/index.html`);
* **одна HTML-сторінка** — назва програми береться з `<title>`;
* **папка** з `index.html` (кнопка «Папку…»).

Майстер показує назву, автора, кількість і розмір файлів, запитані дозволи; далі — «Для всіх користувачів»
(`C:\Програми\<Назва>`, власник root, лише адміністратор) або «Лише для мене» (`~\Програми\<Назва>`, у межах квоти)
і ярлик на робочому столі. Браузер розпаковує пакет (ZIP читається без бібліотек: центральний каталог + `DecompressionStream`),
передає файли частинами, а сервер (`App\Support\WebPackage`, `WebAppInstaller`) перевіряє імена, шляхи (без `../`), типи
(жодних `.php`), розміри й квоту та записує програму **однією транзакцією** в `fs_nodes`: папку, файли, маніфест `<id>.app`
(«запис у реєстрі») і ярлик. Програма з’являється в меню «Пуск», «Встановленні програм», Терміналі (`apps`, `open <id>`).
Повторне встановлення того самого `id` пропонує замінити версію. Видалення — «Встановлення програм» → «Видалити…».

Необов’язковий `vikno.json` у корені пакета (без нього назва й значок визначаються з `manifest.json`, `package.json`, `<title>`, favicon):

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

**Запуск.** Сервер перевіряє права (r і x на папку програми, r на стартову сторінку) і видає «дескриптор» — підписаний
HMAC рядок на 12 год; файли вантажаться з `/vapp/{дескриптор}/…` в `iframe sandbox` без `allow-same-origin` (плюс заголовок
`Content-Security-Policy: sandbox`): програма не бачить сеансу, CSRF-токена й вікон Vikno OS. Шляхи від кореня (`/assets/…`,
як у збірках Vite) переводяться на папку програми. У кожну HTML-сторінку вбудовується **Vikno SDK**
(`resources/js/os/sdk/vikno-sdk.js`): `localStorage`, `sessionStorage` і `document.cookie` працюють, а дані зберігаються у
`~\Дані програм\<id>\localStorage.json`; Диспетчер завдань показує ЦП і пам’ять програми, SIGSTOP/SIGCONT призупиняють
її таймери, анімації й медіа, SIGTERM питає дозволу (`Vikno.onClose`), SIGKILL знищує пісочницю. Необов’язкове API для
програм: `Vikno.user`, `Vikno.theme`, `Vikno.setTitle()`, `Vikno.notify()`, `Vikno.close()`, `Vikno.onClose()`,
`Vikno.files.open()` / `Vikno.files.save()` (діалоги Vikno; потрібен дозвіл `files`).

Обмеження пісочниці: немає IndexedDB, Service Worker і `new Worker('файл.js')`; `fetch` до API сайту Vikno без cookie.
Виконувані файли інших ОС (`.exe`, `.msi`, ELF, Mach-O) не встановлюються: інсталятор розпізнає їх за заголовком
(формат PE/ELF, процесор x86/x64/ARM, віконна чи консольна, .NET, інсталятор NSIS/Inno Setup) і пояснює, чому вони
не запустяться в браузері — машинний код прив’язаний до ОС і процесора (як .exe у Linux без Wine).
Межі пакета (`config/app.php`, `webapps`): 400 файлів, 12 МБ, 5 МБ на файл. Приклади пакетів — `public/samples/apps`
(кнопки «Приклади пакетів на сервері» в інсталяторі): «Список задач» (ZIP з `vikno.json`), «Кредитний калькулятор»
(одна HTML-сторінка), «Секундомір» (ZIP без маніфесту, навантаження ЦП).

## Продуктивність

- Знімок дерева `GET /api/fs` будується без зайвих запитів і перетворень Eloquent (права рахуються один раз на сеанс,
  дати й рядки прав кешуються): ~520 → ~140 мс на диску з 1250 вузлами; файли веб-програм з `/vapp/…` шукаються
  за індексом `(parent_id, name)`, а не переліком папки (16 → 3 мс на файл).
- Лічильник кадрів (`requestAnimationFrame`) працює лише поки відкрито Диспетчер завдань, годинник на панелі задач
  змінює DOM лише при зміні хвилини: у простої робочий стіл займає ~0,2 % ЦП замість ~1,5 %.
- Карта кластерів блочного пристрою (`resources/js/os/blockdev.js`) не перераховується, якщо розміри файлів не змінилися
  (перейменування, переміщення, права), і пишеться в `localStorage` раз на 2 с, а не після кожної зміни (і негайно
  при закритті вкладки).

## Тестування

```powershell
php artisan test        # 116 тестів PHPUnit (763 перевірки)
npm run test:js         # 61 тест JavaScript: ядро Vikno OS, алгоритми лабораторії, клієнт файлової системи, блочний пристрій, встановлення програм, інсталятор веб-програм (ZIP, маніфест, частини, розпізнавання .exe), вікна, Панель керування й значки робочого столу
```

Основні Feature-тести: `CatalogTest`, `ApplicationTest`, `CabinetTest`, `AuthTest`, `Admin/ItemManagementTest`,
`Admin/StatisticsTest`, `DemoDataTest` (відповідність демонстраційних даних вимогам), а також тести Vikno OS
(`FileSystemTest`, `RestrictedModeTest`, `GuestSessionTest`, `AdminUsersTest`, `SettingsAndEventsTest`, `WebAppInstallerTest` —
інсталятор: встановлення для себе / для всіх, пісочниця й дескриптор, небезпечні пакети, заміна версії, квота, видалення).

| № | Сценарій перевірки | Тест |
|---|---|---|
| 1 | Головна з актуальними об’єктами | `CatalogTest::test_home_page_shows_upcoming_published_items_only` |
| 2 | У каталозі лише опубліковані | `CatalogTest::test_catalog_lists_only_published_items` |
| 3–4 | Пошук і категорія (разом із датами) | `CatalogTest::test_search_category_and_date_filters_work_together` |
| 5 | Новий користувач із роллю user | `AuthTest::test_registration_creates_user_with_role_user_and_opens_cabinet` |
| 6 | Вхід → особистий кабінет | `AuthTest::test_user_login_opens_cabinet_and_returns_to_intended_page` |
| 7–8 | Заявка створюється, дублікат — ні | `ApplicationTest::test_user_applies_once_and_duplicate_is_not_created` |
| 9 | Скасування звільняє місце | `ApplicationTest::test_cancel_frees_seat_and_reapply_reactivates_same_application` |
| 10 | Адміністратор → адмін-панель | `AuthTest::test_admin_login_opens_admin_panel_and_failed_attempt_is_logged` |
| 11, 14 | Створення з зображенням | `ItemManagementTest::test_admin_creates_item_with_image` |
| 12 | Публікація → у каталозі | `ItemManagementTest::test_publishing_and_archiving_controls_catalog_visibility` |
| 13 | Помилки валідації | `ItemManagementTest::test_invalid_data_is_rejected_with_message` та ін. |
| 15 | Статистика = дані БД | `StatisticsTest::test_statistics_match_database` |
| 16 | Адмінка для користувача — заборонено | `ItemManagementTest::test_guest_is_redirected_to_login_and_regular_user_is_forbidden` |
| 17 | Усі місця зайняті → блокування | `ApplicationTest::test_full_item_blocks_new_applications` |
| 18 | Неіснуючий об’єкт → 404 | `CatalogTest::test_missing_or_draft_item_returns_404` |

## Структура

```
app/Enums/                      ItemStatus, ApplicationStatus
app/Models/                     User, Category, Item, Application (+ Vikno OS: UserSetting, SystemEvent, FsNode)
app/Http/Controllers/           HomeController, ItemController, ApplicationController, CabinetController, AuthController
app/Http/Controllers/Admin/     Dashboard, Item (CRUD + статус), ItemApplication, Statistics, User
app/Http/Requests/              StoreItemRequest, UpdateItemRequest
app/Http/Middleware/            EnsureAdmin, EnsureAccountSession (+ Vikno OS: EnsureOsSession, EnsureOsPermission)
app/Policies/                   ApplicationPolicy
app/Support/                    Enrollment (заявки), FileSystem, OsSession, Permissions, WebPackage, WebApps, WebAppInstaller (інсталятор)
database/migrations, seeders    схема БД і демонстраційні дані (CatalogSeeder генерує зображення через GD)
resources/views/                layouts (site, admin, os), home, items, auth, cabinet, admin, components, errors
resources/css/app.css           Tailwind CSS (сайт); resources/css/os.css — теми Vikno OS
resources/js/site.js            клієнтські сценарії сайту; resources/js/os/ — Vikno OS (apps/installer.js, apps/webapp.js, sdk/vikno-sdk.js)
public/samples/apps/            приклади пакетів сторонніх програм для інсталятора
tests/Feature, tests/js         автоматизовані тести
```
