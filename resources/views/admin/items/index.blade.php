@extends('layouts.admin')

@section('title', 'Практикуми — адміністрування')

@section('admin')
    <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
            <h1 class="text-3xl font-bold tracking-tight text-slate-900">Практикуми</h1>
            <p class="mt-1 text-slate-600">Усі практикуми, включно з чернетками й архівом. Записів: {{ $items->total() }}.</p>
        </div>
        <a href="{{ route('admin.items.create') }}" class="btn btn-primary">+ Новий практикум</a>
    </div>

    <form method="GET" action="{{ route('admin.items.index') }}" class="mt-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div class="min-w-48 flex-1">
            <label for="q" class="label">Пошук за назвою</label>
            <input id="q" name="q" type="search" value="{{ $search }}" class="input">
        </div>
        <div>
            <label for="status" class="label">Статус</label>
            <select id="status" name="status" class="input">
                <option value="">Усі статуси</option>
                @foreach (\App\Enums\ItemStatus::cases() as $option)
                    <option value="{{ $option->value }}" @selected($status === $option)>{{ $option->label() }}</option>
                @endforeach
            </select>
        </div>
        <button type="submit" class="btn btn-secondary">Застосувати</button>
        @if ($search || $status)
            <a href="{{ route('admin.items.index') }}" class="btn btn-ghost">Скинути</a>
        @endif
    </form>

    <div class="table-wrap mt-6">
        <table class="table">
            <thead>
                <tr>
                    <th scope="col">Практикум</th>
                    <th scope="col">Початок</th>
                    <th scope="col">Заявки / місця</th>
                    <th scope="col">Статус</th>
                    <th scope="col" class="text-right">Дії</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
                @forelse ($items as $item)
                    <tr>
                        <td class="min-w-64">
                            <a href="{{ route('admin.items.show', $item) }}" class="font-medium text-slate-900 hover:text-vikno-blue">{{ $item->title }}</a>
                            <p class="text-xs text-slate-500">#{{ $item->id }} · {{ $item->category->name }}</p>
                        </td>
                        <td class="whitespace-nowrap">{{ $item->starts_at->isoFormat('D MMM YYYY, HH:mm') }}</td>
                        <td class="whitespace-nowrap">
                            <a href="{{ route('admin.items.applications', $item) }}" class="hover:text-vikno-blue">{{ $item->activeApplicationsCount() }} / {{ $item->capacity }}</a>
                            @if ($item->isFull()) <span class="ml-1 text-xs font-semibold text-rose-600">заповнено</span> @endif
                        </td>
                        <td><x-status-badge :status="$item->status" /></td>
                        <td>
                            <div class="flex flex-wrap justify-end gap-1.5">
                                <a href="{{ route('admin.items.show', $item) }}" class="btn btn-ghost btn-sm">Переглянути</a>
                                <a href="{{ route('admin.items.edit', $item) }}" class="btn btn-secondary btn-sm">Редагувати</a>
                                @php($next = $item->status === \App\Enums\ItemStatus::Published ? \App\Enums\ItemStatus::Archived : \App\Enums\ItemStatus::Published)
                                <form method="POST" action="{{ route('admin.items.status', $item) }}">
                                    @csrf
                                    @method('PATCH')
                                    <input type="hidden" name="status" value="{{ $next->value }}">
                                    <button type="submit" class="btn btn-secondary btn-sm">{{ $next === \App\Enums\ItemStatus::Archived ? 'В архів' : 'Опублікувати' }}</button>
                                </form>
                                <form method="POST" action="{{ route('admin.items.destroy', $item) }}"
                                      data-confirm="Видалити «{{ $item->title }}»? {{ $item->applications_count ? 'На практикум є заявки — його буде переведено в архів, а не видалено.' : 'Дію не можна скасувати.' }}">
                                    @csrf
                                    @method('DELETE')
                                    <button type="submit" class="btn btn-danger btn-sm">Видалити</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="py-10 text-center text-slate-500">Практикумів не знайдено.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
    <div class="mt-6">{{ $items->links() }}</div>
@endsection
