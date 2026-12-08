@extends('layouts.admin')

@section('title', $item->title)

@section('admin')
    <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
            <a href="{{ route('admin.items.index') }}" class="text-sm text-slate-500 hover:text-slate-800">← Усі практикуми</a>
            <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-900">{{ $item->title }}</h1>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                <x-status-badge :status="$item->status" />
                <span>{{ $item->category->name }}</span>
                <span>· автор: {{ $item->author?->name ?? '—' }}</span>
                <span>· створено {{ $item->created_at->isoFormat('D MMM YYYY') }}</span>
            </div>
        </div>
        <div class="flex flex-wrap gap-2">
            @if ($item->status !== \App\Enums\ItemStatus::Draft)
                <a href="{{ route('items.show', $item) }}" class="btn btn-ghost">На сайті</a>
            @endif
            <a href="{{ route('admin.items.edit', $item) }}" class="btn btn-secondary">Редагувати</a>
            <a href="{{ route('admin.items.applications', $item) }}" class="btn btn-primary">Заявки ({{ $item->activeApplicationsCount() }})</a>
        </div>
    </div>

    <div class="mt-6 grid gap-6 xl:grid-cols-[1fr_340px]">
        <div class="space-y-6">
            <x-window title="Опис">
                <div class="space-y-3 leading-relaxed text-slate-700">{!! nl2br(e($item->description)) !!}</div>
            </x-window>
            <x-window title="Останні заявки" padding="p-0">
                @if ($latest->isEmpty())
                    <p class="p-5 text-slate-600">Заявок на цей практикум ще немає.</p>
                @else
                    <ul class="divide-y divide-slate-100">
                        @foreach ($latest as $application)
                            <li class="flex items-center gap-3 px-5 py-3 text-sm">
                                <span class="flex-1">{{ $application->user->name }} <x-application-date :application="$application" format="D MMM, HH:mm" class="block text-xs text-slate-500" /></span>
                                <x-status-badge :status="$application->status" />
                            </li>
                        @endforeach
                    </ul>
                @endif
            </x-window>
        </div>

        <div class="space-y-6">
            <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <x-item-image :item="$item" class="aspect-video w-full object-cover" />
            </div>
            <x-window title="Параметри">
                <dl class="divide-y divide-slate-100 text-sm">
                    <div class="flex justify-between gap-3 py-2"><dt class="text-slate-500">Початок</dt><dd class="text-right font-medium">{{ $item->starts_at->isoFormat('D MMMM YYYY, HH:mm') }}</dd></div>
                    <div class="flex justify-between gap-3 py-2"><dt class="text-slate-500">Завершення</dt><dd class="text-right font-medium">{{ $item->ends_at->isoFormat('D MMMM YYYY, HH:mm') }}</dd></div>
                    <div class="flex justify-between gap-3 py-2"><dt class="text-slate-500">Місць</dt><dd class="font-medium">{{ $item->capacity }}</dd></div>
                    <div class="flex justify-between gap-3 py-2"><dt class="text-slate-500">Активних заявок</dt><dd class="font-medium">{{ $item->activeApplicationsCount() }}</dd></div>
                    <div class="flex justify-between gap-3 py-2"><dt class="text-slate-500">Усього заявок</dt><dd class="font-medium">{{ $item->applications_count }}</dd></div>
                    <div class="flex items-center justify-between gap-3 py-2"><dt class="text-slate-500">Вільних місць</dt><dd><x-seats-badge :item="$item" /></dd></div>
                </dl>
            </x-window>
            <x-window title="Статус публікації">
                <div class="flex flex-wrap gap-2">
                    @foreach (\App\Enums\ItemStatus::cases() as $option)
                        @continue($option === $item->status)
                        <form method="POST" action="{{ route('admin.items.status', $item) }}">
                            @csrf
                            @method('PATCH')
                            <input type="hidden" name="status" value="{{ $option->value }}">
                            <button type="submit" class="btn btn-secondary btn-sm">{{ ['draft' => 'У чернетку', 'published' => 'Опублікувати', 'archived' => 'В архів'][$option->value] }}</button>
                        </form>
                    @endforeach
                </div>
                <form method="POST" action="{{ route('admin.items.destroy', $item) }}" class="mt-4 border-t border-slate-100 pt-4"
                      data-confirm="Видалити «{{ $item->title }}»? {{ $item->applications_count ? 'На практикум є заявки — його буде переведено в архів.' : 'Дію не можна скасувати.' }}">
                    @csrf
                    @method('DELETE')
                    <button type="submit" class="btn btn-danger btn-sm">Видалити практикум</button>
                    <p class="mt-2 text-xs text-slate-500">Практикум із заявками не видаляється фізично — він переводиться в архів.</p>
                </form>
            </x-window>
        </div>
    </div>
@endsection
