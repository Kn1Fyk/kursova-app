<?php

namespace Tests;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\DB;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Сторінки рендеряться без зібраних ресурсів Vite — тести не залежать від npm run build
        $this->withoutVite();

        if (isset(class_uses_recursive($this)[RefreshDatabase::class]) && DB::getDriverName() === 'sqlite') {
            $this->forbidFsCascade();
        }
    }

    /**
     * MySQL 9 обриває каскадне видалення по parent_id уже на розгалуженій папці, тож застосунок
     * видаляє піддерево сам, від листків. Тригер забороняє в тестовій SQLite видаляти вузол, у якого
     * ще є діти, — і код, що покладається на каскад, падає в тестах так само, як на MySQL.
     * Тригер створюється в транзакції тесту і відкочується разом з нею.
     */
    private function forbidFsCascade(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TRIGGER IF NOT EXISTS fs_nodes_without_cascade BEFORE DELETE ON fs_nodes
            WHEN EXISTS (SELECT 1 FROM fs_nodes WHERE parent_id = OLD.id)
            BEGIN SELECT RAISE(ABORT, 'fs_nodes: вузол ще має дітей, MySQL 9 не видалить таке дерево каскадом'); END
            SQL);
    }
}
