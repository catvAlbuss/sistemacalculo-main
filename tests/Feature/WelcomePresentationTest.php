<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Vite;
use Illuminate\Support\HtmlString;
use Tests\TestCase;

class WelcomePresentationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['welcome.show_demo_testimonials' => false]);
        Vite::partialMock();
        Vite::shouldReceive('__invoke')->andReturn(new HtmlString(''));
        Vite::shouldReceive('asset')->andReturnUsing(fn ($path) => '/'.$path);
    }

    private function home(array $videos = []): string
    {
        return view('welcome', ['products' => config('showcase.products'), 'videos' => collect($videos)])->render();
    }

    public function test_all_six_program_cards_use_original_illustrations_even_with_a_video_poster(): void
    {
        $poster = new class {
            public string $source_type = 'upload';
            public function getFirstMediaUrl($collection): string { return '/media/old-poster.jpg'; }
        };
        $html = $this->home(['modelador-estructural' => $poster]);
        $document = new \DOMDocument();
        @$document->loadHTML('<?xml encoding="UTF-8">'.$html);
        $images = (new \DOMXPath($document))->query('//a[contains(@class,"lh-program-image")]/img');
        $this->assertCount(6, $images);
        foreach ($images as $image) {
            $this->assertStringStartsWith('/resources/img/programs/', $image->getAttribute('src'));
            $this->assertFileExists(base_path(ltrim($image->getAttribute('src'), '/')));
            $this->assertStringContainsString('Visualización técnica', $image->getAttribute('alt'));
        }
        $this->assertStringNotContainsString('/media/old-poster.jpg', $html);
        $this->assertStringContainsString('Demostración disponible', $html);
    }

    private function testimonial(array $overrides = []): array
    {
        // Fictional fixtures used only by tests, never published in configuration.
        return array_replace(['group' => 'engineers', 'name' => 'Persona de prueba', 'role' => 'Ingeniera de prueba', 'quote' => 'Comentario de prueba', 'approved' => true, 'featured' => true, 'order' => 1], $overrides);
    }

    public function test_only_complete_approved_featured_comments_in_known_groups_are_published(): void
    {
        config(['welcome.testimonials' => [
            $this->testimonial(['quote' => 'Sin permiso', 'approved' => false]),
            $this->testimonial(['quote' => 'Sin destacar', 'featured' => false]),
            $this->testimonial(['quote' => 'Grupo ajeno', 'group' => 'other']),
            $this->testimonial(['quote' => 'Sin autor', 'name' => '  ']),
            $this->testimonial(['quote' => 'Sin cargo', 'role' => '']),
            $this->testimonial(['quote' => '']),
            $this->testimonial(['quote' => 'Segundo comentario', 'order' => 2]),
            $this->testimonial(['quote' => 'Primer comentario', 'order' => 1]),
            $this->testimonial(['group' => 'clients', 'quote' => 'Comentario del cliente']),
        ]]);
        $html = $this->home();
        foreach (['Experiencias con Rizabal', 'Nuestros ingenieros', 'Quienes usan el sistema', 'Primer comentario', 'Segundo comentario', 'Comentario del cliente'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        foreach (['Sin permiso', 'Sin destacar', 'Grupo ajeno', 'Sin autor', 'Sin cargo'] as $text) {
            $this->assertStringNotContainsString($text, $html);
        }
        $this->assertLessThan(strpos($html, 'Segundo comentario'), strpos($html, 'Primer comentario'));
    }

    public function test_comments_are_escaped_and_unfilled_groups_invite_real_experiences(): void
    {
        config(['welcome.testimonials' => [$this->testimonial(['quote' => '<script>alert(1)</script>', 'name' => '<b>Autor</b>'])]]);
        $html = $this->home();
        $this->assertStringContainsString('&lt;script&gt;alert(1)&lt;/script&gt;', $html);
        $this->assertStringContainsString('&lt;b&gt;Autor&lt;/b&gt;', $html);
        $this->assertStringNotContainsString('<script>alert(1)</script>', $html);
        $this->assertStringContainsString('Quienes usan el sistema', $html);
        $this->assertStringContainsString('Comparte tu experiencia', $html);
    }

    public function test_the_experience_section_is_visible_without_fabricated_testimonials(): void
    {
        config(['welcome.testimonials' => []]);
        $html=$this->home();
        $this->assertStringContainsString('id="testimonios"', $html);
        $this->assertStringContainsString('Nuestros ingenieros', $html);
        $this->assertStringContainsString('Quienes usan el sistema', $html);
        $this->assertStringContainsString(route('contacto.index').'#compartir-experiencia', $html);
        $this->assertStringNotContainsString('<blockquote', $html);
        config(['welcome.testimonials' => [$this->testimonial(['approved' => false])]]);
        $this->assertStringNotContainsString('Comentario de prueba', $this->home());
    }

    public function test_presentation_samples_are_explicitly_fictional_and_real_comments_replace_them(): void
    {
        config(['welcome.show_demo_testimonials' => true, 'welcome.testimonials' => []]);
        $html=$this->home();
        $this->assertStringContainsString('Contenido de demostración', $html);
        $this->assertStringContainsString('son ficticios', $html);
        foreach (config('welcome.demo_testimonials') as $sample) {
            $this->assertStringContainsString($sample['name'], $html);
            $this->assertStringContainsString('perfil ficticio', $sample['role']);
        }
        config(['welcome.testimonials' => [$this->testimonial(['quote' => 'Experiencia autorizada'])]]);
        $html=$this->home();
        $this->assertStringContainsString('Experiencia autorizada', $html);
        $this->assertStringNotContainsString('Contenido de demostración', $html);
        $this->assertStringNotContainsString(config('welcome.demo_testimonials')[0]['name'], $html);
    }

    public function test_the_home_uses_original_media_even_when_an_uploaded_or_youtube_video_is_published(): void
    {
        config(['welcome.original_hero' => true]);
        foreach (['file','youtube'] as $type) {
            $video=new class($type) {
                public function __construct(public string $source_type) {}
                public string $title='Video anterior';
                public string $youtube_id='M7lc1UVf-VE';
                public function getFirstMediaUrl($collection): string { return '/media/previous-'.$collection.'.mp4'; }
            };
            $html=$this->home(['home' => $video]);
            $this->assertStringContainsString(asset('assets/marketing/system-background.mp4'), $html);
            $this->assertStringContainsString(asset('assets/marketing/system-background-mobile.mp4'), $html);
            $this->assertStringContainsString(asset('assets/marketing/system-background-mobile-poster.jpg'), $html);
            $this->assertStringNotContainsString('/media/previous-', $html);
            $this->assertStringNotContainsString('<iframe', $html);
        }
    }

    public function test_the_default_home_keeps_the_previously_published_video(): void
    {
        $this->assertFalse(config('welcome.original_hero'));
        $video=new class {
            public string $source_type='file';
            public string $title='Video de portada';
            public function getFirstMediaUrl($collection): string { return '/media/published-'.$collection; }
        };
        $html=$this->home(['home' => $video]);
        foreach (['poster','desktop','mobile'] as $collection) {
            $this->assertStringContainsString('/media/published-'.$collection, $html);
        }
        $this->assertStringNotContainsString(asset('assets/marketing/system-background.mp4'), $html);
    }
}
