@php
    $publishedTestimonials = collect(config('welcome.testimonials', []))
        ->filter(fn ($item) => is_array($item)
            && ($item['approved'] ?? false) === true
            && ($item['featured'] ?? false) === true
            && in_array($item['group'] ?? null, ['engineers', 'clients'], true)
            && is_string($item['name'] ?? null) && trim($item['name']) !== ''
            && is_string($item['role'] ?? null) && trim($item['role']) !== ''
            && is_string($item['quote'] ?? null) && trim($item['quote']) !== '')
        ->sortBy('order')->groupBy('group');
    $isDemo = $publishedTestimonials->isEmpty() && config('welcome.show_demo_testimonials', false);
    $testimonials = $isDemo ? collect(config('welcome.demo_testimonials', []))->groupBy('group') : $publishedTestimonials;
@endphp
    <section class="lh-testimonials lh-shell" id="testimonios" aria-labelledby="testimonials-heading">
        <header class="lh-section-heading">
            <h2 id="testimonials-heading">Experiencias con Rizabal</h2>
            <p>Comentarios de quienes desarrollan y utilizan nuestras herramientas.</p>
        </header>
        @if($isDemo)
            <div class="lh-testimonial-demo-note" role="note"><strong>Contenido de demostración</strong><p>Las opiniones y los perfiles que se muestran son ficticios y sirven para presentar el diseño. Se reemplazarán por experiencias reales autorizadas.</p></div>
        @endif
        <div class="lh-testimonial-groups">
            @foreach(['engineers' => 'Nuestros ingenieros', 'clients' => 'Quienes usan el sistema'] as $group => $label)
                    <div class="lh-testimonial-group" aria-labelledby="testimonials-{{ $group }}">
                        <h3 id="testimonials-{{ $group }}">{{ $label }}</h3>
                        @forelse($testimonials->get($group, collect()) as $testimonial)
                            <figure class="lh-testimonial">
                                <blockquote><p>{{ $testimonial['quote'] }}</p></blockquote>
                                <figcaption><span class="lh-testimonial-avatar" aria-hidden="true">{{ $testimonial['initials'] ?? mb_strtoupper(mb_substr($testimonial['name'], 0, 1)) }}</span><div class="lh-testimonial-author"><strong>{{ $testimonial['name'] }}</strong><span>{{ $testimonial['role'] }}</span></div></figcaption>
                            </figure>
                        @empty
                            <div class="lh-testimonial-invitation"><p>{{ $group === 'engineers' ? 'Comparte cómo utilizas las herramientas en la revisión y el desarrollo de tus proyectos estructurales.' : 'Cuéntanos qué herramientas usas y cómo acompañan tu trabajo en el sistema.' }}</p><a href="{{ route('contacto.index') }}#compartir-experiencia">Comparte tu experiencia <span aria-hidden="true">↗</span></a></div>
                        @endforelse
                    </div>
            @endforeach
        </div>
    </section>
