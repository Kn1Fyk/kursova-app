<?php

namespace Tests\Feature;

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\Item;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Сценарії 7–9 і 17: подання, повторне подання, скасування заявки, ліміт місць і заборонені стани практикуму. */
class ApplicationTest extends TestCase
{
    use RefreshDatabase;

    public function test_guest_cannot_apply_and_is_sent_to_login(): void
    {
        $item = Item::factory()->create();

        $this->post(route('applications.store', $item))->assertRedirect(route('login'));
        $this->assertDatabaseCount('applications', 0);
    }

    public function test_user_applies_once_and_duplicate_is_not_created(): void
    {
        $user = User::factory()->create();
        $item = Item::factory()->create(['title' => 'Linux з нуля']);

        $this->actingAs($user)->from(route('items.show', $item))->post(route('applications.store', $item))
            ->assertRedirect(route('items.show', $item))
            ->assertSessionHas('success', 'Ви записалися на практикум «Linux з нуля».');
        $this->assertDatabaseHas('applications', ['user_id' => $user->id, 'item_id' => $item->id, 'status' => 'active']);

        $this->post(route('applications.store', $item))->assertSessionHas('error', 'Ви вже записані на цей практикум.');
        $this->assertSame(1, Application::count());
        $this->assertDatabaseHas('system_events', ['type' => 'catalog.applied', 'user_id' => $user->id]);
    }

    public function test_control_example_twenty_seats_and_fifteen_applications(): void
    {
        $item = Item::factory()->capacity(20)->create();
        Application::factory()->count(15)->for($item)->create();

        $this->get(route('items.show', $item))->assertSee('5 з 20');
        $this->actingAs(User::factory()->create())->post(route('applications.store', $item))->assertSessionHas('success');
        $this->get(route('items.show', $item))->assertSee('4 з 20');
        $this->assertSame(4, $item->fresh()->availableSeats());
    }

    public function test_cancel_frees_seat_and_reapply_reactivates_same_application(): void
    {
        $user = User::factory()->create();
        $item = Item::factory()->capacity(1)->create();

        $this->actingAs($user)->post(route('applications.store', $item));
        $application = Application::sole();
        $this->assertTrue($item->fresh()->isFull());

        $this->delete(route('applications.destroy', $application))->assertSessionHas('success');
        $this->assertSame(ApplicationStatus::Cancelled, $application->fresh()->status);
        $this->assertSame(1, $item->fresh()->availableSeats());
        $this->delete(route('applications.destroy', $application))->assertSessionHas('error', 'Цю заявку вже скасовано.');

        $this->post(route('applications.store', $item))->assertSessionHas('success');
        $this->assertSame(1, Application::count(), 'повторне подання не створює дублікат');
        $this->assertSame(ApplicationStatus::Active, $application->fresh()->status);
    }

    public function test_full_item_blocks_new_applications(): void
    {
        $item = Item::factory()->capacity(2)->create();
        Application::factory()->count(2)->for($item)->create();
        Application::factory()->cancelled()->for($item)->create();

        $this->actingAs(User::factory()->create())->post(route('applications.store', $item))
            ->assertSessionHas('error', 'Усі місця вже зайняті.');
        $this->assertSame(2, $item->activeApplications()->count());
    }

    /** @return array<string, array{string, string}> */
    public static function closedItems(): array
    {
        return [
            'архівний' => ['archived', 'Практикум в архіві — запис закрито.'],
            'уже розпочався' => ['past', 'Практикум уже розпочався — запис закрито.'],
        ];
    }

    #[DataProvider('closedItems')]
    public function test_closed_item_rejects_applications(string $state, string $message): void
    {
        $item = Item::factory()->{$state}()->create();

        $this->actingAs(User::factory()->create())->post(route('applications.store', $item))->assertSessionHas('error', $message);
        $this->assertDatabaseCount('applications', 0);
    }

    public function test_draft_item_is_not_found_for_applications(): void
    {
        $item = Item::factory()->draft()->create();

        $this->actingAs(User::factory()->create())->post(route('applications.store', $item))->assertNotFound();
        $this->assertDatabaseCount('applications', 0);
    }

    public function test_user_cannot_cancel_someone_elses_application(): void
    {
        $foreign = Application::factory()->create();

        $this->actingAs(User::factory()->create())->delete(route('applications.destroy', $foreign))->assertNotFound();
        $this->assertSame(ApplicationStatus::Active, $foreign->fresh()->status);
    }

    public function test_vikno_guest_mode_blocks_account_actions(): void
    {
        $item = Item::factory()->create();

        $this->actingAs(User::factory()->create())->withSession(['os_restricted' => true])
            ->post(route('applications.store', $item))->assertForbidden();
        $this->get(route('cabinet'))->assertForbidden();
        $this->assertDatabaseCount('applications', 0);
    }
}
