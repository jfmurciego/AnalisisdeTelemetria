# ADR-0012: modelo de vehículo con curva de consumo calibrada y estados del tren motriz

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

Cuánto conviene variar la velocidad con la pendiente lo decide la convexidad de la curva consumo-potencia. Hoy es una línea de Willans con un término cuadrático supuesto (k₂ = 3·10⁻⁶) y un consumo base que se cobra incluso con el motor apagado. La auditoría muestra que, dentro del rango plausible de k₂, el ahorro a igualdad de tiempo va del 0,16 % al 2,33 %, y que modelar el apagado del térmico en un híbrido lo multiplica casi por tres. La calibración actual del Kia se hizo sin pendiente porque las pasadas no tenían GPS.

## Decisión

1. El consumo se modela como función de potencia en rueda y velocidad, convexa, con estados: térmico encendido, apagado (sin demanda o en corte de inyección), eléctrico puro y regeneración con límite de potencia.
2. Tres niveles de modelo con su procedencia visible: `generic` (catálogo por clase, contrastado con NREL RouteE y FASTSim), `datasheet` (modelo exacto) y `calibrated` (pasadas propias).
3. La calibración exige pasadas con **OBD + GPS** sincronizados. El GPS se ajusta al perfil para obtener pendiente; la calibración estima la curva por mínimos cuadrados ponderados o de forma bayesiana con el genérico como previa.
4. Todo modelo calibrado se valida sobre pasadas no usadas en el ajuste. Se publica su error por tipo de tramo.
5. Las consignas de un modelo no validado se muestran como "orientativas".

## Consecuencias

- La siguiente salida en coche debe grabar Car Scanner con GPS (o una app de GPS en paralelo con hora sincronizada).
- El motor del mapa y el optimizador cambian de firma: reciben un modelo con estados, no solo parámetros de Willans.
