<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\Category;
use App\Models\Item;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Pagination\LengthAwarePaginator;
use Tests\TestCase;

/** Сценарії 1–4 і 18: головна сторінка, каталог, пошук, фільтри, пагінація, детальна сторінка, 404. */
class CatalogTest extends TestCase
{
    use RefreshDatabase;

    public function test_home_page_shows_upcoming_published_items_only(): void
    {
        foreach (['Перший найближчий', 'Другий найближчий', 'Третій найближчий'] as $title) {
            Item::factory()->create(['title' => $title]);
        }
        Item::factory()->draft()->create(['title' => 'Прихована чернетка']);
        Item::factory()->past()->create(['title' => 'Минулий практикум']);
        Item::factory()->archived()->create(['title' => 'Архівний практикум']);

        $this->get('/')->assertOk()
            ->assertSee('Vikno Academy')
            ->assertSee('Практикуми з операційних систем')
            ->assertSee(route('items.index'))
            ->assertSee(route('login'))
            ->assertSee(route('register'))
            ->assertSee('Перший найближчий')->assertSee('Другий найближчий')->assertSee('Третій найближчий')
            ->assertDontSee('Прихована чернетка')->assertDontSee('Минулий практикум')->assertDontSee('Архівний практикум');
    }

    public function test_home_page_links_signed_in_user_to_cabinet(): void
    {
        $this->actingAs(User::factory()->create())->get('/')
            ->assertOk()->assertSee(route('cabinet'))->assertDontSee(route('register'));
    }

    public function test_catalog_lists_only_published_items(): void
    {
        Item::factory()->create(['title' => 'Опублікований практикум']);
        Item::factory()->past()->create(['title' => 'Опублікований, що вже відбувся']);
        Item::factory()->draft()->create(['title' => 'Прихована чернетка']);
        Item::factory()->archived()->create(['title' => 'Архівний запис']);

        $this->get('/items')->assertOk()
            ->assertSee('Опублікований практикум')->assertSee('Опублікований, що вже відбувся')
            ->assertDontSee('Прихована чернетка')->assertDontSee('Архівний запис')
            ->assertViewHas('items', fn (LengthAwarePaginator $items) => $items->total() === 2);
    }

    public function test_search_category_and_date_filters_work_together(): void
    {
        $linux = Category::factory()->create(['name' => 'Linux', 'slug' => 'linux']);
        $windows = Category::factory()->create(['name' => 'Windows', 'slug' => 'windows']);
        $make = fn (Category $category, string $title, int $days) => Item::factory()->for($category)->create([
            'title' => $title, 'starts_at' => now()->addDays($days), 'ends_at' => now()->addDays($days)->addHours(2),
        ]);
        $make($linux, 'Права доступу в Linux', 5);
        $make($linux, 'Bash для початківців', 40);
        $make($windows, 'Права доступу NTFS', 6);
        $titles = fn (string $query) => $this->get('/items?'.$query)->assertOk()->viewData('items')->pluck('title')->sort()->values()->all();

        $this->assertSame(['Права доступу NTFS', 'Права доступу в Linux'], $titles('q=Права'));
        $this->assertSame(['Bash для початківців', 'Права доступу в Linux'], $titles('category=linux'));
        $this->assertSame(['Права доступу в Linux'], $titles('q=Права&category=linux'));
        $this->assertSame(['Права доступу NTFS', 'Права доступу в Linux'], $titles('from='.now()->addDays(4)->toDateString().'&to='.now()->addDays(10)->toDateString()));
        $this->assertSame(['Bash для початківців'], $titles('category=linux&from='.now()->addDays(20)->toDateString()));

        $this->get('/items?q=неіснуючий')->assertOk()->assertSee('Нічого не знайдено')->assertSee('Скинути фільтри');
    }

    public function test_catalog_paginates_by_nine_and_keeps_filters_between_pages(): void
    {
        $theory = Category::factory()->create(['slug' => 'theory']);
        Item::factory()->count(11)->for($theory)->create();
        Item::factory()->count(2)->create();

        $this->get('/items?category=theory')
            ->assertViewHas('items', fn (LengthAwarePaginator $items) => $items->count() === 9 && $items->lastPage() === 2)
            ->assertSee('category=theory&amp;page=2', false);
        $this->get('/items?category=theory&page=2')
            ->assertViewHas('items', fn (LengthAwarePaginator $items) => $items->count() === 2);
    }

    public function test_item_page_shows_full_information_and_available_seats(): void
    {
        $item = Item::factory()->capacity(20)->create(['title' => 'Docker і контейнеризація', 'description' => 'Повний опис практикуму про контейнери й простори імен ядра.']);
        Application::factory()->count(15)->for($item)->create();

        $this->get(route('items.show', $item))->assertOk()
            ->assertSee('Docker і контейнеризація')
            ->assertSee('Повний опис практикуму про контейнери й простори імен ядра.')
            ->assertSee($item->category->name)
            ->assertSee($item->starts_at->isoFormat('D MMMM YYYY, HH:mm'))
            ->assertSee($item->ends_at->isoFormat('D MMMM YYYY, HH:mm'))
            ->assertSeeInOrder(['Максимум місць', '20', 'Активних заявок', '15', 'Доступних місць', '5 з 20']);
    }

    public function test_missing_or_draft_item_returns_404(): void
    {
        $this->get('/items/999999')->assertNotFound();

        $draft = Item::factory()->draft()->create();
        $this->get(route('items.show', $draft))->assertNotFound();
        $this->actingAs(User::factory()->admin()->create())->get(route('items.show', $draft))->assertOk();
    }

    public function test_archived_item_is_viewable_but_closed_for_applications(): void
    {
        $item = Item::factory()->archived()->create();

        $this->actingAs(User::factory()->create())->get(route('items.show', $item))->assertOk()
            ->assertSee('Практикум в архіві — запис закрито.')
            ->assertDontSee(route('applications.store', $item));
    }
}
