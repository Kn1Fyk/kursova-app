@extends('layouts.admin')

@section('title', 'Редагування: '.$item->title)

@section('admin')
    <div class="mb-6">
        <a href="{{ route('admin.items.show', $item) }}" class="text-sm text-slate-500 hover:text-slate-800">← {{ $item->title }}</a>
        <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-900">Редагування практикуму</h1>
    </div>
    @include('admin.items._form')
@endsection
