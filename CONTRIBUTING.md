# Contribución

## Flujo

1. Abrir una issue con objetivo, evidencia y criterio de aceptación.
2. Crear una rama desde `main`: `feature/`, `fix/`, `docs/` o `chore/`.
3. Implementar código, pruebas, documentación y trazabilidad en el mismo cambio.
4. Ejecutar `pnpm verify`.
5. Abrir una PR y obtener revisión antes de fusionar.
6. Usar squash merge. El título de la PR debe seguir Conventional Commits.
7. Borrar la rama al fusionar la PR.

## Commits y PR

- Sin firmas ni menciones de herramientas de asistencia: ni `Co-Authored-By`, ni "Generated with", ni enlaces a sesiones o líneas de autoría añadidas.
- La descripción de la PR sigue la plantilla de `.github/pull_request_template.md`.
- Una PR no se apila sobre otra rama sin fusionar salvo que se indique en su descripción.

## Estructura

El mapa de carpetas y las reglas de nombres están en [docs/README.md](docs/README.md).

## Versionado

- `MAJOR`: contrato o comportamiento incompatible.
- `MINOR`: capacidad compatible nueva.
- `PATCH`: corrección compatible.

Las fórmulas y reglas de calidad tienen versión propia para reproducir resultados históricos.

## Datos de prueba

Solo se admiten datos creados expresamente como sintéticos. No se anonimiza una ruta real para convertirla en fixture: se genera una ruta ficticia desde cero.
