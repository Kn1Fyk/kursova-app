{{-- Кількість доступних місць: колір + текст (значення не передається лише кольором) --}}
@props(['item'])
@php
    $free = $item->availableSeats();
    $classes = match (true) {
        $free === 0 => 'bg-rose-100 text-rose-700',
        $free <= 3 => 'bg-amber-100 text-amber-800',
        default => 'bg-emerald-100 text-emerald-700',
    };
@endphp
<span {{ $attributes->class(['inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', $classes]) }}>
    {{ $free === 0 ? 'Місць немає' : $free.' з '.$item->capacity }}
</span>
