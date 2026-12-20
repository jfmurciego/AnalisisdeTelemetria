# Auditoría de la metodología del optimizador

Fecha: 2026-12-18 · Motivo: la consigna recomendada apenas variaba (±4 km/h) y el trazo era grueso. Un conductor real reduce bastante en subidas largas y aprovecha las bajadas.

## Qué hacía la versión anterior

1. **Modelo de consumo**: fuerzas de rodadura, pendiente y aire, y combustible por la *línea de Willans* (cada kW en rueda cuesta lo mismo, más un consumo base), con un término cuadrático pequeño.
2. **Tramos fijos de 200 m** (500 m en el análisis nacional), con la pendiente media de cada tramo.
3. **Programación dinámica**: prueba todas las consignas de 1 en 1 km/h en cada tramo y elige la secuencia de menor coste (combustible × precio + tiempo × valor de la hora), con límites de aceleración y deceleración.
4. **Banda estrecha**: entre la consigna fijada − 8 y la consigna fijada, y nunca por encima del límite legal.
5. **Avisos filtrados**: solo cambios ≥ 3 km/h, separados ≥ 1 km y mantenidos ≥ 2 km.

## Por qué salía un trazo grueso y plano

| Causa | Efecto | Peso |
|---|---|---|
| **Modelo lineal (Willans)**: subir 100 m de desnivel cuesta lo mismo a 90 que a 120 km/h | Matemáticamente no hay motivo para subir más despacio; solo pesa el aire, igual que en llano | **Principal** |
| **Banda 112–120 y límite legal como techo** | En bajada no se puede ganar velocidad; en subida no se puede bajar de 112 | Alta |
| **Tramos fijos de 200–500 m** | Un tramo mezcla final de subida y comienzo de bajada; la pendiente se promedia y se aplana | Media |
| **Filtros de avisos** pensados para no distraer | Cambios reales de 3–6 km/h desaparecen del mapa | Media |

La primera causa es la importante y es una **conclusión física, no un fallo de código**: si el motor rindiera igual a cualquier carga, reducir en la subida no ahorraría. Que un conductor experimentado reduzca y ahorre indica que **el rendimiento empeora a alta carga**: la caja reduce marcha, sube el régimen, y en el híbrido el motor eléctrico asiste y esa energía se recupera después con pérdidas. El modelo tiene que representar eso.

## Cambios

1. **Codo de alta carga** en el modelo (`highLoadKneeW`, `highLoadPenalty`): por encima de una potencia en rueda (35 kW en el híbrido genérico) cada kW extra cuesta un 30 % más. Es un **supuesto** y se calibrará con RPM y caudal medidos en subidas reales (las sesiones del Kia ya tienen RPM y caudal; falta pendiente, es decir GPS o alineación con el perfil).
2. **Tramos adaptativos por rasante**: celdas de 50 m (el perfil viene cada 25 m) que solo se agrupan mientras la pendiente no cambie más de 0,75 puntos y el límite sea el mismo. Una recta larga es un tramo; cada cambio de rasante abre otro. En la A-6: unos 2.740 tramos homogéneos en lugar de 2.945 fijos que mezclaban rasantes.
3. **Banda amplia configurable** (por ejemplo 90–130 km/h).
4. **Límite legal como capa aparte**: el optimizador puede ignorarlo para calcular la "capa física" (qué haría el coche si solo importara la energía) y aplicarlo para los avisos al conductor. **Los avisos de conducción siempre respetan el límite**: no publicamos recomendaciones de superar la velocidad máxima.
5. **Regeneración sin abono por defecto**: abonar toda la energía regenerada hacía casi gratis frenar en bajada y quitaba el incentivo a llegar a la cima más despacio. En bajadas largas la batería del híbrido se llena; solo se abonará cuando haya SOC medido.
6. **Avisos detallados** para revisar el plan (cambios de 2 km/h cada 400 m), separados de los avisos de conducción.

## Resultado en la A-6 Madrid → A Coruña (híbrido genérico, valor del tiempo 18 €/h)

Velocidad media recomendada (km/h) según pendiente del tramo, en tramos con límite de 120:

| Pendiente | −6 % | −5 % | −4 % | −3 % | −2 % | 0 % | +2 % | +3 % | +4 % | +5 % | +6 % |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Antes (200 m, banda 112–120, sin codo) | 120 | 119 | 118 | 118 | 119 | 120 | 118 | 118 | 117 | 116 | 115 |
| Ahora, con límite legal (banda 90–120) | 118 | 118 | 117 | 117 | 118 | 119 | 117 | 115 | 111 | 108 | 104 |
| Ahora, capa física (banda 90–130, sin límite) | 126 | 125 | 124 | 123 | 122 | 121 | 119 | 117 | 114 | 112 | 108 |

- La consigna ya **baja 11–15 km/h en las subidas fuertes** y, en la capa física, **sube 4–6 km/h en las bajadas**. Con límite legal, antes de las bajadas fuertes la consigna cae unos kilómetros por hora para que la gravedad la devuelva a 120 sin frenar.
- Con límite legal y valor del tiempo de 18 €/h, la A-6 completa: −5,9 % de combustible con +2,2 % de tiempo (Madrid → A Coruña) y −5,8 % con +2,4 % en sentido contrario. Con la segmentación y la banda anteriores (y el mismo modelo con codo) salía −3,6 % con +1,3 %.
- En el Guadarrama (km 41–47) el límite es 100 km/h: ahí manda la señal, no el optimizador.

## Lo que sigue sin resolver

- **Calibrar el codo** con datos reales: sin pendiente medida en las sesiones no se puede separar "subo" de "acelero". Activar el GPS en Car Scanner resuelve esto en una sola pasada por el Guadarrama.
- **Velocidad dentro del tramo**: la programación dinámica da una consigna por tramo; la transición entre tramos se aproxima con aceleración máxima de 0,4 m/s² y deceleración de 0,5 m/s².
- **Tráfico y adelantamientos**: no modelados; el plan supone carretera libre.
- **Validación**: falta comparar con pasadas reales siguiendo el plan frente a crucero fijo (protocolo A/B en `docs/research/aplicacion-al-proyecto.md`).

## Contraste con la pasada real del Kia (Benavente → Madrid, 280 km)

Una pasada de Car Scanner (velocidad y caudal) se alineó con el perfil IGN de la A-6 (correlación 0,77 entre caudal y potencia prevista) y se resumió en 370 ventanas de 20 s, sin coordenadas ni horas (`/mnt/project-files/calibracion-kia/`, fuera de Git).

**Lo que dicen los datos:**

1. **Con potencia en rueda negativa el motor se apaga** (caudal 0 L/h): no hay consumo base en bajadas.
2. **No hay codo de alta carga hasta 39 kW**: ajustar un codo a 20, 25, 30 o 35 kW no mejora el error (RMSE 1,19 L/h en todos) y su coeficiente sale ligeramente negativo. Por encima de 39 kW no hay datos: el codo ni se confirma ni se descarta. **El codo del híbrido genérico es una hipótesis**, no un hecho medido.
3. **El mejor ajuste incluye la velocidad**: caudal ≈ 0,42 + 0,215·P[kW] + 0,026·v[km/h] L/h con motor encendido. Reproduce la curva llana medida: ≈ 5,4 L/100 km a 97 km/h y ≈ 6,1 a 120.
4. **El conductor**: 121–122 km/h en llano y en subidas hasta el 4 %, 117 en bajadas del 2–9 % y 105 en la subida fuerte (4–9 %), donde mantiene la potencia por debajo de ~25 kW.

**Con ese modelo del Kia en la A-6 completa** (límite legal, banda 90–120; se decide con la variante convexa y se mide con la real):

| Tiempo extra | Madrid → A Coruña | A Coruña → Madrid |
|---|---|---|
| ≈ 0 % | −0,5 % | −0,3 % |
| +2 % | 0,0 % | −0,3 % |
| +5 % | −2,2 % | −1,8 % |

**Conclusión honesta:** con lo medido hasta ahora, en este híbrido a velocidad de autovía **bajar la consigna ahorra bastante menos de lo que predicen los modelos genéricos** (un 2 % con un 5 % más de tiempo, frente a un 7–9 %). El consumo por kilómetro del Kia cambia poco entre 110 y 125 km/h. Esto es una sola pasada, con caudal OBD de resolución 1 L/h y potencias hasta 39 kW: hace falta al menos una pasada por subidas largas (más de 40 kW) y otra a consigna fija distinta para cerrar la cuestión del codo y de la curva por velocidad.

Las cifras del análisis nacional (`autovias-espana.md`) siguen usando el híbrido genérico con codo y deben leerse como **escenario con pérdida de rendimiento a alta carga**, no como predicción para el Kia.

## Calibración v2 del Kia (pasada A-6 completa)

Datos: una pasada real La Bañeza–Madrid (≈ 309 km), alineada a 1 Hz con el perfil IGN de la A-6
(9.915 de 12.976 s emparejados a menos de 60 m). No se incorporan trazas ni coordenadas al repositorio;
solo los agregados siguientes.

| Magnitud | Valor |
|---|---|
| Ventanas de 10 s útiles | 615 (de 657) |
| Potencia en rueda observada | −16,8 a 42,2 kW |
| Ajuste con motor encendido | caudal ≈ 1,158 + 0,178·P[kW] + 0,025·v[km/h] L/h (RMSE 1,40 L/h) |
| Codo de alta carga | no detectado hasta 42 kW (términos de codo negativos o sin mejora) |
| Con P ≤ 0 | caudal ≈ 0 (motor apagado) |
| L/100 km por velocidad (llano) | 6,5 (102) · 6,2 (107) · 6,4 (116) · 6,0 (120) · 5,9 (125) · 6,3 (130) · 6,8 (137) |

Resultado en la A-6 con el modelo v2 (decidido con la variante convexa, medido con el ajuste), frente a 120 fijo:

| Sentido | +0 % tiempo | +2 % tiempo | +4 % tiempo |
|---|---|---|---|
| La Coruña→Madrid (589 km) | −0,2 % | +0,1 % | −0,8 % |
| Madrid→La Coruña (589 km) | −0,4 % | −0,4 % | −1,4 % |

Lectura: con este coche y en el rango medido, el consumo casi no depende de la velocidad entre 105 y 125 km/h,
y redistribuir la velocidad entre tramos ahorra muy poco. La hipótesis de levantar el pie en subidas fuertes
no está probada ni refutada: falta una pasada con rampas largas por encima de 42 kW.

### Calibración v3 (sustituye a la v2): potencia sostenida

La v2 daba solo +22 % de consumo en llano de 100 a 150 km/h, cuando la física del aire pide en torno a +50 %.
Causa: con ventanas de 10 s, la batería del híbrido cubre los repechos cortos y la pendiente caudal/potencia sale
baja (η aparente 0,64). Al alargar la ventana, la pendiente sube y se estabiliza:

| Ventana | n | η aparente | Término de velocidad libre |
|---|---|---|---|
| 10 s | 615 | 0,64 | 0,025 L/h por km/h |
| 30 s | 200 | 0,60 | 0,025 |
| 60 s | 98 | 0,41 | −0,021 |
| 120 s | 51 | 0,36 | 0,000 |

Modelo v3: caudal ≈ 1,84 + P/(0,36·8,889) L/h con motor encendido y ≈ 0 con P ≤ 0 (RMSE 1,84 L/h, n 51).
En llano da 5,4 L/100 km a 100 km/h, 6,05 a 120 (medido ≈ 6,0) y 7,6 a 150.

Resultado en la A-6 con la v3, frente a 120 fijo:

| Sentido | +0 % tiempo | +2 % tiempo | +5 % tiempo |
|---|---|---|---|
| La Coruña→Madrid (589 km) | −0,5 % | −1,9 % | −4,0 % |
| Madrid→La Coruña (589 km) | −0,6 % | −2,3 % | −4,4 % |

Limitaciones: fuera de 105–135 km/h y de 42 kW es extrapolación física. Los repechos cortos (< 1 min) cuestan
menos de lo que dice el modelo, porque los cubre la batería.

## Subidas y bajadas del Kia, medidas bloque a bloque

Método: la pasada A-6 se corta en 587 bloques de 500 m (≈ 300 km), con la distancia por odometría y la
cota y la pendiente del perfil IGN. En cada bloque, la potencia media en rueda sale por física
(rodadura + aire + gravedad + energía cinética) y el consumo, del caudal medido. Los ficheros no traen
par ni carga del motor en carretera, y la "potencia" que registra la app se deriva del propio caudal, así
que no aporta información independiente.

| Pendiente del bloque | n | v media | P rueda | L/100 medido | L/100 modelo v3 |
|---|---|---|---|---|---|
| −8 a −4 % | 11 | 120 | −7 kW | 2,0 | 0,0 |
| −4 a −2 % | 17 | 121 | 4 kW | 3,7 | 2,3 |
| −2 a −1 % | 41 | 121 | 10 kW | 4,7 | 4,1 |
| −1 a 1 % | 349 | 120 | 18 kW | 6,0 | 6,1 |
| 1 a 2 % | 51 | 121 | 25 kW | 7,1 | 8,1 |
| 2 a 3 % | 25 | 118 | 29 kW | 8,1 | 9,2 |
| 3 a 4 % | 7 | 117 | 34 kW | 8,8 | 10,7 |

Caudal frente a potencia (442 bloques entre 100 y 135 km/h): q ≈ 3,08 + 0,271·P − 0,0021·P² L/h,
con el término cuadrático negativo y significativo (error estándar 0,0007). Es decir, el coste de cada kW
extra **baja** al subir la carga: el motor rinde mejor cargado y la batería ayuda en las subidas.
No hay codo de alta carga en el rango medido (hasta unos 40 kW sostenidos).

Subidas largas (2 km o más por encima del 1,5 %): 2,1 km al 4,0 %, 6,1 km al 2,5 % y 6,4 km al 2,8 %.
Cada kWh de energía potencial cuesta 0,18–0,24 L, frente a 0,31 L que supone el modelo v3.
En bajada el motor sigue gastando más de lo que el modelo supone (2–3,7 L/100), probablemente para cargar la batería.

Consecuencia para el optimizador: con este coche, bajar la velocidad en las subidas no ahorra, y el
modelo v3 lineal ya es conservador al respecto. Lo único que lo justificaría es un codo o un k₂ positivo,
y los datos del Kia dicen lo contrario hasta 40 kW. Para probar rampas más duras (> 5 %, > 45 kW) hace
falta otra pasada; para separar motor y batería, registrar el par o la carga calculada y la corriente de la
batería híbrida en carretera (en esta app esos PID solo aparecen en los trayectos urbanos).

## Curva propia del Kia (v5) y ahorro en la A-6

Ajuste conjunto en 434 bloques de 500 m (95–140 km/h) que separa el trabajo contra aire y rodadura
del trabajo de pendiente: 2,32 L/h + 0,276 L/kWh (aire, rodadura, inercia) + 0,137 L/kWh (pendiente).
La pendiente cuesta la mitad por kWh porque la batería ayuda al subir y se recarga al bajar.
Perfil `kia-hev-curve` (parámetro nuevo `gradeWorkFactor` = 0,50).

| Velocidad en llano | 100 | 110 | 120 | 130 | 140 |
|---|---|---|---|---|---|
| Medido (L/100 km) | 5,0 | 5,4 | 5,9 | 6,4 | 6,9 |
| Modelo v5 | 5,4 | 5,6 | 5,9 | 6,3 | 6,7 |

A-6, La Bañeza–Madrid (PK 303 → PK 6, 298,7 km), frente a ir siempre al límite legal (máx. 120).
Recorte con `route-cues.ts --from-km 290.6` sobre el perfil `a6-decreasing`.
Contraste con la pasada real: 288 km en movimiento, 16,7 L (5,79 L/100 km) y 154 min; el modelo a
velocidad legal da 17,1 L (5,73 L/100 km) y 155 min.

| Estrategia | Litros | Tiempo | Ahorro | Tiempo extra |
|---|---|---|---|---|
| Límite legal | 17,1 | 155 min | — | — |
| Plan, +2 % de tiempo | 16,8 | 158 min | −1,9 % | +1,8 % |
| Plan, +5 % de tiempo | 16,5 | 162 min | −3,8 % | +4,8 % |
| Fijo a 115 | 16,7 | 161 min | −2,6 % | +3,8 % |
| Plan, +10 % de tiempo | 16,3 | 165 min | −4,6 % | +6,8 % |
| Fijo a 110 | 16,3 | 167 min | −5,0 % | +8,0 % |

Madrid–La Bañeza (PK 6 → 303, 298,6 km): límite legal 17,7 L y 154 min; plan −1,5 %, −3,4 % y −4,3 %
con +1,8 %, +4,8 % y +7,2 % de tiempo.
Corrección: una versión anterior de esta tabla daba 34,3 L y 301 min; eran los 589 km de la A-6 completa
(La Coruña–Madrid), mal etiquetados como La Bañeza–Madrid.
Lectura: casi todo el ahorro viene de bajar la velocidad media; repartirla por tramos añade unas
cuatro décimas a igual tiempo.
