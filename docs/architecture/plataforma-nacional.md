# Arquitectura: consignas de velocidad para toda la red española

Fecha: 2026-12-18 · Estado: propuesta · Sustituye como visión de conjunto a `overview.md`, que sigue siendo válido para la telemetría local.

## 1. Qué tiene que hacer el sistema

Para cualquier carretera de España, en cada sentido y en cada punto:

1. Conocer la **rasante real** (cota, pendiente, curvatura, límites, túneles y viaductos) con resolución de decenas de metros y un PK comprobable en carretera.
2. Calcular, para un coche concreto, **qué velocidad llevar y qué hacer** (mantener, aflojar antes de una cima, dejar correr en una bajada) según lo que el conductor priorice: consumo, tiempo o coste.
3. Mostrarlo en un **mapa** y en un **modo navegador** con avisos por voz anticipados, sin sustituir nunca la señalización ni el juicio del conductor.
4. **Aprender de la telemetría** del conductor para que su coche deje de ser un supuesto, sin que sus datos salgan de su dispositivo salvo que él lo decida.
5. **Publicar** perfiles y consignas como datos abiertos, versionados y citables (Zenodo).

## 2. Escala

| Red | Longitud aproximada | Calzadas a perfilar |
|---|---:|---|
| Red de Carreteras del Estado | ≈ 26.500 km | ≈ 17.000 km desdoblados → ≈ 45.000 km de calzada |
| Redes autonómicas | ≈ 71.000 km | mayoría de calzada única, dos sentidos sobre la misma línea |
| Redes provinciales y locales | ≈ 68.000 km | idem |
| **Total** | **≈ 165.000 km** | **≈ 330.000 km de perfil por sentido** |

A 25 m por punto son unos 13 millones de puntos por sentido: cabe en un portátil. El coste no está en el volumen sino en la **calidad**: PK, estructuras, cota de la calzada y validación.

Prioridad de cobertura: autovías y autopistas (fase 2), resto de la Red del Estado (fase 3), redes autonómicas con mayor tráfico (fase 4), el resto bajo demanda.

## 3. Vista general

```mermaid
flowchart LR
  subgraph Fuentes
    IGN["IGN IGR-RT\nred + PK oficial"]
    OSM["OpenStreetMap / Overture\nlímites, carriles, estructuras"]
    DEM["CNIG MDT05/MDT02\nCopernicus GLO-30 de respaldo"]
    DGT["DGT DATEX II\nlímites variables, obras"]
    MET["AEMET\nviento, temperatura"]
  end

  subgraph Red["A · Red de referencia"]
    CONF["Conflación IGN ↔ OSM\npor calzada y sentido"]
    LRS["Referenciación lineal\n(vía, sentido, PK)"]
  end

  subgraph Perfil["B · Perfiles"]
    SAMP["Muestreo de cota 25 m"]
    STR["Corrección de túneles y viaductos"]
    SEG["Segmentación por rasante\n(puntos de cambio)"]
    QA["Control de calidad\ny banderas"]
  end

  subgraph Coche["C · Modelos de vehículo"]
    CAT["Catálogo genérico\n(RouteE / FASTSim / fichas)"]
    CAL["Calibración local\ncon telemetría + GPS"]
  end

  subgraph Opt["D · Optimización"]
    DP["Programación dinámica\nmalla fina 25–50 m"]
    ACT["Acciones de conducción\ny compresión de avisos"]
  end

  subgraph Dist["E · Distribución"]
    PQ["GeoParquet por vía\n(lotes)"]
    PMT["PMTiles\n(teselas vectoriales)"]
    API["API de consulta\n(opcional)"]
    ZEN["Zenodo\n(versión con DOI)"]
  end

  subgraph App["F · Aplicación"]
    MAP["Mapa"]
    NAV["Navegador con avisos"]
    TEL["Telemetría local"]
  end

  IGN --> CONF
  OSM --> CONF
  CONF --> LRS --> SAMP
  DEM --> SAMP --> STR --> SEG --> QA
  QA --> DP
  CAT --> DP
  CAL --> DP
  DP --> ACT --> PQ
  QA --> PQ
  PQ --> PMT --> MAP
  PQ --> API --> NAV
  PQ --> ZEN
  DGT --> NAV
  MET --> NAV
  TEL --> CAL
```

## 4. Componentes

### A · Red de referencia (ADR-0010)

- **Geometría y PK oficiales desde IGR-RT del IGN**, que trae segmentación lineal por PK. OSM aporta lo que IGR-RT no tiene o tiene peor: límites de velocidad, carriles, túneles y puentes con detalle, enlaces.
- **Conflación** IGN ↔ OSM por calzada y sentido: emparejar ejes por distancia de Hausdorff y orientación, y transferir atributos por referenciación lineal.
- **Identificador estable** de cada calzada: `(código de vía, sentido, versión de la red)`. Cada punto se direcciona como `(vía, sentido, PK)`, que es lo que el conductor ve en los hitos.
- Si IGR-RT no cubre una vía, se usa OSM con PK provisional por distancia acumulada y se marca `pk_source = osm-distance`.

### B · Perfiles

- Muestreo de cota cada 25 m sobre el eje de la calzada. Fuente preferente MDT05 (MDT02 donde exista); MDT25 y Copernicus GLO-30 como respaldo, siempre marcados.
- Túneles y viaductos: recta entre bocas o estribos (ya implementado), marcado.
- **Segmentación por rasante** (ADR-0011): ajuste por tramos rectos de la cota (Douglas-Peucker vertical con tolerancia de 1–2 m, o detección de puntos de cambio) que da la lista de rasantes: inicio, fin, pendiente, desnivel, tipo (subida, bajada, cima, vaguada). Es la unidad de explicación, no de cálculo.
- Control de calidad por perfil: cobertura de cota, pendientes implausibles reparadas, coherencia entre sentidos, PK oficial frente a provisional, comparación con trazas propias cuando existan.
- Artefacto: `profile` por calzada, con versión (`road-profile-vX.Y.Z`) y procedencia de cada columna.

### C · Modelos de vehículo (ADR-0012)

Tres niveles de confianza, siempre visibles:

| Nivel | Origen | Uso |
|---|---|---|
| `generic` | Catálogo por clase (RouteE, FASTSim, fichas técnicas) | Mapa público |
| `datasheet` | Masa, Cd, área, tren motriz del modelo exacto | Mapa público por modelo |
| `calibrated` | Pasadas propias con OBD + GPS | Solo en el dispositivo del conductor |

El modelo deja de ser una recta de Willans y pasa a ser:

- Carga en carretera (sin cambios: rodadura, pendiente, aerodinámica, inercia).
- **Curva de consumo en función de la potencia y la velocidad**, convexa, con estados del tren motriz: térmico encendido, apagado (híbrido o corte de inyección), eléctrico puro, regeneración con límite de potencia.
- Calibración bayesiana: los parámetros genéricos son la distribución previa; cada pasada la estrecha. Resultado: parámetros con intervalo y error de predicción medido sobre pasadas no usadas.

### D · Optimización (ADR-0013)

- **Un solo núcleo** de cálculo (TypeScript hoy; Rust compilado a WebAssembly si el rendimiento lo exige) para servidor y navegador. Se elimina el port manual en JavaScript.
- Programación dinámica en distancia sobre la malla fina (25–50 m), velocidad a 1 km/h, aceleración y deceleración máximas de un crucero, coste `energía + λ · tiempo`, condiciones de frontera de energía cinética.
- Modos: consumo (misma hora que la referencia), tiempo (mismo consumo), coste (precio y valor del tiempo), presupuesto de tiempo.
- Banda configurable. El límite legal se muestra como aviso y no recorta la consigna, por decisión del producto.
- Salida en dos capas:
  1. **Perfil óptimo fino**: velocidad por punto. Es el dato.
  2. **Acciones**: `mantener X`, `aflojar a X antes de la cima en PK`, `dejar correr hasta X`, `recuperar X`. Se generan agrupando solo tramos homogéneos y respetando un intervalo mínimo entre avisos (p. ej. 20 s). Es la interfaz.
- Precálculo nacional para un conjunto de coches y referencias (110, 120, 130 km/h); el navegador recalcula para el coche calibrado del conductor.

### E · Distribución (ADR-0014)

- **Almacén de lotes**: GeoParquet por vía y sentido (perfil, rasantes, consignas). Reproducible desde fuentes con un único comando por vía.
- **Teselas vectoriales PMTiles** en alojamiento estático (un fichero por versión), servidas con MapLibre. Sin servidor de mapas.
- **API opcional** para el navegador: perfil y consignas de los próximos kilómetros dado `(vía, sentido, PK)` o una posición. Puede ser una función sobre los Parquet; no es necesaria para el mapa.
- PostGIS solo para el proceso de conflación y QA, no para servir.

### F · Aplicación

- **Mapa** (evolución del de la v0.3): MapLibre + PMTiles, color por consigna, perfil de altitud debajo, ficha de cada rasante con su explicación.
- **Navegador**: posición GPS → ajuste al eje (map matching) → horizonte de 2–3 km → próxima acción con antelación `max(500 m, 20 s)`, voz en español. Debe funcionar sin conexión con el tramo descargado.
- **Telemetría local** (lo que ya existe en `lib/telemetry`): ingesta OBD + GPS, alineación al perfil y calibración, todo en el navegador (ADR-0001 y ADR-0016).

### G · Publicación (ADR-0015)

- Cada versión del conjunto de datos se publica en Zenodo con DOI, `CITATION.cff`, metadatos DataCite, informe de calidad y la versión exacta del código.
- Licencias: ODbL para lo derivado de OSM, CC BY 4.0 para lo derivado solo de IGN/CNIG, código con licencia de software aparte.

## 5. Modelo de datos

```text
road            (road_id, nombre, titular, clase)
carriageway     (cw_id, road_id, sentido, versión_red, geometría, pk_ini, pk_fin, pk_source)
profile_point   (cw_id, s_m, pk_km, lat, lon, z_m, z_source, grade_pct, curvatura, structure, limit_kph, flags)
grade_feature   (cw_id, s_ini, s_fin, tipo, pendiente_media, desnivel_m)      -- rasantes
vehicle_model   (vehicle_id, nivel, parámetros, intervalos, versión)
speed_plan      (cw_id, vehicle_id, modo, referencia_kph, s_m, v_kph)         -- perfil fino
driving_action  (cw_id, vehicle_id, modo, referencia_kph, s_aviso, s_acción, acción, v_objetivo, motivo, rasante)
dataset_release (versión, doi, fuentes y fechas, versión de código, informe QA)
```

Toda columna lleva procedencia (`measured`, `derived`, `external`) según ADR-0002.

## 6. Calidad y validación

| Qué | Cómo se mide | Umbral para publicar |
|---|---|---|
| PK | Diferencia con hitos oficiales | p95 < 50 m donde haya PK oficial |
| Cota | Comparación MDT05 vs MDT25 y vs trazas propias | RMSE de pendiente a 200 m < 0,5 puntos |
| Modelo de vehículo | Error de consumo de pasadas no usadas en la calibración | < 5 % por pasada, < 10 % por tramo de 5 km |
| Optimizador | Pruebas de propiedades (no frena en bajada si puede dejar correr, misma hora en modo consumo) | Todas en verde |
| Avisos | Intervalo mínimo, coherencia con la rasante, legibilidad | Revisión manual de 3 vías piloto |

## 7. Riesgos

- **La curva de consumo del coche concreto es la incógnita principal.** Sin pasadas con GPS, las consignas por terreno son orientativas. Mitigación: fase 1 dedicada a medir.
- **PK oficiales**: si IGR-RT no los trae con el detalle esperado, se recurre a inventarios autonómicos u OSM.
- **Licencias**: mezclar OSM obliga a ODbL en la base publicada.
- **Seguridad vial**: los avisos no pueden distraer. Pocos avisos, anticipados, por voz, nunca obligatorios.
