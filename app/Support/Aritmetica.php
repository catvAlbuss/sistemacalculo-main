<?php

namespace App\Support;

/** Suma, resta, multiplica y divide un texto como "1.2*(3)+0.5". Sin eval: nada de lo que escriba el usuario se ejecuta. */
class Aritmetica
{
    private int $i = 0;

    private function __construct(private readonly array $partes) {}

    /** null si no es una operación válida. */
    public static function evaluar(string $texto): ?float
    {
        $limpio = preg_replace('/\s+/', '', $texto);
        if ($limpio === '' || strlen($limpio) > 2000 || ! preg_match_all('/\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[-+*\/()]/', $limpio, $m) || implode('', $m[0]) !== $limpio) {
            return null;
        }
        $a = new self($m[0]);
        try {
            $v = $a->suma();
        } catch (\DomainException) {
            return null;
        }

        return $a->i === count($m[0]) && is_finite($v) ? $v : null;
    }

    private function ve(string ...$signos): ?string
    {
        $p = $this->partes[$this->i] ?? null;
        if ($p === null || ! in_array($p, $signos, true)) {
            return null;
        }
        $this->i++;

        return $p;
    }

    private function suma(): float
    {
        $v = $this->producto();
        while ($s = $this->ve('+', '-')) {
            $v = $s === '+' ? $v + $this->producto() : $v - $this->producto();
        }

        return $v;
    }

    private function producto(): float
    {
        $v = $this->valor();
        while ($s = $this->ve('*', '/')) {
            $d = $this->valor();
            if ($s === '/' && $d == 0.0) {
                throw new \DomainException('división entre cero');
            }
            $v = $s === '*' ? $v * $d : $v / $d;
        }

        return $v;
    }

    private function valor(): float
    {
        if ($s = $this->ve('+', '-')) {
            return $s === '-' ? -$this->valor() : $this->valor();
        }
        if ($this->ve('(')) {
            $v = $this->suma();
            if (! $this->ve(')')) {
                throw new \DomainException('falta cerrar un paréntesis');
            }

            return $v;
        }
        $p = $this->partes[$this->i++] ?? '';
        if (! is_numeric(rtrim($p, '.'))) {
            throw new \DomainException('falta un número');
        }

        return (float) $p;
    }
}
