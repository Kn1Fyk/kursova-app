{{-- Зображення практикуму або заглушка в кольорах категорії, якщо зображення не завантажено --}}
@props(['item'])
@if ($item->imageUrl())
    <img src="{{ $item->imageUrl() }}" alt="{{ $item->title }}" loading="lazy" {{ $attributes }}>
@else
    <div role="img" aria-label="{{ $item->title }}" {{ $attributes->class(['grid place-items-center bg-linear-to-br', $item->category?->accentClasses() ?? 'from-slate-700 to-slate-500']) }}>
        <x-logo class="size-16 opacity-70" />
    </div>
@endif
