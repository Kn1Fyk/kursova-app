<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Сторінки рендеряться без зібраних ресурсів Vite — тести не залежать від npm run build
        $this->withoutVite();
    }
}
