@extends('layouts.admin')

@section('title', 'Користувачі')

@section('admin')
    <h1 class="text-3xl font-bold tracking-tight text-slate-900">Користувачі</h1>
    <p class="mt-1 text-slate-600">Зареєстровані облікові записи та їхні заявки. Ролі змінюються в Налаштуваннях Vikno OS.</p>

    <div class="table-wrap mt-6">
        <table class="table">
            <thead>
                <tr>
                    <th scope="col">Ім’я</th>
                    <th scope="col">Email</th>
                    <th scope="col">Роль</th>
                    <th scope="col">Зареєстровано</th>
                    <th scope="col" class="text-right">Активних заявок</th>
                    <th scope="col" class="text-right">Скасованих</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
                @foreach ($users as $user)
                    <tr>
                        <td class="font-medium text-slate-900">{{ $user->name }}</td>
                        <td>{{ $user->email }}</td>
                        <td>
                            <span @class(['rounded-full px-2.5 py-0.5 text-xs font-semibold', 'bg-vikno-navy text-white' => $user->isAdmin(), 'bg-slate-100 text-slate-700' => ! $user->isAdmin()])>
                                {{ $user->isAdmin() ? 'Адміністратор' : 'Користувач' }}
                            </span>
                        </td>
                        <td class="whitespace-nowrap">{{ $user->created_at->isoFormat('D MMM YYYY') }}</td>
                        <td class="text-right tabular-nums">{{ $user->active_count }}</td>
                        <td class="text-right tabular-nums">{{ $user->cancelled_count }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    </div>
    <div class="mt-6">{{ $users->links() }}</div>
@endsection
