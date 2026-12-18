# Modelos y parámetros reutilizables

Versión de este documento: `research-models-r1`. Todas las magnitudes en SI salvo indicación. Los valores por defecto son **supuestos de referencia** para un C-SUV híbrido de gasolina; deben sustituirse por parámetros ajustados con la telemetría propia.

## 1. Dinámica longitudinal

Fuerza de tracción requerida en rueda:

```
F_w = m_eff·a + F0·cos θ + F2·v² + m·g·sin θ
F0  = C_rr·m·g                 [N]      resistencia a la rodadura
F2  = ½·ρ·C_d·A                [N·s²/m²] resistencia aerodinámica (sin viento)
m_eff = m·(1 + δ)              δ ≈ 0,03–0,05 inercia rotacional
```

Con viento de cara `v_w`: `F_aero = ½·ρ·C_d·A·(v + v_w)²`. Densidad del aire `ρ = p / (R_d·T)` con `R_d = 287,05 J/(kg·K)`; a 35 °C y 1.013 hPa ρ ≈ 1,15 kg/m³, a 5 °C ≈ 1,27 kg/m³ (±5 % de fuerza aerodinámica).

En el dominio de la distancia `s` (el que usan Hellström y FHWA), con energía cinética `E = ½·m_eff·v²`:

```
dE/ds = F_w − F0·cos θ − F2·v² − m·g·sin θ − F_brake
```

Discretizar en pasos `Δs` permite un DP sobre una rejilla de velocidad sin depender del tiempo.

## 2. Parámetros de referencia

| Parámetro | Símbolo | Valor por defecto | Rango plausible | Fuente / nota |
|---|---|---|---|---|
| Masa en orden de marcha + conductor | m | 1.500 kg | 1.400–1.700 | Supuesto C-SUV híbrido |
| Coef. rodadura | C_rr | 0,010 | 0,007–0,013 | Neumático eco–estándar |
| Área frontal × C_d | C_d·A | 0,65 m² | 0,60–0,75 | C_d ≈ 0,29–0,31, A ≈ 2,2–2,4 m² |
| Inercia rotacional | δ | 0,04 | 0,03–0,08 | Literatura general |
| Gravedad | g | 9,81 m/s² | — | — |
| Poder calorífico gasolina | E_f | 32 MJ/L | 31–33 | ≈ 8,9 kWh/L |
| Rendimiento depósito→rueda medio (crucero) | η | 0,28 | 0,22–0,34 | Híbrido en carga parcial; varía con la carga |
| Rendimiento ida-vuelta regeneración | η_rt | 0,60 | 0,50–0,75 | Motor+inversor+batería en ambos sentidos |

Con estos valores: `F0 = 147 N`, `F2 = 0,39 N·s²/m²`. El modelo da 5,0 L/100 km a 100 km/h y 6,5 L/100 km a 120 km/h en llano, coherente con el **5,78 L/100 km** medido en el recorrido largo privado (ver `docs/progress-log.md`). No es una calibración, solo un control de orden de magnitud.

Nota del ICCT: los coeficientes oficiales de homologación (F0/F1/F2 WLTP) **subestiman** la carga real en todos los vehículos ensayados, de media un 7 % en CO₂. Si se usan coeficientes de homologación, deben corregirse al alza o ajustarse con datos propios.

## 3. Modelo de consumo

Tres niveles, de menos a más fidelidad:

1. **Eficiencia constante** (para tablas y sensibilidad):
   `c [L/km] = max(F_w, 0) · 1.000 / (η · E_f)`
2. **Modelo de Willans / afín en potencia** (recomendado para ajustar a nuestra telemetría):
   `ṁ_f [L/h] = α0 + α1·P_w + α2·P_w²` para `P_w > 0`; `ṁ_f = α_idle` o 0 (motor apagado en híbrido) si `P_w ≤ 0`.
   Ajuste por mínimos cuadrados sobre segundos estables con caudal `Engine fuel rate`, velocidad y pendiente. Es la forma cuadrática usada por Argonne.
3. **Mapa de motor/VSP** (MOVES, MOVESTAR): consumo por modo operativo según *Vehicle Specific Power*
   `VSP = (A·v + B·v² + C·v³ + M·(a + g·sin θ)·v) / f` [kW/t]. Útil si no se dispone de caudal fiable.

## 4. Pendiente neutra

Pendiente de bajada a la que la gravedad equilibra la resistencia a velocidad constante:

```
θ_n(v) ≈ (F0 + F2·v²) / (m·g)
```

| v (km/h) | 90 | 100 | 110 | 120 | 130 |
|---|---|---|---|---|---|
| θ_n (%) | 2,7 | 3,0 | 3,5 | 3,9 | 4,5 |
| c llano (L/100 km) | 4,4 | 5,0 | 5,7 | 6,5 | 7,3 |

Interpretación operativa:

- **Bajada más suave que θ_n:** el cruise control sigue dando potencia (poca). No hay pérdida especial.
- **Bajada más fuerte que θ_n:** mantener la consigna exige frenar o regenerar. Toda energía frenada con fricción se pierde; la regenerada vuelve con η_rt ≈ 0,6. **Es mejor llegar a la bajada algo más lento y dejar que la velocidad suba dentro del límite**, o subir la consigna antes de la cresta si se va por debajo del límite.
- Las rampas máximas de autovía en la Norma 3.1-IC están en el orden del 4–6 % según velocidad de proyecto y terreno (valor exacto pendiente de verificar). Es previsible que los puertos de la A6 (Guadarrama, Manzanal, Piedrafita) superen θ_n a 120 km/h en varios tramos; hay que comprobarlo con los perfiles del proyecto.

## 5. Formulación de optimización recomendada

**Variables:** consigna `v_k` en cada punto `s_k` (paso Δs = 50 m, como Hellström; 25–100 m aceptable).

**Coste:**

```
J = Σ_k [ P_f · c(v_k, θ_k) · Δs  +  VOT_eff · Δs / v_k ]  +  λ_Δ · Σ_k (v_{k+1} − v_k)²
```

- `P_f` precio del combustible (€/L), `VOT_eff` valor del tiempo efectivo (€/h). Con `VOT_eff → 0` minimiza consumo; con `VOT_eff` grande minimiza tiempo.
- Alternativa equivalente (Hellström): combustible + β·tiempo; β tiene unidades L/s y se traduce como `β = VOT_eff / P_f`.
- `λ_Δ` penaliza cambios de consigna (comodidad y frecuencia de avisos).

**Restricciones:**

- `v_min ≤ v_k ≤ min(v_legal_k, v_set + Δ⁺)` y `v_k ≥ v_set − Δ⁻`. Referencia: Δ = 5 km/h (Hellström). **Nunca por encima del límite legal.**
- Aceleración y deceleración límite (|a| ≤ 0,5–1 m/s² para que el cruise control la ejecute sin brusquedad).
- Tiempo total opcional `T ≤ T_ref·(1 + ε)` (modo “mismo tiempo, menos combustible”).

**Solución:** DP hacia atrás en rejilla de velocidad de 1 km/h; horizonte deslizante de **1,5–3 km** online, o ruta completa offline (más simple para un mapa precalculado por tramo de la red). PMP o NLP (CasADi/IPOPT) son alternativas más rápidas, pero el DP es robusto, sencillo de auditar y suficiente para precalcular.

**Del perfil continuo a consignas ejecutables:** el Kia cambia la consigna en saltos de 1 km/h (o 10 km/h con pulsación larga). Post-proceso:

1. Cuantizar a enteros.
2. Mantener un cambio solo si dura al menos `L_min` (p. ej. 500 m) o si su ahorro estimado supera un umbral.
3. Emitir aviso con antelación `d_aviso = v·t_reacción + distancia de transición`, t_reacción ≈ 5–10 s.

## 6. Ventanas de pendiente

El proyecto ya compara ventanas de 250/500/1.000 m para la pendiente (`docs/domain/measurement-model.md`). Para el optimizador interesan escalas más largas: el efecto relevante es la diferencia de cota en el horizonte de 1–3 km, no la pendiente local de 50 m. Sugerencia: usar pendiente suavizada a 200–250 m para dinámica y diferencia de cota acumulada para decidir acciones.
