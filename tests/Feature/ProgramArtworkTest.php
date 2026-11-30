<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Vite;
use Tests\TestCase;

class ProgramArtworkTest extends TestCase
{
    public function test_original_images_are_available_without_the_development_server(): void
    {
        $manifest=json_decode(file_get_contents(public_path('build/manifest.json')), true);
        $provenance=json_decode(file_get_contents(base_path('docs/artwork/provenance.json')), true);
        $vite=(new \Illuminate\Foundation\Vite)->useHotFile(storage_path('app/program-artwork-build/no-hot-file'));
        foreach (config('showcase.products') as $slug => $product) {
            $this->assertArrayHasKey($product['image'], $manifest);
            $compiled=public_path('build/'.$manifest[$product['image']]['file']);
            $this->assertFileExists($compiled);
            $this->assertSame(hash_file('sha256', base_path($product['image'])), hash_file('sha256', $compiled));
            $this->assertSame($provenance['images'][$slug]['sha256'], hash_file('sha256', $compiled));
            $this->assertStringContainsString('/build/assets/', $vite->asset($product['image']));
        }
    }

    public function test_every_program_has_its_own_original_full_resolution_artwork(): void
    {
        $products = config('showcase.products');
        $definitions = config('program-artwork');
        $this->assertSame([], array_values(array_diff(array_keys($products), array_keys($definitions ?? []))));
        $hashes = [];
        foreach ($products as $slug => $product) {
            $this->assertSame('resources/img/programs/'.$slug.'.webp', $product['image'], $slug);
            $path = base_path($product['image']);
            $this->assertFileExists($path);
            $size = getimagesize($path);
            $this->assertSame([1600, 900, IMAGETYPE_WEBP], array_slice($size, 0, 3));
            $hashes[] = hash_file('sha256', $path);
        }
        $this->assertCount(count($products), array_unique($hashes));
        foreach (config('welcome.images') as $slug => $image) {
            $this->assertSame($products[$slug]['image'], $image);
        }
    }

    public function test_catalog_cards_keep_original_artwork_when_a_video_is_available(): void
    {
        Vite::shouldReceive('asset')->andReturnUsing(fn ($path) => '/'.$path);
        $video = new class {
            public string $source_type = 'upload';
            public function getFirstMediaUrl($collection): string { return '/media/old-poster.jpg'; }
        };
        $html = view('components.showcase-card', ['slug' => 'vigas', 'product' => config('showcase.products.vigas'), 'video' => $video])->render();
        $this->assertStringContainsString('/resources/img/programs/vigas.webp', $html);
        $this->assertStringNotContainsString('/media/old-poster.jpg', $html);
        $this->assertStringContainsString('Visualización técnica', $html);
        $this->assertStringContainsString('Ver tráiler', $html);
    }

    public function test_a_program_illustration_is_not_labelled_as_a_screenshot(): void
    {
        Vite::shouldReceive('asset')->andReturnUsing(fn ($path) => '/'.$path);
        $html = view('components.showcase-video', ['image' => 'resources/img/programs/vigas.webp', 'title' => 'Vigas de concreto'])->render();
        $this->assertStringContainsString('Visualización técnica', $html);
        $this->assertStringNotContainsString('VISTA DEL PROGRAMA', $html);
    }
}
