@extends('layouts.site')

@section('title', 'Реєстрація')

@section('content')
    <div class="desk-bg grid min-h-[70vh] place-items-center rounded-2xl px-4 py-12">
        <x-window title="Новий обліковий запис" padding="p-6" class="w-full max-w-md shadow-xl">
            <h1 class="text-xl font-bold text-slate-900">Реєстрація</h1>
            <p class="mt-1 text-sm text-slate-600">Новий обліковий запис отримує роль «Користувач»: запис на практикуми, особистий кабінет і власний диск у Vikno OS.</p>

            <form method="POST" action="{{ route('register') }}" class="mt-5 space-y-4" novalidate>
                @csrf
                <div>
                    <label for="name" class="label">Ім’я</label>
                    <input id="name" name="name" value="{{ old('name') }}" required maxlength="60" autocomplete="name"
                           @class(['input', 'input-error' => $errors->has('name')])>
                    @error('name') <p class="field-error">{{ $message }}</p> @enderror
                </div>
                <div>
                    <label for="email" class="label">Email</label>
                    <input id="email" type="email" name="email" value="{{ old('email') }}" required autocomplete="email"
                           @class(['input', 'input-error' => $errors->has('email')])>
                    @error('email') <p class="field-error">{{ $message }}</p> @enderror
                </div>
                <div>
                    <label for="password" class="label">Пароль <span class="font-normal text-slate-500">(щонайменше 8 символів)</span></label>
                    <input id="password" type="password" name="password" required minlength="8" autocomplete="new-password"
                           @class(['input', 'input-error' => $errors->has('password')])>
                    @error('password') <p class="field-error">{{ $message }}</p> @enderror
                </div>
                <div>
                    <label for="password_confirmation" class="label">Повторіть пароль</label>
                    <input id="password_confirmation" type="password" name="password_confirmation" required autocomplete="new-password" class="input">
                </div>
                <button type="submit" class="btn btn-primary w-full">Створити обліковий запис</button>
            </form>
            <p class="mt-4 text-center text-sm text-slate-600">Уже зареєстровані? <a href="{{ route('login') }}" class="link">Увійти</a></p>
        </x-window>
    </div>
@endsection
