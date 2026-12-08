{{-- Статус практикуму (draft / published / archived) або заявки (active / cancelled) --}}
@props(['status'])
@php
    $classes = match ($status->value) {
        'published', 'active' => 'bg-emerald-50 text-emerald-700 ring-emerald-200',
        'archived' => 'bg-amber-50 text-amber-800 ring-amber-200',
        'cancelled' => 'bg-rose-50 text-rose-700 ring-rose-200',
        default => 'bg-slate-100 text-slate-700 ring-slate-300',
    };
@endphp
<span {{ $attributes->class(['inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset', $classes]) }}>{{ $status->label() }}</span>
