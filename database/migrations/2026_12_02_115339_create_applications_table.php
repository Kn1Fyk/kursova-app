<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Заявки (записи на практикум). Пара user_id + item_id унікальна: повторне подання
     * після скасування активує наявну заявку, а не створює дублікат.
     */
    public function up(): void
    {
        Schema::create('applications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // Практикум із заявками фізично не видаляється (переводиться в архів) — гарантує й сама БД
            $table->foreignId('item_id')->constrained()->restrictOnDelete();
            $table->enum('status', ['active', 'cancelled'])->default('active');
            $table->timestamps();

            $table->unique(['user_id', 'item_id']);
            $table->index(['item_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('applications');
    }
};
