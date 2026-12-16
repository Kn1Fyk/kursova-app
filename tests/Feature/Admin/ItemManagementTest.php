<?php

namespace Tests\Feature\Admin;

use App\Enums\ItemStatus;
use App\Http\Requests\UpdateItemRequest;
use App\Models\Application;
use App\Models\Category;
use App\Models\Item;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Сценарії 10–14 і 16: доступ до адмін-панелі, CRUD, валідація, зображення, публікація, правила видалення. */
class ItemManagementTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        $this->admin = User::factory()->admin()->create();
        $this->category = Category::factory()->create();
    }

    public function test_guest_is_redirected_to_login_and_regular_user_is_forbidden(): void
    {
        $this->get('/admin')->assertRedirect(route('login'));
        $this->get('/admin/items/create')->assertRedirect(route('login'));

        $this->actingAs(User::factory()->create());
        $this->get('/admin')->assertForbidden()->assertSee('Доступ заборонено');
        $this->get(route('admin.statistics'))->assertForbidden();
        $this->post(route('admin.items.store'), $this->validData())->assertForbidden();
        $this->assertDatabaseCount('items', 0);
    }

    public function test_admin_pages_open(): void
    {
        $item = Item::factory()->create();
        $this->actingAs($this->admin);

        foreach (['admin.dashboard', 'admin.items.index', 'admin.items.create', 'admin.statistics', 'admin.users.index'] as $route) {
            $this->get(route($route))->assertOk();
        }
        foreach (['admin.items.show', 'admin.items.edit', 'admin.items.applications'] as $route) {
            $this->get(route($route, $item))->assertOk()->assertSee($item->title);
        }
    }

    public function test_admin_creates_item_with_image(): void
    {
        $this->actingAs($this->admin)->post(route('admin.items.store'), $this->validData([
            'title' => 'Linux з нуля: термінал',
            'image' => UploadedFile::fake()->image('cover.png', 1200, 675)->size(300),
        ]))->assertSessionHasNoErrors();

        $item = Item::sole();
        $this->assertSame($this->admin->id, $item->created_by);
        $this->assertSame(ItemStatus::Published, $item->status);
        Storage::disk('public')->assertExists($item->image_path);

        $this->get(route('admin.items.index'))->assertSee('Linux з нуля: термінал');
        $this->get(route('items.index'))->assertSee('storage/'.$item->image_path);
        $this->get(route('items.show', $item))->assertSee('storage/'.$item->image_path);
    }

    /** @return array<string, array{string, mixed, string}> */
    public static function invalidFields(): array
    {
        return [
            'коротка назва' => ['title', 'Lin', 'Назва має містити від 5 до 150 символів.'],
            'довга назва' => ['title', str_repeat('я', 151), 'Назва має містити від 5 до 150 символів.'],
            'короткий опис' => ['description', 'Замало тексту', 'Опис має містити від 20 до 5000 символів.'],
            'неіснуюча категорія' => ['category_id', 999999, 'Обраної категорії не існує.'],
            'нуль місць' => ['capacity', 0, 'Кількість місць — ціле число від 1 до 10000.'],
            'забагато місць' => ['capacity', 10001, 'Кількість місць — ціле число від 1 до 10000.'],
            'дробова кількість' => ['capacity', 2.5, 'Кількість місць — ціле число від 1 до 10000.'],
            'порожня назва' => ['title', '', 'Поле «Назва» є обов’язковим.'],
        ];
    }

    #[DataProvider('invalidFields')]
    public function test_invalid_data_is_rejected_with_message(string $field, mixed $value, string $message): void
    {
        $this->actingAs($this->admin)->from(route('admin.items.create'))
            ->post(route('admin.items.store'), $this->validData([$field => $value]))
            ->assertRedirect(route('admin.items.create'))
            ->assertSessionHasErrors([$field => $message]);
        $this->assertDatabaseCount('items', 0);
    }

    public function test_dates_must_be_in_future_and_end_after_start_and_input_is_kept(): void
    {
        $this->actingAs($this->admin)->from(route('admin.items.create'));

        $this->post(route('admin.items.store'), $this->validData(['starts_at' => now()->subDay()->format('Y-m-d\TH:i')]))
            ->assertSessionHasErrors(['starts_at' => 'Дата початку нового практикуму має бути в майбутньому.']);
        $this->post(route('admin.items.store'), $this->validData(['ends_at' => now()->addDays(2)->format('Y-m-d\TH:i')]))
            ->assertSessionHasErrors(['ends_at' => 'Дата завершення має бути пізніше за дату початку.']);
        $this->assertDatabaseCount('items', 0);

        // Як у браузері: після помилки форма відкривається знову з повідомленнями і введеними значеннями
        $this->followingRedirects()
            ->post(route('admin.items.store'), $this->validData(['ends_at' => now()->addDays(2)->format('Y-m-d\TH:i')]))
            ->assertOk()
            ->assertSee('Перевірте форму')
            ->assertSee('Дата завершення має бути пізніше за дату початку.')
            ->assertSee('value="Практикум з планування процесів"', false);
    }

    public function test_image_must_be_jpeg_png_or_webp_up_to_two_megabytes(): void
    {
        $this->actingAs($this->admin);

        $this->post(route('admin.items.store'), $this->validData(['image' => UploadedFile::fake()->image('big.jpg')->size(2049)]))
            ->assertSessionHasErrors(['image' => 'Розмір зображення — не більше 2 МБ.']);
        $this->post(route('admin.items.store'), $this->validData(['image' => UploadedFile::fake()->image('anim.gif')]))
            ->assertSessionHasErrors(['image' => 'Зображення має бути у форматі JPEG, PNG або WebP.']);
        $this->post(route('admin.items.store'), $this->validData(['image' => UploadedFile::fake()->create('script.php', 1, 'application/x-php')]))
            ->assertSessionHasErrors('image');
        $this->assertDatabaseCount('items', 0);
    }

    public function test_admin_updates_item_and_replaces_image(): void
    {
        $item = Item::factory()->create(['image_path' => UploadedFile::fake()->image('old.png')->store('items', 'public')]);
        $old = $item->image_path;

        $this->actingAs($this->admin)->put(route('admin.items.update', $item), $this->formData($item, [
            'title' => 'Оновлена назва практикуму',
            'image' => UploadedFile::fake()->image('new.webp'),
        ]))->assertRedirect(route('admin.items.show', $item))->assertSessionHas('success');

        $item->refresh();
        $this->assertSame('Оновлена назва практикуму', $item->title);
        $this->assertNotSame($old, $item->image_path);
        Storage::disk('public')->assertMissing($old);
        Storage::disk('public')->assertExists($item->image_path);
    }

    public function test_past_item_keeps_unchanged_dates_but_cannot_move_start_into_past(): void
    {
        $item = Item::factory()->past()->create();
        $this->actingAs($this->admin);

        $this->put(route('admin.items.update', $item), $this->formData($item, ['title' => 'Минулий практикум, нова назва']))
            ->assertSessionHasNoErrors();
        $this->assertSame('Минулий практикум, нова назва', $item->fresh()->title);

        $this->put(route('admin.items.update', $item), $this->formData($item, [
            'starts_at' => now()->subDays(5)->format('Y-m-d\TH:i'),
            'ends_at' => now()->subDays(5)->addHour()->format('Y-m-d\TH:i'),
        ]))->assertSessionHasErrors(['starts_at' => 'Нова дата початку має бути в майбутньому (незмінену дату можна залишити).']);
    }

    public function test_capacity_cannot_be_lower_than_active_applications(): void
    {
        $item = Item::factory()->capacity(10)->create();
        Application::factory()->count(4)->for($item)->create();
        Application::factory()->cancelled()->for($item)->create();
        $this->actingAs($this->admin);

        $this->put(route('admin.items.update', $item), $this->formData($item, ['capacity' => 3]))
            ->assertSessionHasErrors(['capacity' => 'Місткість не може бути меншою за кількість активних заявок (4).']);
        $this->put(route('admin.items.update', $item), $this->formData($item, ['capacity' => 4]))->assertSessionHasNoErrors();
        $this->assertSame(4, $item->fresh()->capacity);
    }

    public function test_publishing_and_archiving_controls_catalog_visibility(): void
    {
        $item = Item::factory()->draft()->create(['title' => 'Новий практикум про ядро']);
        $this->actingAs($this->admin);

        $inCatalog = fn () => $this->get(route('items.index'))->viewData('items')->contains('id', $item->id);

        $this->assertFalse($inCatalog());
        $this->patch(route('admin.items.status', $item), ['status' => 'published'])->assertSessionHas('success');
        $this->assertTrue($inCatalog());

        $this->patch(route('admin.items.status', $item), ['status' => 'archived'])->assertSessionHas('success');
        $this->assertFalse($inCatalog());

        Application::factory()->for($item)->create();
        $this->patch(route('admin.items.status', $item), ['status' => 'draft'])->assertSessionHas('error');
        $this->assertSame(ItemStatus::Archived, $item->fresh()->status);
    }

    public function test_item_does_not_return_to_draft_when_application_arrives_after_form_validation(): void
    {
        $item = Item::factory()->create();
        // Заявка надходить паралельним запитом: уже після перевірки форми, але до збереження практикуму
        $this->app->afterResolving(UpdateItemRequest::class, fn () => Application::factory()->for($item)->create());

        $this->actingAs($this->admin)->put(route('admin.items.update', $item), $this->formData($item, ['status' => 'draft']))
            ->assertSessionHasErrors(['status' => 'На практикум уже подавали заявки: його можна лише опублікувати або перевести в архів.']);
        $this->assertSame(ItemStatus::Published, $item->fresh()->status);
    }

    public function test_item_without_applications_is_deleted_and_with_applications_is_archived(): void
    {
        $free = Item::factory()->create(['image_path' => UploadedFile::fake()->image('free.png')->store('items', 'public')]);
        $busy = Item::factory()->create();
        Application::factory()->cancelled()->for($busy)->create();
        $this->actingAs($this->admin);

        $this->delete(route('admin.items.destroy', $free))->assertRedirect(route('admin.items.index'))->assertSessionHas('success');
        $this->assertModelMissing($free);
        Storage::disk('public')->assertMissing($free->image_path);

        $this->delete(route('admin.items.destroy', $busy))->assertSessionHas('warning');
        $this->assertModelExists($busy);
        $this->assertSame(ItemStatus::Archived, $busy->fresh()->status);

        $this->actingAs(User::factory()->create())->post(route('applications.store', $busy))
            ->assertSessionHas('error', 'Практикум в архіві — запис закрито.');
    }

    /** @param  array<string, mixed>  $overrides */
    private function validData(array $overrides = []): array
    {
        $starts = now()->addDays(3)->setTime(10, 0);

        return array_merge([
            'title' => 'Практикум з планування процесів',
            'description' => 'FCFS, SJF і Round Robin на практиці: діаграма Ганта та час очікування.',
            'category_id' => $this->category->id,
            'starts_at' => $starts->format('Y-m-d\TH:i'),
            'ends_at' => $starts->copy()->addHours(3)->format('Y-m-d\TH:i'),
            'capacity' => 25,
            'status' => 'published',
        ], $overrides);
    }

    /** Поточні значення практикуму у форматі форми редагування. */
    private function formData(Item $item, array $overrides = []): array
    {
        return array_merge([
            'title' => $item->title,
            'description' => $item->description,
            'category_id' => $item->category_id,
            'starts_at' => $item->starts_at->format('Y-m-d\TH:i'),
            'ends_at' => $item->ends_at->format('Y-m-d\TH:i'),
            'capacity' => $item->capacity,
            'status' => $item->status->value,
        ], $overrides);
    }
}
