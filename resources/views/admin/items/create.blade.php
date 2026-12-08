@extends('layouts.admin')

@section('title', 'Новий практикум')

@section('admin')
    <h1 class="mb-6 text-3xl font-bold tracking-tight text-slate-900">Новий практикум</h1>
    @include('admin.items._form')
@endsection
