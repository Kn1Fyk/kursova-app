{{--
    Дата подання заявки — created_at. updated_at означає останню зміну статусу, тому показується окремо:
    «скасовано …» для скасованої заявки і «подано повторно …» для знову активованої.
--}}
@props(['application', 'format' => 'D MMM YYYY, HH:mm'])
<span {{ $attributes }}>
    <time datetime="{{ $application->created_at->toIso8601String() }}">{{ $application->created_at->isoFormat($format) }}</time>
    @if (! $application->isActive())
        <span class="block text-xs text-slate-500">скасовано <time datetime="{{ $application->updated_at->toIso8601String() }}">{{ $application->updated_at->isoFormat($format) }}</time></span>
    @elseif ($application->wasResubmitted())
        <span class="block text-xs text-slate-500">подано повторно <time datetime="{{ $application->updated_at->toIso8601String() }}">{{ $application->updated_at->isoFormat($format) }}</time></span>
    @endif
</span>
