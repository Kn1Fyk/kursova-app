{{-- Повідомлення про успішне або неуспішне виконання операції (flash-дані сесії) --}}
@php
    $kinds = [
        'success' => ['border-emerald-200 bg-emerald-50 text-emerald-800', 'M5 13l4 4L19 7'],
        'warning' => ['border-amber-200 bg-amber-50 text-amber-900', 'M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z'],
        'error' => ['border-rose-200 bg-rose-50 text-rose-800', 'M6 18L18 6M6 6l12 12'],
    ];
@endphp
@foreach ($kinds as $key => [$classes, $path])
    @if (session($key))
        <div role="{{ $key === 'error' ? 'alert' : 'status' }}" class="mb-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm {{ $classes }}">
            <svg class="mt-0.5 size-5 flex-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="{{ $path }}"/></svg>
            <p>{{ session($key) }}</p>
        </div>
    @endif
@endforeach
