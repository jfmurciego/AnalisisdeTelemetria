# Proyectos similares y qué reutilizar

Revisión `r2` (2026-12-18). Pregunta: ¿existe ya un mapa de velocidad óptima por pendiente para carreteras, en abierto o comercial, y qué podemos aprovechar?

## Respuesta corta

- **No hemos encontrado ningún proyecto abierto ni ninguna app que publique un mapa de consignas de velocidad por pendiente para turismos en autovía**, ni en España ni fuera. Tampoco datasets equivalentes en Zenodo: lo publicado son ciclos de conducción, modelos o código de papers concretos.
- La idea existe **dentro de los coches y camiones** (Scania, Mercedes, Volvo, Continental eHorizon, Audi, Toyota/Lexus, Volvo híbridos), alimentada por mapas ADAS comerciales (HERE, TomTom) a través del estándar **ADASIS**. Es cerrada y cada fabricante la usa solo en su vehículo.
- El proyecto académico más cercano a lo que queremos es el europeo **ecoDriver** (FP7, 2011–2016): dio consejos de velocidad en apps y sistemas de serie a más de 200 conductores. Su lección más relevante: **en autopista el ahorro medio fue del 2,2 % y no fue estadísticamente significativo.** En carretera convencional fue del 5,8 %.
- Lo reutilizable de verdad son **modelos** (RouteE, modelos físicos HERE/TomTom), **datos** (MDT, OSM, precios), **normas de interfaz** (ADASIS) y, a largo plazo, **openpilot** para que el coche aplique la consigna.

## Mapa del terreno

### Sistemas integrados en vehículos (cerrados)

| Sistema | Qué hace | Resultado publicado | Qué aprendemos |
|---|---|---|---|
| Continental eHorizon (camiones, desde 2012) | Topografía HERE + GPS a las centralitas; adaptan velocidad, cambio, regeneración del filtro | 1.130 millones de litros de diésel ahorrados en ~410.000 camiones; la versión dinámica añade hasta un 2 % | El horizonte electrónico es una capa de datos separada del controlador. Nuestro mapa es eso mismo, pero abierto |
| Scania Active Prediction / Volvo I-See / Mercedes PPC | Consigna y marcha según pendiente, banda alrededor de la consigna | Base académica: −3,5 % en la E4 (Hellström) | Banda de ±5 km/h y horizonte de 1,5 km funcionan en carretera real |
| Audi Predictive Efficiency Assistant | Avisos en cuadro y HUD, vela automática ≥ 5 s, ajuste del ACC | Hasta −10 % en carretera convencional | Formato de aviso, umbral mínimo de vela |
| Lexus/Toyota Predictive Efficient Drive | Aprende rutas habituales y ajusta carga/descarga de la batería según subidas y bajadas próximas | Solo cualitativo | En híbridos, parte del ahorro está en la batería y no en la velocidad |
| Volvo híbridos, “Energy distribution using map data” | Reparte la energía de la batería según el mapa de la ruta | Solo cualitativo | Igual que Lexus |
| Kia/Hyundai NSCC | Baja la velocidad del SCC en curvas de autopista según navegación | Sin cifras; no actúa por pendiente | La consigna por pendiente es el hueco que no cubre tu coche |

### Proyectos de investigación con conductores reales

| Proyecto | Resultado | Lección |
|---|---|---|
| **ecoDriver** (FP7, Leeds + BMW, Daimler, CRF, TomTom, CTAG, TNO…) | −4,2 % de media; −5,8 % en convencional; **−2,2 % no significativo en autopista** | Los avisos intermitentes se prefieren a los continuos; avisar con más de 110 m de antelación; textos muy cortos; el conductor no aprende fuera de los tramos con aviso, así que **hay que avisar justo donde se pierde energía** |
| FHWA Eco-Drive on Rolling Terrain (EE. UU.) | −3,3 % a −21,2 % con control automático, según longitud y pendiente de la colina | El cruise control fijo “acelera en la subida y frena en la bajada”; el margen está en terreno ondulado, no en llano |
| UC3M, ASGA (Corcoba y Muñoz, 2014) | Velocidad media óptima de ruta con algoritmo genético, OBD2 y Android | Antecedente español con OBD2 y app; trabaja a escala de ruta, no de tramo |
| IFPEN (Sciarretta et al., 2024) | −4,6 % de energía con consignas en tablet, ≤ 2 % de cambio de velocidad media | La consigna en pantalla funciona si el algoritmo es predictivo |
| Revisión de Vahidi y Sciarretta (Transportation Research C) | Con previsión de pendiente: 2–11,6 % en camiones, 4–7 % en turismos, 0–6 % en híbridos | Ver [auditoria-metodologica.md](auditoria-metodologica.md) |

### Software y servicios reutilizables

| Recurso | Licencia | Reutilización concreta |
|---|---|---|
| **NREL RouteE-Powertrain** | BSD-3 | Segundo modelo de consumo por tramo (velocidad, pendiente) con catálogo HEV; contraste independiente del nuestro |
| **HERE / TomTom / Azure Maps, modelo físico de consumo** | Documentación pública (API comercial) | Sus parámetros (C_rr, C_d, A, masa, η de tracción, η de recuperación, potencia auxiliar, Δh por tramo) son el **contrato de vehículo de facto de la industria**. Conviene alinear nuestro `VehiclePhysicsParams` con esos nombres |
| **ADASIS v2/v3** (ERTICO) | Especificación de consorcio | Formato de “horizonte electrónico”: pendiente, curvatura y límites por delante del vehículo. Modelo de referencia para exportar nuestro mapa de forma que un sistema embarcado lo entienda |
| **openpilot / opendbc** (comma.ai) | MIT | Control longitudinal propio en muchos Hyundai/Kia (en alfa en algunos híbridos, p. ej. K5 Hybrid). Es la única vía abierta realista hacia la “consigna automática” que planteas. Forks como sunnypilot ya ajustan la velocidad con datos de mapa (límites, curvas) |
| GraphHopper (Apache-2.0) | Abierto | Enrutado con elevación por arista y modelos personalizables; útil si se pasa de “consigna en una ruta” a “elegir ruta” |
| OSM `incline`, `maxspeed` | ODbL | Límites y algunas pendientes; la pendiente útil debe salir del MDT |
| Eclipse SUMO | EPL-2.0 | Simulación de tráfico con modelos de energía; útil para evaluar efectos con tráfico real |
| MOVESTAR, FASTSim | Abiertos | Alternativas de modelo de consumo |

### Apps de consumidor

Las apps encontradas (EcoSpeed, CēVē, eco-routing de Google Maps, A Better Routeplanner) hacen **ruta eficiente**, **semáforos** o **planificación de carga eléctrica**. ABRP es la más parecida en modelado: consumo de referencia a 110 km/h corregido por pendiente, temperatura y velocidad, calibrado con datos del coche. Ninguna da consignas por pendiente para cruise control.

## Qué cambia en nuestro plan

1. **Priorizar los tramos donde se pierde energía**, no el mapa entero: bajadas por encima de la pendiente neutra, subidas largas donde el cambio reduce marcha y cambios de rasante. ecoDriver muestra que el aviso genérico en autopista apenas mueve la aguja.
2. **Separar el mapa (horizonte) del controlador**, como eHorizon y ADASIS: el mapa nacional debería publicar atributos físicos por tramo (pendiente, curvatura, límite, pendiente neutra, energía de frenada forzada) y, aparte, las consignas por perfil de vehículo.
3. **Alinear el contrato de vehículo** con HERE/TomTom para poder comparar y, si hace falta, usar sus motores de ruta.
4. **openpilot como fase futura** para la consigna automática en el Kia, con la debida cautela legal y de seguridad.
5. **Publicación (Zenodo):** no hemos encontrado un dataset equivalente, así que un mapa abierto de pendiente neutra y energía de frenada forzada por tramo de la red española sería una contribución nueva. El mapa de consignas depende del vehículo y del valor del tiempo; conviene publicarlo como derivado, con su versión de modelo.
