{{-- Спільна форма створення / редагування практикуму. Введені значення зберігаються після помилки (old()). --}}
@php
    $editing = $item->exists;
    $field = fn (string $name) => ['input', 'input-error' => $errors->has($name)];
@endphp

@if ($errors->any())
    <div role="alert" class="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
        <p class="font-semibold">Перевірте форму — знайдено помилок: {{ $errors->count() }}.</p>
        <ul class="mt-1 list-inside list-disc">
            @foreach ($errors->all() as $message)
                <li>{{ $message }}</li>
            @endforeach
        </ul>
    </div>
@endif

<form method="POST" action="{{ $editing ? route('admin.items.update', $item) : route('admin.items.store') }}" enctype="multipart/form-data" novalidate class="space-y-6">
    @csrf
    @if ($editing) @method('PUT') @endif

    <x-window title="Основне">
        <div class="grid gap-5 md:grid-cols-2">
            <div class="md:col-span-2">
                <label for="title" class="label">Назва <span class="text-rose-600">*</span></label>
                <input id="title" name="title" value="{{ old('title', $item->title) }}" maxlength="150" required @class($field('title'))>
                <p class="mt-1 text-xs text-slate-500">5–150 символів</p>
                @error('title') <p class="field-error">{{ $message }}</p> @enderror
            </div>

            <div class="md:col-span-2">
                <label for="description" class="label">Опис <span class="text-rose-600">*</span></label>
                <textarea id="description" name="description" rows="8" maxlength="5000" required data-counter="description-counter" @class($field('description'))>{{ old('description', $item->description) }}</textarea>
                <p class="mt-1 text-xs text-slate-500">20–5000 символів · введено <span id="description-counter">0</span></p>
                @error('description') <p class="field-error">{{ $message }}</p> @enderror
            </div>

            <div>
                <label for="category_id" class="label">Категорія <span class="text-rose-600">*</span></label>
                <select id="category_id" name="category_id" required @class($field('category_id'))>
                    <option value="">— оберіть категорію —</option>
                    @foreach ($categories as $category)
                        <option value="{{ $category->id }}" @selected((string) old('category_id', $item->category_id) === (string) $category->id)>{{ $category->name }}</option>
                    @endforeach
                </select>
                @error('category_id') <p class="field-error">{{ $message }}</p> @enderror
            </div>

            <div>
                <label for="status" class="label">Статус публікації</label>
                <select id="status" name="status" @class($field('status'))>
                    @foreach (\App\Enums\ItemStatus::cases() as $option)
                        <option value="{{ $option->value }}" @selected(old('status', $item->status?->value) === $option->value)>{{ $option->label() }}</option>
                    @endforeach
                </select>
                <p class="mt-1 text-xs text-slate-500">У каталозі показуються лише опубліковані; на архівні заявки не приймаються.</p>
                @error('status') <p class="field-error">{{ $message }}</p> @enderror
            </div>
        </div>
    </x-window>

    <x-window title="Дати й місця">
        <div class="grid gap-5 md:grid-cols-3">
            <div>
                <label for="starts_at" class="label">Дата й час початку <span class="text-rose-600">*</span></label>
                <input id="starts_at" type="datetime-local" name="starts_at" value="{{ old('starts_at', $item->starts_at?->format('Y-m-d\TH:i')) }}" required @class($field('starts_at'))>
                <p class="mt-1 text-xs text-slate-500">{{ $editing ? 'Незмінену минулу дату можна залишити.' : 'Лише майбутня дата.' }}</p>
                @error('starts_at') <p class="field-error">{{ $message }}</p> @enderror
            </div>
            <div>
                <label for="ends_at" class="label">Дата й час завершення <span class="text-rose-600">*</span></label>
                <input id="ends_at" type="datetime-local" name="ends_at" value="{{ old('ends_at', $item->ends_at?->format('Y-m-d\TH:i')) }}" required @class($field('ends_at'))>
                <p class="mt-1 text-xs text-slate-500">Пізніше за початок.</p>
                @error('ends_at') <p class="field-error">{{ $message }}</p> @enderror
            </div>
            <div>
                <label for="capacity" class="label">Кількість місць <span class="text-rose-600">*</span></label>
                <input id="capacity" type="number" name="capacity" min="{{ max(1, $activeCount ?? 0) }}" max="10000" step="1" value="{{ old('capacity', $item->capacity) }}" required @class($field('capacity'))>
                <p class="mt-1 text-xs text-slate-500">Ціле число 1–10000{{ ($activeCount ?? 0) > 0 ? ' · активних заявок: '.$activeCount.' — менше не можна' : '' }}.</p>
                @error('capacity') <p class="field-error">{{ $message }}</p> @enderror
            </div>
        </div>
    </x-window>

    <x-window title="Зображення">
        <div class="grid items-start gap-5 md:grid-cols-[1fr_280px]">
            <div>
                <label for="image" class="label">Файл зображення</label>
                <input id="image" type="file" name="image" accept="image/jpeg,image/png,image/webp" data-preview="image-preview" data-max-bytes="2097152"
                       class="block w-full cursor-pointer text-sm text-slate-600 file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-vikno-navy file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#14149e]">
                <p class="mt-1 text-xs text-slate-500">JPEG, PNG або WebP, не більше 2 МБ. {{ $editing ? 'Новий файл замінить поточне зображення.' : '' }}</p>
                <p class="field-error" data-file-error hidden></p>
                @error('image') <p class="field-error">{{ $message }}</p> @enderror
                @if ($editing && $item->image_path)
                    <label class="mt-3 flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" name="remove_image" value="1" @checked(old('remove_image')) class="size-4 rounded border-slate-300">
                        Видалити поточне зображення
                    </label>
                @endif
            </div>
            <div class="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                <img id="image-preview" src="{{ $item->imageUrl() }}" alt="Попередній перегляд зображення" class="aspect-video w-full object-cover" @if (! $item->imageUrl()) hidden @endif>
                @unless ($item->imageUrl())
                    <p class="grid aspect-video place-items-center text-sm text-slate-500" data-preview-empty>Зображення не вибрано</p>
                @endunless
            </div>
        </div>
    </x-window>

    <div class="flex flex-wrap justify-end gap-3">
        <a href="{{ $editing ? route('admin.items.show', $item) : route('admin.items.index') }}" class="btn btn-secondary">Скасувати</a>
        <button type="submit" class="btn btn-primary">{{ $editing ? 'Зберегти зміни' : 'Створити практикум' }}</button>
    </div>
</form>
