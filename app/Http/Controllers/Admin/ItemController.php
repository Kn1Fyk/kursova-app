<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ApplicationStatus;
use App\Enums\ItemStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreItemRequest;
use App\Http\Requests\UpdateItemRequest;
use App\Models\Category;
use App\Models\Item;
use App\Models\SystemEvent;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** CRUD практикумів в адміністративній панелі, керування статусом публікації. */
class ItemController extends Controller
{
    public function index(Request $request): View
    {
        $status = ItemStatus::tryFrom((string) $request->query('status'));
        $search = is_string($request->query('q')) ? trim($request->query('q')) : '';

        $items = Item::query()
            ->with('category')->withActiveCount()->withCount('applications')
            ->when($status, fn ($query) => $query->where('status', $status))
            ->filter(['q' => $search ?: null])
            ->latest()->latest('id')
            ->paginate(15)->withQueryString();

        return view('admin.items.index', ['items' => $items, 'status' => $status, 'search' => $search]);
    }

    public function create(): View
    {
        return view('admin.items.create', [
            'item' => new Item(['status' => ItemStatus::Draft, 'capacity' => 20]),
            'categories' => Category::orderBy('name')->get(),
        ]);
    }

    public function store(StoreItemRequest $request): RedirectResponse
    {
        $data = $request->safe()->except('image');
        $data['image_path'] = $request->file('image')?->store('items', 'public');

        $item = $request->user()->items()->create($data);
        SystemEvent::log('catalog.item_created', "Створено практикум «{$item->title}» ({$item->status->label()})", $request->user());

        return redirect()->route('admin.items.show', $item)->with('success', 'Практикум створено.');
    }

    public function show(Item $item): View
    {
        $item->load(['category', 'author'])->loadCount([
            'applications as active_applications_count' => fn ($query) => $query->where('status', ApplicationStatus::Active),
            'applications',
        ]);

        return view('admin.items.show', [
            'item' => $item,
            'latest' => $item->applications()->with('user')->latest('updated_at')->limit(5)->get(),
        ]);
    }

    public function edit(Item $item): View
    {
        return view('admin.items.edit', [
            'item' => $item,
            'categories' => Category::orderBy('name')->get(),
            'activeCount' => $item->activeApplications()->count(),
        ]);
    }

    public function update(UpdateItemRequest $request, Item $item): RedirectResponse
    {
        $data = $request->safe()->except(['image', 'remove_image']);
        $oldImage = null;
        $newImage = null;
        if ($request->hasFile('image')) {
            $oldImage = $item->image_path;
            $data['image_path'] = $newImage = $request->file('image')->store('items', 'public');
        } elseif ($request->boolean('remove_image')) {
            $oldImage = $item->image_path;
            $data['image_path'] = null;
        }

        try {
            DB::transaction(function () use ($item, $data) {
                // Form Request перевіряв місткість і повернення в чернетку без блокування; між перевіркою і записом
                // могла з’явитися нова заявка. Повторюємо обидві перевірки під тим самим блокуванням, що й механізм заявок.
                $locked = Item::query()->whereKey($item->id)->lockForUpdate()->firstOrFail();
                $active = $locked->activeApplications()->count();
                if ((int) $data['capacity'] < $active) {
                    throw ValidationException::withMessages([
                        'capacity' => "Місткість не може бути меншою за кількість активних заявок ({$active}).",
                    ]);
                }
                if (ItemStatus::from($data['status']) === ItemStatus::Draft && $locked->status !== ItemStatus::Draft && $locked->applications()->exists()) {
                    throw ValidationException::withMessages([
                        'status' => 'На практикум уже подавали заявки: його можна лише опублікувати або перевести в архів.',
                    ]);
                }
                $locked->update($data);
            });
        } catch (ValidationException $e) {
            if ($newImage) {
                Storage::disk('public')->delete($newImage);
            }
            throw $e;
        }
        $item->refresh();

        // Старий файл видаляємо лише після успішного збереження запису
        if ($oldImage) {
            Storage::disk('public')->delete($oldImage);
        }
        SystemEvent::log('catalog.item_updated', "Змінено практикум «{$item->title}»", $request->user());

        return redirect()->route('admin.items.show', $item)->with('success', 'Зміни збережено.');
    }

    /** Практикум без заявок видаляється, із заявками — лише переводиться в архів. */
    public function destroy(Request $request, Item $item): RedirectResponse
    {
        $archived = DB::transaction(function () use ($item) {
            // Блокування як у механізмі заявок: нова заявка не з’явиться між перевіркою і видаленням
            $locked = Item::query()->whereKey($item->id)->lockForUpdate()->firstOrFail();
            if ($locked->applications()->exists()) {
                $locked->update(['status' => ItemStatus::Archived]);

                return true;
            }
            $locked->delete();

            return false;
        });

        if ($archived) {
            SystemEvent::log('catalog.item_archived', "Практикум «{$item->title}» має заявки — переведено в архів", $request->user());

            return redirect()->route('admin.items.index')
                ->with('warning', "Практикум «{$item->title}» має заявки, тому його не видалено, а переведено в архів. Нові заявки на нього заборонені.");
        }

        if ($item->image_path) {
            Storage::disk('public')->delete($item->image_path);
        }
        SystemEvent::log('catalog.item_deleted', "Видалено практикум «{$item->title}»", $request->user());

        return redirect()->route('admin.items.index')->with('success', "Практикум «{$item->title}» видалено.");
    }

    /** Публікація, архівування або повернення в чернетку. */
    public function updateStatus(Request $request, Item $item): RedirectResponse
    {
        $data = $request->validate(['status' => ['required', Rule::enum(ItemStatus::class)]]);
        $status = ItemStatus::from($data['status']);

        $changed = DB::transaction(function () use ($item, $status) {
            $locked = Item::query()->whereKey($item->id)->lockForUpdate()->firstOrFail();
            if ($status === ItemStatus::Draft && $locked->status !== ItemStatus::Draft && $locked->applications()->exists()) {
                return false;
            }
            $locked->update(['status' => $status]);

            return true;
        });
        if (! $changed) {
            return back()->with('error', 'На практикум уже подавали заявки: його можна лише опублікувати або перевести в архів.');
        }
        SystemEvent::log('catalog.item_status', "Статус «{$item->title}»: {$status->label()}", $request->user());

        return back()->with('success', "Статус практикуму «{$item->title}»: {$status->label()}.");
    }
}
