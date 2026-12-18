# ADR-0015: publicación abierta y citable en Zenodo

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

Queremos publicar los perfiles y las consignas como datos abiertos con un empaque profesional y citable. Zenodo asigna un DOI a cada versión y tiene integración con GitHub para archivar código. Las licencias de las fuentes condicionan la del conjunto: lo derivado de OpenStreetMap es una base de datos derivada sujeta a ODbL; IGN y CNIG son CC BY 4.0.

## Decisión

1. Dos registros en Zenodo: **datos** (perfiles, rasantes, consignas) y **código** (release de GitHub archivada).
2. Cada versión de datos incluye: README para público general, diccionario de datos, informe de calidad, `CITATION.cff`, fuentes con fecha de descarga, licencia y versión exacta del código.
3. Licencia de datos: ODbL 1.0 mientras haya atributos de OSM; CC BY 4.0 para las capas derivadas solo de IGN/CNIG. Atribución "© OpenStreetMap contributors" e "IGN / CNIG".
4. Primera publicación: autovías y autopistas con perfil validado y consignas de coches genéricos. Nunca telemetría ni modelos calibrados de personas.
5. Publicar requiere autorización expresa del responsable (AGENTS.md, regla 8).

## Consecuencias

- Licencia de código: MIT. El empaquetado para Zenodo (`.zenodo.json`, `CITATION.cff`, licencia de datos y guía de publicación) está en la PR 8.
- El repositorio es privado; publicar código exige decidir si se abre.
