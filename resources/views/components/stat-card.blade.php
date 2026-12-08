{{-- Інформаційна картка показника --}}
@props(['label', 'value', 'hint' => null, 'href' => null])
<div {{ $attributes->class(['rounded-xl border border-slate-200 bg-white p-5 shadow-sm']) }}>
    <p class="text-sm font-medium text-slate-500">{{ $label }}</p>
    <p class="mt-1 text-3xl font-bold tracking-tight text-slate-900">{{ $value }}</p>
    @if ($hint || $href)
        <p class="mt-1 text-xs text-slate-500">
            @if ($href)<a href="{{ $href }}" class="link">{{ $hint ?? 'Переглянути' }}</a>@else{{ $hint }}@endif
        </p>
    @endif
</div>
