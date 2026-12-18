# Aplicación al proyecto

Cómo convertir la investigación en trabajo concreto. No modifica el modelo físico ni el optimizador que se desarrollan en otra rama; propone entradas, criterios y experimentos para ellos.

## 1. Qué es realista con el Kia

- Caja automática + Smart Cruise Control: **no hay control longitudinal externo**. El producto es un **asistente de consigna** (pantalla y voz), como el modo aviso del Audi PEA o la tablet de IFPEN, no un control autónomo.
- Cambios de consigna en pasos de 1 km/h: el plan debe ser escalonado, con pocos avisos.
- El NSCC de serie solo ralentiza por curvas en autopista. La dimensión **pendiente** queda libre para nosotros.
- La energía HV no tiene cobertura suficiente en el paquete actual. Mientras siga así, modelar el híbrido como caja negra combustible = f(potencia en rueda) y marcar regeneración como “no medida”.

## 2. Diseño del asistente de voz

Basado en Hellström (horizonte 1,5 km, banda ±5 km/h) y en los límites de un conductor humano:

| Regla | Valor inicial | Motivo |
|---|---|---|
| Banda de consigna | `[v_set − 8, min(v_set, v_legal)]` km/h | Nunca superar el límite; permitir caer en subidas |
| Cambio mínimo comunicado | 3 km/h | Por debajo no compensa la distracción |
| Distancia mínima entre avisos | 1 km | Evita fatiga |
| Duración mínima de una consigna | 500 m | Histéresis |
| Antelación del aviso | 10 s + tiempo de transición | Margen de reacción |
| Formato | “En 600 metros, consigna 112” / “Ya puedes volver a 120” | Corto, accionable, sin promesas |
| Modo | Consumo / Equilibrado / Tiempo ↔ `VOT_eff` = 0 / valor del usuario / ∞ | Las dos variables que pide el usuario |
| Mensaje de ahorro | Estimación con intervalo y estado `insufficient/provisional/validated` | Regla 7 de `AGENTS.md` |

Las consignas por encima del límite legal (por ejemplo, 129 km/h en una vía de 120) quedan fuera del diseño.

## 3. Experimentos propuestos en la A6

Con las pasadas que se suban:

1. **Mapa de pendiente neutra:** marcar tramos donde la bajada supera θ_n(120) ≈ 3,9 %. Ahí el cruise control está frenando o regenerando. Hipótesis: concentran la mayor parte de la energía recuperable.
2. **Comparación estratificada 110/115/120** (ya prevista en `docs/domain/optimization-method.md`): medir el ahorro por estrato (llano, subida, bajada) y contrastarlo con el patrón de km77 (> 10 % en subida, ~0 % en bajada).
3. **Ajuste del modelo de Willans** con segundos estables: obtener α0, α1, α2 por pasada y su dispersión entre pasadas.
4. **Prueba A/B del asistente:** pasada con consigna fija frente a pasada siguiendo el plan precalculado, mismo sentido y franja horaria, con tiempo total igual ±1 %. Objetivo de referencia: reproducir el orden de magnitud de Hellström (2–4 %).
5. **Saturación de batería en bajadas largas** cuando haya cobertura HV: comprobar si el SOC llega al tope y el coche pasa a freno de fricción.

## 4. Escalado a la red española

- Precalcular offline, por tramo de PK y sentido, la curva `consigna(s)` para varios `VOT_eff` (por ejemplo 0, 10, 20 €/h y “mismo tiempo”). Es un DP por tramo, paralelizable, y el resultado es un mapa ligero tipo capa de Waze.
- Usar RouteE-Powertrain (HEV) como segundo modelo independiente para estimar el ahorro en vehículos distintos del Kia y para detectar tramos donde los dos modelos discrepan.
- Ajustar `P_f` diario con la API de carburantes y mostrar “€ por hora ganada” por tramo.

## 5. Trabajo sugerido (tareas)

| # | Tarea | Depende de |
|---|---|---|
| R1 | Implementar cálculo de pendiente neutra y marcar tramos “frenada forzada” | Perfiles de vía |
| R2 | Ajuste Willans del consumo sobre telemetría propia, con intervalo | Reconstrucción temporal (v0.3) |
| R3 | DP en distancia con paso 50 m, rejilla 1 km/h, banda configurable | R2 + modelo físico (otro hilo) |
| R4 | Post-proceso a consignas enteras con histéresis y antelación | R3 |
| R5 | Comparador “€ por hora ganada” por tramo | R2 + precios |
| R6 | Baseline RouteE-Powertrain HEV para contraste | Perfiles de vía |
| R7 | Protocolo de pasadas A/B en la A6 | R4 |
