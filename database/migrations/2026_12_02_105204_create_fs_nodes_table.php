<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Файлова система Vikno OS на сервері: дерево вузлів (папки й файли) з власником
     * і правами доступу в стилі Unix (rwx для власника, користувачів і гостей + sticky-біт).
     */
    public function up(): void
    {
        Schema::create('fs_nodes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('parent_id')->nullable()->constrained('fs_nodes')->cascadeOnDelete();
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('guest_key', 40)->nullable()->index();
            $table->enum('type', ['dir', 'file']);
            $table->string('name', 64);
            $table->longText('content')->nullable();
            $table->unsignedInteger('size')->default(0);
            $table->unsignedSmallInteger('mode')->default(0o644);
            $table->boolean('system')->default(false);
            $table->boolean('home')->default(false);
            $table->unsignedBigInteger('trashed_from')->nullable();
            $table->foreignId('trashed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('trashed_at')->nullable();
            $table->timestamps();
            $table->index(['parent_id', 'name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fs_nodes');
    }
};
