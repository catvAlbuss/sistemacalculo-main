@extends('layouts.landing')
@push('styles') @vite('resources/js/showcase.js') @endpush
@section('main')
<main class="sc-page pc-page pc-catalog">
    <header class="pc-engineering-hero">
        <div class="sc-shell pc-engineering-hero-grid">
            <div class="pc-engineering-intro">
                <p class="pc-eyebrow">Rizabal & Asociados</p>
                <h1>Modelado, análisis<br>y diseño estructural.</h1>
                <p>Del elemento a la estructura: herramientas para concreto armado, cimentaciones, acero y madera. Revisa la geometría, los datos de entrada y los resultados que ofrece cada programa.</p>
                <a class="pc-button" href="{{ route('showcase.trial') }}">Probar gratis 5 días <span aria-hidden="true">↗</span></a>
                <p class="pc-engineering-note">Sin tarjeta ni pago al iniciar. Una prueba por cuenta.</p>
            </div>
            <figure class="pc-engineering-cover">
                <img src="{{ Vite::asset($products['modelador-estructural']['image']) }}" alt="Visualización técnica original de un sistema de pórticos espaciales de NovaCad" width="1600" height="900" fetchpriority="high">
                <figcaption><span>Modelado estructural</span><a href="{{ route('showcase.show', 'modelador-estructural') }}">Conocer NovaCad ↗</a></figcaption>
            </figure>
        </div>
    </header>
    <section class="sc-shell sc-catalog" data-catalog aria-labelledby="catalog-title">
        <div class="sc-section-head"><div><h2 id="catalog-title">Tu especialidad, tu herramienta.</h2><p class="pc-catalog-description">{{ count($products) }} programas con información de entradas, resultados y aplicación estructural.</p></div><label class="sc-search"><span class="sr-only">Buscar programa</span><input type="search" data-product-search placeholder="Vigas, zapatas, madera…"></label></div>
        <div class="sc-filters" aria-label="Filtrar por especialidad"><button type="button" data-filter="all" aria-pressed="true">Todos</button>@foreach(collect($products)->pluck('category')->unique() as $category)<button type="button" data-filter="{{ $category }}" aria-pressed="false">{{ $category }}</button>@endforeach</div>
        <p class="sc-note" data-result-count aria-live="polite">{{ count($products) }} programas</p>
        <div class="sc-product-grid">@foreach($products as $slug => $product)<x-showcase-card :slug="$slug" :product="$product" :video="$videos->get($slug)" />@endforeach</div>
        <p data-empty hidden class="sc-empty">No encontramos programas con esa búsqueda. Prueba otra especialidad o nombre.</p>
    </section>
    @include('showcase.partials.program-access')
</main>
@endsection
