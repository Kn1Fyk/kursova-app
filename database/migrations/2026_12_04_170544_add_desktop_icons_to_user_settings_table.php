<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Розташування значків робочого столу: {"pc": [стовпчик, рядок], "lnk-42": [1, 3], …}.
     * null — значки впорядковано автоматично.
     */
    public function up(): void
    {
        Schema::table('user_settings', function (Blueprint $table) {
            $table->json('desktop_icons')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('user_settings', function (Blueprint $table) {
            $table->dropColumn('desktop_icons');
        });
    }
};
