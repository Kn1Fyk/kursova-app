@extends('errors.layout')
@section('code', '403')
@section('message', 'Доступ заборонено.')
{{-- Повідомлення 403 формує сам застосунок (abort у middleware), тож його безпечно показати --}}
@if (isset($exception) && $exception->getMessage() !== '')
    @section('detail', $exception->getMessage())
@endif
