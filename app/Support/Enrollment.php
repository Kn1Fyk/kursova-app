<?php

namespace App\Support;

use App\Enums\ApplicationStatus;
use App\Enums\ItemStatus;
use App\Exceptions\EnrollmentException;
use App\Models\Application;
use App\Models\Item;
use App\Models\SystemEvent;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Запис на практикум і скасування запису.
 *
 * Перевірка й запис виконуються в одній транзакції з блокуванням рядка практикуму (SELECT … FOR UPDATE):
 * паралельні заявки на той самий практикум стають у чергу, тож дві останні заявки не можуть одночасно
 * побачити «одне вільне місце» і перевищити місткість.
 */
final class Enrollment
{
    /** @throws EnrollmentException */
    public function submit(User $user, Item $item): Application
    {
        $application = DB::transaction(function () use ($user, $item) {
            $locked = Item::query()->whereKey($item->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== ItemStatus::Published) {
                throw new EnrollmentException($locked->status === ItemStatus::Archived
                    ? 'Практикум в архіві — запис закрито.'
                    : 'Практикум ще не опубліковано.');
            }
            if ($locked->hasStarted()) {
                throw new EnrollmentException('Практикум уже розпочався — запис закрито.');
            }

            $existing = Application::query()->where('user_id', $user->id)->where('item_id', $locked->id)->lockForUpdate()->first();
            if ($existing?->isActive()) {
                throw new EnrollmentException('Ви вже записані на цей практикум.');
            }

            $active = $locked->activeApplications()->count();
            if ($active >= $locked->capacity) {
                throw new EnrollmentException('Усі місця вже зайняті.');
            }

            // Повторне подання після скасування активує наявну заявку (пара user_id + item_id унікальна)
            if ($existing) {
                $existing->update(['status' => ApplicationStatus::Active]);

                return $existing;
            }

            return $locked->applications()->create(['user_id' => $user->id, 'status' => ApplicationStatus::Active]);
        });

        SystemEvent::log('catalog.applied', "Запис на «{$item->title}»", $user);

        return $application;
    }

    /** @throws EnrollmentException */
    public function cancel(Application $application): Application
    {
        $cancelled = DB::transaction(function () use ($application) {
            Item::query()->whereKey($application->item_id)->lockForUpdate()->first();
            $locked = Application::query()->whereKey($application->id)->lockForUpdate()->firstOrFail();
            if (! $locked->isActive()) {
                throw new EnrollmentException('Цю заявку вже скасовано.');
            }
            $locked->update(['status' => ApplicationStatus::Cancelled]);

            return $locked;
        });

        SystemEvent::log('catalog.cancelled', "Скасовано запис на «{$application->item->title}»", $application->user);

        return $cancelled;
    }
}
