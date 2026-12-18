# Cómo publicar en Zenodo

Zenodo (<https://zenodo.org>) es el repositorio abierto del CERN. Asigna a cada publicación un DOI,
un identificador permanente que se puede citar. Una vez publicada, **una versión no se puede borrar ni
cambiar sus ficheros**: solo se puede publicar una versión nueva. Por eso conviene revisar antes.

Se proponen **dos registros enlazados**:

| Registro | Contenido | Licencia | Cómo se crea |
|---|---|---|---|
| Software | El código del repositorio en una versión etiquetada | MIT | Automático, con cada *release* de GitHub |
| Conjunto de datos | Perfiles de 27 vías y, opcionalmente, el mapa | ODbL 1.0 | A mano, subiendo el ZIP |

## 0. Antes de empezar

- [ ] **Decidir el momento.** Recomendación: publicar después de la revisión de la metodología del
      mapa (tramos más finos y mayor efecto de la pendiente). Si se publica antes, presentarla como
      versión preliminar `0.1.0`, como ya dicen los metadatos.
- [ ] **Revisar la autoría** en `.zenodo.json`, `docs/zenodo/dataset.zenodo.json` y `CITATION.cff`.
      Figura `Murciego, Jesus`, tomado de la firma de Git. Completar el segundo apellido o la tilde si
      se desea y, si es posible, añadir un identificador ORCID (gratuito en <https://orcid.org>).
- [ ] **Fusionar en `main`** las PR con los perfiles, el optimizador y el mapa, para que el código
      archivado sea el que genera los datos.
- [ ] **Hacer una prueba completa en el entorno de pruebas** <https://sandbox.zenodo.org>, que funciona
      igual que Zenodo pero no publica nada real.

## 1. Registro del software (automático con GitHub)

1. Entrar en Zenodo con la cuenta de GitHub (*Log in → GitHub*).
2. Abrir *Perfil → GitHub*, pulsar *Sync now* y activar el interruptor de
   `jfmurciego/AnalisisdeTelemetria`. El repositorio debe ser público.
3. En GitHub, crear una *release* nueva con una etiqueta de versión, por ejemplo `v0.4.0`, y una nota
   de cambios copiada de `CHANGELOG.md`.
4. Zenodo archiva esa versión en unos minutos y le asigna un DOI. Los metadatos salen de
   `.zenodo.json`; si existe ese fichero, Zenodo ignora `CITATION.cff` (que sigue sirviendo para el
   botón *Cite this repository* de GitHub).
5. Cada *release* posterior crea una versión nueva bajo el mismo DOI general (*concept DOI*).

## 2. Registro del conjunto de datos (a mano)

1. Generar el paquete:

   ```bash
   scripts/zenodo/build-dataset-package.sh <carpeta-perfiles> dist/zenodo [<carpeta-mapa>]
   ```

   Crea `perfiles-autovias-es-v<versión>.zip` con los perfiles, `LEEME.md`, `LICENCIA-DATOS.md` y
   `SHA256SUMS`. Se detiene si encuentra algo que parezca telemetría o GPS reales. Con los perfiles
   actuales ocupa unos 42 MB comprimido (250 MB descomprimido, 54 perfiles más 37 de comparación).
2. En Zenodo: *New upload*.
3. Pulsar *Reserve DOI* para conocer el DOI antes de publicar y poder ponerlo en el README.
4. Subir el ZIP.
5. Rellenar el formulario con los valores de `docs/zenodo/dataset.zenodo.json`:
   - *Resource type*: Dataset.
   - *Title*, *Description*, *Keywords*, *Version*, *Language*: copiar del fichero.
   - *Creators*: como en el paso 0.
   - *License*: **Open Data Commons Open Database License v1.0** (identificador `odbl-1.0`).
   - *Related works*: el repositorio de GitHub como *Is supplement to* y, cuando exista, el DOI del
     software.
6. *Preview*, revisar, y *Publish*.

Para una versión nueva del conjunto de datos: abrir el registro y pulsar *New version*.

## 3. Después de publicar

- Sustituir en `README.md` los dos *pendiente de publicación* por los DOI y añadir la insignia de
  Zenodo.
- Añadir el DOI del conjunto de datos en `CITATION.cff` (`identifiers`).
- Opcional: proponer el registro a una comunidad de Zenodo afín (movilidad, transporte, datos
  abiertos de España).

## El mapa

El mapa interactivo necesita servirse desde una dirección web: abierto como fichero local, el
navegador bloquea la carga de sus datos y además descarga la librería Leaflet de internet. Para
personas no técnicas, lo adecuado es alojarlo en una web pública (por ejemplo, GitHub Pages) y
enlazarla desde el README y desde Zenodo. En Zenodo se archiva una copia de esa versión como
respaldo, incluyendo su carpeta en el tercer argumento del script.

## Qué no se publica nunca

Registros reales del coche, trazas GPS, exportaciones de Car Scanner ni ningún dato personal. Del
vehículo solo se publican los parámetros resumidos del modelo (masa, aerodinámica, rendimiento).
