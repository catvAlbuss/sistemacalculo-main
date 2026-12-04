<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Portada "Mis memorias" (MemoriaCalculoController::lista): las memorias de un
// usuario ordenadas por la última edición. Las tablas memoria_calculos y
// memoria_imagenes ya existen; aquí solo el índice de esa consulta. El avance
// va en completion_percentage, que ya existía.
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasIndex('memoria_calculos', ['user_id', 'updated_at'])) {
            return;
        }
        Schema::table('memoria_calculos', function (Blueprint $table) {
            $table->index(['user_id', 'updated_at'], 'memoria_calculos_user_updated_index');
        });
    }

    public function down(): void
    {
        if (! Schema::hasIndex('memoria_calculos', 'memoria_calculos_user_updated_index')) {
            return;
        }
        Schema::table('memoria_calculos', function (Blueprint $table) {
            $table->dropIndex('memoria_calculos_user_updated_index');
        });
    }
};
