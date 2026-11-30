<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Vite;
use Illuminate\Support\HtmlString;
use Tests\TestCase;

class PublicBrandArtworkTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        view()->share('errors', new \Illuminate\Support\ViewErrorBag());
        Vite::partialMock();
        Vite::shouldReceive('__invoke')->andReturn(new HtmlString(''));
        Vite::shouldReceive('asset')->andReturnUsing(fn ($path) => '/'.$path);
    }

    private function images(string $html): array
    {
        $document=new \DOMDocument();
        @$document->loadHTML('<?xml encoding="UTF-8">'.$html);
        $paths=[];
        foreach ($document->getElementsByTagName('img') as $image) {
            $path=$image->getAttribute('src');
            if (str_contains($path, 'logo_rizabal')) continue;
            $this->assertMatchesRegularExpression('~^/resources/img/(?:programs|brand)/[a-z0-9-]+\.webp$~', $path);
            $this->assertFileExists(base_path(ltrim($path, '/')));
            $this->assertNotSame('', $image->getAttribute('alt'));
            $paths[]=$path;
        }
        return $paths;
    }

    public function test_services_trials_and_contact_use_only_original_renders(): void
    {
        $serviceImages=[];
        foreach (['structural_design','structural_software','structural_blueprint','metrados'] as $view) {
            $images=$this->images(view('landing.'.$view)->render());
            $this->assertCount(1, $images);
            $serviceImages[]=$images[0];
        }
        $this->assertCount(4, array_unique($serviceImages));
        foreach (['predim','arco_techo','contact'] as $view) {
            $this->assertCount(1, $this->images(view('landing.'.$view)->render()));
        }
    }

    public function test_every_plan_uses_original_existing_artwork_including_the_fallback(): void
    {
        $manifest=json_decode(file_get_contents(public_path('build/manifest.json')), true);
        foreach ([...array_values(config('plans.images')), config('plans.default_image')] as $image) {
            $this->assertStringStartsWith('resources/img/programs/', $image['image']);
            $this->assertFileExists(base_path($image['image']));
            $this->assertArrayHasKey($image['image'], $manifest);
        }
    }

    public function test_login_uses_original_rizabal_artwork_and_keeps_its_access_form(): void
    {
        $html=view('landing.login')->render();
        $images=$this->images($html);
        $this->assertSame(['/resources/img/programs/modelador-estructural.webp'], $images);
        $this->assertStringContainsString('name="email"', $html);
        $this->assertStringContainsString('name="password"', $html);
        $this->assertStringContainsString(route('login.store'), $html);
    }

    public function test_brand_artwork_has_sources_provenance_and_compiled_files(): void
    {
        $definitions=config('brand-artwork');
        $this->assertIsArray($definitions);
        $this->assertCount(5, $definitions);
        $manifest=json_decode(file_get_contents(public_path('build/manifest.json')), true);
        $provenance=json_decode(file_get_contents(base_path('docs/artwork/brand-provenance.json')), true);
        foreach ($definitions as $slug => $definition) {
            $source='resources/img/brand/'.$slug.'.webp';
            $this->assertArrayHasKey($source, $manifest);
            $path=public_path('build/'.$manifest[$source]['file']);
            $this->assertFileExists($path);
            $this->assertSame(hash_file('sha256', base_path($source)), hash_file('sha256', $path));
            $this->assertSame($provenance['images'][$slug]['sha256'], hash_file('sha256', $path));
        }
    }

    public function test_contact_invites_engineers_and_users_to_share_real_experiences_by_email(): void
    {
        $html=view('landing.contact')->render();
        $this->assertStringContainsString('Comparte tu experiencia con Rizabal', $html);
        $this->assertStringContainsString('Enviar mi opinión', $html);
        $document=new \DOMDocument();
        @$document->loadHTML('<?xml encoding="UTF-8">'.$html);
        $link=(new \DOMXPath($document))->query('//*[@id="compartir-experiencia"]//a[starts-with(@href,"mailto:")]');
        $this->assertCount(1, $link);
        $this->assertStringStartsWith('mailto:'.config('legal.provider.email').'?subject=', $link[0]->getAttribute('href'));
        $this->assertStringNotContainsString('<form', substr($html, strpos($html, 'id="compartir-experiencia"')));
    }
}
