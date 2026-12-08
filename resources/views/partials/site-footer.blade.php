<footer class="mt-12 border-t border-slate-200 bg-white">
    <div class="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-sm text-slate-500 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <p class="flex items-center gap-2">
            <x-logo class="size-5" />
            © {{ now()->year }} Vikno Academy — практикуми з операційних систем
        </p>
        <nav aria-label="Нижнє меню" class="flex flex-wrap gap-x-5 gap-y-1">
            <a href="{{ route('items.index') }}" class="hover:text-slate-800">Каталог</a>
            <a href="{{ route('desktop') }}" class="hover:text-slate-800">Vikno OS</a>
            @auth
                <a href="{{ route('cabinet') }}" class="hover:text-slate-800">Особистий кабінет</a>
            @else
                <a href="{{ route('register') }}" class="hover:text-slate-800">Реєстрація</a>
            @endauth
            <span class="text-slate-400">Laravel · Blade · Tailwind CSS · MySQL</span>
        </nav>
    </div>
</footer>
