{{-- Панель у стилі вікна Vikno: «заголовок вікна» з градієнтом і кнопками керування --}}
@props(['title' => null, 'accent' => 'from-vikno-navy to-vikno-blue', 'padding' => 'p-5'])
<section {{ $attributes->class(['overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm']) }}>
    @if ($title)
        <header class="flex items-center gap-2 bg-linear-to-r {{ $accent }} px-4 py-2 text-sm font-semibold text-white">
            <h2 class="truncate">{{ $title }}</h2>
            <span class="ml-auto flex gap-1.5" aria-hidden="true">
                <i class="size-2.5 rounded-full bg-white/35"></i><i class="size-2.5 rounded-full bg-white/35"></i><i class="size-2.5 rounded-full bg-white/60"></i>
            </span>
        </header>
    @endif
    <div class="{{ $padding }}">{{ $slot }}</div>
</section>
