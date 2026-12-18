# Proyectos similares y qué aprovechar

Fecha: 2026-12-18. Complementa `docs/research/software-y-datos.md` (rama de investigación, PR 5).

## Conclusión

No hemos encontrado un proyecto abierto que publique, para una red nacional de carreteras, **qué velocidad llevar en cada tramo según la pendiente para ahorrar combustible**, con datos descargables y método reproducible. Las piezas existen por separado:

- Los fabricantes lo hacen dentro del coche y de forma cerrada (control de crucero predictivo con mapa: Scania Active Prediction, Daimler PPC, Volvo I-See en camiones; Eco-ACC de algunos turismos y el estándar ADASIS de horizonte electrónico).
- La investigación publica el método (programación dinámica, control predictivo), casi nunca el código ni los datos.
- Hay modelos abiertos de energía por tramo (NREL RouteE) y simuladores de vehículo (NREL FASTSim), pero no los mapas.

Ese hueco es la aportación del proyecto: **un conjunto de datos abierto, versionado y citable de perfiles y consignas para la red española**, más el método y el código.

## Proyectos y qué tomamos de cada uno

| Proyecto | Qué es | Qué aprovechamos | Qué no |
|---|---|---|---|
| [NREL RouteE-Powertrain](https://github.com/NREL/routee-powertrain) (BSD-3) | Energía por enlace de red a partir de distancia, velocidad y pendiente; catálogo de vehículos entrenados (gasolina, diésel, HEV, PHEV, BEV) | Contraste independiente de nuestro modelo por tramo; su esquema de entrada (enlace, velocidad, pendiente) como contrato; su catálogo como "coches genéricos" con procedencia | Está entrenado con ciclos de EE. UU.; no optimiza la velocidad |
| [NREL RouteE (programa)](https://www.nrel.gov/transportation/route-energy-prediction-model) | Rutas de menor energía; tecnología citada en el eco-routing de Google Maps | Idea de servir energía por enlace como capa | Es elección de ruta, no de velocidad |
| NREL FASTSim | Simulador rápido de tren motriz validado | Generar curvas consumo-potencia plausibles por tipo de coche mientras no haya calibración propia; modelar estados del híbrido | Pesado para el navegador |
| NREL GradeIT | Pendiente a partir de trazas GPS y elevación | Método para alinear pasadas propias al perfil y corregir la cota | Pensado para EE. UU. |
| BRouter, GraphHopper, Valhalla, openrouteservice | Motores de rutas abiertos con elevación | Valhalla y GraphHopper muestrean el perfil de altura por arista; patrón de grafo + perfil | Su objetivo es la ruta, no la consigna |
| Estándar ADASIS v3 | Horizonte electrónico: pendiente, curvatura y límites por delante del coche | Modelo de datos por "perfil a lo largo de la ruta" para el modo navegador y una futura integración en coche | Es una especificación de pago para miembros |
| Hellström et al. (2009), Look-ahead control for heavy trucks | Control predictivo con pendiente; 3,5 % de ahorro sin perder tiempo | Formulación DP con energía cinética; referencia de validación | Camiones: más masa, otra curva de consumo |
| [FHWA, estudios de eco-driving y control de crucero](https://www.fhwa.dot.gov/publications/research/operations/18010/) | Ensayos de velocidad ecológica en vía | Diseño de experimentos y métricas | — |
| Overture Maps | OSM republicado en la nube, por temas | Fuente de respaldo de geometría (ya usada) | Mismo origen y licencia que OSM |

## Fuentes españolas que mejorarían la base

| Fuente | Por qué importa |
|---|---|
| [IGN, Redes de Transporte de España (IGR-RT)](https://datos.gob.es/es/catalogo/e0dat0002-redes-de-transporte-de-espana) | Red viaria oficial con **segmentación lineal por PK** ([presentación JIIDE 2019](https://idee.es/resources/presentaciones/JIIDE19/36-JIIDE2019_IGR-RT_Segmentacionlineal.pdf)). Daría PK oficiales y, al ser CC BY 4.0, permitiría publicar con licencia más simple que la ODbL de OSM |
| CNIG, MDT05 y MDT02 (LiDAR PNOA) | Cota a 5 y 2 m frente al MDT25 actual; mejor rasante en desmontes y terraplenes |
| Inventarios de PK autonómicos (p. ej. [Castilla y León](https://idecyl.jcyl.es/geonetwork/srv/api/records/SPAGOBCYLCITDTSTNCPK)) | PK de las redes autonómicas, que IGR-RT puede no cubrir con el mismo detalle |
| DGT (DATEX II) | Límites variables, obras e incidencias en tiempo real |
| Ministerio de Transportes, mapa de tráfico (IMD) | Tráfico medio por tramo: dónde la consigna es aplicable y dónde manda el tráfico |
| AEMET OpenData | Viento y temperatura, que mueven el óptimo más que muchas pendientes |

## Publicación en Zenodo

Zenodo asigna DOI a cada versión y se integra con GitHub para archivar releases de código. Para los datos, la clave es la licencia:

- Lo derivado de la geometría de OpenStreetMap es una **base de datos derivada** y debe publicarse bajo **ODbL** con atribución ("© OpenStreetMap contributors"). Ver [ODbL en la wiki de OSM](https://wiki.openstreetmap.org/wiki/Open_Database_License) y [compatibilidad de licencias](https://osmfoundation.org/wiki/Licence/Licence_Compatibility).
- La cota del IGN y del CNIG es CC BY 4.0: basta con atribuir.
- Si la geometría pasara a IGR-RT, el conjunto podría publicarse entero en CC BY 4.0.

La decisión está en ADR-0015.
