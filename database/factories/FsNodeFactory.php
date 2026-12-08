<?php

namespace Database\Factories;

use App\Models\FsNode;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<FsNode>
 */
class FsNodeFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $content = fake()->sentence();

        return [
            'type' => 'file',
            'name' => fake()->unique()->word().'.txt',
            'content' => $content,
            'size' => strlen($content),
            'mode' => 0o644,
        ];
    }

    public function dir(): static
    {
        return $this->state(fn () => ['type' => 'dir', 'name' => fake()->unique()->word(), 'content' => null, 'size' => 0, 'mode' => 0o755]);
    }

    public function in(FsNode $parent): static
    {
        return $this->state(fn () => ['parent_id' => $parent->id]);
    }

    public function ownedBy(User $user): static
    {
        return $this->state(fn () => ['owner_id' => $user->id]);
    }
}
