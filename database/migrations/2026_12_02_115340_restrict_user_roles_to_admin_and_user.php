<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * За завданням роль облікового запису — user або admin. «Гість» — це неавторизований відвідувач
     * (або гостьовий сеанс / гостьовий режим Vikno OS), а не значення в таблиці users.
     */
    public function up(): void
    {
        DB::table('users')->where('role', 'guest')->update(['role' => 'user']);

        Schema::table('users', function (Blueprint $table) {
            $table->enum('role', ['admin', 'user'])->default('user')->change();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->enum('role', ['admin', 'user', 'guest'])->default('user')->change();
        });
    }
};
