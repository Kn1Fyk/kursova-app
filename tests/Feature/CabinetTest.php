<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\Item;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Особистий кабінет: дані облікового запису й лише власні заявки. */
class CabinetTest extends TestCase
{
    use RefreshDatabase;

    public function test_cabinet_requires_login(): void
    {
        $this->get('/cabinet')->assertRedirect(route('login'));
    }

    public function test_cabinet_shows_profile_and_only_own_applications(): void
    {
        $user = User::factory()->create(['name' => 'Олена Коваль', 'email' => 'olena@vikno.test']);
        $mine = Item::factory()->create(['title' => 'Мій активний практикум']);
        $cancelled = Item::factory()->create(['title' => 'Мій скасований практикум']);
        $foreign = Item::factory()->create(['title' => 'Чужий практикум']);
        $active = Application::factory()->for($user)->for($mine)->create();
        Application::factory()->cancelled()->for($user)->for($cancelled)->create();
        Application::factory()->for($foreign)->create();

        $this->actingAs($user)->get('/cabinet')->assertOk()
            ->assertSee('Олена Коваль')->assertSee('olena@vikno.test')
            ->assertSee('Мій активний практикум')->assertSee('Мій скасований практикум')
            ->assertDontSee('Чужий практикум')
            ->assertSee('Активна')->assertSee('Скасована')
            ->assertSee(route('items.show', $mine))
            ->assertSee(route('applications.destroy', $active));
    }

    public function test_cabinet_shows_submission_date_not_cancellation_date(): void
    {
        $user = User::factory()->create();
        $item = Item::factory()->create();
        $submittedAt = now()->subDays(3)->setTime(10, 15);
        $cancelledAt = now()->subDays(2)->setTime(18, 40);
        $resubmittedAt = now()->subDay()->setTime(9, 5);
        $this->actingAs($user);

        $this->travelTo($submittedAt);
        $this->post(route('applications.store', $item))->assertRedirect();
        $this->travelTo($cancelledAt);
        $this->delete(route('applications.destroy', $user->applications()->sole()))->assertRedirect();

        $this->get('/cabinet')->assertOk()->assertSeeInOrder([
            'datetime="'.$submittedAt->toIso8601String().'"', 'скасовано', 'datetime="'.$cancelledAt->toIso8601String().'"',
        ], false);

        $this->travelTo($resubmittedAt);
        $this->post(route('applications.store', $item))->assertRedirect();

        $this->get('/cabinet')->assertOk()
            ->assertSeeInOrder([
                'datetime="'.$submittedAt->toIso8601String().'"', 'подано повторно', 'datetime="'.$resubmittedAt->toIso8601String().'"',
            ], false)
            ->assertDontSee('скасовано <time', false);
    }

    public function test_cabinet_shows_message_when_there_are_no_applications(): void
    {
        $this->actingAs(User::factory()->create())->get('/cabinet')
            ->assertOk()->assertSee('Ви ще не подавали заявок');
    }
}
