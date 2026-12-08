<?php

namespace App\Http\Requests;

use App\Enums\ItemStatus;
use App\Models\Item;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Throwable;

/**
 * Редагування практикуму. Незмінену дату минулого практикуму зберегти можна (вимога «майбутня дата»
 * діє лише, якщо дату змінили), а місткість не може бути меншою за кількість активних заявок.
 */
class UpdateItemRequest extends FormRequest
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
            'starts_at' => ['required', 'date', ...($this->dateChanged('starts_at') ? ['after:now'] : [])],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'capacity' => ['required', 'integer', 'min:'.max(1, $this->activeCount()), 'max:10000'],
            'image' => StoreItemRequest::imageRules(),
            'remove_image' => ['boolean'],
            'status' => ['required', Rule::enum(ItemStatus::class), $this->draftRule()],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        $active = $this->activeCount();

        return array_merge(StoreItemRequest::sharedMessages(), [
            'starts_at.after' => 'Нова дата початку має бути в майбутньому (незмінену дату можна залишити).',
            'capacity.min' => $active > 0
                ? "Місткість не може бути меншою за кількість активних заявок ({$active})."
                : 'Кількість місць — ціле число від 1 до 10000.',
        ]);
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return StoreItemRequest::sharedAttributes();
    }

    private function item(): Item
    {
        return $this->route('item');
    }

    private function activeCount(): int
    {
        return $this->item()->activeApplications()->count();
    }

    /** Порівнюємо з точністю до хвилини — так значення передає поле datetime-local. */
    private function dateChanged(string $field): bool
    {
        try {
            return Carbon::parse((string) $this->input($field))->format('Y-m-d H:i') !== $this->item()->{$field}->format('Y-m-d H:i');
        } catch (Throwable) {
            return true;
        }
    }

    /** Практикум, на який уже подавали заявки, не можна повернути в чернетку — лише опублікувати чи архівувати. */
    private function draftRule(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) {
            $item = $this->item();
            if ($value === ItemStatus::Draft->value && $item->status !== ItemStatus::Draft && $item->applications()->exists()) {
                $fail('На практикум уже подавали заявки: його можна лише опублікувати або перевести в архів.');
            }
        };
    }
}
