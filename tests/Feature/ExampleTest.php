<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Головна сторінка публічна; Vikno OS без сеансу перенаправляє на екран входу, а сам екран входу відкривається.
     */
    public function test_the_application_returns_a_successful_response(): void
    {
        $this->get('/')->assertOk();
        $this->get('/desktop')->assertRedirect('/login');
        $this->get('/login')->assertStatus(200);
    }
}
