# Pendiente neutra y frenada forzada

Módulo: `lib/analysis/neutral-grade.ts` · versión `0.1.0` · procedencia del resultado: `derived`.

## Qué responde

¿En qué bajadas el cruise control, al mantener su consigna, está obligado a frenar o regenerar, y cuánta energía disipa ahí? Esa energía es la candidata principal a recuperarse con una consigna predictiva (llegar a la bajada algo más lento y dejar subir la velocidad hasta el límite). Ver `docs/research/modelos-y-parametros.md`, sección 4.

## Fórmulas

Con θ = atan(pendiente), W = m·g:

- `F_trac(v, θ) = W·C_rr·cos θ + ½·ρ·CdA·(v + v_viento)² + W·sin θ` [N]
- Pendiente neutra θ_n(v): `F_trac(v, θ_n) = 0`. Solución cerrada: `θ_n = asin(−F_aero / (W·√(1+C_rr²))) − atan(C_rr)`.
- Energía de frenada forzada: `E_freno = Σ max(−F_trac, 0)·Δs` [kJ].
- Margen hasta el límite legal: `E_margen = ½·m·(v_límite² − v_consigna²)` [kJ]; ausente si el perfil no trae límite.

## Entradas

| Entrada | Unidad | Nota |
|---|---|---|
| `distanceM`, `elevationM` | m | Perfil ordenado; compatible con `ProfilePoint` del optimizador |
| `speedLimitKph` | km/h | Opcional; la velocidad usada es `min(consigna, límite)` |
| `massKg`, `crr`, `cdaM2` | kg, –, m² | Compatibles con `VehiclePhysicsParams`; supuestos salvo calibración |
| `airDensityKgM3`, `headwindMs` | kg/m³, m/s | Por defecto 1,2 y 0 |
| `gradeWindowM` | m | Ventana centrada de suavizado, por defecto 200 |

## Reglas de datos

- Distancia o cota no finita, distancia no creciente o hueco mayor que `maxGapM` (500 m) cortan el perfil; los cortes se devuelven en `breaks`.
- Ninguna zona atraviesa un corte. No se interpola.
- Zonas más cortas que `minZoneLengthM` (200 m) no se informan, pero su energía sí suma en `totalBrakingEnergyKJ`.

## Valores de referencia

Vehículo de referencia (1.500 kg, C_rr 0,010, CdA 0,65 m², aire en calma): θ_n ≈ −3,05 % a 100 km/h y −3,94 % a 120 km/h. Una bajada sostenida del 6 % durante 1,5 km a 120 km/h obliga a disipar ≈ 455 kJ (≈ 0,05 L de gasolina con η = 0,28, sin descontar regeneración).

## Límites

- Velocidad constante: no modela la transición de consigna ni la deceleración del cruise control.
- No distingue freno de fricción de regeneración; el reparto depende del SOC, que hoy no tiene cobertura.
