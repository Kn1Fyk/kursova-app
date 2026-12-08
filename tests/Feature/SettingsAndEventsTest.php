<?php

namespace Tests\Feature;

use App\Models\SystemEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SettingsAndEventsTest extends TestCase
{
    use RefreshDatabase;

    private array $valid = ['theme' => 'minimal', 'wallpaper' => 'clouds', 'accent' => '#2563eb', 'icon_size' => 'large', 'show_seconds' => true];

    public function test_user_settings_are_saved_to_database_and_cookie(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/api/settings', $this->valid)
            ->assertOk()->assertJsonPath('storage', 'account')->assertCookie('vikno_theme', 'minimal', false);

        $this->assertDatabaseHas('user_settings', ['user_id' => $user->id, 'theme' => 'minimal', 'icon_size' => 'large', 'show_seconds' => true]);
        $this->getJson('/api/session')->assertJsonPath('settings.accent', '#2563eb');
    }

    public function test_partial_update_keeps_other_settings_and_logs_only_changed_keys(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/api/settings', $this->valid)->assertOk();
        $logged = SystemEvent::where('type', 'settings.updated')->count();

        $this->putJson('/api/settings', ['scheme' => 'brick', 'desktop_color' => '#400000'])
            ->assertOk()
            ->assertJsonPath('settings.theme', 'minimal')
            ->assertJsonPath('settings.scheme', 'brick');

        $this->assertDatabaseHas('user_settings', [
            'user_id' => $user->id, 'theme' => 'minimal', 'accent' => '#2563eb', 'scheme' => 'brick', 'desktop_color' => '#400000',
        ]);
        $this->assertSame($logged + 1, SystemEvent::where('type', 'settings.updated')->count());
        $this->assertDatabaseHas('system_events', ['type' => 'settings.updated', 'message' => 'Змінено налаштування: desktop_color, scheme']);

        $this->putJson('/api/settings', ['scheme' => 'brick'])->assertOk();
        $this->assertSame($logged + 1, SystemEvent::where('type', 'settings.updated')->count(), 'без змін — без запису в журналі');
    }

    public function test_win95_preferences_are_returned_with_their_types(): void
    {
        $this->actingAs(User::factory()->create())->putJson('/api/settings', [
            'screensaver' => 'stars', 'screensaver_wait' => '10', 'drag_full_windows' => false, 'double_click_ms' => 300,
            'pointer_trails' => 4, 'taskbar_autohide' => true, 'clock_24h' => '0', 'timezone' => 'Asia/Tokyo', 'color_depth' => '256',
        ])->assertOk();

        $this->getJson('/api/session')
            ->assertJsonPath('settings.screensaver', 'stars')
            ->assertJsonPath('settings.screensaver_wait', 10)
            ->assertJsonPath('settings.drag_full_windows', false)
            ->assertJsonPath('settings.double_click_ms', 300)
            ->assertJsonPath('settings.pointer_trails', 4)
            ->assertJsonPath('settings.taskbar_autohide', true)
            ->assertJsonPath('settings.clock_24h', false)
            ->assertJsonPath('settings.timezone', 'Asia/Tokyo')
            ->assertJsonPath('settings.color_depth', '256')
            ->assertJsonPath('settings.show_clock', true);
    }

    public function test_guest_session_settings_are_merged_and_typed(): void
    {
        $this->post('/guest');
        $this->putJson('/api/settings', ['pointer_trails' => '3', 'window_animation' => '0'])->assertOk()->assertJsonPath('storage', 'session');
        $this->putJson('/api/settings', ['sound_scheme' => 'chimes', 'desktop_icons' => ['trash' => ['0', '4']]])->assertOk();

        $this->getJson('/api/session')
            ->assertJsonPath('settings.pointer_trails', 3)
            ->assertJsonPath('settings.window_animation', false)
            ->assertJsonPath('settings.sound_scheme', 'chimes')
            ->assertJsonPath('settings.desktop_icons', ['trash' => [0, 4]])
            ->assertJsonPath('settings.theme', 'retro');
    }

    public function test_desktop_icon_layout_is_saved_without_log_entry_and_can_be_reset(): void
    {
        $user = User::factory()->create();
        $layout = ['pc' => [0, 0], 'lnk-42' => [3, 5]];

        $this->actingAs($user)->putJson('/api/settings', ['desktop_icons' => $layout])
            ->assertOk()->assertJsonPath('settings.desktop_icons', $layout);
        $this->getJson('/api/session')->assertJsonPath('settings.desktop_icons', $layout)->assertJsonPath('settings.theme', 'retro');
        $this->assertDatabaseMissing('system_events', ['type' => 'settings.updated']);

        $this->putJson('/api/settings', ['desktop_icons' => null])->assertOk()->assertJsonPath('settings.desktop_icons', null);
        $this->assertNull($user->settings()->first()->desktop_icons);
    }

    public static function invalidDesktopLayouts(): array
    {
        return [
            'ідентифікатор із символами' => [['pc!' => [0, 0]], 'desktop_icons', 'Невідомий значок робочого столу.'],
            'список замість об’єкта' => [[[0, 0]], 'desktop_icons', 'Невідомий значок робочого столу.'],
            'три координати' => [['pc' => [0, 0, 1]], 'desktop_icons.pc', 'Позиція значка — пара [стовпчик, рядок].'],
            'координати з ключами' => [['pc' => ['x' => 0, 'y' => 1]], 'desktop_icons.pc', 'Позиція значка — пара [стовпчик, рядок].'],
            'рядок поза сіткою' => [['pc' => [0, 100]], 'desktop_icons.pc.1', 'Стовпчик і рядок значка — цілі числа від 0 до 99.'],
            'дробовий стовпчик' => [['pc' => [1.5, 0]], 'desktop_icons.pc.0', 'Стовпчик і рядок значка — цілі числа від 0 до 99.'],
        ];
    }

    #[DataProvider('invalidDesktopLayouts')]
    public function test_invalid_desktop_layout_is_rejected_with_message(array $layout, string $errorKey, string $message): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)
            ->putJson('/api/settings', ['desktop_icons' => $layout])
            ->assertUnprocessable()->assertJsonValidationErrors([$errorKey => $message]);

        $this->assertDatabaseMissing('user_settings', ['user_id' => $user->id]);
    }

    public static function invalidSettings(): array
    {
        return [
            'невідома тема' => ['theme', 'windows-xp'],
            'невідомі шпалери' => ['wallpaper', 'matrix'],
            'колір без #' => ['accent', '2563eb'],
            'колір з літерою g' => ['accent', '#25g3eb'],
            'розмір значків' => ['icon_size', 'huge'],
            'секунди не boolean' => ['show_seconds', 'так'],
            'розмір шрифту' => ['font_size', 'huge'],
            'кольоровість' => ['color_depth', '24'],
            'ефект не boolean' => ['drag_full_windows', 'інколи'],
        ];
    }

    #[DataProvider('invalidSettings')]
    public function test_settings_validation(string $field, mixed $value): void
    {
        $this->actingAs(User::factory()->create())
            ->putJson('/api/settings', [$field => $value] + $this->valid)
            ->assertUnprocessable()->assertJsonValidationErrors($field);
    }

    public static function invalidPreferences(): array
    {
        return [
            'візерунок' => ['pattern', 'stripes', 'Невідомий візерунок.'],
            'колір робочого столу' => ['desktop_color', 'teal', 'Колір робочого столу має бути у форматі #RRGGBB.'],
            'колірна схема' => ['scheme', 'matrix', 'Невідома колірна схема.'],
            'заставка' => ['screensaver', 'pipes', 'Невідома заставка.'],
            'інтервал заставки 0' => ['screensaver_wait', 0, 'Інтервал заставки — від 1 до 60 хвилин.'],
            'текст заставки 61 символ' => ['screensaver_text', str_repeat('я', 61), 'Текст біжучого рядка — до 60 символів.'],
            'подвійне клацання 50 мс' => ['double_click_ms', 50, 'Швидкість подвійного клацання — від 200 до 900 мс.'],
            'слід вказівника 9' => ['pointer_trails', 9, 'Слід вказівника — від 0 до 7.'],
            'часовий пояс' => ['timezone', 'Mars/Olympus', 'Невідомий часовий пояс.'],
            'звукова схема' => ['sound_scheme', 'jungle', 'Невідома звукова схема.'],
        ];
    }

    #[DataProvider('invalidPreferences')]
    public function test_partial_update_with_invalid_preference_is_rejected_with_message(string $field, mixed $value, string $message): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)
            ->putJson('/api/settings', [$field => $value])
            ->assertUnprocessable()->assertJsonValidationErrors([$field => $message]);

        $this->assertDatabaseMissing('user_settings', ['user_id' => $user->id]);
    }

    public function test_admin_event_log_with_filter_and_search(): void
    {
        $admin = User::factory()->admin()->create(['name' => 'Адмін']);
        SystemEvent::log('fs.deleted', 'У кошик: C:\\Документи\\a.txt', $admin);
        SystemEvent::log('auth.login', 'Вхід у систему', $admin);
        SystemEvent::log('fs.denied', 'Відмовлено: видалення «b.txt»', actor: 'Гість');

        $this->actingAs($admin)->getJson('/api/events')->assertOk()
            ->assertJsonPath('meta.total', 3)->assertJsonPath('stats24h.fs', 2)->assertJsonPath('stats24h.auth', 1);
        $this->getJson('/api/events?group=fs')->assertJsonPath('meta.total', 2);
        $this->getJson('/api/events?q=Гість')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.type', 'fs.denied');
        $this->getJson('/api/events?group=hack')->assertUnprocessable();
    }

    public function test_sessions_endpoint_is_admin_only(): void
    {
        $this->actingAs(User::factory()->create())->getJson('/api/sessions')->assertForbidden();
        $this->actingAs(User::factory()->admin()->create())->getJson('/api/sessions')->assertOk()->assertJsonPath('driver', 'array');
    }
}
