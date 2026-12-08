<?php

use App\Models\FsNode;
use App\Support\FileSystem;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Дані, а не схема: у вже встановлене дерево C:\ додаються C:\Програми і C:\Спільні\Дистрибутиви
     * для майстра встановлення програм. Для нової бази їх створює FileSystem::install().
     */
    public function up(): void
    {
        FileSystem::installSoftwareSources();
    }

    /** Прибирає лише дистрибутиви; встановлені користувачами програми лишаються. */
    public function down(): void
    {
        FsNode::where('name', FileSystem::DISTRIBUTIVES)->where('type', 'dir')->delete();
    }
};
