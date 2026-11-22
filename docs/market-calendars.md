# Calendarios de Macro y Radar

## Llamadas de resultados

`GET /api/macro/earnings` entrega únicamente la semana actual, de lunes a domingo
en `Europe/Madrid`. La lista no se filtra por la cartera ni por el bróker.

Se leen las páginas públicas del calendario de EarningsCall.biz mediante su
JSON de Gatsby:
`https://earningscall.biz/page-data/calendar/YYYY/MM/DD/page-data.json`.
Se consultan siete páginas, cuyo contenido puede solaparse, y se deduplican
las llamadas por empresa, período fiscal e instante de inicio. La cobertura es
la que publica ese calendario, no un compromiso de cubrir todas las empresas
del mundo. Es un adaptador de datos públicos, no una API contratada; un cambio
de formato se trata como error, nunca como un calendario vacío verificado.

Solo se aceptan `conference_date` válidos que incluyen hora y desplazamiento
UTC explícito. No se utilizan fechas de publicación de resultados como
sustituto de la hora de la llamada. Los días y las horas se convierten a Madrid,
incluido el cambio de horario. Los eventos pasados dentro de la semana siguen
siendo consultables, como en un calendario semanal normal.

La vista de escritorio alinea las llamadas por día y hora exacta de inicio.
Los eventos simultáneos se apilan sin superponerse; no se inventan duraciones.
La vista móvil ofrece los siete días como pestañas y una agenda horaria de un
día. Ambos paneles tienen desplazamiento **interno**, con alturas limitadas.
Se mantienen todos los eventos, sin truncar silenciosamente una semana cargada.

Por petición del usuario no se muestra la fuente en el calendario. Solo
aparecen el icono y nombre de la empresa, las horas, la navegación de la semana
y la hora de actualización. Si un logo no existe se utiliza una inicial.

La caché del servidor dura 15 minutos, con solicitudes simultáneas deduplicadas.
`updatedAt` es el momento de la última descarga completa y correcta, no la
hora de cada visita ni la hora de publicación del proveedor. No se actualiza
esa marca si falla una descarga. La consulta del navegador se repite cada 15
minutos y al recuperar el foco. Un reloj local revisa cada minuto la semana
activa y al volver a la pestaña, evitando quedarse en la semana anterior.

## Catalizadores macroeconómicos

`GET /api/macro/calendar` reemplaza las fechas, tasas, probabilidades y
opiniones de analistas anteriormente escritas a mano.

- FED: calendario oficial de reuniones FOMC
  <https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm>.
  Se toma el último día de cada reunión programada, sin inventar una hora.
- BCE: calendario oficial, solo el segundo día de reuniones de política
  monetaria, no reuniones no monetarias ni del Consejo General:
  <https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html>.
- IPC EE. UU.: eventos Consumer Price Index del calendario iCalendar del BLS:
  <https://www.bls.gov/schedule/news_release/bls.ics>. Su zona `US-Eastern`
  se convierte a `America/New_York` y posteriormente a Madrid para presentar.

La caché conserva las fechas del calendario completo, no solo el evento
siguiente. Cada minuto se selecciona el próximo evento de cada tipo:
un IPC desaparece a su hora de publicación; una reunión sin hora confirmada
deja de ser próxima al terminar su fecha en la zona del organismo.
El siguiente evento aparece sin esperar a la siguiente descarga.

Los calendarios se revisan cada seis horas; si un organismo falla se reintenta
tras 15 minutos y se indica su indisponibilidad. No se muestran probabilidades
ni previsiones anteriores como actuales. El modal enlaza al calendario oficial.

## Interacciones de Fundamentales

Los tres modos del gráfico de inversión usan detalles de **mantener pulsado**.
Ratón y táctil usan Pointer Events y captura del puntero; soltar, cancelar,
perder la captura o el foco oculta los valores. El hover no los mantiene
abiertos y no existe el cursor blanco de Recharts. Con teclado, las flechas
seleccionan período y mantener Espacio/Enter muestra sus valores hasta soltar.

El icono SVG de actualización de Noticias fuerza una consulta al proveedor
mediante `force=true`, evitando devolver simplemente la copia de 15 minutos.

Pruebas:

```powershell
node --test scripts/test-calendars.cjs scripts/test-dashboard-improvements.cjs scripts/test-market-quotes.cjs scripts/test-revolut-trades.mjs
python -m unittest discover -s scripts -p "test_fundamental*.py"
npx tsc --noEmit --incremental false
```
