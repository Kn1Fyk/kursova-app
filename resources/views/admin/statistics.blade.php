@extends('layouts.admin')

@section('title', 'Статистика')

@section('admin')
    <h1 class="text-3xl font-bold tracking-tight text-slate-900">Статистика</h1>
    <p class="mt-1 text-slate-600">Показники розраховуються запитами до бази даних під час відкриття сторінки.</p>

    <div class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <x-stat-card label="Усього практикумів" :value="$counts['items']" />
        <x-stat-card label="Опублікованих практикумів" :value="$counts['published']" />
        <x-stat-card label="Зареєстрованих користувачів" :value="$counts['users']" :hint="'з них адміністраторів: '.$counts['admins']" />
        <x-stat-card label="Активних заявок" :value="$counts['active']" :hint="'скасованих: '.$counts['cancelled']" />
    </div>

    <x-window title="П’ять практикумів з найбільшою кількістю активних заявок" padding="p-0" class="mt-8">
        <div class="overflow-x-auto">
            <table class="table">
                <thead>
                    <tr>
                        <th scope="col">#</th>
                        <th scope="col">Практикум</th>
                        <th scope="col">Статус</th>
                        <th scope="col" class="text-right">Активних заявок</th>
                        <th scope="col" class="w-56">Заповненість</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                    @forelse ($top as $item)
                        <tr>
                            <td class="font-semibold text-slate-500">{{ $loop->iteration }}</td>
                            <td class="min-w-60">
                                <a href="{{ route('admin.items.applications', $item) }}" class="font-medium text-slate-900 hover:text-vikno-blue">{{ $item->title }}</a>
                                <p class="text-xs text-slate-500">{{ $item->category->name }}</p>
                            </td>
                            <td><x-status-badge :status="$item->status" /></td>
                            <td class="text-right font-semibold tabular-nums">{{ $item->activeApplicationsCount() }} <span class="font-normal text-slate-500">з {{ $item->capacity }}</span></td>
                            <td>
                                <div class="flex items-center gap-2">
                                    <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                                        <div @class(['h-full rounded-full', 'bg-rose-500' => $item->isFull(), 'bg-vikno-blue' => ! $item->isFull()]) style="width: {{ $item->occupancyPercent() }}%"></div>
                                    </div>
                                    <span class="w-10 text-right text-xs tabular-nums text-slate-600">{{ $item->occupancyPercent() }} %</span>
                                </div>
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="5" class="py-10 text-center text-slate-500">Практикумів ще немає.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </x-window>

    <div class="mt-8 grid gap-6 xl:grid-cols-2">
        <x-window title="За категоріями" padding="p-0">
            <div class="overflow-x-auto">
                <table class="table">
                    <thead>
                        <tr>
                            <th scope="col">Категорія</th>
                            <th scope="col" class="text-right">Практикумів</th>
                            <th scope="col" class="text-right">Опубліковано</th>
                            <th scope="col" class="text-right">Активних заявок</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                        @foreach ($categories as $category)
                            <tr>
                                <td><span class="mr-2 inline-block h-3 w-1.5 rounded-sm bg-linear-to-b align-middle {{ $category->accentClasses() }}" aria-hidden="true"></span>{{ $category->name }}</td>
                                <td class="text-right tabular-nums">{{ $category->items_count }}</td>
                                <td class="text-right tabular-nums">{{ $category->published_count }}</td>
                                <td class="text-right font-semibold tabular-nums">{{ $category->active_count }}</td>
                            </tr>
                        @endforeach
                    </tbody>
                </table>
            </div>
        </x-window>

        <x-window title="Повністю заповнені практикуми" padding="p-0">
            @if ($full->isEmpty())
                <p class="p-5 text-slate-600">Усі опубліковані практикуми мають вільні місця.</p>
            @else
                <ul class="divide-y divide-slate-100">
                    @foreach ($full as $item)
                        <li class="flex items-center gap-3 px-5 py-3 text-sm">
                            <a href="{{ route('admin.items.applications', $item) }}" class="flex-1 font-medium text-slate-900 hover:text-vikno-blue">{{ $item->title }}</a>
                            <span class="tabular-nums text-slate-600">{{ $item->activeApplicationsCount() }} / {{ $item->capacity }}</span>
                            <x-seats-badge :item="$item" />
                        </li>
                    @endforeach
                </ul>
            @endif
        </x-window>
    </div>
@endsection
