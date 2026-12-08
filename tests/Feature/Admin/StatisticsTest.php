<?php

namespace Tests\Feature\Admin;

use App\Models\Application;
use App\Models\Item;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Сценарій 15: статистика відповідає даним БД; перегляд заявок на конкретний практикум. */
class StatisticsTest extends TestCase
{
    use RefreshDatabase;

    public function test_statistics_match_database(): void
    {
        $admin = User::factory()->admin()->create();
        $students = User::factory()->count(3)->create();
        $popular = Item::factory()->for($admin, 'author')->capacity(3)->create(['title' => 'Найпопулярніший практикум']);
        $second = Item::factory()->for($admin, 'author')->create(['title' => 'Другий за популярністю']);
        Item::factory()->for($admin, 'author')->draft()->create(['title' => 'Чернетка без заявок']);
        foreach ($students as $student) {
            Application::factory()->for($student)->for($popular)->create();
        }
        Application::factory()->for($students[0])->for($second)->create();
        Application::factory()->cancelled()->for($students[1])->for($second)->create();

        $this->actingAs($admin)->get(route('admin.statistics'))->assertOk()
            ->assertViewHas('counts', fn (array $counts) => $counts === [
                'items' => 3, 'published' => 2, 'users' => 4, 'admins' => 1, 'active' => 4, 'cancelled' => 1,
            ])
            ->assertViewHas('top', fn (Collection $top) => $top->pluck('title')->take(2)->all() === ['Найпопулярніший практикум', 'Другий за популярністю']
                && $top->first()->activeApplicationsCount() === 3)
            ->assertViewHas('full', fn (Collection $full) => $full->pluck('title')->all() === ['Найпопулярніший практикум'])
            ->assertSeeInOrder(['Найпопулярніший практикум', 'Другий за популярністю']);
    }

    public function test_item_applications_page_lists_users_dates_and_statuses(): void
    {
        $admin = User::factory()->admin()->create();
        $item = Item::factory()->create();
        $tarasSubmitted = now()->subDays(4)->setTime(11, 0);
        $irynaSubmitted = now()->subDays(3)->setTime(12, 30);
        $irynaCancelled = now()->subDay()->setTime(8, 45);
        Application::factory()->for(User::factory()->create(['name' => 'Тарас Мельник']))->for($item)
            ->create(['created_at' => $tarasSubmitted, 'updated_at' => $tarasSubmitted]);
        Application::factory()->cancelled()->for(User::factory()->create(['name' => 'Ірина Павленко']))->for($item)
            ->create(['created_at' => $irynaSubmitted, 'updated_at' => $irynaCancelled]);
        Application::factory()->for(User::factory()->create(['name' => 'Заявка на інший практикум']))->create();

        $this->actingAs($admin)->get(route('admin.items.applications', $item))->assertOk()
            ->assertSeeInOrder([
                'Тарас Мельник', 'datetime="'.$tarasSubmitted->toIso8601String().'"', 'Активна',
                'Ірина Павленко', 'datetime="'.$irynaSubmitted->toIso8601String().'"',
                'скасовано', 'datetime="'.$irynaCancelled->toIso8601String().'"', 'Скасована',
            ], false)
            ->assertDontSee('Заявка на інший практикум');
    }

    public function test_users_page_shows_application_counts(): void
    {
        $admin = User::factory()->admin()->create();
        $user = User::factory()->create(['name' => 'Олена Коваль']);
        Application::factory()->count(2)->for($user)->create();

        $this->actingAs($admin)->get(route('admin.users.index'))->assertOk()
            ->assertSee('Олена Коваль')
            ->assertViewHas('users', fn ($users) => $users->firstWhere('id', $user->id)->active_count === 2);
    }
}
