<!doctype html>
<html lang="uk" data-theme="{{ $theme ?? 'retro' }}" data-wallpaper="{{ $wallpaper ?? 'teal' }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'Vikno OS')</title>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect x='1' y='2' width='14' height='12' fill='%23000080'/%3E%3Crect x='2' y='5' width='12' height='8' fill='%23fff'/%3E%3C/svg%3E">
    @vite(['resources/css/os.css', 'resources/js/app.js'])
</head>
<body class="@yield('body-class')">
@yield('body')
</body>
</html>
