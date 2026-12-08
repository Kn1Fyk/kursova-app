@extends('layouts.site')

@section('title', 'Особистий кабінет')

@section('content')
    <h1 class="text-3xl font-bold tracking-tight text-slate-900">Особистий кабінет</h1>

    <div class="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <x-window title="Обліковий запис" class="self-start">
            <div class="flex items-center gap-4">
                <span class="grid size-14 flex-none place-items-center rounded-full bg-vikno-navy text-xl font-bold text-white" aria-hidden="true">{{ mb_substr($user->name, 0, 1) }}</span>
                <div class="min-w-0">
                    <p class="truncate text-lg font-semibold text-slate-900">{{ $user->name }}</p>
                    <p class="truncate text-sm text-slate-600">{{ $user->email }}</p>
                </div>
            </div>
            <dl class="mt-5 divide-y divide-slate-100 text-sm">
                <div class="flex justify-between py-2"><dt class="text-slate-500">Роль</dt><dd class="font-medium">{{ $user->isAdmin() ? 'Адміністратор' : 'Користувач' }}</dd></div>
                <div class="flex justify-between py-2"><dt class="text-slate-500">Зареєстровано</dt><dd class="font-medium">{{ $user->created_at->isoFormat('D MMMM YYYY') }}</dd></div>
                <div class="flex justify-between py-2"><dt class="text-slate-500">Активних заявок</dt><dd class="font-medium">{{ $activeCount }}</dd></div>
                <div class="flex justify-between py-2"><dt class="text-slate-500">Усього заявок</dt><dd class="font-medium">{{ $applications->count() }}</dd></div>
            </dl>
            <div class="mt-5 flex flex-wrap gap-2">
                <a href="{{ route('items.index') }}" class="btn btn-primary btn-sm">Каталог практикумів</a>
                <a href="{{ route('desktop') }}" class="btn btn-secondary btn-sm">Відкрити Vikno OS</a>
            </div>
        </x-window>

        <x-window title="Мої заявки" padding="p-0">
            @if ($applications->isEmpty())
                <div class="p-6">
                    <p class="text-slate-600">Ви ще не подавали заявок. Оберіть практикум у <a href="{{ route('items.index') }}" class="link">каталозі</a> і натисніть «Записатися».</p>
                </div>
            @else
                <div class="overflow-x-auto">
                    <table class="table">
                        <thead>
                            <tr>
                                <th scope="col">Практикум</th>
                                <th scope="col">Початок</th>
                                <th scope="col">Подано</th>
                                <th scope="col">Статус</th>
                                <th scope="col"><span class="sr-only">Дії</span></th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            @foreach ($applications as $application)
                                <tr>
                                    <td>
                                        <a href="{{ route('items.show', $application->item) }}" class="font-medium text-slate-900 hover:text-vikno-blue">{{ $application->item->title }}</a>
                                        <p class="text-xs text-slate-500">{{ $application->item->category->name }}
                                            @if ($application->item->status !== \App\Enums\ItemStatus::Published) · {{ $application->item->status->label() }} @endif
                                        </p>
                                    </td>
                                    <td class="whitespace-nowrap">{{ $application->item->starts_at->isoFormat('D MMM YYYY, HH:mm') }}</td>
                                    <td class="whitespace-nowrap"><x-application-date :application="$application" /></td>
                                    <td><x-status-badge :status="$application->status" /></td>
                                    <td class="text-right">
                                        @if ($application->isActive())
                                            <form method="POST" action="{{ route('applications.destroy', $application) }}"
                                                  data-confirm="Скасувати заявку на «{{ $application->item->title }}»?">
                                                @csrf
                                                @method('DELETE')
                                                <button type="submit" class="btn btn-danger btn-sm">Скасувати</button>
                                            </form>
                                        @endif
                                    </td>
                                </tr>
                            @endforeach
                        </tbody>
                    </table>
                </div>
            @endif
        </x-window>
    </div>
@endsection
