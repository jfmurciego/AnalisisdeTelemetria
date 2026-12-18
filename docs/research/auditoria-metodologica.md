# Auditoría metodológica del optimizador frente a la literatura

Revisión `r1` (2026-12-18), sobre la rama del optimizador en su commit `e5eab25`. Solo lectura: este documento no modifica ese código. Responde a la observación del usuario: **la granularidad es muy gruesa, en subidas no reduce donde él reduce, en bajadas no aprovecha y la variación de velocidad es mínima.**

## Diagnóstico

Las cuatro observaciones tienen causa identificable en el método, no en los datos.

### 1. Granularidad: tres capas de suavizado acumuladas

| Capa | Valor actual | Referencia en literatura |
|---|---|---|
| Longitud de tramo del DP (`buildSegments`) | 200 m | 50 m (Hellström, ensayo real); 30 m (Abtahi, MPC) |
| Media móvil de velocidades en avisos (`smoothingWindow`) | 3 tramos = 600 m | Ninguna; los sistemas reales suavizan la ejecución, no el plan |
| Permanencia mínima de una consigna de eficiencia (`ecoMinHoldM`) | 2.000 m | 500 m razonable; ecoDriver pide avisos intermitentes, pero en el punto del evento |

Un cambio de rasante típico de autovía dura entre 300 y 800 m. Con tramos de 200 m, media de 600 m y permanencia de 2 km, **el evento desaparece antes de llegar al aviso**. La pendiente se promedia dentro del tramo, así que una rampa corta del 5 % entre dos llanos se queda en un 2 %, que no activa nada.

**Recomendación:** DP a 50 m (el coste crece linealmente: 4× tramos, sigue siendo milisegundos por km). Sin media móvil sobre el plan. Agregar **después** del DP, y solo uniendo tramos contiguos cuya consigna óptima difiera menos de 2 km/h: si es una recta homogénea, se agrega; si hay cambio de rasante, no. Es justo el criterio que propone el usuario.

### 2. Subidas: el modelo casi no premia ir más lento

Con un modelo de Willans (combustible ∝ energía en rueda / η + pérdida base), la energía para subir un puerto (`m·g·Δh`) **no depende de la velocidad**. La revisión de Vahidi y Sciarretta lo dice explícitamente: la pendiente “desaparece” de la energía integrada. Lo único que premia aflojar en la subida es:

- la resistencia aerodinámica, igual que en llano;
- el término cuadrático (`quadraticLossPerW = 3e-6 1/W`): a 30 kW de potencia en rueda añade ≈ 2,7 kW de pérdida (~9 %). Es un supuesto sin calibrar.

En el coche real, el ahorro en subida (km77 midió > 10 % al pasar de 120 a 110) viene de **efectos que el modelo no tiene**: reducción de marcha de la caja de doble embrague, subida de régimen, enriquecimiento a plena carga y entrada del motor eléctrico con descarga de batería que luego hay que reponer. Todos son no lineales con la potencia.

**Recomendación:** sustituir el supuesto por un **mapa de consumo empírico** ajustado con la telemetría propia: caudal de combustible en función de (potencia en rueda estimada, velocidad) o de (RPM, par). La telemetría Kia ya tiene RPM, velocidad y caudal en 7/7 sesiones. Si la curva real se dobla hacia arriba a alta carga, el DP empezará a aflojar en las subidas por sí solo. Si no se dobla, el criterio del usuario no se confirmaría en ese coche, y eso también es un resultado.

### 3. Bajadas: el plan no puede “cargar” velocidad

Para aprovechar una bajada hay que **llegar más lento y dejar que la gravedad suba la velocidad**. Eso exige:

- **Margen por encima de la velocidad de entrada.** En el código actual `cruiseBand` fija `maxKph = min(consigna, límite)` y además `entrySpeedKph = maxKph`: el plan entra al tramo **en el techo de la banda** y la banda solo permite ir más despacio. En una bajada lo único posible es frenar.
- **Que frenar cueste.** `creditRegen` está activo por defecto (solo se desactiva con `false`) y acredita la regeneración (η = 0,6) como combustible ahorrado. Frenar en bajada sale “barato” en el modelo y el DP no tiene motivo para llegar más lento.

**Recomendaciones:**

- Calcular siempre el plan **físico** sin límite legal, como referencia de análisis (lo que pide el usuario: “el límite legal lo ponemos aparte, como el GPS”). Mostrar como **consigna** el mínimo entre ese plan y el límite. Así se ve dónde la física pide más velocidad y la ley no deja, y dónde conviene llegar por debajo del límite a una bajada para no frenar.
- No acreditar la regeneración por defecto mientras no haya cobertura HV para medirla; usarla solo como análisis de sensibilidad.
- Usar `lib/analysis/neutral-grade.ts` (este PR) para marcar los tramos donde mantener la consigna obliga a frenar, y comprobar que el plan llega a ellos con margen.

### 4. Amplitud de la variación

La literatura con ahorro real trabaja con bandas de **±5 km/h** (Hellström) a **±16 km/h** (FHWA, ±10 mph). Si el plan apenas varía, hay que comprobar tres cosas: que la banda no esté recortada por el límite (punto 3), que el valor del tiempo no esté castigando demasiado cada km/h perdido (a 21 €/h el óptimo en llano ya roza 120) y que el modelo tenga no linealidad en subida (punto 2).

## Criterio propio propuesto

1. **Resolución de cálculo fina y agregación posterior por homogeneidad**, nunca suavizado del plan.
2. **Modelo de consumo empírico del coche concreto** antes que parámetros genéricos. El genérico sirve para el mapa nacional por tipo de vehículo, siempre etiquetado como tal.
3. **Dos capas separadas:** física (sin límite) y consigna (con límite y reglas de aviso).
4. **Validación con pasadas A/B en la A6**, contrastando el plan con lo que el conductor hace de forma intuitiva. Si el conductor ahorra más que el plan en un tramo, el modelo está incompleto en ese tramo y se investiga.
5. **Avisos donde hay energía en juego** (frenada forzada, subida con cambio de marcha, rasante), no en toda la ruta.
