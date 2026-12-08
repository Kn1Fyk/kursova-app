<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Налаштування в дусі панелі керування Windows 95: екран (візерунок, колір робочого столу, схема, шрифт,
 * кольорова палітра, заставка), вікна (вміст під час перетягування, анімація), миша, панель задач, дата й час, звуки.
 */
return new class extends Migration
{
    /** @var list<string> */
    private array $columns = [
        'pattern', 'desktop_color', 'scheme', 'font_size', 'color_depth',
        'screensaver', 'screensaver_wait', 'screensaver_text',
        'drag_full_windows', 'window_animation',
        'double_click_ms', 'pointer_trails',
        'taskbar_autohide', 'show_clock', 'small_start_icons',
        'clock_24h', 'timezone', 'sound_scheme',
    ];

    public function up(): void
    {
        Schema::table('user_settings', function (Blueprint $table) {
            $table->string('pattern', 20)->default('none');
            $table->string('desktop_color', 7)->default('#008080');
            $table->string('scheme', 20)->default('standard');
            $table->enum('font_size', ['normal', 'large'])->default('normal');
            $table->enum('color_depth', ['16', '256', 'true'])->default('true');
            $table->string('screensaver', 20)->default('none');
            $table->unsignedTinyInteger('screensaver_wait')->default(5);
            $table->string('screensaver_text', 60)->default('Vikno OS');
            $table->boolean('drag_full_windows')->default(true);
            $table->boolean('window_animation')->default(true);
            $table->unsignedSmallInteger('double_click_ms')->default(500);
            $table->unsignedTinyInteger('pointer_trails')->default(0);
            $table->boolean('taskbar_autohide')->default(false);
            $table->boolean('show_clock')->default(true);
            $table->boolean('small_start_icons')->default(false);
            $table->boolean('clock_24h')->default(true);
            $table->string('timezone', 40)->default('Europe/Kyiv');
            $table->string('sound_scheme', 20)->default('none');
        });
    }

    public function down(): void
    {
        Schema::table('user_settings', function (Blueprint $table) {
            $table->dropColumn($this->columns);
        });
    }
};
