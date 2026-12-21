# Modelo de optimización de velocidad

Versiones: física `0.2.0`, calibración `0.2.0`, ventanas estables `0.1.0`, optimizador `0.1.0`, sweet spot `0.1.0`, avisos `0.2.0`.

## Física (`lib/model/vehicle-physics.ts`)

| Término | Fórmula | Unidades |
|---|---|---|
| Rodadura | `m·g·Crr·cos θ` | N |
| Pendiente | `m·g·sin θ`, `θ = atan(pendiente_%/100)` | N |
| Aerodinámica | `½·ρ·CdA·(v+v_viento)·|v+v_viento|` | N |
| Energía en rueda del tramo | `F_total·L + ½·m·(1+δ)·(v₂²−v₁²)`, δ = 0,04 | J |
| Pendiente neutra | `sin θ_n = −(m·g·Crr·cos θ + ½·ρ·CdA·v²)/(m·g)` (≈ −3,9 % a 120) | % |
| Combustible | `(P/η + k₂·P² + P_base)·t / PCI`, `P = max(E_rueda,0)/t` | L |
| Regeneración | `max(−E_rueda,0)·η_regen` | J |

`PCI` gasolina = 32,0 MJ/L. La regeneración se convierte a litros equivalentes con `batteryFuelEquivalentLPerKWh` solo en el coste y en `netFuelL`; el consumo medido nunca se altera.

Todos los parámetros del perfil genérico son `assumed`. Solo un perfil `calibrated` puede respaldar una recomendación con confianza superior a `provisional`.

## Calibración (`lib/model/calibration.ts`)

Regresión de `P_comb = q·PCI/3600` sobre `[1, v, v³, m·g·sin θ·v, P_rueda²]`; como `P_rueda` depende de `Crr` y `CdA`, se itera hasta converger (punto fijo, ≤ 20 pasadas). `k₂` fuera de `[0, 2·10⁻⁵] 1/W` se rechaza. Se descartan muestras con `|a| > 0,15 m/s²`, `v < 40 km/h` o `q < 0,3 L/h`. Parámetros fuera de rango físico se sustituyen por los de partida y se emite aviso. Se publican `RMSE` (L/h) y `R²`. Si la pendiente no varía (sesiones sin GPS tratadas como llano), `1/η` no es identificable: se fija η del perfil base y se ajustan solo `P_base`, `Crr` y `CdA`, con aviso `ETA_FIJADA_SIN_VARIACION_DE_PENDIENTE`. `P_base` fuera de 0–10 kW se rechaza.

Uso local: `node --experimental-strip-types scripts/calibrate-from-telemetry.ts sesion1.csv sesion2.csv --assume-flat`. Solo imprime agregados.

## Ventanas estables (`lib/model/steady-windows.ts`)

Ventanas de 10 s dentro de un segmento de continuidad, con velocidad y caudal presentes en todos los fotogramas, `v̄ ≥ 40 km/h`, `|a| ≤ 0,15 m/s²` (pendiente por mínimos cuadrados) y rango de velocidad ≤ 4 km/h. Distancia por trapecios. La pendiente solo se asigna si existe un perfil alineado; si no, la ventana lleva `GRADE_UNKNOWN` y no entra en la calibración salvo que se acepte explícitamente suponer llano. La curva empírica consumo–velocidad agrupa en clases de 5 km/h y pondera por distancia (Σ L / Σ km).

## Optimizador (`lib/optimizer/speed-profile.ts`)

- Perfil remuestreado en tramos de 200 m con pendiente media y límite mínimo del tramo.
- Velocidades discretas de 1 km/h en `[min, max]` y nunca por encima del límite. Banda recomendada para el asistente: `[set − 8, min(set, límite)]` (`cruiseBand`). Si un límite cae por debajo de la banda, la banda se desplaza en ese tramo; bajar de la banda solo se permite para transiciones, con penalización dominante.
- `forcedBrakingSegments` marca los tramos en que la bajada supera la pendiente neutra.
- Transición factible si `v₂²−v₁² ≤ 2·a_max·L` (0,4 m/s²) o `v₁²−v₂² ≤ 2·d_max·L` (0,5 m/s²).
- Coste: `precio·(litros − litros_eq_regen) + VdT·horas`. Frontera: se cobra la energía cinética inicial y se abona la final.
- Programación dinámica exacta sobre la rejilla: `O(tramos · velocidades²)`.
- Presupuesto de tiempo: bisección sobre VdT (multiplicador de Lagrange) hasta cumplir `t ≤ t_ref·(1+x%)`.

## Sweet spot (`lib/optimizer/sweet-spot.ts`)

`coste_€/100km(v) = precio·L/100km(v) + VdT·100/v`. VdT de indiferencia entre `v₁<v₂`: `precio·(L₂−L₁)/(t₁−t₂)`.

## Avisos (`lib/optimizer/cues.ts`)

Mediana móvil de 3 tramos, cambio mínimo 3 km/h, separación mínima 1 km, consigna mantenida al menos 500 m, anticipación = 10 s a la velocidad actual + distancia de transición a 0,4 m/s². El motivo describe el horizonte de 1,5 km. Valores tomados de `docs/research/aplicacion-al-proyecto.md` (Hellström 2009). Texto en castellano preparado para síntesis de voz. Los avisos son orientativos.

## Limitaciones conocidas

- Willans cuadrático: aproxima el mapa del motor con un solo término; no modela marchas ni la lógica de arranque/parada del híbrido.

## Análisis masivo (`lib/optimizer/batch.ts`)

Por ruta y vehículo: crucero fijo frente a presupuestos de tiempo (0, +2, +5 %) y valores del tiempo (0, 15 €/h). `€/h = precio·(E_fijo − E)/(t − t_fijo)`: lo que ahorras por cada hora extra.
- Sin GPS en la línea base: la calibración real necesita alinear pendiente.
- Densidad del aire y viento constantes salvo que se pase un `Environment`.
