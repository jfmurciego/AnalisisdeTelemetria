# Consigna de crucero por tramo

Un mapa que te dice **a qué velocidad poner el control de crucero en cada tramo** de 27 autovías y autopistas españolas, en los dos sentidos, para gastar menos combustible sin llegar más tarde (o llegar antes sin gastar más).

## Cómo se usa

1. **Arriba eliges** la vía, el sentido, desde dónde y hasta dónde (por ejemplo, Collado Villalba → La Bañeza), tu coche y qué quieres optimizar:
   - **Consumo**: llegas a la misma hora que yendo siempre a la misma velocidad, gastando lo mínimo.
   - **Tiempo**: gastas lo mismo y llegas lo antes posible.
   - **Coste €**: el equilibrio entre combustible y tu tiempo, con el precio del litro y lo que vale para ti una hora.
2. **Mueve la velocidad de referencia** (de 80 a 150 km/h). Al momento ves los litros, el tiempo, los euros y el *sweet spot*, la velocidad fija que menos te cuesta.
3. **El mapa y la lista** te dan la consigna de cada tramo, con su pendiente, su PK y el pueblo más cercano. Cada consigna se puede subir o bajar a mano.
4. **Pulsa en el mapa** sobre la carretera para ver la ficha de ese punto: PK, pueblo, cota, pendiente, límite y consigna. Desde ahí puedes empezar o terminar el recorrido.
5. **Pulsa "Navegar"** y el mapa te va avisando, también por voz, antes de cada cambio de velocidad.

El límite legal no recorta la consigna. Solo aparece un aviso pequeño, que se puede quitar, cuando la consigna lo supera. La responsabilidad de la velocidad es siempre del conductor, y los avisos no sustituyen a las señales ni al tráfico.

## Qué hace por dentro, sin tecnicismos

1. **La carretera se trocea según su forma.** Tenemos la altura de la carretera cada 25 metros, del Instituto Geográfico Nacional. Se mira cada trozo de 50 metros y se juntan los trozos seguidos con la misma pendiente. Así, una recta larga es un solo tramo y cada cambio de rasante abre uno nuevo. Ningún tramo pasa de 2 km.
2. **Se calcula cuánto gasta el coche en cada tramo a cada velocidad.** Se tiene en cuenta el rozamiento de las ruedas, la cuesta, el aire (que cuenta más cuanto más rápido vas) y lo que cuesta acelerar.
3. **Se busca la mejor combinación de velocidades.** Un método de optimización clásico prueba todas las combinaciones posibles con cambios suaves de velocidad y se queda con la que gasta menos para el objetivo elegido. Se usa el mismo método que los camiones con "crucero predictivo".
4. **Se agrupan las velocidades en consignas que se puedan seguir.** Los tramos seguidos con la misma velocidad forman una consigna, y ninguna dura menos de 300 m (unos 9 segundos).

## Qué esperar (y por qué)

- **En bajadas fuertes** (más del 3–4 % yendo a 120), la cuesta empuja más de lo que frena el aire. A velocidad fija, el coche tendría que frenar y esa energía se pierde. Compensa dejarlo correr y llegar a la bajada algo más despacio.
- **En subidas fuertes**, cuando el motor tiene que dar mucha potencia (más de unos 40 kW en las ruedas), rinde peor. Compensa aflojar.
- **En llano y en pendientes suaves** casi no compensa variar. Ir más rápido en un sitio para ir más despacio en otro gasta más por el aire.
- **Ahorro típico a la misma hora de llegada**: alrededor de un 0,5 % en la meseta (Collado Villalba → La Bañeza) y entre un 4 y un 6 % en puertos como Manzanal y Piedrafita (La Bañeza → Becerreá). Lo que de verdad mueve el consumo es la velocidad de referencia: ir a 115 en vez de 120 ahorra cerca de un 5 % y cuesta unos 6 minutos en 265 km.

## Tu coche ("Tu Kia")

El perfil "Tu Kia" se ha ajustado con tus pasadas de Car Scanner. Esas pasadas no guardaron posición GPS continua. La de Benavente a Madrid se ha colocado sobre el perfil de la A-6 haciendo coincidir el consumo medido con el que predice la cuesta. Encaja bien: la correlación es de 0,78, y baja a 0,26–0,41 si se desplaza 5–20 km. De ahí salen tres cosas:

- En bajadas de más del 2 % el motor se apaga: el consumo es 0.
- Con el motor en marcha, el consumo crece en línea recta con la potencia hasta 40 kW en las ruedas. Por encima apenas hay datos, así que el "codo" de rendimiento a partir de 40 kW es un **supuesto**.
- La recarga de la batería en las bajadas no se descuenta del consumo, porque la batería de un híbrido es pequeña y se llena pronto.

El resto de coches son perfiles genéricos.

## Fuentes de datos

- Trazado: © colaboradores de OpenStreetMap (ODbL).
- Altura: IGN MDT25 (CC BY 4.0).
- Mapa base: Natural Earth.
- Municipios: es-atlas (IGN), con la población del padrón del INE.

---

## Apéndice técnico

**Motor** (`engine.js`, v0.4.0). Es un port en JavaScript de `lib/model/vehicle-physics.ts` y del optimizador de `lib/optimizer/speed-profile.ts`. `tests/speed-map-engine.test.ts` comprueba que da los mismos números que el código TypeScript:
- energía por tramo;
- programación dinámica;
- segmentación por rasante (`buildAdaptiveSegments` frente a `rasanteSegments`).

**Modelo del coche**. El combustible de un tramo se calcula así:

```
(E⁺/η + k₂·P²·t + c·max(P − P_codo, 0)·t/η + P_base·t) / PCI
```

- `E⁺` es la energía positiva en rueda: rodadura, pendiente, aire y cambio de energía cinética.
- La regeneración solo se descuenta en el eléctrico.

**Planificador** (`blockPlan`):
1. Celdas de 50 m (`grade50` en la capa de datos).
2. Tramos por rasante: tolerancia de 0,75 puntos, máximo 2 km, se corta si cambia el límite.
3. Programación dinámica por tramo de rasante:
   - rejilla de 1 km/h en [V − margen, V + margen];
   - aceleración ≤ 0,4 m/s² y deceleración ≤ 0,5 m/s²;
   - se entra y se sale a V;
   - penalización de 0,0005 L por cambio de consigna.
4. λ se ajusta por bisección según el modo. Se guarda el mejor plan factible de todos los probados, con la velocidad fija como candidato.
5. Las consignas de menos de 300 m se unen a la vecina más parecida.

El cambio de velocidad se cobra repartido a lo largo del tramo de rasante, igual en la optimización que en la evaluación.

**Generar los datos**:

```bash
node --experimental-strip-types scripts/build-speed-map.ts <dir-perfiles> tools/speed-map/data --places municipios.json
```

- Por cada vía y sentido escribe:
  - geometría, cota y PK cada 200 m;
  - `grade50`: cuatro pendientes de 50 m por cada tramo de 200 m;
  - límite;
  - municipios cercanos (≤ 5 km) con su población;
  - `index.json`.
- `municipios.json` es `[[nombre, lat, lon, población], ...]`.
- El mapa base `data/basemap.json` y `data/provincias.json` se generan aparte con los mismos orígenes.
- Los datos derivados y las trazas de Car Scanner no se versionan.
