<?php

namespace Tests\Feature;

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\Category;
use App\Models\Item;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Розділ 8 завдання: демонстраційні дані відтворюються сідерами й відповідають вимогам. */
class DemoDataTest extends TestCase
{
    use RefreshDatabase;

    public function test_seeders_create_required_demo_data_and_are_repeatable(): void
    {
        Storage::fake('public');
        $this->seed();

        $this->assertSame(1, User::where('role', 'admin')->count());
        $this->assertGreaterThanOrEqual(2, User::where('role', 'user')->count());
        $this->assertGreaterThanOrEqual(3, Category::count());
        $this->assertGreaterThanOrEqual(15, Item::count());
        $this->assertGreaterThanOrEqual(12, Item::published()->count());
        $this->assertGreaterThanOrEqual(10, Application::where('status', ApplicationStatus::Active)->count());
        $this->assertGreaterThanOrEqual(2, Application::where('status', ApplicationStatus::Cancelled)->count());
        $this->assertTrue(Item::published()->upcoming()->withActiveCount()->get()->contains->isFull(), 'є практикум, де всі місця зайняті');
        $this->assertGreaterThanOrEqual(3, Item::published()->upcoming()->count(), 'на головній є щонайменше три актуальні практикуми');

        // Контрольний приклад із завдання: 20 місць, 15 активних заявок → 5 вільних
        $docker = Item::where('title', 'like', 'Docker%')->withActiveCount()->firstOrFail();
        $this->assertSame([20, 15, 5], [$docker->capacity, $docker->activeApplicationsCount(), $docker->availableSeats()]);
        Storage::disk('public')->assertExists($docker->image_path);

        $counts = [User::count(), Item::count(), Application::count()];
        $this->seed();
        $this->assertSame($counts, [User::count(), Item::count(), Application::count()], 'повторний запуск не дублює дані');
    }
}
