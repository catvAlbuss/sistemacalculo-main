<?php

namespace Tests\Unit;

use App\Support\MotorPython;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

// El motor Python vive fuera de lo que borra el deploy y sabe si está al día con requirements.txt.
class MotorPythonTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = storage_path('framework/testing/motor-'.uniqid());
        File::ensureDirectoryExists($this->dir.'/home');
        File::ensureDirectoryExists($this->dir.'/venv/'.(PHP_OS_FAMILY === 'Windows' ? 'Scripts' : 'bin'));
        file_put_contents($this->dir.'/home/requirements.txt', "openseespy==3.5.1.12\n");
        file_put_contents($this->dir.'/home/cli_entry.py', '');
        config(['services.python_backend.engine_home' => $this->dir.'/home', 'services.python_backend.venv' => $this->dir.'/venv']);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        @unlink(storage_path('app/motor-python-instalando'));
        @unlink(storage_path('app/motor-python-estado.json'));
        parent::tearDown();
    }

    public function test_venv_configurado_y_al_dia_solo_con_la_huella_de_los_requisitos(): void
    {
        $this->assertSame($this->dir.'/venv', MotorPython::venv());
        $this->assertFalse(MotorPython::instalado(), 'sin python en el venv');
        file_put_contents(MotorPython::python(), '');
        $this->assertTrue(MotorPython::instalado());
        $this->assertFalse(MotorPython::alDia(), 'sin la marca del build');
        file_put_contents($this->dir.'/venv/.motor-ok', MotorPython::huellaRequisitos()."\n");
        $this->assertTrue(MotorPython::alDia());
        // Cambió requirements.txt: hay que reinstalar.
        file_put_contents($this->dir.'/home/requirements.txt', "openseespy==3.6\n");
        $this->assertFalse(MotorPython::alDia());
    }

    public function test_en_linux_el_venv_por_defecto_queda_fuera_de_lo_que_despliega_git(): void
    {
        config(['services.python_backend.venv' => null]);
        $esperado = PHP_OS_FAMILY === 'Windows' ? $this->dir.'/home/venv' : dirname(base_path()).'/motor-python/venv';
        $this->assertSame($esperado, MotorPython::venv());
        $this->assertStringNotContainsString(base_path().DIRECTORY_SEPARATOR, PHP_OS_FAMILY === 'Windows' ? dirname(base_path()).'/motor-python/venv' : MotorPython::venv());
    }

    public function test_instalacion_en_curso_por_veinte_minutos_y_mensaje_claro(): void
    {
        @unlink(storage_path('app/motor-python-estado.json'));
        $this->assertFalse(MotorPython::instalando());
        touch(storage_path('app/motor-python-instalando'));
        // Marca de la versión anterior (sin registro de estado): no bloquea una instalación nueva.
        $this->assertFalse(MotorPython::instalando());
        file_put_contents(storage_path('app/motor-python-estado.json'), json_encode(['estado' => 'instalando']));
        $this->assertTrue(MotorPython::instalando());
        touch(storage_path('app/motor-python-instalando'), time() - 21 * 60);
        $this->assertFalse(MotorPython::instalando());
        MotorPython::terminoInstalacion();
        $this->assertFileDoesNotExist(storage_path('app/motor-python-instalando'));
        $this->assertStringContainsString('se está instalando', MotorPython::mensajeInstalando());
        $this->assertSame($this->dir.'/venv', MotorPython::entornoInstalacion()['MOTOR_VENV']);
    }
}
