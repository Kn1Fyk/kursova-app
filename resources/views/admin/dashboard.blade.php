@extends('layouts.admin')

@section('title', 'Адміністративна панель')

@section('admin')
    <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
            <h1 class="text-3xl font-bold tracking-tight text-slate-900">Адміністративна панель</h1>
            <p class="mt-1 text-slate-600">Керування практикумами, перегляд заявок і статистики.</p>
        </div>
        <a href="{{ route('admin.items.create') }}" class="btn btn-primary">+ Новий практикум</a>
    </div>

    <div class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <x-stat-card label="Практикумів усього" :value="$counts['items']" :hint="$counts['drafts'].' чернеток · '.$counts['archived'].' в архіві'" />
        <x-stat-card label="Опубліковано" :value="$counts['published']" hint="Відкрити таблицю" :href="route('admin.items.index', ['status' => 'published'])" />
        <x-stat-card label="Активних заявок" :value="$counts['active']" hint="Статистика" :href="route('admin.statistics')" />
        <x-stat-card label="Зареєстрованих користувачів" :value="$counts['users']" hint="Список користувачів" :href="route('admin.users.index')" />
    </div>

    <div class="mt-8 grid gap-6 xl:grid-cols-2">
        <x-window title="Останні заявки" padding="p-0">
            @if ($latest->isEmpty())
                <p class="p-5 text-slate-600">Заявок ще немає.</p>
            @else
                <div class="overflow-x-auto">
                    <table class="table">
                        <thead><tr><th scope="col">Користувач</th><th scope="col">Практикум</th><th scope="col">Статус</th></tr></thead>
                        <tbody class="divide-y divide-slate-100">
                            @foreach ($latest as $application)
                                <tr>
                                    <td class="whitespace-nowrap">{{ $application->user->name }}<x-application-date :application="$application" format="D MMM, HH:mm" class="block text-xs text-slate-500" /></td>
                                    <td><a href="{{ route('admin.items.applications', $application->item) }}" class="hover:text-vikno-blue">{{ \Illuminate\Support\Str::limit($application->item->title, 48) }}</a></td>
                                    <td><x-status-badge :status="$application->status" /></td>
                                </tr>
                            @endforeach
                        </tbody>
                    </table>
                </div>
            @endif
        </x-window>

        <x-window title="Найближчі опубліковані практикуми" padding="p-0">
            @if ($soon->isEmpty())
                <p class="p-5 text-slate-600">Найближчих практикумів немає.</p>
            @else
                <ul class="divide-y divide-slate-100">
                    @foreach ($soon as $item)
                        <li class="flex items-center gap-3 px-5 py-3">
                            <div class="min-w-0 flex-1">
                                <a href="{{ route('admin.items.show', $item) }}" class="block truncate font-medium text-slate-900 hover:text-vikno-blue">{{ $item->title }}</a>
                                <p class="text-xs text-slate-500">{{ $item->starts_at->isoFormat('D MMMM, HH:mm') }} · заявок {{ $item->activeApplicationsCount() }} з {{ $item->capacity }}</p>
                            </div>
                            <x-seats-badge :item="$item" />
                        </li>
                    @endforeach
                </ul>
            @endif
        </x-window>
    </div>
@endsection
