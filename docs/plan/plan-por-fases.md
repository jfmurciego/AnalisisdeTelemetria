# Plan por fases: de la A-6 a toda España

Fecha: 2026-12-18 · Acompaña a `docs/architecture/plataforma-nacional.md`.

Cada fase termina con un criterio de salida medible. No se pasa a la siguiente sin cumplirlo.

## Fase 0 · Ordenar lo que hay (1 semana)

- Resolver las PR abiertas 4, 5, 6 y 7: fusionar o cerrar, y renumerar los ADR duplicados (hay dos ADR-0007 en ramas distintas). Los ADR 0007–0009 quedan reservados para ellas; esta arquitectura empieza en 0010.
- README para público general y documentación técnica aparte (hecho en esta PR).
- Ninguna firma de herramientas en commits, PR ni documentos (regla 9 de `AGENTS.md`).

**Salida:** `main` contiene perfiles, optimizador y mapa en un estado verificable con `pnpm verify`.

## Fase 1 · Medir el coche (2–4 semanas, depende de las salidas)

- Grabar al menos 4 pasadas de la A-6 (2 por sentido) con OBD y GPS sincronizados.
- Alinear cada pasada al perfil y obtener pendiente real por punto.
- Ajustar la curva consumo-potencia con estados del tren motriz (ADR-0012). Validar con una pasada no usada.
- Repetir la auditoría con el modelo calibrado.

**Salida:** error de consumo < 5 % en la pasada de validación y una cifra medida, no supuesta, de cuánto se ahorra variando la velocidad con el terreno.

## Fase 2 · Motor fino y piloto A-6 (3 semanas)

- Segmentación por rasante (ADR-0011).
- Optimizador en malla fina con acciones de conducción (ADR-0013); retirar `engine.js`.
- Mapa y navegador consumiendo el nuevo formato.
- Probar en carretera los avisos de la A-6 y anotar cada aviso que no encaje con la realidad.

**Salida:** en la A-6, el conductor reconoce las subidas y bajadas que conoce en los avisos, y el consumo medido en la pasada con avisos se compara con la de crucero fijo.

## Fase 3 · Red de referencia nacional (4–6 semanas)

- Descargar IGR-RT y MDT05; verificar qué PK trae.
- Conflación IGN ↔ OSM y referenciación lineal (ADR-0010).
- Perfiles y control de calidad para todas las autovías y autopistas del Estado.
- GeoParquet y PMTiles (ADR-0014).

**Salida:** autovías y autopistas del Estado con PK oficial, p95 de error de PK < 50 m y informe de calidad por vía.

## Fase 4 · Primera publicación (2 semanas)

- Paquete de datos con README, diccionario, informe de calidad y `CITATION.cff`.
- Elegir licencia de código y decidir si el repositorio se abre.
- Publicación en Zenodo con autorización expresa (ADR-0015).

**Salida:** DOI de la versión 1.0 de los datos.

## Fase 5 · Resto de la red (continuo)

- Resto de la Red del Estado, después redes autonómicas por tráfico.
- Contexto dinámico: límites variables y obras (DGT), viento (AEMET).
- Contribuciones agregadas de otros conductores (ADR-0016).
- Contraste sistemático con NREL RouteE por tramo.

**Salida por cada ampliación:** mismo umbral de calidad que la fase 3.

## Dependencias externas

| Necesidad | Quién | Cuándo |
|---|---|---|
| Pasadas con OBD + GPS | Jesús | Antes de la fase 1 |
| Acceso a descargas del CNIG (IGR-RT, MDT05) desde el entorno de cálculo | Configuración del entorno | Antes de la fase 3 |
| Autorización para publicar en Zenodo y licencia | Jesús | Fase 4 |
