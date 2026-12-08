@extends('layouts.os', ['theme' => $settings['theme'], 'wallpaper' => $settings['wallpaper']])

@section('title', 'Vikno OS — робочий стіл')
@section('body-class', 'os-body')

@section('body')
    <div id="desktop" class="os-root" style="--accent: {{ $settings['accent'] }}" data-icons="{{ $settings['icon_size'] }}"></div>
    <noscript><p class="noscript">Для роботи Vikno OS увімкніть JavaScript.</p></noscript>
    <script type="application/json" id="os-boot">@json($boot)</script>
@endsection
