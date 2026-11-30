<?php

namespace Tests\Feature;

use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    // La portada lee videos y planes: necesita las tablas (en memoria, nunca la base de desarrollo).
    use RefreshPaymentsDatabase;

    public function test_the_application_returns_a_successful_response(): void
    {
        $response = $this->get('/');

        $response->assertStatus(200);
    }
}
