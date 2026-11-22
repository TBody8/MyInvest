# Fundamentales: estructura y trazabilidad

## Navegación

- **Resumen:** descripción literal del proveedor, cuatro indicadores, observaciones
  calculadas, riesgo de mercado y Contexto (Noticias / Fondos e instituciones).
- **Negocio:** crecimiento, previsiones separadas de resultados, tres márgenes
  conjuntos, detalle de márgenes/ROE/ROIC y muestra de industria.
- **Solidez y caja:** flujo operativo, CapEx, FCF, conversión antes/después del
  CapEx, flujos de inversión y financiación, reparto de caja y balance.
- **Valoración:** múltiplos actuales y todas las observaciones históricas que
  entregue el proveedor. El consenso se identifica como consenso, no valor justo.
- **Mi tesis:** notas personales por ticker, guardado explícito en localStorage
  y descarga JSON. No se sincronizan entre dispositivos. Los borradores se
  conservan al cambiar de pestaña; al cambiar de ticker se pide confirmación si
  hay cambios sin guardar.

Las explicaciones y tablas secundarias están contraídas inicialmente. Noticias,
institucionales e industria no solicitan datos hasta abrir sus bloques.

## Datos y limitaciones

La descripción de negocio es `longBusinessSummary` de Yahoo Finance, sin
traducción ni afirmaciones generadas. El texto inicial es un extracto literal.
No se inventan segmentos, geografías, dependencias ni ventajas competitivas.
Una empresa de la misma industria no se presenta como competidor directo.

Las cuentas conservan todos los períodos reales disponibles. Esto no garantiza
cinco años: Yahoo puede entregar menos. No se etiqueta una mediana corta como
“mediana 5A”. Las previsiones siguen limitadas a los campos verificables del
proveedor; no se extrapola CapEx.

`operatingCashConversion` es OCF/beneficio; `cashConversion` sigue siendo
FCF/beneficio. Ambos requieren beneficio positivo. No hay calificaciones
Excelente/Saludable ni umbrales universales. Dividendos y recompras son
magnitudes de desembolsos publicados, no recompras netas. Las acciones son
medias diluidas, no acciones al cierre. La deuda corriente puede incluir
arrendamientos y no sustituye un calendario contractual de vencimientos.

## Riesgo de mercado

`GET /api/fundamentals/risk` usa `market_risk.py` de forma independiente de las
cuentas. Descarga un año de cierres diarios ajustados de la acción y `^GSPC`,
sin la barra de la sesión en curso. No rellena precios ausentes.

- Volatilidad: desviación estándar muestral de rendimientos simples diarios,
  multiplicada por raíz de 252, expresada en porcentaje.
- Beta: covarianza muestral acción/índice dividida por varianza del índice,
  usando fechas de sesión comunes.
- Mínimo: 180 rendimientos válidos para volatilidad, 180 pares para beta.
- Las fechas y recuentos efectivos se muestran en Método y cobertura.
- Se mantienen las divisas de cotización; no es una beta cubierta de divisa.
- Mercados internacionales tienen distintos festivos y horas de cierre.
- La beta de este bloque es un cálculo propio con metodología identificada;
  no es la beta suministrada por Yahoo en el cajón técnico.
- Cero y beta negativa son valores válidos. Falta de datos es “—”.
- Caché: seis horas; un error no se reemplaza por datos de otro activo.

## Logos del calendario

`/api/company-logo` solicita únicamente un host fijo, limita la descarga a
512 KB, rasteriza imágenes del proveedor con Sharp y entrega PNG. Un símbolo
ausente o ambiguo devuelve una inicial SVG local escapada con HTTP 200.
No se sirve SVG remoto activo desde el origen de la aplicación. Hay caché
acotada, incluyendo fallos, y deduplicación de peticiones simultáneas.

## Mapa

Suelo y Convicción muestran porcentajes sobre el largo plazo. Las dos bolsas
principales muestran porcentajes sobre la cartera. Son pesos actuales, con
simulación si está activa, no un 60/40 impuesto. No se atribuye el 80/20 como
norma del autor ni se modifican las reglas de asignación del usuario.

## Comprobaciones

```powershell
node --test scripts/test-fundamental-ui.cjs scripts/test-calendars.cjs scripts/test-dashboard-improvements.cjs scripts/test-market-quotes.cjs scripts/test-revolut-trades.mjs
python -m unittest discover -s scripts -p "test_fundamental*.py"
npx tsc --noEmit --incremental false
```
