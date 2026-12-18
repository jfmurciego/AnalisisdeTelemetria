# Velocidad económica: consumo frente a tiempo

Versión: `research-econ-r1`. Supuestos de vehículo en [modelos-y-parametros.md](modelos-y-parametros.md) (m = 1.500 kg, C_rr = 0,010, C_d·A = 0,65 m², η = 0,28, E_f = 32 MJ/L).

## 1. Formulación

Coste por kilómetro en llano a velocidad constante `v` (km/h):

```
J(v) [€/km] = P_f · c(v)  +  VOT_eff / v
c(v) [L/km] = (F0 + F2·(v/3,6)²) / (η · E_f) · 1.000
```

Derivando con `c(v) ≈ c0 + k·v²`:

```
v* = ( VOT_eff / (2 · P_f · k) )^(1/3)
```

La velocidad económica crece con la **raíz cúbica** del cociente valor del tiempo / precio del combustible: duplicar el precio de la gasolina solo reduce v* un 21 %.

Forma general (Wolff, 2012), que añade el coste de molestias o riesgo `d(v)`:

```
VOT = −[ P_f · dg/dv + dd/dv ] / (dt/dv)
```

## 2. Valor del tiempo de referencia en España

Valores HEATCO usados por el Ministerio de Transportes en estudios de rentabilidad (Manual de Adif, Anejo VIII, euros de 2020):

| Motivo | €/h por viajero |
|---|---|
| Trabajo | 33,02 |
| Otros motivos | 16,18 |
| Ponderado (41 % / 59 %) | 21,23 |

En un coche con varios ocupantes el valor del tiempo del vehículo es la suma de los ocupantes, lo que eleva v*. La app debe dejar que el conductor fije su propio `VOT_eff`; estos valores son solo una referencia pública.

## 3. Tabla de velocidad económica en llano

Resultado numérico (barrido de 60 a 180 km/h, paso 1 km/h) **sin aplicar límite legal**:

| P_f (€/L) \ VOT (€/h) | 5 | 10 | 15 | 21,23 | 33,02 |
|---|---|---|---|---|---|
| 1,45 | 80 | 101 | 115 | 130 | 150 |
| 1,60 | 77 | 98 | 112 | 125 | 145 |
| 1,75 | 75 | 95 | 108 | 122 | 141 |

Lectura: para un viaje personal valorado en 10–15 €/h la velocidad económica está entre 95 y 115 km/h; con el valor ponderado oficial alcanza o supera el límite de 120 y **la restricción legal manda**. En autovía el optimizador de “tiempo” prácticamente siempre topa con el límite, así que el juego real está en **cuánto por debajo de 120 ir y dónde**.

Advertencia: con η constante la velocidad que minimiza solo el consumo tiende a valores bajos irreales; en un motor real el rendimiento cae a carga baja y el mínimo de L/100 km de un turismo suele estar en 60–90 km/h. Para v por debajo de 90 hay que usar el modelo de Willans ajustado.

## 4. Precio implícito del tiempo (métrica para la app)

Coste extra de combustible por hora ganada al subir de velocidad, en 100 km de llano y P_f = 1,60 €/L:

| Cambio | Δ consumo (L/100 km) | Δ coste (€) | Tiempo ganado (min) | **€ por hora ganada** |
|---|---|---|---|---|
| 100 → 110 | 0,71 | 1,14 | 5,5 | **12,5** |
| 110 → 120 | 0,77 | 1,23 | 4,5 | **16,3** |
| 120 → 130* | 0,84 | 1,34 | 3,8 | **20,9** |

\* Solo como referencia de física; 130 km/h supera el límite genérico de autovía en España.

Regla de decisión que puede ofrecer la app: “si tu hora vale más de X €, sube; si vale menos, baja”. Es transparente, no exige fijar un óptimo absoluto y cumple la regla de declarar criterio de optimización.

## 5. Subidas y bajadas

En pendiente el término gravitatorio `m·g·sin θ` no depende de la velocidad, así que **en teoría** el coste marginal de la velocidad es el mismo que en llano. El ahorro real en subidas (km77: > 10 % al pasar de 120 a 110) y bajadas (~0 %) viene de tres efectos no lineales:

1. **Rendimiento a alta carga:** en subida el motor trabaja cerca de plena carga, a veces con enriquecimiento o reducción de marcha; bajar la velocidad baja la potencia pedida y devuelve el motor a su zona eficiente.
2. **Frenada en bajada:** por encima de la pendiente neutra la energía sobrante se frena (pérdida total) o se regenera (η_rt ≈ 0,6).
3. **Intercambio cinético-potencial:** dejar caer 5–8 km/h en la subida y recuperarlos en la bajada almacena energía en la propia velocidad sin pasar por motor ni batería. Entre 112 y 120 km/h la diferencia de energía cinética de 1.500 kg es ≈ 107 kJ, equivalente a subir unos 7 m de desnivel.

Por eso el optimizador debe trabajar con el perfil completo y no con una velocidad fija por tramo.
