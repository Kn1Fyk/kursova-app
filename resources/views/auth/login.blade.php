@extends('layouts.site')

@section('title', 'Вхід')

@section('content')
    <div class="desk-bg grid min-h-[70vh] place-items-center rounded-2xl px-4 py-12">
        <div class="w-full max-w-md space-y-4">
            <x-window title="Вхід у Vikno Academy" padding="p-6" class="shadow-xl">
                <h1 class="text-xl font-bold text-slate-900">Вхід до системи</h1>
                <p class="mt-1 text-sm text-slate-600">Увійдіть, щоб записуватися на практикуми й переглядати свої заявки.</p>

                @if ($errors->any())
                    <p role="alert" class="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{{ $errors->first() }}</p>
                @endif

                <form method="POST" action="{{ route('login') }}" class="mt-5 space-y-4" novalidate>
                    @csrf
                    <div>
                        <label for="email" class="label">Email</label>
                        <input id="email" type="email" name="email" value="{{ old('email') }}" required autofocus autocomplete="username"
                               @class(['input', 'input-error' => $errors->has('email')])>
                    </div>
                    <div>
                        <label for="password" class="label">Пароль</label>
                        <input id="password" type="password" name="password" required autocomplete="current-password"
                               @class(['input', 'input-error' => $errors->has('password')])>
                    </div>
                    <label class="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" name="remember" value="1" class="size-4 rounded border-slate-300 text-vikno-navy">
                        Запам’ятати мене
                    </label>
                    <button type="submit" class="btn btn-primary w-full">Увійти</button>
                </form>
                <p class="mt-4 text-center text-sm text-slate-600">Немає облікового запису? <a href="{{ route('register') }}" class="link">Зареєструватися</a></p>
            </x-window>

            <x-window title="Vikno OS без облікового запису" accent="from-slate-800 to-slate-600" padding="p-4">
                <form method="POST" action="{{ route('guest') }}" class="flex flex-wrap items-center gap-3">
                    @csrf
                    <button type="submit" class="btn btn-secondary">Спробувати як гість</button>
                    <span class="text-xs text-slate-500">Тимчасовий профіль: файли не можна видаляти, профіль зникне після виходу.</span>
                </form>
            </x-window>

            @if (app()->isLocal())
                <p class="rounded-lg bg-black/25 px-3 py-2 text-center text-xs text-white">
                    Демо: admin@vikno.test (адміністратор), user@vikno.test, taras@vikno.test · пароль <code>Vikno2026!</code>
                </p>
            @endif
        </div>
    </div>
@endsection
