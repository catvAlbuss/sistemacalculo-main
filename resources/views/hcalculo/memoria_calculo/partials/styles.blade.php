{{-- partials/styles.blade.php - Estilos compartidos --}}
<style>
    html {
        scroll-behavior: smooth;
    }

    .section-active {
        background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
        color: white;
        box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4);
    }

    .section-active .icon-container {
        background: rgba(255, 255, 255, 0.2);
        color: white;
    }
    /* Campo o imagen pendiente al que lleva "Ir a lo que falta" (utils/progreso.js) */
    .rz-pendiente {
        outline: 3px solid #f59e0b;
        outline-offset: 4px;
        border-radius: 0.75rem;
    }

</style>
