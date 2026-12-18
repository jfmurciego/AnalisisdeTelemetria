# ¿A qué velocidad conviene ir por cada tramo de autovía?

Este proyecto responde a una pregunta sencilla: **si llevas el control de crucero puesto, qué velocidad conviene marcar en cada tramo de la carretera** para gastar menos combustible, llegar antes, o encontrar el equilibrio entre ambas cosas.

La idea final es un copiloto que te avise por voz, como un navegador: *"En 400 metros, baja a 110: subida del 5 % durante 2 kilómetros"*, *"Ya puedes volver a 120"*.

## Qué hace hoy

1. **Lee los datos del coche.** Con una app de diagnóstico (Car Scanner) el coche registra velocidad, revoluciones y consumo cada segundo. El proyecto los limpia y calcula cuánto has gastado en cada tramo.
2. **Conoce la carretera.** Tiene el perfil de 27 autovías españolas en ambos sentidos (más de 15.000 km): dónde sube, dónde baja y cuál es el límite de velocidad, a partir de datos públicos del Instituto Geográfico Nacional y de OpenStreetMap.
3. **Calcula el consumo del coche en cada tramo** con la física del vehículo: resistencia del aire, de los neumáticos, la pendiente y cómo rinde el motor según lo exigido.
4. **Propone la velocidad de cada tramo.** Prueba todas las velocidades posibles, tramo a tramo, y elige la combinación que cumple lo que le pidas:
   - **Consumo:** gastar lo mínimo.
   - **Tiempo:** llegar lo antes posible sin pasar del límite.
   - **Equilibrio:** cuánto vale para ti una hora, y busca lo que sale más barato sumando combustible y tiempo.
5. **Genera los avisos** con el punto kilométrico y las coordenadas, listos para un mapa o para leerlos en voz alta.

## Qué hemos aprendido hasta ahora

Con modelos de coche genéricos (todavía no calibrados con un coche concreto):

- **Con coches genéricos, lo que más ahorra es bajar un poco la velocidad media**: aceptar llegar un 2 % más tarde ahorra un 3–8 % según la carretera.
- **Con los datos reales del primer coche (un Kia híbrido) el ahorro es mucho menor**: su consumo cambia poco entre 110 y 125 km/h, y en la A-6 un 5 % más de tiempo solo ahorra en torno a un 2 %. Hace falta más de una pasada para confirmarlo.
- **En las subidas fuertes la cuestión es si el motor pierde rendimiento cuando va muy cargado.** Si es así, compensa aflojar 10–15 km/h; los datos del Kia aún no llegan a esas cargas.
- **El sentido de la marcha importa tanto como la carretera.** Por ejemplo, la A-67 cuesta 5,5 L/100 km bajando hacia Santander y 6,6 subiendo hacia la meseta.
- **Cada hora extra al volante "te paga" entre 15 y 30 € de combustible**, según el coche. Si tu hora vale menos que eso, compensa ir algo más despacio.

Informes completos en [`docs/analysis/`](docs/analysis/).

## Lo que no hace

- **No conduce el coche.** Solo sugiere. La señalización, el tráfico y el criterio del conductor mandan siempre.
- **No recomienda superar los límites de velocidad.** Para análisis se puede calcular qué haría el coche "solo por física", pero los avisos al conductor siempre respetan el límite de cada tramo.
- **No sube tus datos a ningún sitio.** Los archivos del coche se procesan en tu propio navegador y no se guardan en el repositorio.

## Estado

Piloto en desarrollo. Funciona de punta a punta con datos sintéticos y perfiles reales de carretera; falta **calibrarlo con pasadas reales** de un coche (empezando por un Kia híbrido en la A-6) y validarlo en carretera comparando "crucero fijo" frente a "siguiendo el plan".

El plan de trabajo está en [`docs/plan/plan-de-trabajo.md`](docs/plan/plan-de-trabajo.md).

## Para quien quiera ver el código

La documentación técnica (instalación, arquitectura, fórmulas y decisiones) está en [`docs/README-tecnico.md`](docs/README-tecnico.md).
