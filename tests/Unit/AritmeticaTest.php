<?php

namespace Tests\Unit;

use App\Support\Aritmetica;
use PHPUnit\Framework\TestCase;

class AritmeticaTest extends TestCase
{
    public function test_calculates_like_php_and_never_runs_code(): void
    {
        foreach (['1+2*3' => 7.0, '1.2*(3)+0.5*(-2)' => 2.6, '-(2-5)/2' => 1.5, '1e2*2' => 200.0, '10-3-2' => 5.0, '8/2/2' => 2.0, '2.*3' => 6.0, '1+(-(3))' => -2.0] as $texto => $valor) {
            $this->assertEqualsWithDelta($valor, Aritmetica::evaluar((string) $texto), 1e-12, (string) $texto);
        }
        foreach (['', '1/0', '2**9**9', '(1', '1)', 'phpinfo()', '1;2', '*3', '1+'] as $malo) {
            $this->assertNull(Aritmetica::evaluar($malo), $malo);
        }
    }
}
