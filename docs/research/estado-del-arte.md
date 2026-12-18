# Estado del arte

Cada entrada indica método, datos de entrada, resultado y qué reutilizamos. Las cifras se citan tal como las publica cada fuente; no son comparables entre sí sin normalizar vehículo, ruta y referencia.

## 1. Control look-ahead con topografía (camiones y turismos)

### Hellström, Ivarsson, Åslund, Nielsen — Linköping / Scania (2007–2010)

- **Método:** programación dinámica (DP) en el dominio de la distancia, resuelta en línea en un horizonte deslizante. Entrada: perfil de pendiente de una base de datos a bordo + GPS. Salida: nuevas consignas para el cruise control convencional (y marcha).
- **Parámetros publicados:** horizonte **1.500 m** (30 pasos de **50 m**); banda de velocidad **79–89 km/h** alrededor de una consigna de ~85 km/h; límite de activación de freno 91 km/h. Criterio: combustible + β·tiempo.
- **Resultado (E4 Södertälje–Norrköping, ~120 km, 5 pares de pasadas):** combustible **−3,53 %** (36,33 → 35,03 L/100 km), tiempo −0,03 %, cambios de marcha **20 → 12 (−42 %)**. Conductores y pasajeros lo percibieron como natural.
- **Reutilizable:** estructura DP en distancia, paso de 50 m, horizonte 1–3 km, banda simétrica ±5 km/h, penalización de tiempo mediante multiplicador β. Es la referencia más sólida para nuestro caso porque **trabaja sobre el cruise control, no lo sustituye**.

### FHWA — “Eco-Drive Experiment on Rolling Terrain” (FHWA-HRT-18-010 / 18-037, 2017)

- **Método:** controlador superior con Principio del Mínimo de Pontryagin (PMP) que equilibra combustible, movilidad y confort; entradas: posición, velocidad, altitud futura y límite dinámico. Controlador inferior PID que sigue la velocidad, con reducción de frenada en bajadas.
- **Parámetros:** desviación permitida ±10 mph respecto al límite (en el ensayo), deceleración máxima −5 m/s².
- **Resultado:** Cadillac SRX 2013, 7 tramos ondulados en Virginia y Maryland (~76 km): **−2 % a −21,2 %** de combustible frente al cruise control comercial; tiempos “mayoritariamente dentro de ±5 %”.
- **Reutilizable:** términos de resistencia con `m·g·sin φ` y `μ·m·g·cos φ`; idea de “reducción de frenada”: el mayor ahorro está en no frenar en bajadas.
- **Advertencia:** la banda ±10 mph no es aceptable en España por encima del límite legal.

### Argonne National Laboratory — “Fuel Efficient Speed Optimization for Real-World Highway Cruising”

- **Método:** PMP con modelos cuadráticos del tren motriz, pendientes y límites constantes por tramos; se resuelven las velocidades de transición en cada unión de tramos. Simulación en Autonomie.
- **Resultado:** **> 8 %** de ahorro en dos rutas reales sin aumento significativo del tiempo.
- **Reutilizable:** segmentar la vía en tramos de pendiente constante (encaja con nuestra segmentación por PK) y optimizar solo las transiciones; extracción de pendiente y límites desde mapas digitales.

### Saerens, Van den Bulck y otros — velocidad óptima en colinas (PMP analítico)

- Línea de trabajo que obtiene soluciones casi analíticas para subir y bajar una colina: velocidad más baja en la subida, aceleración por gravedad en la bajada y transición antes de la cresta. Útil para validar que el optimizador numérico reproduce la forma cualitativa conocida.

### Yan, Li, Hong, Gao, Chen, Sun, Song — Eco-coasting con previsión de pendiente (arXiv 2111.07377, 2021)

- **Método:** compara corte de inyección frente a parada del motor (start/stop) en vela, con DP offline y MPC de enteros mixtos (MIMPC) online con restricción de tiempo mínimo apagado.
- **Resultado:** start/stop supera al corte de inyección (sin par de arrastre del motor); el MPC se acerca al óptimo DP sin aumentar el tiempo.
- **Reutilizable:** en un híbrido el motor puede apagarse en bajada; el modelo debe distinguir “vela con motor parado” de “retención”.

### Abtahi, Rabbani, Nazari — MPC de cruise control ecológico con autoajuste (arXiv 2309.09358)

- **Coste:** flujo de combustible al cuadrado + γ·(velocidad media del horizonte − referencia)²; γ ajustado por una red neuronal a partir de **3 km de pendiente futura con resolución de 30 m**. Horizonte N = 60 pasos (~1,8 km).
- **Reutilizable:** formular la penalización de tiempo como desviación de la velocidad media del horizonte respecto a la consigna, no punto a punto; da libertad local sin perder tiempo global.

### Tian, Xia, Shi — Planificación no lineal con pendiente (arXiv 2412.09424)

- NLP con modelo de consumo diferenciable, seguimiento de vehículo precedente y perfil de pendiente previsto. **−3,71 %** (turismo) y **−7,15 %** (camión diésel) frente a un QP de referencia, ejecutándose a ~25 Hz en hardware embebido.

## 2. Híbridos: velocidad y batería

### Zhang, Vahidi, Pisu, Li, Tennant — “Role of Terrain Preview in Energy Management of HEVs” (IEEE TVT, 2010)

- **Método:** DP y ECMS con previsión de pendiente frente a estrategias sin previsión, **a velocidad de crucero constante y conocida**. HEV paralelo de 2.000 kg, batería 5,5 Ah, SOC 0,6–0,8.
- **Resultado:** terreno real **−1 % a −4 %** de media; hasta −20 % en perfiles sintéticos. Los beneficios **disminuyen a mayor velocidad** y con baterías mayores.
- **Reutilizable:** incluso sin tocar la velocidad, vaciar algo de batería antes de una bajada larga para tener hueco de regeneración ahorra. En nuestro Kia no controlamos el SOC, pero sí podemos **medir** si el SOC se satura en bajadas largas de la A6 (cuando haya cobertura HV) y bajar la consigna antes de la bajada para no tener que frenar con fricción.

### Pulse and glide (Lee, Virginia Tech, 2009; SAE 2018-01-0871)

- Acelerar y planear alternativamente mejora el consumo frente a velocidad constante **a velocidades bajas y medias**, donde la aerodinámica pesa poco y el motor trabaja en zona de mejor rendimiento. A velocidad de autovía la ventaja se reduce mucho.
- **Reutilizable:** no prioritario para 110–120 km/h; útil para tramos de velocidad reducida.

## 3. Sistemas comerciales

| Sistema | Qué hace | Datos | Ahorro publicado |
|---|---|---|---|
| Scania Active Prediction / Volvo I-See / Mercedes PPC (camiones) | Ajustan consigna y marcha según topografía GPS en una banda alrededor de la consigna; ruedan en vela antes de crestas | Mapa con pendiente, horizonte de unos km | Cifras de fabricante no verificadas en esta revisión; la base académica contrastada es el ensayo de Linköping (−3,5 %) |
| Audi Predictive Efficiency Assistant (2015+) | Avisa en cuadro/HUD de curvas, rotondas, pendientes y límites; con ACC adapta la velocidad; activa vela si puede durar ≥ 5 s | Navegación + cámara de señales | Hasta −10 % en carretera convencional (fabricante) |
| Kia/Hyundai NSCC | Con Smart Cruise Control activo, decelera o limita aceleración en curvas de autopista | Navegación | No publicado; **no actúa por pendiente** ni en enlaces |
| Google Maps eco-routing | Elige ruta, no velocidad; estima combustible por ruta con tipo de motorización (gasolina, diésel, híbrido, eléctrico) | Modelos de NREL + datos de la EEA, pendiente, tráfico | Compara rutas; no da cifras por vehículo |
| EcoSpeed (2012) | App: ruta eficiente y velocidad sugerida en tiempo real, perfil de vehículo y precio local | GPS, límites, tráfico | “Hasta 30 %” (afirmación comercial no verificada) |
| CēVē | Velocidad sugerida para encadenar semáforos, alertas de límite por voz | Semáforos conectados (Norteamérica) | Sin cifras |
| IFPEN (Lakshmanan, Lemaire, Sciarretta, 2024) | Consigna de velocidad en tablet calculada con PMP en MPC de horizonte decreciente | Renault Zoe, ruta urbana con 9 semáforos | −4,6 % de energía con ≤ 2 % de cambio de velocidad media |

**Conclusión del barrido:** no hemos encontrado ninguna app de consumo que dé consignas del tipo “pon 118, ahora 112” basadas en **pendiente de autovía** para turismos. Los sistemas que lo hacen están integrados en el vehículo (camiones, Audi). El hueco que plantea el proyecto existe.

## 4. Evidencia española sobre velocidad y consumo

- Medición de km77 (2011, debate del límite de 110): bajar de 120 a 110 km/h reduce **~5 %** de media, **> 10 % en subida y ~0 % en bajada**. Este patrón (el ahorro se concentra en subidas) coincide con la teoría y es exactamente lo que debemos medir en la A6.
- Wolff (IZA DP 6788, 2012): los conductores reducen la velocidad apenas 0,27 mph por cada dólar/galón (elasticidad ≈ −0,01) y su valor implícito del tiempo es ≈ 50 % del salario bruto.

Enlaces completos en [fuentes.md](fuentes.md).
