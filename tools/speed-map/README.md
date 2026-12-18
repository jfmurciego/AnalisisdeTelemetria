# Consigna de crucero por tramo

Página estática (Leaflet, sin teselas) para decidir qué velocidad marcar en el control de crucero en 27 autovías y autopistas, en ambos sentidos.

Todo se elige arriba: vía, sentido, desde, hasta, coche, **optimizar por** y margen.

- **Optimizar por**
  - *Consumo*: llegar a la misma hora que a velocidad fija (±0,5 s) gastando lo mínimo.
  - *Tiempo*: no gastar más que a velocidad fija y llegar lo antes posible.
  - *Coste €*: mínimo de `precio · energía + valor de la hora · tiempo`.
- **Velocidad de referencia**: deslizador 80–150 km/h; consumo, tiempo, €, diferencia frente a velocidad fija, sweet spot y efecto de cada km/h se recalculan al momento en el navegador (`engine.js`).
- **Consigna por bloque**: el subtramo se divide en bloques de terreno de al menos 1 km (media móvil de 1 km, siete clases de pendiente). Una programación dinámica elige la consigna de cada bloque dentro del margen (pasos de 2 km/h), cobrando la energía de cada cambio de velocidad, entrando y saliendo a la velocidad de referencia. Así subidas y bajadas se tratan con el mismo criterio: en subida se levanta el pie y en bajada se deja correr lo justo para recuperar el tiempo. Cada bloque se ajusta a mano con − y +.
- **Mapa**: base vectorial clara (sin teselas) con costa, ríos, carreteras, provincias y municipios rotulados por población; los pueblos del tramo elegido se rotulan siempre. La red de 27 vías es clicable (cambia de vía). Un clic sobre el tramo, o cerca, abre su ficha (PK, municipio, cota, pendiente, límite, consigna) con *Empezar aquí* y *Terminar aquí*.
- **Perfil de altitud** con la consigna superpuesta; al pasar el ratón se marca el punto en el mapa y un clic lleva al bloque.
- **Modo navegador**: consigna actual grande, próximo cambio con distancia y motivo, aviso por voz (es-ES) con antelación de máx(500 m, 20 s) y "Marca X" al llegar. Simulación ×1–×120 o GPS (el visor de Claude bloquea la geolocalización; alojada como web funciona).
- **Límites**: no restringen la consigna. Solo hay un aviso discreto y desactivable.

## Motor (`engine.js`, v0.3.0)

Port en JavaScript del modelo de `lib/model/vehicle-physics.ts` y de la programación dinámica de `lib/optimizer/speed-profile.ts`. `tests/speed-map-engine.test.ts` comprueba que da los mismos números que el código TypeScript y las propiedades del plan por bloques (mismo tiempo y no más energía en modo consumo; subida por debajo y bajada por encima de la referencia; sin frenazo final).

- Energía neta por tramo de 200 m: rodadura, pendiente, aerodinámica, energía cinética, Willans cuadrático y crédito de regeneración.
- Sweet spot: `argmin_v precio · E_neta(v) + VdT · t(v) / 3600` a velocidad fija.

Hallazgo: con estos coches la pendiente mueve poco el óptimo (unos 3–4 km/h menos en subidas fuertes y 6–10 km/h más en bajadas fuertes) y el ahorro a igualdad de tiempo es pequeño (0,1–0,4 %). La palanca grande es la velocidad de referencia.

## Perfil "Tu Kia" (ajustado)

Ajuste por mínimos cuadrados ponderados por km de la curva consumo–velocidad (bins de 5 km/h, 90–150 km/h) de dos pasadas privadas de Car Scanner (424 km en ventanas estables). Las pasadas no traen posición GPS continua, así que no hay pendiente: el ajuste supone que se compensa en recorridos largos. Parámetros: m 1.600 kg, CdA 0,57 m², Crr 0,009, η 0,30, P_base 3,9 kW (en el tope de la búsqueda), k₂ 3·10⁻⁶. RMSE 0,36 L/100 km. Los CSV no entran en Git.

## Generar los datos

```bash
node --experimental-strip-types scripts/build-speed-map.ts <dir-perfiles> tools/speed-map/data --places municipios.json
```

Escribe por vía y sentido la geometría por tramo de 200 m, cota, pendiente, límite y municipios cercanos (≤ 5 km) con su población, más `index.json`. `municipios.json` es `[[nombre, lat, lon, población], ...]` (centroides de `es-atlas`, IGN; población del padrón continuo del INE, tablas 2854–2907). El mapa base `data/basemap.json` (tierra, carreteras y ríos de Natural Earth; municipios de ≥ 3.000 habitantes) y `data/provincias.json` se generan aparte con los mismos orígenes. Las vías importadas en trozos (`.partN-pk<PK>`) se recolocan sobre la distancia del perfil y el hueco no se dibuja. `--plans` añade los planes precalculados de la versión anterior. Los datos derivados no se versionan.

Resultados orientativos: perfiles de vehículo supuestos o ajustados sin pendiente. La responsabilidad de la velocidad es del conductor.
