<?php

namespace App\Support;

/**
 * Матриця прав Vikno OS. Права перевіряються на сервері (middleware os.can)
 * і передаються в інтерфейс, де за ними вмикаються/вимикаються дії.
 */
final class Permissions
{
    /** Ефективні ролі сеансу: guest — неавторизований гість Vikno OS або гостьовий режим облікового запису. */
    public const ROLES = ['admin', 'user', 'guest'];

    /** Ролі, які можна зберегти в users.role (за завданням — лише user або admin). */
    public const ACCOUNT_ROLES = ['admin', 'user'];

    public const ROLE_LABELS = [
        'admin' => 'Адміністратор',
        'user' => 'Користувач',
        'guest' => 'Гість',
    ];

    public const MATRIX = [
        'files.read' => ['admin', 'user', 'guest'],
        'files.write' => ['admin', 'user', 'guest'],
        'files.delete' => ['admin', 'user'],
        'files.chown' => ['admin'],
        'software.install' => ['admin', 'user'],
        'settings.personalize' => ['admin', 'user', 'guest'],
        'settings.save' => ['admin', 'user'],
        'users.manage' => ['admin'],
        'events.view' => ['admin'],
        'sessions.view' => ['admin'],
    ];

    public const LABELS = [
        'files.read' => 'Перегляд файлів',
        'files.write' => 'Створення та редагування файлів',
        'files.delete' => 'Видалення файлів і очищення кошика',
        'files.chown' => 'Зміна власника файлів (chown), обхід прав rwx (root)',
        'software.install' => 'Встановлення та видалення програм (для всіх — лише root)',
        'settings.personalize' => 'Зміна теми й шпалер',
        'settings.save' => 'Збереження налаштувань в обліковому записі',
        'users.manage' => 'Керування користувачами та ролями',
        'events.view' => 'Перегляд журналу подій',
        'sessions.view' => 'Перегляд активних сеансів',
    ];

    public static function allows(string $role, string $permission): bool
    {
        return in_array($role, self::MATRIX[$permission] ?? [], true);
    }

    /** @return array<string, bool> */
    public static function for(string $role): array
    {
        $result = [];
        foreach (self::MATRIX as $permission => $roles) {
            $result[$permission] = in_array($role, $roles, true);
        }

        return $result;
    }
}
