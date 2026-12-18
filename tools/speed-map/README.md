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

## En el coche: la app con GPS

Abre `conducir.html` (o el enlace "📱 Modo conducción" del planificador) en el móvil y pulsa **Empezar con GPS**.

- **Te sitúa sola** en la autovía y el sentido. Al arrancar necesita que te muevas unos metros para saber por qué calzada vas.
- **La cifra grande** es la velocidad a marcar en el control de crucero ahora mismo. Debajo ves cuánto se aparta de tu referencia.
- **Abajo** tienes el siguiente cambio: a qué distancia, a qué velocidad, por qué (subida, bajada…), su PK y el pueblo más cercano.
- **Por voz** te avisa unos 20 segundos antes de cada cambio de 2 km/h o más, y otra vez al llegar.
- **La pantalla no se apaga** mientras la app está abierta.
- **Sin conexión**: en ⚙ → *Sin conexión* puedes descargar las vías que vayas a usar (o todas, unos 4,5 MB). Las que abras con conexión también se guardan.
- **Instalar**: en Android, menú del navegador → *Instalar aplicación*; en iPhone, Compartir → *Añadir a pantalla de inicio*.
- **Simulación**: en ⚙ puedes recorrer cualquier vía sin moverte, para probarla.

Los ajustes (coche, velocidad de referencia, prioridad y margen) son los mismos que en el planificador. El plan se calcula para los 150 km siguientes y se rehace solo. Configura todo antes de arrancar: la app no se debe tocar conduciendo.

El GPS y el modo sin conexión necesitan la versión web (https, por ejemplo GitHub Pages). En la vista previa del artefacto el GPS está bloqueado y solo funciona la simulación.

El límite legal no recorta la consigna. Solo aparece un aviso pequeño, que se puede quitar, cuando la consigna lo supera. La responsabilidad de la velocidad es siempre del conductor, y los avisos no sustituyen a las señales ni al tráfico.

## Qué hace por dentro, sin tecnicismos

1. **La carretera se trocea según su forma.** Tenemos la altura de la carretera cada 25 metros, del Instituto Geográfico Nacional. Se mira cada trozo de 50 metros y se juntan los trozos seguidos con la misma pendiente. Así, una recta larga es un solo tramo y cada cambio de rasante abre uno nuevo. Ningún tramo pasa de 2 km.
2. **Se calcula cuánto gasta el coche en cada tramo a cada velocidad.** Se tiene en cuenta el rozamiento de las ruedas, la cuesta, el aire (que cuenta más cuanto más rápido vas) y lo que cuesta acelerar.
3. **Se busca la mejor combinación de velocidades.** Un método de optimización clásico prueba todas las combinaciones posibles con cambios suaves de velocidad y se queda con la que gasta menos para el objetivo elegido. Se usa el mismo método que los camiones con "crucero predictivo".
4. **Se agrupan las velocidades en consignas que se puedan seguir.** Los tramos seguidos con la misma velocidad forman una consigna, y ninguna dura menos de 300 m (unos 9 segundos).

## Qué esperar (y por qué)

- **En bajadas fuertes** (más del 3–4 % yendo a 120), la cuesta empuja más de lo que frena el aire. A velocidad fija, el coche tendría que frenar y esa energía se pierde. Compensa dejarlo correr y llegar a la bajada algo más despacio.
- **En subidas fuertes** solo compensa aflojar si el motor rinde peor cuando da mucha potencia. En los coches genéricos se supone que sí (por encima de unos 40 kW en las ruedas). En tu Kia, tus datos no lo muestran: para él, ganar o perder un segundo cuesta lo mismo en subida que en llano, así que en las subidas la consigna apenas se mueve y el ahorro sale de las bajadas.
- **En llano y en pendientes suaves** casi no compensa variar. Ir más rápido en un sitio para ir más despacio en otro gasta más por el aire.
- **Ahorro típico a la misma hora de llegada** con tu Kia: prácticamente nulo en la meseta (Collado Villalba → La Bañeza), porque el motor ya se apaga solo en las bajadas, y de unos 0,16 L (cerca de un 2 %) en los puertos de Manzanal y Piedrafita (La Bañeza → Becerreá). Lo que de verdad mueve el consumo es la velocidad de referencia: ir a 115 en vez de 120 ahorra cerca de un 3 % y cuesta unos 6 minutos en 265 km.

## Tu coche ("Tu Kia")

Es el coche por defecto y está calibrado con tus pasadas de Car Scanner. La pasada La Bañeza–Madrid se colocó sobre el perfil de la A-6, haciendo coincidir el consumo medido con el que predice la cuesta. De ahí sale el modelo:

- con el motor en marcha, el consumo es de unos 1,84 + 0,31 × potencia en las ruedas (kW) litros por hora (rendimiento sostenido del 36 %, medido en ventanas de 2 minutos, porque la batería cubre los repechos cortos);
- sin carga, el motor se apaga;
- en llano sale 5,4 L/100 km a 100 km/h, 6,05 a 120 y 7,6 a 150.

Para decidir las consignas se usa una variante sin apagado de motor, porque con el apagado el optimizador alternaría acelerar y soltar sin sentido. Los litros que ves son los del ajuste.

**Límite importante**: casi todo lo medido está entre 100 y 135 km/h. Fuera de ese rango la curva es una extrapolación. El mapa lo avisa, y entonces el *sweet spot* no es fiable. Como el motor ya se apaga en las bajadas, variar la consigna a igual hora de llegada apenas ahorra en la meseta; en los puertos sí rinde algo. Para afinarlo hacen falta pasadas a velocidad constante a 100, 110, 130 y 140 km/h.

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
   - rejilla de 1 km/h en [V − margen, V + margen];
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
