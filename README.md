# Análisis de Telemetría

**A qué velocidad conviene ir en cada tramo de una carretera para gastar menos, sin llegar más tarde.**

## Qué es

Cuando conduces por autovía con el control de crucero puesto, el coche mantiene la misma velocidad suba o baje la carretera. Eso no siempre es lo más eficiente. En una subida, forzar el motor para no perder velocidad gasta mucho. En una bajada, frenar para no pasarte desperdicia la energía que la propia cuesta te regala.

Este proyecto estudia la forma real de las carreteras españolas (cuánto suben y bajan, metro a metro) y calcula, para cada tramo, qué velocidad conviene llevar según lo que prefieras:

- **Gastar lo mínimo** llegando a la misma hora.
- **Llegar antes** gastando lo mismo.
- **Equilibrio** entre lo que cuesta el combustible y lo que vale tu tiempo.

El resultado se ve en un mapa y, en el coche, como avisos por voz con antelación: "en 400 metros, cima; afloja a 112" o "bajada larga, deja correr hasta 128".

## Para quién es

- Para conductores que hacen muchos kilómetros por autovía y quieren entender cómo influye el terreno en su consumo.
- Para quien investiga sobre eficiencia, conducción ecológica o carreteras, y necesita datos abiertos y comprobables.

## Qué hay hoy

Parte de esto está todavía en revisión antes de integrarse en la versión principal.

- Perfiles de altura de 27 autovías y autopistas españolas, en los dos sentidos.
- Un mapa con la velocidad recomendada por tramo y un modo navegador con avisos.
- Herramientas para leer los datos del coche (con un lector OBD y la app Car Scanner) y comparar lo que gastaste con lo que dice el modelo.

## Lo que todavía no sabemos

Somos honestos con los límites:

- **Las recomendaciones aún son orientativas.** El modelo de coche se ha ajustado con pocos datos y sin GPS, así que todavía no sabe con precisión cuánto gasta tu coche en una subida concreta. Una revisión interna mostró que el mapa actual es demasiado grueso: agrupa tramos de varios kilómetros y esconde subidas y bajadas cortas. Ver la [auditoría](docs/audit/auditoria-metodologia-v0.3.md).
- **Solo cubre autovías y autopistas.** El objetivo es toda la red española; el plan está en [plan por fases](docs/plan/plan-por-fases.md).

## Seguridad

Las recomendaciones son una ayuda, nunca una orden. Manda siempre la señalización, el tráfico, el tiempo y tu criterio. El sistema no controla el coche.

## Privacidad

Los datos de tu coche y tus trayectos se procesan en tu propio navegador y no se suben a ningún sitio. Este repositorio solo contiene datos de ejemplo inventados.

## Datos abiertos

Los perfiles de carretera se construyen con fuentes públicas: el Instituto Geográfico Nacional (IGN/CNIG) y OpenStreetMap. Está previsto publicarlos con un identificador permanente (DOI) en Zenodo para que cualquiera pueda usarlos y citarlos.

Atribución: © OpenStreetMap contributors (ODbL) · Modelos digitales del terreno © Instituto Geográfico Nacional (CC BY 4.0).

## Más información

| Quiero… | Documento |
|---|---|
| Entender cómo funciona por dentro | [Arquitectura para toda España](docs/architecture/plataforma-nacional.md) |
| Saber por qué se tomó cada decisión | [Decisiones](docs/decisions/) |
| Ver qué falla del método actual | [Auditoría](docs/audit/auditoria-metodologia-v0.3.md) |
| Conocer proyectos parecidos | [Proyectos similares](docs/research/proyectos-similares.md) |
| Instalarlo y desarrollar | [Guía técnica](docs/desarrollo.md) |
