<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Тимчасові профілі гостей, які не вийшли із сеансу, прибираються щогодини
Schedule::command('fs:prune-guests')->hourly()->withoutOverlapping();
