# ADR-0016: la telemetría se queda en el dispositivo; solo se comparten agregados por tramo con permiso

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

La calibración y la validación necesitan telemetría con GPS. Una traza GPS identifica a una persona (domicilio, trabajo, horarios). ADR-0001 fija el procesamiento local en el navegador.

## Decisión

1. Ingesta, alineación y calibración se hacen en el dispositivo. La traza nunca sale de él por defecto.
2. Si el conductor quiere contribuir, solo se comparten agregados por tramo de rasante (consumo medio, velocidad media, pendiente) sin hora exacta, recortando los primeros y últimos 2 km de cada viaje y exigiendo un mínimo de contribuciones por tramo antes de publicar nada.
3. Los modelos calibrados personales no se publican.

## Consecuencias

- La validación pública de las consignas se basa en contribuciones agregadas, que llegarán despacio.
- Las pasadas del responsable del proyecto sirven para calibrar y validar en local, pero no entran en Git ni en Zenodo.
