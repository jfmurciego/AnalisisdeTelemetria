# Análisis de Telemetría

**¿A qué velocidad conviene llevar el coche en cada tramo de autovía para gastar menos sin llegar más tarde?**

Este proyecto intenta responder a esa pregunta con datos abiertos y con los datos reales de un coche. Estudia el relieve de las principales autovías y autopistas de España kilómetro a kilómetro (dónde sube, dónde baja y cuánto) y calcula qué velocidad de crucero le conviene a un coche concreto en cada parte del recorrido.

> **Estado: versión preliminar en revisión.** Los resultados son orientativos. La metodología se está auditando porque todavía agrupa el terreno en tramos demasiado largos y propone cambios de velocidad más pequeños de los que hace un conductor con experiencia. Consulta [Limitaciones](#limitaciones).

---

## Qué ofrece

1. **Perfiles de 27 autovías y autopistas, en los dos sentidos.** Para cada carretera hay una tabla con un punto cada 25 metros: posición, distancia recorrida, altitud, pendiente, límite de velocidad cuando se conoce y si el punto está en un viaducto o en un túnel. Incluye, entre otras, las seis radiales (A-1 a A-6), la A-7, la AP-7, la A-8, la A-23, la A-66 y la A-92.
2. **Un mapa interactivo de "consigna de crucero".** Eliges carretera, sentido, desde dónde y hasta dónde, y el mapa te dice qué velocidad marcar en el control de crucero en cada parte del trayecto y por qué.
3. **Un modelo del consumo del coche.** Estima cuánta energía gasta el coche según la velocidad, la pendiente y el aire. Hay perfiles de coches tipo y uno ajustado con los datos reales de un Kia.

## Qué preguntas responde

- ¿Qué velocidad fija me sale más a cuenta en esta autovía, sumando lo que cuesta el combustible y lo que vale mi tiempo?
- Si quiero llegar a la misma hora, ¿dónde me conviene ir un poco más despacio (subidas) y dónde un poco más deprisa (bajadas)?
- ¿Cuánto ahorro, en litros y en euros, frente a ir siempre a la misma velocidad?
- ¿Cuánto me cuesta cada km/h de más?

## Cómo usar el mapa

1. **Elige la carretera y el sentido** en la barra de arriba. También puedes pulsar cualquier carretera dibujada en el mapa.
2. **Marca el tramo.** Por defecto se usa la carretera entera. Pulsa sobre el trazado y elige *Empezar aquí* o *Terminar aquí* para acotarlo.
3. **Elige el coche** y qué quieres priorizar:
   - *Consumo*: llegar a la misma hora que a velocidad fija gastando lo mínimo.
   - *Tiempo*: no gastar más que a velocidad fija y llegar antes.
   - *Coste en euros*: el mejor equilibrio entre precio del combustible y valor de tu tiempo.
4. **Mueve la velocidad de referencia** (entre 80 y 150 km/h). Todos los números se recalculan al momento.
5. **Lee la tabla de bloques.** Cada fila es un trozo de carretera con la velocidad recomendada, el motivo (subida, bajada, llano) y el ahorro. Puedes subir o bajar cada consigna a mano con los botones − y +.
6. **Mira el perfil de altitud** bajo el mapa: la línea de color es la velocidad recomendada sobre el relieve. Al pasar el ratón se marca el punto en el mapa.
7. **Modo navegador (opcional).** Muestra en grande la velocidad que toca y avisa por voz antes de cada cambio. Puede simular el viaje o seguir la posición del teléfono.

El mapa **no sustituye a las señales**. Los límites de velocidad se muestran como aviso, pero no recortan la recomendación: la responsabilidad de la velocidad es siempre del conductor.

> El mapa se publicará en una dirección web pública. Hasta entonces se distribuye con el paquete de datos (ver [Datos publicados](#datos-publicados)).

## Cómo se calcula, en palabras sencillas

1. **El trazado de la carretera** sale de OpenStreetMap, el mapa colaborativo del mundo.
2. **La altitud** sale del modelo del terreno del Instituto Geográfico Nacional (IGN), con una precisión de 25 metros. Donde falta, se usa el modelo europeo Copernicus.
3. **Viaductos y túneles se corrigen.** El modelo del terreno da el fondo del valle bajo un puente y la cima de la montaña sobre un túnel; en esos tramos la altitud se sustituye por la recta entre los dos extremos.
4. **Se calcula la pendiente** de cada trozo de carretera.
5. **Se estima el gasto del coche** en cada trozo según su peso, su forma, la resistencia de los neumáticos, el rendimiento del motor y la pendiente.
6. **Se busca la combinación de velocidades** que cumple tu objetivo (mismo tiempo con menos gasto, o lo contrario), contando también lo que cuesta acelerar y frenar entre un trozo y el siguiente.

## Lo que hemos aprendido con datos reales

Una pasada real con un Kia híbrido por la A-6 hacia Madrid (registro del coche con GPS, que no se publica) se comparó con lo que predice el modelo. Conclusiones, de momento con un solo viaje:

- **En bajada el motor de gasolina se apaga.** Cuando el coche no necesita empujar, el consumo es cero.
- **No se ve pérdida de rendimiento al apretar más el motor**, al menos hasta unos 40 kW de potencia en rueda, que es lo máximo que se usó en ese viaje. Por encima no hay datos todavía.
- **En llano el consumo cambia poco entre 105 y 125 km/h**: entre 6,0 y 6,4 litros cada 100 km.
- **Cuánto se ahorra depende mucho del coche.** Con los coches tipo del modelo, aceptar un 2 % más de tiempo ahorra entre un 3 % y un 8 % de combustible. Con el modelo ajustado al Kia, en la A-6, aceptar un 5 % más de tiempo ahorra solo un 2 % aproximadamente.

Hacen falta más viajes, con subidas largas y a velocidades fijas distintas, para confirmarlo.

## Limitaciones

Conviene leerlas antes de fiarse de un número.

- **Los tramos todavía son largos.** El cálculo agrupa la carretera en bloques de al menos 1 kilómetro y clasifica el terreno en siete tipos de pendiente. Una subida corta o un cambio de rasante breve pueden quedar diluidos dentro de un bloque. Se está revisando para trabajar con más detalle donde el terreno cambia y agrupar solo donde es homogéneo.
- **Los cambios de velocidad propuestos son pequeños.** La versión publicada del mapa mueve el óptimo unos 3–4 km/h en subidas fuertes y 6–10 km/h en bajadas fuertes, menos de lo que varía un conductor experto. La versión en revisión trabaja con tramos que siguen la rasante y baja 11–15 km/h en subidas fuertes con los coches tipo; con el Kia real el beneficio medido es menor (ver arriba).
- **El punto kilométrico es aproximado.** Es la distancia recorrida desde el inicio del trazado, no el PK oficial de los hitos. Puede diferir varios kilómetros del cartel.
- **Algunas carreteras están incompletas.** La A-8 en un sentido solo cubre Bilbao–Asturias; la A-11 y la A-40 son tramos discontinuos.
- **El coche "ajustado" se calibró sin pendiente.** Los datos reales del Kia no tenían posición GPS continua, así que el ajuste supone que subidas y bajadas se compensan.
- **No hay tráfico ni viento.** El cálculo supone carretera libre y aire en calma.
- **No es una herramienta homologada ni un consejo de conducción.** Es un trabajo de análisis abierto.

## Privacidad

Los datos de conducción reales (registros del coche, trayectos GPS) **no se publican nunca**: ni en este repositorio ni en Zenodo. Solo se publican datos derivados de fuentes abiertas y, del coche, los parámetros resumidos del modelo. La aplicación procesa los archivos del usuario en su propio navegador. Más detalle en [SECURITY.md](SECURITY.md).

## Datos publicados

Los perfiles de carretera y el mapa se archivan en **Zenodo**, el repositorio científico abierto del CERN, para que tengan un identificador permanente (DOI) y se puedan citar.

- DOI del conjunto de datos: *pendiente de publicación*.
- DOI del código: *pendiente de publicación*.

Qué contiene el paquete y cómo se publica: [docs/zenodo/](docs/zenodo/).

## Fuentes y reconocimientos

Este trabajo se apoya en datos abiertos. Cualquier reutilización debe mantener estas atribuciones:

- Trazado de carreteras: © colaboradores de OpenStreetMap, disponible bajo la [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Obtenido a través de Overture Maps Foundation.
- Altitud: MDT25 © Instituto Geográfico Nacional de España, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- Altitud (relleno): produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Las organizaciones de Copernicus no asumen responsabilidad alguna por el uso de estos datos.
- Municipios y población: Instituto Geográfico Nacional e Instituto Nacional de Estadística (padrón continuo).
- Mapa base: Natural Earth (dominio público).

## Licencia

- **Código:** [MIT](LICENSE).
- **Datos derivados** (perfiles, datos del mapa, planes de velocidad y avisos): [ODbL 1.0](docs/zenodo/LICENCIA-DATOS.md), obligatoria porque derivan de OpenStreetMap.

## Cómo citar

Usa el botón *Cite this repository* de GitHub o el fichero [CITATION.cff](CITATION.cff). Cuando exista el DOI de Zenodo, cita ese DOI.

## Para desarrolladores

Instalación, arquitectura, pruebas y forma de trabajo: [docs/DESARROLLO.md](docs/DESARROLLO.md).
