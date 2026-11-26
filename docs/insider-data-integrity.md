# Operaciones de insiders y Congreso: cobertura y límites

## Fuentes reales

- Directivos: `yfinance.Ticker.insider_transactions` (Yahoo Finance).
  No es una descarga directa ni una auditoría de los documentos SEC Form 4.
  El proveedor devuelve una ventana limitada de registros. Elegir dos años no
  garantiza dos años completos de operaciones.
- Congreso: snapshots públicos de
  [congressional-stock-trades](https://huggingface.co/datasets/austin-starks/congressional-stock-trades),
  publicados por un tercero (Austin Starks/NexusTrade). Se fijan por revisión,
  se descargan y validan tamaños, SHA-256, esquema y recuentos antes de
  publicar la nueva generación en caché. Se usan `political_trade_events`
  (última versión vigente) y `political_filings` (documento), no el antiguo
  `congress_trades_data.json`. Incluye Cámara y Senado; no equivale a una
  auditoría manual de los documentos. Un enlace oficial por fila permite
  contrastarla, pero algunos portales pueden bloquear acceso automatizado.

Esto corrige la presentación engañosa, pero **no verifica automáticamente
 todos los documentos originales ni los Form 4**. En la comprobación
de acceso, la SEC permitió consultar submissions en data.sec.gov pero devolvió
403 en www.sec.gov/Archives. No se elude esa restricción. Una futura integración
debe usar una vía autorizada y cumplir sus condiciones de acceso y frecuencia.

## Reglas de normalización

- Compras/ventas se clasifican por palabras completas en la descripción del
  proveedor; no se afirma una clasificación por códigos oficiales de Form 4.
  Regalos, opciones, adjudicaciones y retenciones fiscales se separan.
  Descripciones ambiguas quedan como otras operaciones.
- No se deduce una compra voluntaria de recibir acciones como remuneración.
  No se deduce un motivo de venta: se ha retirado «Toma de beneficios».
- Se conservan fracciones de acciones. Un precio medio solo se calcula si el
  proveedor informa importe y cantidad; no se sustituye por la cotización.
- `date` es la fecha del registro. `chartDate` es un anclaje visual a la sesión
  siguiente, como máximo a cuatro días; al final de la serie puede ser la sesión
  anterior dentro de ese límite. Nunca se cambia `date`.
- Operaciones sin sesión próxima permanecen en tabla y resumen y se avisan como
  no dibujadas. Se excluyen fechas futuras y anteriores al período.
- Solo se deduplica si la fuente aporta un identificador estable. Dos
  ejecuciones pueden tener campos idénticos sin ser la misma operación. Se
  conservan todos los registros normalizados, no solo los primeros sesenta.
- Compras y ventas en la misma sesión usan mitades complementarias de un punto
  centrado en la curva. Ninguna tapa a la otra.
- La moneda de cotización se usa en el eje; la de operaciones es independiente.
  Fuera de instrumentos cotizados en USD no se presupone una moneda de
  operaciones. Los totales se identifican como importes conocidos, y se avisa
  cuando hay importes faltantes. No hay conversiones implícitas.

### Particularidades del Congreso

- La clasificación de acciones identificadas usa el tipo de activo declarado
  (`assetTypeCode`/`assetTypeLabel`) y `action` del dataset, no palabras sueltas
  en la descripción. Si el tipo de activo no está confirmado, se conserva
  como operación incierta en la tabla, **sin sumarla** a compras/ventas del
  gráfico. Opciones tampoco se cuentan como compraventa de acciones.
- Fecha de operación, fecha de presentación y disponibilidad pública son
  distintas; se usa la primera para el período y la curva. Un registro sin
  fecha no se asigna arbitrariamente a un período.
- Los rangos en USD no son importes exactos. No se imputan títulos, precios,
  valor de la operación ni flujo exacto; los rangos de compras/ventas y el
  intervalo neto son límites algebraicos, no estimaciones puntuales. Rangos
  faltantes producen límites no determinables. El titular aparece por fila.
- Filas reemplazadas (`supersededAt`) y aún no públicas (`availableAt`) se
  excluyen; conflicto entre versiones vigentes o enlace/documento incoherente
  causa estado `unavailable`, nunca una respuesta que aparente actividad cero.
- El publicador admite errores de extracción y activos sin ticker. Ausencia
  de filas para un símbolo **no prueba** que no hubo operaciones. Se muestran
  actualización, frescura por cámara, fallos publicados y cobertura parcial.
- [Restricciones de uso de datos](https://huggingface.co/datasets/austin-starks/congressional-stock-trades/blob/main/LICENSE_DATA.md):
  la publicación accesible no implica permiso para redistribución comercial;
  revisar 5 U.S.C. § 13107(c) y el uso concreto antes de publicar/monetizar.

## Estados y caché

- `partial`: registros recibidos, no garantía de cobertura completa.
- `unavailable`: snapshot no descargable/verificable, no prueba de ausencia
  de declaraciones. Nunca se muestra un resumen de ceros certificado.
- Los errores de consulta devuelven error, no una lista vacía exitosa.
- Clave de caché v4 evita reutilizar las respuestas antiguas del archivo
  estático. Cobertura no disponible o antigua tiene vigencia corta en la
  caché interna. Una actualización fallida mantiene la última generación
  válida, marcada como antigua; sin generación válida se falla cerrado.
- Los snapshots viven en el directorio temporal, o en `CONGRESS_CACHE_DIR`
  (montar volumen para conservarlos entre reinicios). Refresco hasta cada
  20 horas; snapshot con más de 72 horas o error de refresco se marca antiguo.
  Requiere `pyarrow` y `filelock` en Python; Docker los instala en runtime.
- Se valida fuente y período en el endpoint. Docker incluye ambos scripts y
  el normalizador, sin necesitar el archivo del Congreso no verificado.

## Verificación

```text
python -B -m unittest discover -s scripts -p "test_insider_data.py"
python -B -m unittest discover -s scripts -p "test_congress_data.py"
node --test scripts/test-insider-route.cjs
npx tsc --noEmit --incremental false
npm run build
```

Las pruebas incluyen compras/ventas simultáneas, fines de semana, fechas reales,
fracciones, importes desconocidos, grandes huecos de cotización, duplicados,
historial de más de sesenta registros, fechas fuera de rango y fallos de fuente.
La prueba visual con respuestas controladas comprueba estados parcial/no
disponible, marcador mixto, historial y pantalla completa en móvil y escritorio.
Las comprobaciones reales de NVDA/AAPL/MSFT verifican coherencia interna entre
registros recibidos, contadores y puntos, **no su exhaustividad ni autenticidad
frente a las declaraciones originales**.
