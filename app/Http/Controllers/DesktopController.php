<?php

namespace App\Http\Controllers;

use App\Models\UserSetting;
use App\Support\FileSystem;
use App\Support\OsSession;
use App\Support\Permissions;
use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

class DesktopController extends Controller
{
    public function index(Request $request)
    {
        $session = OsSession::from($request);

        $boot = $session->toArray() + [
            'version' => config('app.os_version'),
            'laravel' => Application::VERSION,
            'php' => PHP_VERSION,
            'serverTime' => now()->toIso8601String(),
            'themes' => UserSetting::THEMES,
            'wallpapers' => UserSetting::WALLPAPERS,
            'patterns' => UserSetting::PATTERNS,
            'schemes' => UserSetting::SCHEMES,
            'screensavers' => UserSetting::SCREENSAVERS,
            'fontSizes' => UserSetting::FONT_SIZES,
            'colorDepths' => UserSetting::COLOR_DEPTHS,
            'timezones' => UserSetting::TIMEZONES,
            'soundSchemes' => UserSetting::SOUND_SCHEMES,
            'roleLabels' => Permissions::ROLE_LABELS,
            'accountRoles' => Permissions::ACCOUNT_ROLES,
            'permissionLabels' => Permissions::LABELS,
            'matrix' => Permissions::MATRIX,
            // Завантажувач читає boot.ini ще до монтування диска — як NTLDR читав його із завантажувального розділу
            'bootIni' => FileSystem::for($session)->bootIni(),
        ];

        return view('desktop', ['boot' => $boot, 'settings' => $session->settings()]);
    }
}
