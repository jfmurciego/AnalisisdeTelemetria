# Mapa de la documentación y del repositorio

Este documento fija dónde va cada cosa. Si un fichero nuevo no encaja en ninguna carpeta, se amplía este mapa en la misma PR en lugar de crear una carpeta paralela.

## Repositorio

| Carpeta | Contenido |
|---|---|
| `app/` | Entrada de la aplicación web (Next/vinext). |
| `components/` | Componentes propios. `components/ui/` solo guarda los componentes shadcn que se usan; se añaden con `shadcn add` cuando hagan falta. |
| `lib/telemetry/` | Ingesta, catálogo de PIDs, calidad y reconstrucción temporal. |
| `lib/route/` | Geometría y perfil de la vía (pendiente, PK, elevación). |
| `lib/model/` | Modelo físico y calibración del vehículo. |
| `lib/optimizer/` | Optimización de velocidad, avisos y recomendaciones. |
| `lib/context/` | Datos externos de contexto (precios, clima, tráfico). |
| `lib/domain/` | Tipos de dominio compartidos. |
| `scripts/` | Utilidades de línea de comandos. Las de entorno y CI (`install-*`, `sites-env*`, `run-framework.mjs`, `build-verified.sh`) pertenecen a la plataforma de despliegue; las de análisis van en subcarpetas por tema (`scripts/dem/`, `scripts/zenodo/`…). |
| `tests/` | Pruebas. `tests/fixtures/` es el único sitio donde se admiten CSV, y solo sintéticos. |
| `tools/` | Herramientas autónomas que se publican aparte (por ejemplo, el mapa de velocidades). |
| `legacy/` | Instantáneas documentales de hitos publicados (ver ADR 0004). |
| `vendor/`, `build/` | Código de terceros copiado tal cual, con su licencia. |

Los datos reales (CSV de Car Scanner, trazas GPS, exportaciones) nunca entran en Git: se trabajan en local o en la carpeta de ficheros del proyecto. Los perfiles de carretera generados y los resultados del optimizador son salidas reproducibles y tampoco se versionan; se publican, si procede, como dataset (Zenodo).

## Documentación (`docs/`)

| Carpeta | Contenido | Nombre de fichero |
|---|---|---|
| `architecture/` | Cómo está construido el sistema. | `tema.md` |
| `contracts/` | Formatos de entrada y salida. | `tema.md` |
| `decisions/` | ADR: una decisión por fichero, numeración correlativa única. | `NNNN-titulo.md` |
| `domain/` | Modelos, fórmulas y métodos. | `tema.md` |
| `data/` | Descripción de conjuntos de datos (sin datos). | `tema.md` |
| `research/` | Estado del arte, fuentes y proyectos similares. | `tema.md` |
| `analysis/` | Resultados de análisis concretos (por vía, por pasada), incluidas las auditorías del método, con versión en el nombre. | `tema[-vX.Y].md` |
| `plan/` | Plan de trabajo vigente. Un único fichero. | `plan.md` |
| `runbooks/` | Cómo hacer cosas: desarrollo local, publicación, despliegue. | `tema.md` |
| `zenodo/` | Metadatos y textos del dataset publicado. | — |
| `progress-log.md` | Diario de avances, el más reciente arriba. | — |

Reglas:

- Nombres en minúsculas y con guiones, sin mayúsculas ni espacios (evita choques como `DESARROLLO.md` y `desarrollo.md` en sistemas que no distinguen mayúsculas).
- Un tema, un fichero. Antes de crear uno nuevo se busca si ya existe y se amplía.
- Los números de ADR se reservan al abrir la PR; si dos PR coinciden, la que se fusiona después renumera.

## Consolidación pendiente al fusionar las PR abiertas

Las PR abiertas se solapan. Al fusionarlas conviene aplicar este mapa:

| Solapamiento | Propuesta |
|---|---|
| ADR `0007` usado dos veces (optimizador y fuentes de perfiles) | El de fuentes de perfiles pasa a `0008`; los ADR `0010`–`0016` se mantienen. |
| Tres auditorías del método (`analysis/auditoria-metodologia.md`, `research/auditoria-metodologica.md`, `audit/auditoria-metodologia-v0.3.md`) | Una sola en `analysis/auditoria-metodologia-v0.3.md`, que integra las otras dos; desaparece `audit/`. |
| `research/proyectos-similares.md` creado en dos PR | Fusionar ambos textos en uno. |
| `DESARROLLO.md`, `desarrollo.md` y `README-tecnico.md` | Un solo `runbooks/local-development.md` (ya existe) más la sección técnica del `README.md`. |
| `plan/plan-de-trabajo.md` y `plan/plan-por-fases.md` | Un único `plan/plan.md`. |
| La PR de la consigna v0.4 parte de la rama del optimizador | Fusionar primero la del optimizador; la v0.4 queda después como diferencia sobre `main`. |
