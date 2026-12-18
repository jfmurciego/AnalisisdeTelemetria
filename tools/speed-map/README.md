# Mapa de velocidad óptima

Página estática (Leaflet, sin teselas) con la consigna recomendada por tramo de 200 m en 27 autovías y autopistas (radiales A-1 a A-6 y otras 21), ambos sentidos, y la curva sweet spot consumo–tiempo–precio por vía. Las vías importadas en trozos (`.partN-pk<PK>`) se recolocan sobre la distancia del perfil y el hueco entre trozos no se dibuja.

## Generar los datos

Los datos derivados de perfiles reales de carretera no se versionan (AGENTS.md, regla 1). Se generan a partir de la salida de `scripts/import-road-profile.ts`:

```bash
node --experimental-strip-types scripts/build-speed-map.ts <dir-perfiles> tools/speed-map/data
```

Cada `<ruta>.json` (contrato `MapRouteLayer`, `lib/optimizer/speed-map.ts`, v0.1.0) contiene geometría por tramo, pendiente, límite y, para cada vehículo del catálogo, el plan óptimo para VdT ∈ {0, 10, 15, 20, 30, 60} €/h, el barrido de consigna fija 80–120 km/h y los avisos de voz. `data/provincias.json` es un contorno provincial simplificado (click_that_hood) usado solo como fondo.

## Prioridades

| Prioridad | VdT | Qué minimiza |
|---|---|---|
| Consumo | 0 €/h | energía neta |
| Coste € | 10–30 €/h (elegible) | € combustible + € tiempo |
| Tiempo | 60 €/h | casi siempre el límite |

Banda de consigna `cruiseBand(120, 15)` = 105–120 km/h, capada por el límite de cada tramo. Precios de referencia de `REFERENCE_ENERGY_PRICES`.

## Sweet spot

`coste_€(v) = precio · E_neta(v) + VdT · t(v) / 3600` sobre el viaje completo a consigna fija v; el mínimo es el sweet spot. Los planes optimizados se dibujan en el mismo plano consumo–tiempo y quedan por debajo de la curva de consigna fija.

Resultados orientativos: perfiles de vehículo `assumed`; nunca superan el límite legal ni sustituyen a la señalización.
