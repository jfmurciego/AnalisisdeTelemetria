# Plan por fases: de la A-6 a toda España

Fecha: 2026-12-18 · Acompaña a `docs/architecture/plataforma-nacional.md`.

Cada fase termina con un criterio de salida medible. No se pasa a la siguiente sin cumplirlo.

## Fase 0 · Ordenar lo que hay (1 semana)

- Resolver las PR abiertas 4, 5, 6 y 7: fusionar o cerrar, y renumerar los ADR duplicados (hay dos ADR-0007 en ramas distintas). Los ADR 0007–0009 quedan reservados para ellas; esta arquitectura empieza en 0010.
- README para público general, licencia MIT y preparación de Zenodo (PR 8).
- Ninguna firma de herramientas en commits, PR ni documentos (regla 9 de `AGENTS.md`).

**Salida:** `main` contiene perfiles, optimizador y mapa en un estado verificable con `pnpm verify`.

## Fase 1 · Medir el coche (en curso)

Hecho (2026-12-18): la pasada La Bañeza–Madrid del 5 de septiembre (A-6, con GPS) se alineó con el perfil y sirvió para el primer ajuste. El motor se apaga sin demanda, no hay codo de alta carga hasta 42 kW y el consumo es casi plano entre 105 y 125 km/h (PR 4). El resto de sesiones de `input/` no son de autovía o no traen GPS.

Pendiente:

- **Validación**: una pasada de la A-6 no usada para calibrar, a ser posible en el otro sentido (Madrid → La Bañeza), con GPS.
- **Alta carga**: una pasada con rampas largas por encima de 42 kW (Guadarrama, Manzanal, Piedrafita) para confirmar o descartar el codo.
- **Curva por velocidad**: dos tramos llanos repetidos a consignas fijas distintas (p. ej. 110 y 130) para medir la pendiente de la curva sin mezclar terreno.
- Repetir la auditoría con el modelo calibrado.

**Salida:** error de consumo < 5 % en la pasada de validación y una cifra medida, no supuesta, de cuánto se ahorra variando la velocidad con el terreno.

## Fase 2 · Motor fino y piloto A-6 (en curso)

Hecho en la PR 7 (hilo del mapa): celdas de 50 m unidas por rasante, programación dinámica a 1 km/h, núcleo único (`engine.js` se genera desde `lib/`), Kia calibrado por defecto y PK oficial del IGN en las 27 vías.

Hecho en esta PR (2026-12-22):

- `lib/route/rasantes.ts`: subidas, bajadas, llanos, cimas y vaguadas por Douglas-Peucker vertical (tolerancia 1,5 m). En los primeros 200 km de la A-6: 166 rasantes (46 subidas, 53 bajadas), 29 cimas y 28 vaguadas, una cada 1,2 km de media.
- `lib/optimizer/driving-actions.ts`: traduce el plan fino a acciones explicadas por el terreno (`aflojar` antes de una cima o en una subida, `dejar_correr` en una bajada, `recuperar` al acabar) con su aviso por voz.

Pendiente:

- Conectar `driving-actions` al planificador de la PR 7 y al modo navegador.
- Ajustar la densidad de avisos en carretera (hoy, con un plan a 100 m sin filtrar, sale una acción cada 1,4 km).
- Probar en carretera los avisos de la A-6 y anotar cada aviso que no encaje con la realidad.

**Salida:** en la A-6, el conductor reconoce las subidas y bajadas que conoce en los avisos, y el consumo medido en la pasada con avisos se compara con la de crucero fijo.

## Fase 3 · Red de referencia nacional (4–6 semanas)

Ya hecho: PK oficial del IGN en las 27 autovías actuales (PR 6 y 7).


- Descargar IGR-RT y MDT05; verificar qué PK trae.
- Conflación IGN ↔ OSM y referenciación lineal (ADR-0010).
- Perfiles y control de calidad para todas las autovías y autopistas del Estado.
- GeoParquet y PMTiles (ADR-0014).

**Salida:** autovías y autopistas del Estado con PK oficial, p95 de error de PK < 50 m y informe de calidad por vía.

## Fase 4 · Primera publicación (2 semanas)

- Paquete de datos con README, diccionario, informe de calidad y `CITATION.cff`.
- Decidir si el repositorio se abre (el código ya es MIT).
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
| Pasadas de validación, alta carga y consignas fijas, con OBD + GPS | Jesús | Para cerrar la fase 1 |
| Acceso a descargas del CNIG (IGR-RT, MDT05) desde el entorno de cálculo | Configuración del entorno | Antes de la fase 3 |
| Autorización para publicar en Zenodo y apertura del repositorio | Jesús | Fase 4 |
