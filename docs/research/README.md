# Investigación: eco-driving y velocidad óptima predictiva

Estado: borrador de investigación `r1` (2026-12-17). Documento de apoyo; no contiene telemetría real ni recomendaciones validadas.

## Pregunta

¿Qué dicen la literatura, la industria y el software abierto sobre cómo elegir la consigna del cruise control tramo a tramo (rectas, subidas, bajadas) para minimizar consumo, tiempo o una combinación de ambos, y qué modelos y parámetros podemos reutilizar en este proyecto?

## Resumen ejecutivo

1. **El ahorro no viene de “ir más lento”, sino de dejar que la velocidad respire con el terreno.** Los sistemas look-ahead (Scania/Linköping, Mercedes PPC, Audi PEA, FHWA) permiten bajar unos km/h en subidas, aprovechar la inercia en bajadas y empezar a soltar antes de la cresta. El cruise control convencional hace justo lo contrario: empuja para mantener la consigna en la subida y frena (o regenera con pérdidas) en la bajada.
2. **Órdenes de magnitud verificados en pruebas reales**, a igual tiempo de viaje:
   - Camión en la E4 sueca, horizonte de 1,5 km, banda de ±5 km/h: **−3,5 % de combustible**, tiempo −0,03 %, −42 % de cambios de marcha (Hellström, 2010).
   - Turismo en terreno ondulado de Virginia (FHWA, control automático): **−2 % a −21 %** según tramo, tiempos dentro de ±5 %.
   - HEV con previsión de pendiente en la gestión de batería: **−1 % a −4 %** en terreno real (Zhang, Vahidi et al., 2010).
   - Audi Predictive Efficiency Assistant: hasta −10 % en carretera convencional (cifra del fabricante).
3. **La relación consumo–tiempo tiene solución cerrada.** Con un coste por km `J(v) = P·c(v) + VOT/v`, la velocidad económica depende de la raíz cúbica del cociente valor del tiempo / precio del combustible. Con parámetros típicos de un C-SUV híbrido y gasolina a 1,60 €/L, la velocidad económica en llano pasa de ~98 km/h (VOT 10 €/h) a ~125 km/h (VOT 21 €/h, valor oficial ponderado en España). Ver [velocidad-economica.md](velocidad-economica.md).
4. **Bajar de 120 a 110 km/h “cuesta” unos 16 € por hora ganada** con los mismos supuestos: es el precio implícito del tiempo que la app puede mostrar al conductor para que elija.
5. **Parámetro práctico clave: la pendiente neutra.** Es la bajada en la que la gravedad compensa exactamente la resistencia a esa velocidad: ≈3,0 % a 100 km/h y ≈3,9 % a 120 km/h para el vehículo de referencia. En bajadas más fuertes, mantener la consigna obliga a frenar; ahí está la energía que se pierde.
6. **Para el Kia (automático, híbrido, sin control longitudinal externo)** la vía realista es un *asistente de consigna* por voz/pantalla: “en 800 m baja a 112”, con banda limitada, histéresis y nunca por encima del límite legal. El Kia NSCC de serie solo actúa por curvas en autopista, no por pendiente.
7. **Software reutilizable:** NREL RouteE-Powertrain (BSD-3, energía por enlace con velocidad y pendiente, incluye HEV), MOVESTAR (VSP/MOVES), FASTSim (simulación de tren motriz), API de precios de carburantes del Ministerio y MDT05 del CNIG para pendientes.

## Documentos

| Documento | Contenido |
|---|---|
| [estado-del-arte.md](estado-del-arte.md) | Papers, sistemas comerciales y apps, con métodos y resultados |
| [modelos-y-parametros.md](modelos-y-parametros.md) | Ecuaciones, parámetros por defecto, horizontes y rejillas reutilizables |
| [velocidad-economica.md](velocidad-economica.md) | Compromiso consumo–tiempo, valor del tiempo en España, tablas |
| [software-y-datos.md](software-y-datos.md) | Repositorios open source, APIs y fuentes de datos españolas |
| [aplicacion-al-proyecto.md](aplicacion-al-proyecto.md) | Cómo encaja todo en el roadmap, diseño del asistente y experimentos propuestos |
| [proyectos-similares.md](proyectos-similares.md) | Sistemas, proyectos, apps y software parecidos, y qué reutilizar |
| [auditoria-metodologica.md](auditoria-metodologica.md) | Por qué el optimizador actual es grueso y plano, y cómo corregirlo |
| [fuentes.md](fuentes.md) | Bibliografía con enlaces |

## Límites

- Las cifras de ahorro proceden de vehículos, rutas y controladores distintos; no son transferibles sin validar con nuestras pasadas por la A6.
- Los parámetros del vehículo de referencia son supuestos documentados, no medidas del Kia. Deben sustituirse por los ajustados a la telemetría propia (otro hilo trabaja en el modelo físico).
- Conforme a `AGENTS.md`, ninguna recomendación se presenta como garantía ni como control autónomo, y ninguna consigna supera el límite legal de la vía.
