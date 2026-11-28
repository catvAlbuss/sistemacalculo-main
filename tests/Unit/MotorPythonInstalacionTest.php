<?php

namespace Tests\Unit;

use App\Support\MotorPython;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

// La instalación del motor deja su resultado a la vista: listo, falló (y no se reintenta en cada
// petición) o sigue en curso en otro proceso (código 75, no es un fallo).
class MotorPythonInstalacionTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = str_replace('\\', '/', storage_path('framework/testing/motor-inst-'.uniqid()));
        File::ensureDirectoryExists($this->dir.'/home/deploy');
        file_put_contents($this->dir.'/home/cli_entry.py', '');
        file_put_contents($this->dir.'/home/requirements.txt', "openseespy\n");
        config(['services.python_backend.engine_home' => $this->dir.'/home', 'services.python_backend.venv' => $this->dir.'/venv']);
        @unlink(storage_path('app/motor-python-instalando'));
        @unlink(storage_path('app/motor-python-estado.json'));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        @unlink(storage_path('app/motor-python-instalando'));
        @unlink(storage_path('app/motor-python-estado.json'));
        parent::tearDown();
    }

    private function script(string $cuerpo): void
    {
        file_put_contents($this->dir.'/home/deploy/hostinger_build.sh', "#!/bin/sh\n".$cuerpo."\n");
    }

    public function test_instalacion_exitosa_queda_lista_y_libera_la_marca(): void
    {
        $python = MotorPython::python();
        $this->script('mkdir -p "$(dirname "'.$python.'")" && touch "'.$python.'" && echo "[motor] Listo: $MOTOR_VENV"');
        $r = MotorPython::instalarAhora('prueba');
        $this->assertSame('listo', $r['estado'], $r['salida']);
        $this->assertStringContainsString('Listo: '.$this->dir.'/venv', $r['salida']);
        $this->assertFalse(MotorPython::instalando());
        $this->assertSame('listo', MotorPython::ultimoEstado()['estado']);
        $this->assertNull(MotorPython::fallo());
    }

    public function test_un_fallo_se_informa_y_no_se_reintenta_en_cada_peticion(): void
    {
        $this->script('echo "ERROR: No matching distribution found for openseespy" ; exit 1');
        $r = MotorPython::instalarAhora('prueba');
        $this->assertSame('fallo', $r['estado']);
        $f = MotorPython::fallo();
        $this->assertNotNull($f);
        $this->assertStringContainsString('No matching distribution', implode(' ', $f['ultimas']));
        // Mientras dura la espera, una petición no relanza la instalación.
        $this->assertFalse(MotorPython::instalarEnSegundoPlano());
        $d = MotorPython::diagnostico(true);
        $this->assertSame('fallo', $d['ultimo']['estado']);
        $this->assertFalse($d['instalando']);
        $this->assertArrayHasKey('openBasedir', $d);
        $this->assertArrayNotHasKey('log', MotorPython::diagnostico(false), 'sin rol de administrador, sin rutas ni log');
        // Llega un arreglo del script de instalación: el fallo anterior ya no hace esperar.
        $this->script('echo "arreglado"; exit 1');
        $this->assertNull(MotorPython::fallo());
        $this->assertFalse(MotorPython::instalando());
    }

    public function test_sin_carpeta_configurada_el_script_recibe_las_candidatas_en_orden(): void
    {
        config(['services.python_backend.venv' => null]);
        $candidatas = MotorPython::candidatas();
        $entorno = MotorPython::entornoInstalacion();
        if (PHP_OS_FAMILY === 'Windows') {
            $this->assertSame([$this->dir.'/home/venv'], $candidatas);
        } else {
            $this->assertSame(dirname(base_path()).'/motor-python/venv', $candidatas[count($candidatas) - 2]);
            $this->assertSame($this->dir.'/home/venv', end($candidatas), 'python-backend/venv, de último recurso');
            $this->assertSame(implode(':', $candidatas), $entorno['MOTOR_VENVS']);
        }
        // Con PYTHON_ENGINE_VENV en .env, solo esa.
        config(['services.python_backend.venv' => $this->dir.'/fijo']);
        $this->assertSame([$this->dir.'/fijo'], MotorPython::candidatas());
        $this->assertSame($this->dir.'/fijo', MotorPython::entornoInstalacion()['MOTOR_VENV']);
    }

    public function test_otra_instalacion_en_curso_no_es_un_fallo(): void
    {
        $this->script('echo "[motor] Ya hay una instalación en curso"; exit 75');
        $r = MotorPython::instalarAhora('prueba');
        $this->assertSame('instalando', $r['estado']);
        $this->assertNull(MotorPython::fallo());
    }
}
