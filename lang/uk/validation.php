<?php

// Українські повідомлення для правил валідації, що використовуються в застосунку.
return [
    'after' => 'Поле «:attribute» має містити дату, пізнішу за :date.',
    'after_or_equal' => 'Поле «:attribute» має містити дату, не ранішу за :date.',
    'boolean' => 'Поле «:attribute» має бути true або false.',
    'confirmed' => 'Підтвердження поля «:attribute» не збігається.',
    'date' => 'Поле «:attribute» має містити коректну дату.',
    'email' => 'Поле «:attribute» має містити коректну адресу електронної пошти.',
    'enum' => 'Обране значення поля «:attribute» некоректне.',
    'exists' => 'Обране значення поля «:attribute» не існує.',
    'file' => 'Поле «:attribute» має бути файлом.',
    'image' => 'Поле «:attribute» має бути зображенням.',
    'in' => 'Обране значення поля «:attribute» некоректне.',
    'integer' => 'Поле «:attribute» має бути цілим числом.',
    'max' => [
        'file' => 'Файл «:attribute» не може бути більшим за :max КБ.',
        'numeric' => 'Поле «:attribute» не може бути більшим за :max.',
        'string' => 'Поле «:attribute» не може містити більше :max символів.',
    ],
    'mimetypes' => 'Поле «:attribute» має бути файлом типу: :values.',
    'mimes' => 'Поле «:attribute» має бути файлом типу: :values.',
    'min' => [
        'numeric' => 'Поле «:attribute» має бути не меншим за :min.',
        'string' => 'Поле «:attribute» має містити щонайменше :min символів.',
    ],
    'numeric' => 'Поле «:attribute» має бути числом.',
    'regex' => 'Поле «:attribute» має некоректний формат.',
    'required' => 'Поле «:attribute» є обов’язковим.',
    'string' => 'Поле «:attribute» має бути рядком.',
    'unique' => 'Таке значення поля «:attribute» уже зайняте.',
    'uploaded' => 'Не вдалося завантажити «:attribute».',

    'attributes' => [
        'name' => 'Ім’я',
        'email' => 'Email',
        'password' => 'Пароль',
        'role' => 'Роль',
        'theme' => 'Тема',
        'wallpaper' => 'Шпалери',
        'accent' => 'Колір',
        'icon_size' => 'Розмір значків',
        'show_seconds' => 'Секунди',
        'type' => 'Тип події',
        'message' => 'Повідомлення',
    ],
];
