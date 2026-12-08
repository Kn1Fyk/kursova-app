<?php

namespace App\Policies;

use App\Models\Application;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class ApplicationPolicy
{
    /**
     * Скасувати можна лише власну заявку. Для чужої відповідаємо 404,
     * щоб не підтверджувати навіть існування чужої заявки.
     */
    public function cancel(User $user, Application $application): Response
    {
        return $application->user_id === $user->id
            ? Response::allow()
            : Response::denyAsNotFound();
    }
}
