# Consigna de crucero por tramo

Página estática (Leaflet, sin teselas) para decidir qué velocidad marcar en el control de crucero en 27 autovías y autopistas, en ambos sentidos.

- **Subtramo**: vía, sentido y dos puntos (municipios junto a la vía o clic en el mapa).
- **Velocidad**: deslizador 80–150 km/h; consumo, tiempo, coste, sweet spot y efecto de cada km/h se recalculan al momento en el navegador (`engine.js`).
- **Consignas por tramo**: el subtramo se divide en bloques de terreno de al menos 1 km; cada bloque desplaza la velocidad elegida lo que se mueve su sweet spot respecto al llano (−10…+15 km/h; diferencias de 1 km/h se ignoran). Cada bloque se puede ajustar a mano con − y +.
- **Límites**: no restringen la consigna. Solo hay un aviso discreto y desactivable cuando la consigna supera el límite del bloque.

## Motor (`engine.js`, v0.2.0)

Port en JavaScript del modelo de `lib/model/vehicle-physics.ts` y de la programación dinámica de `lib/optimizer/speed-profile.ts`. `tests/speed-map-engine.test.ts` comprueba que da los mismos números que el código TypeScript.

- Energía neta por tramo de 200 m: rodadura, pendiente, aerodinámica, energía cinética, Willans cuadrático y crédito de regeneración.
- Sweet spot: `argmin_v precio · E_neta(v) + VdT · t(v) / 3600` a velocidad fija.

Hallazgo: sin límites, repartir la velocidad por pendiente a igualdad de tiempo apenas ahorra (0,1–0,4 % en la A-6 Collado Villalba–La Bañeza). La variable que pesa es la velocidad media; la pendiente solo mueve el óptimo 2–5 km/h, salvo en bajadas de más del ~3,5 %, donde compensa dejar correr.

## Perfil "Tu Kia" (ajustado)

Ajuste por mínimos cuadrados ponderados por km de la curva consumo–velocidad (bins de 5 km/h, 90–150 km/h) de dos pasadas privadas de Car Scanner (424 km en ventanas estables). Las pasadas no traen posición GPS continua, así que no hay pendiente: el ajuste supone que se compensa en recorridos largos. Parámetros: m 1.600 kg, CdA 0,57 m², Crr 0,009, η 0,30, P_base 3,9 kW (en el tope de la búsqueda), k₂ 3·10⁻⁶. RMSE 0,36 L/100 km. Los CSV no entran en Git.

## Generar los datos

```bash
node --experimental-strip-types scripts/build-speed-map.ts <dir-perfiles> tools/speed-map/data --places municipios.json
```

Escribe por vía y sentido la geometría por tramo de 200 m, pendiente, límite y municipios cercanos (≤ 5 km), más `index.json`. `municipios.json` es `[[nombre, lat, lon], ...]` (centroides de `es-atlas`, IGN). Las vías importadas en trozos (`.partN-pk<PK>`) se recolocan sobre la distancia del perfil y el hueco no se dibuja. `--plans` añade los planes precalculados de la versión anterior. Los datos derivados no se versionan.

Resultados orientativos: perfiles de vehículo supuestos o ajustados sin pendiente. La responsabilidad de la velocidad es del conductor.
