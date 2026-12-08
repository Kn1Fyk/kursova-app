{{-- Картка практикуму в каталозі: зображення, назва, категорія, короткий опис, дата початку, вільні місця --}}
@props(['item'])
<article class="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
    <div class="flex items-center gap-2 bg-linear-to-r {{ $item->category->accentClasses() }} px-3 py-1.5 text-xs font-semibold text-white">
        <span class="truncate">{{ $item->category->name }}</span>
        @if ($item->hasStarted())
            <span class="rounded bg-black/25 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">відбувся</span>
        @endif
        <span class="ml-auto flex gap-1" aria-hidden="true">
            <i class="size-2 rounded-full bg-white/35"></i><i class="size-2 rounded-full bg-white/35"></i><i class="size-2 rounded-full bg-white/60"></i>
        </span>
    </div>
    <a href="{{ route('items.show', $item) }}" class="block aspect-video overflow-hidden bg-slate-200" tabindex="-1" aria-hidden="true">
        <x-item-image :item="$item" class="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
    </a>
    <div class="flex flex-1 flex-col gap-3 p-4">
        <h3 class="text-lg leading-snug font-semibold text-slate-900">
            <a href="{{ route('items.show', $item) }}" class="hover:text-vikno-blue">{{ $item->title }}</a>
        </h3>
        <p class="line-clamp-3 text-sm text-slate-600">{{ $item->excerpt() }}</p>
        <dl class="mt-auto grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-sm">
            <div>
                <dt class="text-xs tracking-wide text-slate-500 uppercase">Початок</dt>
                <dd class="font-medium text-slate-800"><time datetime="{{ $item->starts_at->toIso8601String() }}">{{ $item->starts_at->isoFormat('D MMM YYYY, HH:mm') }}</time></dd>
            </div>
            <div>
                <dt class="text-xs tracking-wide text-slate-500 uppercase">Вільних місць</dt>
                <dd class="mt-0.5"><x-seats-badge :item="$item" /></dd>
            </div>
        </dl>
        <a href="{{ route('items.show', $item) }}" class="btn btn-secondary w-full">Детальніше</a>
    </div>
</article>
