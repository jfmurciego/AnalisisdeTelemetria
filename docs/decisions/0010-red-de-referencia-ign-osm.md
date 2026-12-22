# ADR-0010: red de referencia IGN + OSM con PK oficial

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

Los perfiles actuales (ADR-0007 de perfiles, PR 6) usan la geometría de OpenStreetMap vía Overture y un PK provisional calculado por distancia acumulada. Para toda España necesitamos un PK que el conductor pueda comprobar en los hitos, una identidad estable por calzada y una licencia que permita publicar. El IGN publica la Información Geográfica de Referencia de Redes de Transporte (IGR-RT) con segmentación lineal por PK, en CC BY 4.0.

## Decisión

1. La geometría y el PK de referencia salen de IGR-RT. OSM aporta límites, carriles, túneles, puentes y enlaces.
2. Ambas redes se concilian por calzada y sentido (distancia de Hausdorff + orientación) y los atributos se transfieren por referenciación lineal.
3. Cada punto se identifica como `(vía, sentido, PK)` y cada calzada lleva la versión de la red de la que procede.
4. Donde IGR-RT no cubra, se usa OSM con `pk_source = osm-distance` y el perfil se marca como provisional.
5. La cota sale del MDT05 (MDT02 donde exista). MDT25 y Copernicus GLO-30 quedan como respaldo marcado.

## Alternativas descartadas

- Solo OSM: PK poco fiable y obliga a ODbL en todo lo publicado.
- Datos de fabricantes de mapas (HERE, TomTom): de pago y no publicables.

## Consecuencias

- Hay que construir y probar la conflación; es el trabajo más delicado de la fase 2.
- Las vías publicadas solo con geometría IGN pueden ir en CC BY 4.0 (ver ADR-0015).
- Antes de implantarlo se verificará qué atributos de PK trae realmente la descarga de IGR-RT.
