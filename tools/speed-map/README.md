# Consigna de crucero por tramo

Un mapa que te dice **a qué velocidad poner el control de crucero en cada tramo** de 27 autovías y autopistas españolas, en los dos sentidos, para gastar menos combustible sin llegar más tarde (o llegar antes sin gastar más).

## Cómo se usa

1. **Arriba eliges** la vía, el sentido, desde dónde y hasta dónde (por ejemplo, Collado Villalba → La Bañeza), tu coche y qué quieres optimizar:
   - **Consumo** (por defecto): vas a tu velocidad en llano y en bajadas, y en las subidas bajas según la pendiente. La regla se puede cambiar; por defecto, nada hasta el 1 %, −20 km/h al 3 % y −30 km/h al 5 % (entre medias se interpola y nunca baja de 60).
   - **Misma hora**: llegas a la misma hora que yendo siempre a la misma velocidad, gastando lo mínimo.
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
- **En subidas fuertes** tu Kia v4 reduce de marcha y sube de vueltas, y cada km/h cuesta más. En modo coste la consigna baja: con tu hora a 10 €/h, unos 100–105 km/h en La Mota del Marqués, Guadarrama, Manzanal o Piedrafita; con 15 €/h se queda en 112–120.
- **En llano y en pendientes suaves** casi no compensa variar. Ir más rápido en un sitio para ir más despacio en otro gasta más por el aire.
- **Coste €** busca entre 60 y 150 km/h la velocidad de cada tramo que minimiza combustible más tu tiempo. Lo que más mueve el resultado es lo que vale para ti una hora.

## Tu coche ("Tu Kia")

Es el coche por defecto (v4) y está ajustado con tu pasada La Bañeza–Madrid del 5-9 de Car Scanner (velocidad, caudal y RPM), colocada sobre el perfil de la A-6:

- marchas medidas: 6ª 46,0, 5ª 37,5 y 4ª 27,8 km/h por cada 1000 rpm;
- la caja reduce a 5ª hacia 105 Nm y a 4ª hacia 130 Nm, así que en las subidas fuertes el motor sube de vueltas y gasta más por cada km/h;
- fricción según el régimen (correlación de Heywood para 1,58 L) y rendimiento indicado del 39,8 %;
- sin carga, el motor se apaga.

**Límite importante**: lo medido va de 85 a 140 km/h; fuera es extrapolación y el mapa lo avisa. En las subidas la batería empuja y se recarga después, y la pasada no registra esa carga.

El modelo anterior (v3, lineal) sigue en la lista para comparar.

El resto de coches son perfiles genéricos.

## Fuentes de datos

- Trazado: © colaboradores de OpenStreetMap (ODbL).
- Altura: IGN MDT25 (CC BY 4.0).
- Mapa base: Natural Earth.
- Municipios: es-atlas (IGN), con la población del padrón del INE.

---

## Apéndice técnico

**Núcleo único**:
- El planificador es `lib/optimizer/cruise-plan.ts` (v0.5.0), sobre `lib/model/vehicle-physics.ts`, `lib/model/vehicle-catalog.ts` y `buildAdaptiveSegments` de `lib/optimizer/speed-profile.ts`.
- `tools/speed-map/engine.js` se genera con `node --experimental-strip-types scripts/build-speed-map-engine.ts`: vite empaqueta `tools/speed-map/engine-entry.ts`. No se versiona.
- Las pruebas están en `tests/cruise-plan.test.ts`.

**Planificador** (`planCruise`):
1. Celdas de 50 m (`grade50` en la capa de datos).
2. Tramos por rasante con `buildAdaptiveSegments`: tolerancia de 0,75 puntos, máximo 2 km, se corta si cambia el límite.
3. Programación dinámica por tramo de rasante:
   - rejilla de 1 km/h entre 60 y 150 km/h;
   - aceleración ≤ 0,4 m/s² y deceleración ≤ 0,5 m/s²;
   - se entra y se sale a V;
   - penalización de 0,0005 L por cambio de consigna.
4. λ se ajusta por bisección según el modo. Se guarda el mejor plan factible de todos los probados, con la velocidad fija como candidato.
5. Las consignas de menos de 300 m se unen a la vecina más parecida.

El perfil de decisión (`decisionParams`) puede ser distinto del de evaluación. El cambio de velocidad se cobra repartido a lo largo del tramo de rasante, igual en la optimización que en la evaluación.

**Publicar**: ver `docs/despliegue-mapa.md` (GitHub Pages, activación manual).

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
