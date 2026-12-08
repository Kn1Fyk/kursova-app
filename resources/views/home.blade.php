@extends('layouts.site')

@section('title', 'Практикуми з операційних систем')

@section('hero')
    <section class="desk-bg border-b border-black/10">
        <div class="mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.25fr_1fr] lg:px-8 lg:py-16">
            <x-window title="Vikno Academy — ласкаво просимо" padding="p-6 sm:p-8" class="shadow-xl">
                <p class="text-sm font-semibold tracking-wide text-vikno-blue uppercase">Linux · Windows · мобільні ОС · теорія ОС</p>
                <h1 class="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Практикуми з операційних систем</h1>
                <p class="mt-4 text-base leading-relaxed text-slate-600">
                    Vikno Academy — каталог практичних занять з операційних систем. Оберіть практикум, запишіться онлайн і
                    відстежуйте свої заявки в особистому кабінеті. Потренуватися можна просто в браузері — у віртуальній ОС
                    Vikno з процесами, правами доступу й лабораторіями алгоритмів.
                </p>
                <div class="mt-6 flex flex-wrap gap-3">
                    <a href="{{ route('items.index') }}" class="btn btn-primary">Перейти до каталогу</a>
                    @auth
                        <a href="{{ route('cabinet') }}" class="btn btn-secondary">Особистий кабінет</a>
                    @else
                        <a href="{{ route('register') }}" class="btn btn-secondary">Зареєструватися</a>
                        <a href="{{ route('login') }}" class="btn btn-ghost">Увійти</a>
                    @endauth
                </div>
            </x-window>

            <div class="hidden overflow-hidden rounded-xl border border-black/20 bg-slate-950 font-mono text-sm text-emerald-300 shadow-xl lg:block" aria-hidden="true">
                <div class="flex items-center gap-2 bg-slate-800 px-4 py-2 font-sans text-xs font-semibold text-slate-300">
                    Термінал Vikno OS
                    <span class="ml-auto flex gap-1.5"><i class="size-2.5 rounded-full bg-rose-400"></i><i class="size-2.5 rounded-full bg-amber-400"></i><i class="size-2.5 rounded-full bg-emerald-400"></i></span>
                </div>
                <div class="space-y-1.5 p-5">
                    <p><span class="text-white">C:\Каталог&gt;</span> ls --published</p>
                    <p class="text-emerald-200/80">{{ $totals['published'] }} практикумів · {{ $totals['categories'] }} категорій</p>
                    <p><span class="text-white">C:\Каталог&gt;</span> ls --upcoming</p>
                    <p class="text-emerald-200/80">{{ $totals['upcoming'] }} найближчих — запис відкрито</p>
                    <p><span class="text-white">C:\Каталог&gt;</span> apply "{{ \Illuminate\Support\Str::limit($upcoming->first()?->title ?? 'Linux з нуля', 32) }}"</p>
                    <p class="text-emerald-200/80">✓ заявку подано, місць залишилось: {{ max(0, ($upcoming->first()?->availableSeats() ?? 1) - 1) }}</p>
                    <p><span class="text-white">C:\Каталог&gt;</span> <span class="inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-emerald-300"></span></p>
                </div>
            </div>
        </div>
    </section>
@endsection

@section('content')
    <section aria-labelledby="upcoming-title">
        <div class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <h2 id="upcoming-title" class="text-2xl font-bold tracking-tight text-slate-900">Найближчі практикуми</h2>
                <p class="mt-1 text-slate-600">Опубліковані практикуми, які ще не розпочалися — на них відкрито запис.</p>
            </div>
            <a href="{{ route('items.index') }}" class="link">Увесь каталог →</a>
        </div>

        @if ($upcoming->isEmpty())
            <x-window class="mt-6">
                <p class="text-slate-600">Найближчих практикумів поки немає. Загляньте до <a href="{{ route('items.index') }}" class="link">каталогу</a> пізніше.</p>
            </x-window>
        @else
            <div class="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                @foreach ($upcoming as $item)
                    <x-item-card :item="$item" />
                @endforeach
            </div>
        @endif
    </section>

    <section aria-labelledby="categories-title" class="mt-14">
        <h2 id="categories-title" class="text-2xl font-bold tracking-tight text-slate-900">Категорії</h2>
        <div class="mt-4 flex flex-wrap gap-3">
            @foreach ($categories as $category)
                <a href="{{ route('items.index', ['category' => $category->slug]) }}"
                   class="group inline-flex items-center gap-3 overflow-hidden rounded-lg border border-slate-200 bg-white pr-4 shadow-sm hover:border-slate-300 hover:shadow">
                    <span class="h-10 w-2 bg-linear-to-b {{ $category->accentClasses() }}" aria-hidden="true"></span>
                    <span class="font-medium text-slate-800 group-hover:text-vikno-blue">{{ $category->name }}</span>
                    <span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{{ $category->items_count }}</span>
                </a>
            @endforeach
        </div>
    </section>

    <section aria-labelledby="how-title" class="mt-14">
        <h2 id="how-title" class="text-2xl font-bold tracking-tight text-slate-900">Як це працює</h2>
        <ol class="mt-6 grid gap-6 md:grid-cols-3">
            @foreach ([
                ['Оберіть практикум', 'Шукайте за назвою, фільтруйте за категорією й датою початку. На картці видно, скільки місць лишилося.'],
                ['Запишіться онлайн', 'Після реєстрації подайте заявку на детальній сторінці. Система не дасть записатися двічі чи понад ліміт місць.'],
                ['Практикуйтеся у Vikno OS', 'Віртуальна ОС у браузері: процеси й сигнали, права rwx, планувальник ЦП, пам’ять, синхронізація.'],
            ] as $i => [$title, $text])
                <li class="flex gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <span class="grid size-10 flex-none place-items-center rounded-lg bg-vikno-navy font-bold text-white">{{ $i + 1 }}</span>
                    <div>
                        <h3 class="font-semibold text-slate-900">{{ $title }}</h3>
                        <p class="mt-1 text-sm text-slate-600">{{ $text }}</p>
                    </div>
                </li>
            @endforeach
        </ol>
    </section>

    <section aria-labelledby="os-title" class="mt-14">
        <div class="desk-bg overflow-hidden rounded-2xl p-6 sm:p-10">
            <div class="grid items-center gap-6 md:grid-cols-[1fr_auto]">
                <div class="text-white">
                    <h2 id="os-title" class="text-2xl font-bold">Vikno OS — віртуальний лабораторний стенд</h2>
                    <p class="mt-2 max-w-2xl text-white/90">
                        Повноцінний робочий стіл у браузері: завантажувач із boot.ini, диспетчер завдань із сигналами SIGTERM і SIGKILL,
                        багатокористувацька файлова система з правами rwx і лабораторія алгоритмів ОС. Увійдіть обліковим записом
                        або спробуйте як гість.
                    </p>
                </div>
                <a href="{{ route('desktop') }}" class="btn bg-white text-vikno-navy hover:bg-blue-50">Відкрити Vikno OS</a>
            </div>
        </div>
    </section>
@endsection
