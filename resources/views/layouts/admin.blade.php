@extends('layouts.site')

@section('content')
    @php
        $link = fn (bool $active) => $active
            ? 'flex items-center gap-3 rounded-lg bg-vikno-navy px-3 py-2 text-sm font-semibold text-white'
            : 'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100';
        $sections = [
            ['admin.dashboard', 'admin.dashboard', 'Огляд', 'M3 12l9-9 9 9M5 10v10h14V10'],
            ['admin.items.index', 'admin.items.*', 'Практикуми', 'M4 6h16M4 12h16M4 18h10'],
            ['admin.items.create', null, 'Новий практикум', 'M12 5v14M5 12h14'],
            ['admin.statistics', 'admin.statistics', 'Статистика', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
            ['admin.users.index', 'admin.users.*', 'Користувачі', 'M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21a8 8 0 0116 0'],
        ];
    @endphp
    <div class="grid gap-6 lg:grid-cols-[230px_1fr]">
        <aside>
            <x-window title="Адмін-панель" accent="from-slate-800 to-slate-600" padding="p-2">
                <nav aria-label="Адміністративне меню" class="flex flex-col gap-1">
                    @foreach ($sections as [$route, $pattern, $label, $icon])
                        @php($active = $pattern ? request()->routeIs($pattern) && ! request()->routeIs('admin.items.create') : request()->routeIs($route))
                        <a href="{{ route($route) }}" class="{{ $link($active) }}">
                            <svg class="size-4 flex-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="{{ $icon }}"/></svg>
                            {{ $label }}
                        </a>
                    @endforeach
                    <a href="{{ route('desktop') }}" class="{{ $link(false) }}">
                        <x-logo class="size-4 flex-none" />
                        Журнал подій у Vikno OS
                    </a>
                </nav>
            </x-window>
        </aside>
        <div class="min-w-0">
            @yield('admin')
        </div>
    </div>
@endsection
