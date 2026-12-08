<?php

namespace Database\Factories;

use App\Enums\ItemStatus;
use App\Models\Category;
use App\Models\Item;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Item>
 */
class ItemFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $starts = now()->addDays(fake()->numberBetween(3, 60))->setTime(fake()->numberBetween(9, 17), 0);

        return [
            'category_id' => Category::factory(),
            'created_by' => User::factory()->admin(),
            'title' => 'Практикум: '.fake()->words(3, true),
            'description' => fake()->paragraph(4),
            'starts_at' => $starts,
            'ends_at' => $starts->copy()->addHours(3),
            'capacity' => 20,
            'status' => ItemStatus::Published,
        ];
    }

    public function draft(): static
    {
        return $this->state(fn () => ['status' => ItemStatus::Draft]);
    }

    public function archived(): static
    {
        return $this->state(fn () => ['status' => ItemStatus::Archived]);
    }

    /** Практикум, що вже розпочався. */
    public function past(): static
    {
        return $this->state(fn () => ['starts_at' => now()->subDays(2), 'ends_at' => now()->subDays(2)->addHours(3)]);
    }

    public function capacity(int $seats): static
    {
        return $this->state(fn () => ['capacity' => $seats]);
    }
}
