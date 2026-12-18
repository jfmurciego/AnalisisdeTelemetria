# Auditoría de brechas: optimizador de crucero del Kia

Revisión de solo lectura del [motor de consigna de la PR #7](https://github.com/jfmurciego/AnalisisdeTelemetria/blob/f706d35601e8c0ba13c46b5530e2b7d2bcf399f7/lib/optimizer/cruise-plan.ts) y del [modelo de vehículo de la PR #4](https://github.com/jfmurciego/AnalisisdeTelemetria/blob/db3799f7bd2c49427d5e44f751cdde0255e06474/lib/model/vehicle-physics.ts). Este documento no modifica ni sustituye los optimizadores existentes. La única decisión que se recomienda al conductor es la consigna de velocidad. El aviso de límite se mantiene informativo y queda fuera de esta auditoría.

| Brecha | Evidencia y efecto | Criterio de aceptación |
| --- | --- | --- |
| La referencia recorta el espacio de búsqueda. | [La malla de candidatos](https://github.com/jfmurciego/AnalisisdeTelemetria/blob/f706d35601e8c0ba13c46b5530e2b7d2bcf399f7/lib/optimizer/cruise-plan.ts#L219-L238) se construye alrededor de la referencia. A 120 km/h, con el margen por defecto de ±10, el motor no evalúa 100 ni 90 (el mapa permite ampliarlo hasta ±20). | Desacoplar referencia y espacio de búsqueda. Una prueba sintética debe demostrar que un candidato fuera de la banda antigua puede entrar y ganar cuando mejora el objetivo dentro del dominio factible del modelo. No se fija de antemano qué velocidad debe ganar. |
| Los objetivos están condicionados por el crucero fijo. | [Consumo y tiempo](https://github.com/jfmurciego/AnalisisdeTelemetria/blob/f706d35601e8c0ba13c46b5530e2b7d2bcf399f7/lib/optimizer/cruise-plan.ts#L247-L282) filtran candidatos por tiempo o consumo del plan de referencia. Los selectores ya existen; la brecha es su significado. | En el mismo conjunto factible, el modo **tiempo** escoge el menor tiempo aunque consuma más; el modo **consumo** escoge el menor consumo aunque tarde más, con un estado de carga final comparable. Mostrar ambas magnitudes y sus diferencias frente al plan de referencia. Comprobar con dos casos sintéticos donde las restricciones actuales excluyan al ganador de cada modo. |
| El modelo agrupa respuestas distintas del tren motriz. | [El consumo por tramo](https://github.com/jfmurciego/AnalisisdeTelemetria/blob/db3799f7bd2c49427d5e44f751cdde0255e06474/lib/model/vehicle-physics.ts#L181-L204) depende de potencia, energía en rueda y parámetros de ajuste; no predice marcha, RPM ni reparto instantáneo entre motor térmico y batería. El codo de alta carga no demuestra una reducción real. | Comparar el modelo actual y el candidato en viajes completos ya registrados, separados del ajuste. Medir error de combustible por viaje y por subida, acierto en las reducciones de marcha donde sean observables y diferencia de carga final. Declarar qué se midió, qué se infirió y dónde faltan señales; no presentar un mapa de otro motor como mapa validado del Kia. No exigir una pasada por cada velocidad. |
| No está aislada la causa en La Mota del Marqués. | Caso comunicado en la A-6, sentido de PK creciente: la consigna mostrada no baja en una subida acusada. No se ha reproducido aquí con el perfil ejecutado; puede ser entrada, espacio de búsqueda, puntuación o [agrupación de consignas cortas](https://github.com/jfmurciego/AnalisisdeTelemetria/blob/f706d35601e8c0ba13c46b5530e2b7d2bcf399f7/lib/optimizer/cruise-plan.ts#L177-L213). | Reproducir el caso indicando SHA, versión del perfil, PK y sentido, longitud y rasante leídas, candidatos evaluados y elección antes y después de agrupar. Para cada candidato relevante, mostrar tiempo, combustible y, si el modelo lo permite, marcha y energía de batería. Explicar por qué no ganó la consigna inferior, o mostrar que la predicción no permite distinguirlas. |

**Validación:** usar casos sintéticos para las pruebas de regresión en Git; ejecutar la validación con telemetría existente fuera del repositorio y publicar solo resultados agregados. Si predecir la respuesta de la transmisión no mejora los resultados fuera de muestra, conservar el modelo actual como referencia y documentar el límite de confianza. Cualquier implementación y cambio de comportamiento se revisará en otra PR.

## Contraste con el código y los datos (18-12-2026)

Revisión de cada brecha sobre la PR #7 (`f706d35`, motor de consigna 0.5.0), el perfil v0.6 de la A-6 creciente con celdas de 50 m y las ventanas de 20 s de la pasada Benavente–Madrid (346 ventanas con potencia en rueda positiva, hasta 39 kW).

### 1. La referencia recorta el espacio de búsqueda: se acepta en parte

Es cierto que solo se evalúan velocidades en [V − margen, V + margen], pero el margen ya es un parámetro (`belowKph`, `aboveKph`) y el mapa ofrece ±5, ±10, ±15 y ±20. Lo que faltaba era saber cuándo la banda decide el resultado. Aplicado en la PR #7 (`fd36969`, motor 0.5.1): cada consigna lleva `bandLimited` cuando la óptima cae en un extremo de la banda, y una prueba sintética comprueba que, al ampliar la banda, gana una velocidad que estaba fuera de la antigua y el objetivo mejora.

### 2. Los objetivos están condicionados por el crucero fijo: se descarta

La restricción es deliberada y está documentada en la cabecera de `cruise-plan.ts`. Sin ella, ambos modos degeneran: el modo **tiempo** elegiría siempre el extremo superior de la banda y el modo **consumo**, el inferior, en todos los tramos. Eso equivale a cambiar la velocidad de referencia, no a repartirla mejor. El intercambio libre entre tiempo y combustible ya existe en el modo **coste** (precio · energía + valor del tiempo · horas), y el mapa ya muestra las diferencias de energía y tiempo frente a la velocidad fija. La parte del estado de carga sí es válida, y se trata en el punto 3.

### 3. El modelo agrupa respuestas distintas del tren motriz: se acepta como límite

El modelo no predice marcha, régimen ni reparto entre motor térmico y batería, y no sigue el estado de carga. Con los datos actuales, el Kia no muestra codo de alta carga: el residuo medio de la recta caudal–potencia es −0,30, +0,21, −0,12 y −0,01 L/h en los intervalos de 0–10, 10–20, 20–30 y 30–40 kW. En las 15 ventanas en subidas de más del 2,5 % es −0,30 L/h. Por eso el ajuste v3 es lineal. El codo de los perfiles genéricos es un supuesto. Aplicado en la PR #4 (`db6a4b9`): la documentación del modelo ya no presenta el codo como la razón general para subir más despacio. Queda pendiente la validación fuera de muestra con las pasadas de septiembre, por viaje y por subida, y con el estado de carga cuando la señal exista. A 120 km/h, una subida del 4 % pide unos 38 kW en rueda, en el borde de lo medido.

### 4. La Mota del Marqués: reproducido y explicado

A-6, sentido creciente, subida de 1,8 km al 3,5–4,3 % entre los PK 206,6 y 208,4 (cota 764 → 828 m), justo después de La Mota (PK 203). Kia v3, V = 120, modo consumo, margen ±10:

| Variante | Consigna en la subida | Ahorro en la A-6 completa |
| --- | --- | --- |
| Plan del mapa (consignas de menos de 300 m unidas) | 119, dentro de una consigna de 67,9 km (PK 145,7–210,6) | 0,62 % |
| Sin unir consignas cortas | 119 | 1,08 % |
| Híbrido genérico (con codo supuesto), plan del mapa | 119, 116 y 112 | 2,13 % |

La causa no es la banda ni la agrupación, porque sin agrupar la elección es la misma. Es el modelo: con Willans lineal, el término de pendiente no depende de la velocidad, y ganar un segundo cuesta 0,001716 L tanto en llano como al +2 % o al +4 %. La predicción no distingue entre bajar en la subida y bajar en el llano, así que la consigna en la subida es un empate, no una recomendación. El ahorro del Kia viene de las bajadas, donde la potencia en rueda sería negativa. En la versión sintética de esta subida, sin bajada que aporte tiempo, el plan del Kia se queda en 120 y no ahorra nada; el genérico baja a 113. Ambas cosas quedan como prueba de regresión en la PR #7.

Para que la consigna baje en esta subida haría falta medir una penalización real por encima de unos 35–40 kW, es decir, pasadas en subidas largas con más carga o a más velocidad. Hasta entonces, la conclusión es que, con lo medido, subir La Mota más despacio a igual tiempo no ahorra combustible al Kia.

**Corrección de la PR #7 encontrada en esta revisión:** la prueba `consumo (Kia fitted …)` decía «más lento en la subida», pero con el Kia el plan va a 118 km/h tanto en el llano anterior como en la subida. Se ha cambiado su descripción para que no afirme un efecto que el modelo no produce.
