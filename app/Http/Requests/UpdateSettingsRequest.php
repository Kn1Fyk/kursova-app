<?php

namespace App\Http\Requests;

use App\Models\UserSetting;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Зміна налаштувань Vikno OS. Можна надіслати лише частину полів — решта лишається без змін
 * (так зберігає кожна вкладка «Панелі керування»).
 */
class UpdateSettingsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // право settings.personalize перевіряє middleware os.can
    }

    public function rules(): array
    {
        $color = ['sometimes', 'required', 'regex:/^#[0-9a-fA-F]{6}$/'];
        $boolean = ['sometimes', 'required', 'boolean'];
        $oneOf = fn (array $options): array => ['sometimes', 'required', Rule::in(array_keys($options))];

        return [
            'theme' => $oneOf(UserSetting::THEMES),
            'wallpaper' => $oneOf(UserSetting::WALLPAPERS),
            'accent' => $color,
            'icon_size' => ['sometimes', 'required', Rule::in(['small', 'medium', 'large'])],
            'show_seconds' => $boolean,
            'pattern' => $oneOf(UserSetting::PATTERNS),
            'desktop_color' => $color,
            'scheme' => $oneOf(UserSetting::SCHEMES),
            'font_size' => $oneOf(UserSetting::FONT_SIZES),
            'color_depth' => $oneOf(UserSetting::COLOR_DEPTHS),
            'screensaver' => $oneOf(UserSetting::SCREENSAVERS),
            'screensaver_wait' => ['sometimes', 'required', 'integer', 'between:1,60'],
            'screensaver_text' => ['sometimes', 'required', 'string', 'max:60'],
            'drag_full_windows' => $boolean,
            'window_animation' => $boolean,
            'double_click_ms' => ['sometimes', 'required', 'integer', 'between:200,900'],
            'pointer_trails' => ['sometimes', 'required', 'integer', 'between:0,7'],
            'taskbar_autohide' => $boolean,
            'show_clock' => $boolean,
            'small_start_icons' => $boolean,
            'clock_24h' => $boolean,
            'timezone' => $oneOf(UserSetting::TIMEZONES),
            'sound_scheme' => $oneOf(UserSetting::SOUND_SCHEMES),
            // {"pc": [0, 0], "lnk-42": [1, 3]}: ідентифікатор значка → [стовпчик, рядок] сітки робочого столу
            'desktop_icons' => ['sometimes', 'nullable', 'array', 'max:100', function (string $attribute, mixed $value, Closure $fail): void {
                foreach (array_keys((array) $value) as $id) {
                    if (! is_string($id) || ! preg_match('/^[a-z][a-z0-9-]{0,39}$/', $id)) {
                        $fail('Невідомий значок робочого столу.');

                        return;
                    }
                }
            }],
            'desktop_icons.*' => ['list', 'size:2'],
            'desktop_icons.*.*' => ['integer', 'between:0,99'],
        ];
    }

    public function messages(): array
    {
        return [
            'theme.in' => 'Невідома тема оформлення.',
            'wallpaper.in' => 'Невідомі шпалери.',
            'accent.regex' => 'Колір має бути у форматі #RRGGBB.',
            'desktop_color.regex' => 'Колір робочого столу має бути у форматі #RRGGBB.',
            'icon_size.in' => 'Розмір значків: small, medium або large.',
            'pattern.in' => 'Невідомий візерунок.',
            'scheme.in' => 'Невідома колірна схема.',
            'screensaver.in' => 'Невідома заставка.',
            'screensaver_wait.between' => 'Інтервал заставки — від 1 до 60 хвилин.',
            'screensaver_text.max' => 'Текст біжучого рядка — до 60 символів.',
            'double_click_ms.between' => 'Швидкість подвійного клацання — від 200 до 900 мс.',
            'pointer_trails.between' => 'Слід вказівника — від 0 до 7.',
            'timezone.in' => 'Невідомий часовий пояс.',
            'sound_scheme.in' => 'Невідома звукова схема.',
            'desktop_icons.max' => 'Забагато значків на робочому столі.',
            'desktop_icons.*.list' => 'Позиція значка — пара [стовпчик, рядок].',
            'desktop_icons.*.size' => 'Позиція значка — пара [стовпчик, рядок].',
            'desktop_icons.*.*.integer' => 'Стовпчик і рядок значка — цілі числа від 0 до 99.',
            'desktop_icons.*.*.between' => 'Стовпчик і рядок значка — цілі числа від 0 до 99.',
        ];
    }

    /**
     * Нові налаштування: поточні + надіслані поля з правильними типами.
     *
     * @param  array<string, mixed>  $current
     * @return array<string, mixed>
     */
    public function merged(array $current): array
    {
        $settings = array_merge(UserSetting::DEFAULTS, $current, $this->validated());
        foreach (UserSetting::BOOLEANS as $key) {
            $settings[$key] = filter_var($settings[$key], FILTER_VALIDATE_BOOLEAN);
        }
        foreach (UserSetting::INTEGERS as $key) {
            $settings[$key] = (int) $settings[$key];
        }
        $settings['screensaver_text'] = trim((string) $settings['screensaver_text']) ?: UserSetting::DEFAULTS['screensaver_text'];
        // Порожнє розташування = «впорядкувати автоматично»
        $settings['desktop_icons'] = array_map(
            fn (array $cell): array => [(int) $cell[0], (int) $cell[1]],
            (array) $settings['desktop_icons'],
        ) ?: null;

        return array_intersect_key($settings, UserSetting::DEFAULTS);
    }
}
