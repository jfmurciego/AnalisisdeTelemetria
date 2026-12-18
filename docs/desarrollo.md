# Guía técnica

Información para quien desarrolla o reproduce el proyecto. La explicación general está en el [README](../README.md).

## Estado

Versión `0.3.0`: ingesta larga, catálogo Kia, reconstrucción temporal causal y segmentación de discontinuidades. La aplicación genera un informe local por segmento con cobertura, distancia, gasolina, consumo y estado eléctrico. Cada valor alineado conserva su instante original y antigüedad; los huecos no se interpolan.

La energía HV permanece bloqueada cuando voltaje y corriente no tienen cobertura simultánea suficiente. Todavía no existe un modelo validado capaz de afirmar una “configuración perfecta”.

## Inicio local

Requisitos: Node.js 24 y la versión de pnpm declarada en `package.json`.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Validación completa:

```bash
pnpm verify
```

## Arquitectura

```mermaid
flowchart TD
  A["Vía"] --> E["Alineación espacio-temporal"]
  B["Vehículo"] --> E
  C["Clima"] --> E
  D["Tráfico"] --> E
  E --> F["Calidad y trazabilidad"]
  F --> G["Métricas y segmentos"]
  G --> H["Modelo de recomendación"]
  H --> I["Waypoints para navegador"]
```

La descripción completa está en [docs/architecture/overview.md](architecture/overview.md). La reconstrucción temporal y sus fórmulas están en [docs/domain/temporal-reconstruction.md](domain/temporal-reconstruction.md).

## Privacidad

La aplicación procesa archivos en el navegador. El repositorio acepta exclusivamente fixtures sintéticos. `.gitignore` bloquea patrones de telemetría, GPS, secretos y exportaciones reales. Consulta [SECURITY.md](../SECURITY.md).

## Gobierno

- SemVer y releases etiquetadas.
- Ramas `feature/*`, `fix/*`, `docs/*` y `chore/*`.
- PR obligatoria para cambios funcionales.
- ADR en `docs/decisions/`.
- Evolución en `CHANGELOG.md` y `docs/progress-log.md`.
- Snapshot en `legacy/` únicamente al publicar un hito.

## Estructura

```text
app/                    aplicación web
components/             superficies y controles
lib/domain/             modelo canónico
lib/telemetry/          ingesta, calidad, tiempo y métricas
lib/route/              geometría, elevación y pendientes
lib/optimizer/          recomendaciones y waypoints
docs/architecture/      arquitectura y flujos
docs/contracts/         contratos de entrada y salida
docs/decisions/         decisiones de arquitectura
docs/domain/            fundamentos y fórmulas
docs/runbooks/          operación reproducible
tests/fixtures/         datos exclusivamente sintéticos
legacy/                 snapshots de releases publicados
```
