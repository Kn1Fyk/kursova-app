@extends('layouts.site')

@section('title', $item->title)

@section('content')
    @php
        $reason = $item->closedReason();
        $duration = $item->starts_at->diff($item->ends_at);
    @endphp

    <nav aria-label="Навігаційний ланцюжок" class="mb-6 flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
        <a href="{{ route('items.index') }}" class="hover:text-slate-800">Каталог</a>
        <span aria-hidden="true">/</span>
        <a href="{{ route('items.index', ['category' => $item->category->slug]) }}" class="hover:text-slate-800">{{ $item->category->name }}</a>
        <span aria-hidden="true">/</span>
        <span class="truncate text-slate-700">{{ $item->title }}</span>
    </nav>

    <div class="grid gap-8 lg:grid-cols-[1fr_380px]">
        <article class="min-w-0">
            <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <div class="flex items-center gap-2 bg-linear-to-r {{ $item->category->accentClasses() }} px-4 py-2 text-sm font-semibold text-white">
                    {{ $item->category->name }}
                    <span class="ml-auto flex gap-1.5" aria-hidden="true"><i class="size-2.5 rounded-full bg-white/35"></i><i class="size-2.5 rounded-full bg-white/35"></i><i class="size-2.5 rounded-full bg-white/60"></i></span>
                </div>
                <x-item-image :item="$item" class="aspect-video w-full object-cover" />
            </div>

            <div class="mt-6 flex flex-wrap items-center gap-3">
                <x-status-badge :status="$item->status" />
                @if ($item->hasStarted())
                    <span class="text-sm text-slate-500">Практикум уже відбувся або триває</span>
                @endif
            </div>
            <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900">{{ $item->title }}</h1>

            <h2 class="mt-8 text-lg font-semibold text-slate-900">Опис</h2>
            <div class="mt-2 max-w-none space-y-3 leading-relaxed text-slate-700">{!! nl2br(e($item->description)) !!}</div>
        </article>

        <aside class="space-y-6">
            <x-window title="Інформація про практикум">
                <dl class="divide-y divide-slate-100 text-sm">
                    <div class="flex justify-between gap-4 py-2"><dt class="text-slate-500">Категорія</dt><dd class="text-right font-medium">{{ $item->category->name }}</dd></div>
                    <div class="flex justify-between gap-4 py-2"><dt class="text-slate-500">Початок</dt><dd class="text-right font-medium"><time datetime="{{ $item->starts_at->toIso8601String() }}">{{ $item->starts_at->isoFormat('D MMMM YYYY, HH:mm') }}</time></dd></div>
                    <div class="flex justify-between gap-4 py-2"><dt class="text-slate-500">Завершення</dt><dd class="text-right font-medium"><time datetime="{{ $item->ends_at->toIso8601String() }}">{{ $item->ends_at->isoFormat('D MMMM YYYY, HH:mm') }}</time></dd></div>
                    <div class="flex justify-between gap-4 py-2"><dt class="text-slate-500">Тривалість</dt><dd class="text-right font-medium">{{ $duration->d ? $duration->d.' дн. ' : '' }}{{ $duration->h }} год{{ $duration->i ? ' '.$duration->i.' хв' : '' }}</dd></div>
                    <div class="flex justify-between gap-4 py-2"><dt class="text-slate-500">Максимум місць</dt><dd class="font-medium">{{ $item->capacity }}</dd></div>
                    <div class="flex justify-between gap-4 py-2"><dt class="text-slate-500">Активних заявок</dt><dd class="font-medium">{{ $item->activeApplicationsCount() }}</dd></div>
                    <div class="flex items-center justify-between gap-4 py-2"><dt class="text-slate-500">Доступних місць</dt><dd><x-seats-badge :item="$item" class="text-sm" /></dd></div>
                </dl>
                <div class="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Зайнято {{ $item->occupancyPercent() }} % місць">
                    <div @class(['h-full rounded-full', 'bg-rose-500' => $item->isFull(), 'bg-vikno-blue' => ! $item->isFull()]) style="width: {{ $item->occupancyPercent() }}%"></div>
                </div>
            </x-window>

            <x-window title="Запис на практикум">
                @guest
                    @if ($reason)
                        <p class="text-sm text-slate-600">{{ $reason }}</p>
                    @else
                        <form method="POST" action="{{ route('applications.store', $item) }}">
                            @csrf
                            <button type="submit" class="btn btn-primary w-full">Записатися</button>
                        </form>
                        <p class="mt-2 text-xs text-slate-500">Щоб подати заявку, потрібно <a href="{{ route('login') }}" class="link">увійти</a> або <a href="{{ route('register') }}" class="link">зареєструватися</a>. Після входу ви повернетеся на цю сторінку.</p>
                    @endif
                @else
                    @if ($restricted)
                        <p class="text-sm text-amber-800">У Vikno OS увімкнено гостьовий режим — подання заявок від імені облікового запису тимчасово заблоковано.</p>
                    @elseif ($application?->isActive())
                        <div class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                            <p class="font-semibold">Ви записані на цей практикум.</p>
                            <p>Заявку подано {{ $application->updated_at->isoFormat('D MMMM YYYY, HH:mm') }}.</p>
                        </div>
                        <form method="POST" action="{{ route('applications.destroy', $application) }}" class="mt-3"
                              data-confirm="Скасувати заявку на «{{ $item->title }}»? Місце звільниться для інших.">
                            @csrf
                            @method('DELETE')
                            <button type="submit" class="btn btn-danger w-full">Скасувати заявку</button>
                        </form>
                    @elseif ($reason)
                        <p class="text-sm text-slate-600">{{ $reason }}</p>
                        @if ($application)
                            <p class="mt-2 text-xs text-slate-500">Вашу заявку скасовано.</p>
                        @endif
                    @else
                        @if ($application)
                            <p class="mb-3 text-sm text-slate-600">Вашу попередню заявку скасовано. Повторне подання активує її знову.</p>
                        @endif
                        <form method="POST" action="{{ route('applications.store', $item) }}">
                            @csrf
                            <button type="submit" class="btn btn-primary w-full">{{ $application ? 'Записатися знову' : 'Записатися' }}</button>
                        </form>
                    @endif
                    <a href="{{ route('cabinet') }}" class="btn btn-ghost mt-2 w-full">Мої заявки</a>
                @endguest
            </x-window>

            @if ($isAdmin)
                <x-window title="Адміністратор" accent="from-slate-800 to-slate-600">
                    <div class="flex flex-wrap gap-2">
                        <a href="{{ route('admin.items.edit', $item) }}" class="btn btn-secondary btn-sm">Редагувати</a>
                        <a href="{{ route('admin.items.applications', $item) }}" class="btn btn-secondary btn-sm">Заявки ({{ $item->activeApplicationsCount() }})</a>
                    </div>
                </x-window>
            @endif
        </aside>
    </div>

    @if ($related->isNotEmpty())
        <section class="mt-14" aria-labelledby="related-title">
            <h2 id="related-title" class="text-xl font-bold text-slate-900">Інші практикуми категорії «{{ $item->category->name }}»</h2>
            <div class="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                @foreach ($related as $other)
                    <x-item-card :item="$other" />
                @endforeach
            </div>
        </section>
    @endif
@endsection
