@extends('layouts.admin')

@section('title', 'Заявки: '.$item->title)

@section('admin')
    <a href="{{ route('admin.items.show', $item) }}" class="text-sm text-slate-500 hover:text-slate-800">← {{ $item->title }}</a>
    <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-900">Заявки на практикум</h1>
    <p class="mt-1 text-slate-600">{{ $item->title }} · {{ $item->category->name }} · {{ $item->starts_at->isoFormat('D MMMM YYYY, HH:mm') }}</p>

    <div class="mt-6 grid gap-4 sm:grid-cols-3">
        <x-stat-card label="Активних заявок" :value="$item->activeApplicationsCount()" />
        <x-stat-card label="Місць" :value="$item->capacity" />
        <x-stat-card label="Вільних місць" :value="$item->availableSeats()" :hint="$item->isFull() ? 'Усі місця зайняті — нові заявки блокуються' : null" />
    </div>

    <div class="table-wrap mt-6">
        <table class="table">
            <thead>
                <tr>
                    <th scope="col">№</th>
                    <th scope="col">Користувач</th>
                    <th scope="col">Email</th>
                    <th scope="col">Подано</th>
                    <th scope="col">Статус</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
                @forelse ($applications as $application)
                    <tr>
                        <td class="text-slate-500">{{ $loop->iteration }}</td>
                        <td class="font-medium text-slate-900">{{ $application->user->name }}</td>
                        <td>{{ $application->user->email }}</td>
                        <td class="whitespace-nowrap"><x-application-date :application="$application" /></td>
                        <td><x-status-badge :status="$application->status" /></td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="py-10 text-center text-slate-500">На цей практикум ще ніхто не записався.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
@endsection
