<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateUserRoleRequest;
use App\Models\FsNode;
use App\Models\SystemEvent;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class UserController extends Controller
{
    public function index()
    {
        $users = User::withCount('events')->orderBy('id')->get(['id', 'name', 'email', 'role', 'created_at']);

        return response()->json([
            'data' => $users->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role,
                'roleLabel' => Permissions::ROLE_LABELS[$u->role], 'events' => $u->events_count,
                'created' => $u->created_at?->format('d.m.Y'),
            ]),
            'counts' => $users->countBy('role'),
        ]);
    }

    public function update(UpdateUserRoleRequest $request, User $user)
    {
        $role = $request->validated('role');
        if ($user->is($request->user())) {
            throw ValidationException::withMessages(['role' => 'Не можна змінити власну роль.']);
        }

        DB::transaction(function () use ($user, $role) {
            // Блокуємо рядки адміністраторів, щоб паралельні зміни не залишили систему без адміністратора
            $admins = User::where('role', 'admin')->lockForUpdate()->pluck('id');
            if ($user->role === 'admin' && $role !== 'admin' && $admins->count() <= 1) {
                throw ValidationException::withMessages(['role' => 'У системі має залишитися хоча б один адміністратор.']);
            }
            $user->forceFill(['role' => $role])->save();
        });

        SystemEvent::log('user.role_changed', "Роль {$user->email} змінено на {$role}", $request->user());

        return response()->json(['id' => $user->id, 'role' => $user->role, 'roleLabel' => Permissions::ROLE_LABELS[$user->role]]);
    }

    public function destroy(Request $request, User $user)
    {
        if ($user->is($request->user())) {
            throw ValidationException::withMessages(['user' => 'Не можна видалити власний обліковий запис.']);
        }

        DB::transaction(function () use ($user) {
            $admins = User::where('role', 'admin')->lockForUpdate()->count();
            if ($user->role === 'admin' && $admins <= 1) {
                throw ValidationException::withMessages(['user' => 'Не можна видалити останнього адміністратора.']);
            }
            // Домашня папка видаляється разом з обліковим записом; файли поза нею переходять до system
            FsNode::deleteWithDescendants(FsNode::where('home', true)->where('owner_id', $user->id)->pluck('id'));
            $user->delete(); // налаштування видаляються каскадно, події зберігаються (user_id = NULL)
        });

        SystemEvent::log('user.deleted', "Видалено обліковий запис {$user->email}", $request->user());

        return response()->json(['deleted' => $user->id]);
    }
}
