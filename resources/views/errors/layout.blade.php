<!doctype html>
<html lang="uk" class="h-full">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('code') — Vikno Academy</title>
    @vite(['resources/css/app.css'])
</head>
<body class="grid min-h-full place-items-center bg-[#0000aa] px-6 py-12 font-mono text-white">
    <main class="w-full max-w-2xl">
        <h1 class="inline-block bg-slate-300 px-2 font-bold text-[#0000aa]">Vikno Academy</h1>
        <p class="mt-6 text-lg">Помилка @yield('code'). @yield('message')</p>
        @hasSection('detail')
            <p class="mt-2 text-white/85">@yield('detail')</p>
        @endif
        <ul class="mt-6 space-y-1 text-white/90">
            <li>* Перейти <a href="{{ route('home') }}" class="underline hover:no-underline">на головну сторінку</a>.</li>
            <li>* Відкрити <a href="{{ route('items.index') }}" class="underline hover:no-underline">каталог практикумів</a>.</li>
            <li>* Або натисніть будь-яку клавішу, щоб повернутися назад.</li>
        </ul>
    </main>
    <script>document.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Tab') history.length > 1 ? history.back() : location.assign('{{ route('home') }}'); });</script>
</body>
</html>
