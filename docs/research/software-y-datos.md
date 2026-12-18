# Software abierto y fuentes de datos

## Modelos de energía y simulación

| Proyecto | Licencia | Qué aporta | Encaje |
|---|---|---|---|
| [NREL RouteE-Powertrain](https://github.com/NREL/routee-powertrain) | BSD-3-Clause | Predicción de energía por enlace de red a partir de distancia, velocidad y pendiente (`distance_mi`, `speed_mph`, `grade_pct`). Catálogo preentrenado de gasolina, diésel, **HEV**, PHEV y BEV; permite entrenar modelos propios con ciclos de conducción. `pip install routee.powertrain` | Alto: la granularidad por enlace es la misma que la de un mapa de consignas por tramo. Sirve de *baseline* independiente para contrastar nuestro modelo físico. Es la tecnología que Google cita para su eco-routing |
| NREL FASTSim | Abierto (NREL) | Simulador de tren motriz rápido (convencional, HEV, BEV) validado contra datos de laboratorio | Medio: útil para estimar el comportamiento de la batería del híbrido mientras no tengamos cobertura HV |
| [MOVESTAR](https://github.com/ziranw/MOVESTAR-Fuel-and-Emission-Model) | Abierto (licencia no declarada en el artículo; revisar repo) | Implementación en Python/MATLAB del modelo MOVES de la EPA: VSP → modo operativo → tasa de combustible y emisiones, a 1 Hz | Medio: alternativa si el caudal de combustible es poco fiable. Asume pendiente cero salvo que se añada |
| NREL GradeIT | Abierto (DOE CODE) | Inferencia de pendiente de vía a partir de trazas GPS y elevación | Alto si se incorporan trazas propias en el futuro (sin subirlas a Git) |
| Autonomie (Argonne) | Licencia comercial/académica | Simulación de vehículos de referencia usada por Argonne | Bajo: no abierto |
| CasADi + IPOPT | LGPL / EPL | Optimización no lineal para MPC/NLP (formulaciones de Abtahi y Tian) | Medio: alternativa al DP si se necesita resolver online |

No se ha encontrado un repositorio abierto y mantenido que haga “consigna de cruise control por pendiente para turismos” de extremo a extremo. Los trabajos académicos publican el método, no el código, salvo excepciones como Tian et al. (enlace en el apéndice del artículo).

## Datos españoles útiles

| Fuente | Contenido | Uso |
|---|---|---|
| API REST de precios de carburantes (Ministerio, `sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/`) | Precio por estación y producto, actualizado a diario; también en datos.gob.es | `P_f` real por zona y día para el modo coste |
| Geoportal de Hidrocarburos y herramienta EUR/100 km (MITECO) | Mapas de precios y comparador de coste por 100 km | Validación y referencia para el usuario |
| CNIG MDT05 / MDT02 (datos.gob.es, WCS y API de procesos del SCNE) | Modelo digital del terreno de 5 m (y 2 m LiDAR) | Perfil de cota de la vía si los perfiles existentes no tienen resolución suficiente |
| Ministerio de Transportes: estudios de rentabilidad (valores HEATCO) | Valor del tiempo por motivo de viaje | Valores por defecto de `VOT_eff` |
| AEMET OpenData | Viento, temperatura y presión | Corrección de ρ y viento de cara (requiere clave API; no incluida) |
| DGT (DATEX II) | Incidencias, velocidades variables, obras | Restricciones dinámicas de velocidad |

Las fuentes con clave (AEMET) requieren autorización expresa antes de integrarse (`AGENTS.md`, regla 8).
