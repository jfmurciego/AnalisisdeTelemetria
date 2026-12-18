# Publicar el mapa de consignas en GitHub Pages

El mapa (`tools/speed-map/`) es una página estática. Tiene estas piezas:

- `index.html`, el planificador;
- `conducir.html`, `sw.js`, `manifest.webmanifest` e iconos: la app de conducción con GPS, instalable y con modo sin conexión;
- `engine.js`, generado desde `lib/` con `scripts/build-speed-map-engine.ts`;
- `data/`, las capas de las 27 vías, el mapa base y las provincias.

Los datos derivados no se versionan. Viajan en un paquete aparte (`speed-map-data-vX.tar.gz`).

## Pasos (los hace una persona con permisos en el repositorio)

1. **Subir el paquete de datos.**
   1. Crea una release (por ejemplo `mapa-v0.5`).
   2. Adjunta `speed-map-data-v0.6.tar.gz`. La última versión está en la carpeta del proyecto `mapa-consignas/`.
   3. Copia la URL del asset.
2. **Activar Pages.** En Settings → Pages → Build and deployment, elige "Source: GitHub Actions".
3. **Lanzar la publicación.**
   1. Ve a Actions → "Publicar mapa de consignas (GitHub Pages)" → Run workflow.
   2. Pega la URL del paso 1 en `data_url`.
   3. El flujo:
      - instala las dependencias y pasa las pruebas;
      - descarga los datos;
      - monta el sitio con `scripts/speed-map/package-site.sh`;
      - lo despliega.
4. La dirección será `https://jfmurciego.github.io/AnalisisdeTelemetria/`. La app de conducción estará en `https://jfmurciego.github.io/AnalisisdeTelemetria/conducir.html`. Allí puede usar el GPS del móvil, instalarse y guardar vías para usarlas sin conexión, porque es una página https normal.

## Probar en local

```bash
scripts/speed-map/package-site.sh <dir-datos> /tmp/mapa
npx http-server /tmp/mapa   # o cualquier servidor estático
```

## Regenerar los datos

1. Capas de las vías: `scripts/build-speed-map.ts`, a partir de `perfiles-carreteras/`. El uso está en `tools/speed-map/README.md`.
2. `basemap.json`: tierra, carreteras y ríos de Natural Earth, más los municipios de 3.000 habitantes o más (es-atlas e INE).
3. `provincias.json`: provincias simplificadas de es-atlas.

## Licencias de los datos publicados

- Trazado: © colaboradores de OpenStreetMap (ODbL 1.0).
- Altimetría: IGN MDT25 (CC BY 4.0).
- Municipios y provincias: IGN (es-atlas) y padrón del INE.
- Mapa base: Natural Earth (dominio público).

La página muestra estas atribuciones al pie del mapa.
