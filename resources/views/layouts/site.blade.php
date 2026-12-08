<!doctype html>
<html lang="uk" class="h-full scroll-smooth">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@hasSection('title')@yield('title') — @endif Vikno Academy</title>
    <meta name="description" content="Vikno Academy — практикуми з операційних систем: Linux, Windows, мобільні ОС і теорія ОС. Онлайн-запис і віртуальний стенд Vikno OS у браузері.">
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect x='1' y='2' width='14' height='12' fill='%23000080'/%3E%3Crect x='2' y='5' width='12' height='8' fill='%23fff'/%3E%3C/svg%3E">
    @vite(['resources/css/app.css', 'resources/js/site.js'])
</head>
<body class="flex min-h-full flex-col bg-slate-50 font-sans text-slate-800 antialiased">
    <a href="#main" class="sr-only z-50 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Перейти до вмісту</a>

    @include('partials.site-header')

    <main id="main" class="flex-1">
        @yield('hero')
        <div class="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <x-flash />
            @yield('content')
        </div>
    </main>

    @include('partials.site-footer')
</body>
</html>
