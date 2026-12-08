<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'theme', 'wallpaper', 'accent', 'icon_size', 'show_seconds',
    'pattern', 'desktop_color', 'scheme', 'font_size', 'color_depth',
    'screensaver', 'screensaver_wait', 'screensaver_text', 'drag_full_windows', 'window_animation',
    'double_click_ms', 'pointer_trails', 'taskbar_autohide', 'show_clock', 'small_start_icons',
    'clock_24h', 'timezone', 'sound_scheme', 'desktop_icons',
])]
class UserSetting extends Model
{
    public const THEMES = [
        'retro' => 'Ретро 95',
        'minimal' => 'Мінімалізм (світла)',
        'minimal-dark' => 'Мінімалізм (темна)',
    ];

    public const WALLPAPERS = [
        'teal' => 'Без шпалер (колір робочого столу)',
        'clouds' => 'Хмари',
        'grid' => 'Неонова сітка',
        'sunset' => 'Захід сонця',
        'mono' => 'Монохром',
    ];

    /** Візерунки 8×8 пікселів поверх робочого столу (бітові маски — у resources/js/os/lib/appearance.js). */
    public const PATTERNS = [
        'none' => '(Немає)',
        'checker' => 'Шахівниця',
        'bricks' => 'Цегла',
        'diagonal' => 'Діагоналі',
        'grid' => 'Сітка',
        'dots' => 'Крапки',
        'weave' => 'Плетіння',
        'waves' => 'Хвилі',
        'zigzag' => 'Ялинка',
        'windows' => 'Віконця',
    ];

    /** Колірні схеми теми «Ретро 95» (кольори — у resources/js/os/lib/appearance.js). */
    public const SCHEMES = [
        'standard' => 'Стандартна Vikno',
        'brick' => 'Цегла',
        'desert' => 'Пустеля',
        'eggplant' => 'Баклажан',
        'contrast' => 'Висока контрастність (чорна)',
        'lilac' => 'Бузок',
        'rainy' => 'Дощовий день',
        'rose' => 'Троянда',
        'slate' => 'Шифер',
        'spruce' => 'Ялина',
        'storm' => 'Гроза',
        'wheat' => 'Пшениця',
    ];

    public const SCREENSAVERS = [
        'none' => '(Немає)',
        'blank' => 'Порожній екран',
        'stars' => 'Зоряне небо',
        'flying' => 'Літаючі віконця',
        'lines' => 'Містичні лінії',
        'marquee' => 'Біжучий рядок',
    ];

    public const FONT_SIZES = [
        'normal' => 'Звичайний шрифт',
        'large' => 'Великий шрифт',
    ];

    public const COLOR_DEPTHS = [
        '16' => '16 кольорів',
        '256' => '256 кольорів',
        'true' => 'True Color (32 біти)',
    ];

    public const TIMEZONES = [
        'Europe/Kyiv' => 'Київ',
        'Europe/Warsaw' => 'Варшава',
        'Europe/Berlin' => 'Берлін, Париж',
        'Europe/London' => 'Лондон, Лісабон',
        'UTC' => 'Всесвітній координований час',
        'America/New_York' => 'Нью-Йорк',
        'America/Los_Angeles' => 'Лос-Анджелес',
        'Asia/Shanghai' => 'Пекін',
        'Asia/Tokyo' => 'Токіо',
        'Australia/Sydney' => 'Сідней',
    ];

    public const SOUND_SCHEMES = [
        'none' => 'Без звуків',
        'classic' => 'Класична Vikno',
        'chimes' => 'Дзвіночки',
    ];

    public const DEFAULTS = [
        'theme' => 'retro',
        'wallpaper' => 'teal',
        'accent' => '#000080',
        'icon_size' => 'medium',
        'show_seconds' => false,
        'pattern' => 'none',
        'desktop_color' => '#008080',
        'scheme' => 'standard',
        'font_size' => 'normal',
        'color_depth' => 'true',
        'screensaver' => 'none',
        'screensaver_wait' => 5,
        'screensaver_text' => 'Vikno OS',
        'drag_full_windows' => true,
        'window_animation' => true,
        'double_click_ms' => 500,
        'pointer_trails' => 0,
        'taskbar_autohide' => false,
        'show_clock' => true,
        'small_start_icons' => false,
        'clock_24h' => true,
        'timezone' => 'Europe/Kyiv',
        'sound_scheme' => 'none',
        'desktop_icons' => null,
    ];

    /** Поля-перемикачі (у сесії гостя зберігаються як справжні boolean). */
    public const BOOLEANS = ['show_seconds', 'drag_full_windows', 'window_animation', 'taskbar_autohide', 'show_clock', 'small_start_icons', 'clock_24h'];

    public const INTEGERS = ['screensaver_wait', 'double_click_ms', 'pointer_trails'];

    protected function casts(): array
    {
        return array_fill_keys(self::BOOLEANS, 'boolean') + array_fill_keys(self::INTEGERS, 'integer') + ['desktop_icons' => 'array'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
