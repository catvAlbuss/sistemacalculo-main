<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /**
     * Las pruebas solo corren con la base en memoria. RefreshDatabase borra y recrea TODAS las tablas:
     * con la base de desarrollo la vaciaría. phpunit.xml ya la fija, pero una configuración cacheada
     * (bootstrap/cache/config.php) lo ignora, así que se comprueba aquí, antes de tocar nada.
     */
    public function createApplication()
    {
        $app = parent::createApplication();
        $conexion = $app['config']->get('database.default');
        $base = $app['config']->get("database.connections.{$conexion}.database");
        if ($conexion !== 'sqlite' || $base !== ':memory:') {
            throw new RuntimeException("Pruebas detenidas: usarían la base «{$conexion}:{$base}» y podrían borrarla. Deben usar sqlite en memoria (phpunit.xml); si hay configuración cacheada: php artisan config:clear.");
        }

        return $app;
    }
}
