<?php

namespace App\Http\Controllers;

use App\Enums\ApplicationStatus;
use App\Enums\ItemStatus;
use App\Models\Category;
use App\Models\Item;
use App\Support\OsSession;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\View\View;

/** Публічний каталог практикумів і детальна сторінка. */
class ItemController extends Controller
{
    public function index(Request $request): View
    {
        $categories = Category::orderBy('name')->get();
        $filters = $this->filters($request, $categories);

        $items = Item::published()
            ->filter($filters)
            ->with('category')->withActiveCount()
            // спершу майбутні практикуми, потім ті, що вже відбулися
            ->orderByRaw('CASE WHEN starts_at < ? THEN 1 ELSE 0 END', [now()])
            ->orderBy('starts_at')->orderBy('id')
            ->paginate(Item::PER_PAGE)
            ->withQueryString();

        return view('items.index', [
            'items' => $items,
            'categories' => $categories,
            'filters' => $filters,
            'filtered' => array_filter($filters) !== [],
        ]);
    }

    public function show(Request $request, Item $item): View
    {
        $session = OsSession::from($request);
        $isAdmin = $session->role() === 'admin';

        // Чернетку бачить лише адміністратор; архівні лишаються доступними за посиланням (напр. з кабінету)
        abort_if($item->status === ItemStatus::Draft && ! $isAdmin, 404);

        $item->load('category')->loadCount([
            'applications as active_applications_count' => fn ($query) => $query->where('status', ApplicationStatus::Active),
        ]);

        $related = Item::published()->upcoming()
            ->where('category_id', $item->category_id)->whereKeyNot($item->id)
            ->with('category')->withActiveCount()
            ->orderBy('starts_at')->limit(3)->get();

        return view('items.show', [
            'item' => $item,
            'application' => $request->user()?->applications()->where('item_id', $item->id)->first(),
            'related' => $related,
            'isAdmin' => $isAdmin,
            'restricted' => $session->restricted(),
        ]);
    }

    /**
     * Параметри пошуку з рядка запиту. Некоректні значення ігноруються (без редиректу з помилкою,
     * щоб посилання з фільтрами завжди відкривалося).
     *
     * @param  Collection<int, Category>  $categories
     * @return array{q: ?string, category: ?string, from: ?string, to: ?string}
     */
    private function filters(Request $request, Collection $categories): array
    {
        $text = is_string($request->query('q')) ? trim($request->query('q')) : '';
        $slug = is_string($request->query('category')) ? $request->query('category') : '';
        $from = $this->date($request->query('from'));
        $to = $this->date($request->query('to'));
        if ($from && $to && $from > $to) {
            [$from, $to] = [$to, $from];
        }

        return [
            'q' => $text === '' ? null : Str::limit($text, 100, ''),
            'category' => $categories->contains('slug', $slug) ? $slug : null,
            'from' => $from,
            'to' => $to,
        ];
    }

    private function date(mixed $value): ?string
    {
        if (! is_string($value) || ! preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m)) {
            return null;
        }

        return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? $value : null;
    }
}
