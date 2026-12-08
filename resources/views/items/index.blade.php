@extends('layouts.site')

@section('title', 'Каталог практикумів')

@section('content')
    <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
            <h1 class="text-3xl font-bold tracking-tight text-slate-900">Каталог практикумів</h1>
            <p class="mt-1 text-slate-600">
                Опубліковані практикуми з операційних систем.
                @if ($filtered) Знайдено: <strong>{{ $items->total() }}</strong>. @else Усього: <strong>{{ $items->total() }}</strong>. @endif
            </p>
        </div>
    </div>

    <form method="GET" action="{{ route('items.index') }}" role="search" class="mt-6 grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div class="sm:col-span-2">
            <label for="q" class="label">Пошук за назвою</label>
            <input id="q" name="q" type="search" value="{{ $filters['q'] }}" maxlength="100" placeholder="Напр., Linux або пам’ять" class="input">
        </div>
        <div class="sm:col-span-2">
            <label for="category" class="label">Категорія</label>
            <select id="category" name="category" class="input">
                <option value="">Усі категорії</option>
                @foreach ($categories as $category)
                    <option value="{{ $category->slug }}" @selected($filters['category'] === $category->slug)>{{ $category->name }}</option>
                @endforeach
            </select>
        </div>
        <div>
            <label for="from" class="label">Початок від</label>
            <input id="from" name="from" type="date" value="{{ $filters['from'] }}" class="input">
        </div>
        <div>
            <label for="to" class="label">Початок до</label>
            <input id="to" name="to" type="date" value="{{ $filters['to'] }}" class="input">
        </div>
        <div class="flex flex-wrap justify-end gap-2 sm:col-span-2 lg:col-span-6">
            @if ($filtered)
                <a href="{{ route('items.index') }}" class="btn btn-secondary">Скинути фільтри</a>
            @endif
            <button type="submit" class="btn btn-primary">Знайти</button>
        </div>
    </form>

    <nav aria-label="Швидкий вибір категорії" class="mt-4 flex flex-wrap gap-2">
        <a href="{{ route('items.index', array_filter([...$filters, 'category' => null])) }}"
           @class(['rounded-full px-3 py-1 text-sm font-medium', 'bg-vikno-navy text-white' => ! $filters['category'], 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100' => $filters['category']])>Усі</a>
        @foreach ($categories as $category)
            <a href="{{ route('items.index', array_filter([...$filters, 'category' => $category->slug])) }}"
               @class(['rounded-full px-3 py-1 text-sm font-medium', 'bg-vikno-navy text-white' => $filters['category'] === $category->slug, 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100' => $filters['category'] !== $category->slug])>{{ $category->name }}</a>
        @endforeach
    </nav>

    @if ($items->isEmpty())
        <x-window title="Нічого не знайдено" class="mt-8">
            <p class="text-slate-600">За вашим запитом практикумів не знайдено. Спробуйте змінити назву, категорію або діапазон дат.</p>
            <a href="{{ route('items.index') }}" class="btn btn-secondary mt-4">Скинути фільтри</a>
        </x-window>
    @else
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            @foreach ($items as $item)
                <x-item-card :item="$item" />
            @endforeach
        </div>
        <div class="mt-8">{{ $items->links() }}</div>
    @endif
@endsection
