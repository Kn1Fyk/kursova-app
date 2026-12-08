@php
    $user = auth()->user();
    // Ефективна роль: у гостьовому режимі Vikno OS адміністратор тимчасово не має прав адміністратора
    $isAdmin = \App\Support\OsSession::from(request())->role() === 'admin';
    $navLink = fn (bool $active) => $active
        ? 'rounded-md bg-white/20 px-3 py-2 text-sm font-semibold text-white'
        : 'rounded-md px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white';
@endphp
<header class="sticky top-0 z-40 bg-linear-to-r from-vikno-navy to-vikno-blue text-white shadow-md">
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <a href="{{ route('home') }}" class="flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <x-logo class="size-8" />
            <span>Vikno <span class="font-normal text-white/80">Academy</span></span>
        </a>

        <button type="button" data-nav-toggle aria-controls="site-nav" aria-expanded="false"
                class="ml-auto inline-flex cursor-pointer items-center rounded-md p-2 hover:bg-white/10 md:hidden">
            <span class="sr-only">Меню</span>
            <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
        </button>

        <nav id="site-nav" aria-label="Головне меню"
             class="hidden w-full flex-col gap-1 pb-2 md:flex md:w-auto md:flex-1 md:flex-row md:items-center md:pb-0">
            <a href="{{ route('home') }}" class="{{ $navLink(request()->routeIs('home')) }}">Головна</a>
            <a href="{{ route('items.index') }}" class="{{ $navLink(request()->routeIs('items.*')) }}">Каталог</a>
            <a href="{{ route('desktop') }}" class="{{ $navLink(false) }} inline-flex items-center gap-1.5">
                Vikno OS <span class="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">стенд</span>
            </a>

            <div class="flex flex-col gap-1 md:ml-auto md:flex-row md:items-center">
                @auth
                    @if ($isAdmin)
                        <a href="{{ route('admin.dashboard') }}" class="{{ $navLink(request()->routeIs('admin.*')) }}">Адмін-панель</a>
                    @endif
                    <a href="{{ route('cabinet') }}" class="{{ $navLink(request()->routeIs('cabinet')) }} inline-flex items-center gap-2">
                        <span class="grid size-6 place-items-center rounded-full bg-white/25 text-xs font-bold" aria-hidden="true">{{ mb_substr($user->name, 0, 1) }}</span>
                        Кабінет
                    </a>
                    <form method="POST" action="{{ route('logout') }}">
                        @csrf
                        <button type="submit" class="{{ $navLink(false) }} w-full cursor-pointer text-left">Вийти</button>
                    </form>
                @else
                    <a href="{{ route('login') }}" class="{{ $navLink(request()->routeIs('login')) }}">Увійти</a>
                    <a href="{{ route('register') }}" class="rounded-md bg-white px-3 py-2 text-sm font-semibold text-vikno-navy shadow-sm hover:bg-blue-50">Реєстрація</a>
                @endauth
            </div>
        </nav>
    </div>
</header>
