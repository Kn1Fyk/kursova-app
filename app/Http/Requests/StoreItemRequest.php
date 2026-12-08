<?php

namespace App\Http\Requests;

use App\Enums\ItemStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Створення практикуму. Право перевіряє middleware admin на маршрутах /admin. */
class StoreItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'min:5', 'max:150'],
            'description' => ['required', 'string', 'min:20', 'max:5000'],
            'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
            'starts_at' => ['required', 'date', 'after:now'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'capacity' => ['required', 'integer', 'min:1', 'max:10000'],
            'image' => self::imageRules(),
            'status' => ['required', Rule::enum(ItemStatus::class)],
        ];
    }

    /** JPEG, PNG або WebP до 2 МБ; MIME-тип визначається за вмістом файлу на сервері. */
    public static function imageRules(): array
    {
        return ['nullable', 'file', 'image', 'mimetypes:image/jpeg,image/png,image/webp', 'max:2048'];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return array_merge(self::sharedMessages(), [
            'starts_at.after' => 'Дата початку нового практикуму має бути в майбутньому.',
        ]);
    }

    /** @return array<string, string> */
    public static function sharedMessages(): array
    {
        return [
            'title.min' => 'Назва має містити від 5 до 150 символів.',
            'title.max' => 'Назва має містити від 5 до 150 символів.',
            'description.min' => 'Опис має містити від 20 до 5000 символів.',
            'description.max' => 'Опис має містити від 20 до 5000 символів.',
            'category_id.exists' => 'Обраної категорії не існує.',
            'ends_at.after' => 'Дата завершення має бути пізніше за дату початку.',
            'capacity.min' => 'Кількість місць — ціле число від 1 до 10000.',
            'capacity.max' => 'Кількість місць — ціле число від 1 до 10000.',
            'capacity.integer' => 'Кількість місць — ціле число від 1 до 10000.',
            'image.image' => 'Зображення має бути у форматі JPEG, PNG або WebP.',
            'image.mimetypes' => 'Зображення має бути у форматі JPEG, PNG або WebP.',
            'image.max' => 'Розмір зображення — не більше 2 МБ.',
            'image.uploaded' => 'Не вдалося завантажити зображення (можливо, файл більший за 2 МБ).',
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return self::sharedAttributes();
    }

    /** @return array<string, string> */
    public static function sharedAttributes(): array
    {
        return [
            'title' => 'Назва', 'description' => 'Опис', 'category_id' => 'Категорія',
            'starts_at' => 'Дата початку', 'ends_at' => 'Дата завершення', 'capacity' => 'Кількість місць',
            'image' => 'Зображення', 'status' => 'Статус',
        ];
    }
}
