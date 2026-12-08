<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateSettingsRequest;
use App\Models\SystemEvent;
use App\Support\OsSession;

class SettingsController extends Controller
{
    public function update(UpdateSettingsRequest $request)
    {
        $session = OsSession::from($request);
        $before = $session->settings();
        $data = $request->merged($before);

        if ($session->can('settings.save') && $session->user()) {
            // settings() вище вже завантажив зв’язок — оновлюємо його, інакше відповідь віддала б старі значення
            $session->user()->setRelation('settings', $session->user()->settings()->updateOrCreate([], $data));
            $storage = 'account';
            $comparable = fn (mixed $value): string => is_array($value) ? json_encode($value) : (string) $value;
            // Перетягування значків — не подія журналу, інакше кожен рух ярлика засмічував би «Журнал подій»
            $changed = array_diff(
                array_keys(array_diff_assoc(array_map($comparable, $data), array_map($comparable, $before))),
                ['desktop_icons'],
            );
            if ($changed) {
                SystemEvent::log('settings.updated', 'Змінено налаштування: '.implode(', ', $changed), $session->user());
            }
        } else {
            // Гість і гостьовий режим: зміни діють лише до кінця сеансу
            $request->session()->put('os_settings', $data);
            $storage = 'session';
        }

        return response()->json(['storage' => $storage, 'settings' => OsSession::from($request)->settings()])
            ->withCookie(cookie()->forever('vikno_theme', $data['theme'], httpOnly: false));
    }
}
