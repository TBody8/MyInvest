# Fundamentales: fuentes, caché y configuración

## Resumen, CapEx y lectura de las cuentas

La pestaña inicial **Resumen** plantea cuatro preguntas y enlaza a su detalle:
crecimiento, efectivo frente a beneficio, reinversión y comparación de industria.
El cociente de efectivo del resumen usa **flujo operativo / beneficio neto**,
no FCF / beneficio; solo se calcula con beneficio positivo.

**Flujo de Caja** incluye barras de flujo operativo, CapEx y flujo libre;
se puede alternar a CapEx / ingresos o beneficio neto frente a flujo operativo.
Los importes corresponden al período seleccionado (anual, trimestral o TTM).
CapEx se presenta como desembolso positivo; los valores ausentes siguen
ausentes, no se convierten en ceros. Hay una tabla desplegable accesible.
No se muestran previsiones de CapEx: la fuente integrada no proporciona
consenso o guía verificable para ese dato. No se extrapolan cifras históricas.

Deuda neta / EBITDA conserva exactamente el cálculo existente; cuando no es
calculable la tarjeta muestra **—**. No se anualiza un trimestre multiplicándolo
por cuatro ni se cambia el tratamiento de caja neta.

## Empresa vs. industria

`/api/fundamentals/industry?ticker=NVDA` carga, solo al entrar en esa pestaña,
una muestra de comparables obtenida de `yfinance.Industry.top_companies`.
Se revisan hasta 10 candidatos y se conservan hasta 6 con la misma
`industryKey` verificada en su perfil, excluyendo la empresa consultada.
No se trata de una mediana de todo el sector ni de todos sus integrantes:
la selección inicial favorece las principales cotizadas de la industria.

Se utilizan cuentas **anuales** independientemente del selector de la otra
sección. Para cada comparable se selecciona el cierre más próximo al de la
empresa (diferencia máxima de 120 días). Se muestran ticker, nombre, cierre y
divisa, metodología y fecha de consulta. Ratios porcentuales calculados dentro
de cada empresa evitan comparar importes en distintas monedas.

Se compara margen bruto, operativo y neto, CapEx / ingresos y crecimiento
interanual de ingresos. Cada mediana necesita al menos **3 observaciones**
no ausentes de comparables; se muestra el tamaño de muestra por métrica.
Es una mediana simple, sin ponderación por capitalización. Si no hay cobertura,
se declara que no hay una comparación fiable. Bancos, otras financieras e
inmobiliarias se excluyen por necesitar métricas específicas. Compartir industria
no garantiza modelos de negocio o políticas contables idénticos.

Caché de 24 horas y peticiones simultáneas deduplicadas. La primera consulta
puede tardar hasta 90 segundos; se ofrece reintento si el proveedor falla.
No requiere claves adicionales, no utiliza una IA para inventar comparables
y no bloquea las cuentas de la empresa.

## Carga por secciones

`/api/fundamentals?ticker=AAPL&period=annual&section=core` entrega cuentas y
perfil sin esperar previsiones ni múltiplos históricos. Las secciones
`estimates` y `valuation` se solicitan de forma independiente. Sin `section`,
la API conserva la respuesta completa anterior.

Trimestral y TTM comparten la extracción de estados trimestrales. La caché
deduplica consultas simultáneas y persiste en `AppSetting` de la base SQLite:
2 horas de frescura y hasta 7 días como copia anterior, identificada como tal,
mientras se intenta actualizar después de responder. `force=true` fuerza la
consulta al proveedor. No significa que precios y cuentas sean de tiempo real.

La disponibilidad y duración de una primera consulta dependen de Yahoo Finance.
La caché no se debe publicar como un resultado recién consultado.

## Noticias

La pestaña Noticias consulta el RSS por símbolo de Yahoo Finance. Solo presenta
titulares, fecha y enlaces originales, no artículos completos ni contenido de
pago. Caché: 15 minutos. Los titulares pueden mencionar otras empresas; no se
etiquetan automáticamente como positivos/negativos ni como recomendaciones.
Un error de noticias no bloquea las cuentas.

## Fondos e instituciones

Configura **solo en el servidor** `EQUIBLES_API_KEY` con una clave propia si
quieres activar el proveedor opcional. No se contrata ningún plan ni se crea
una cuenta automáticamente. Comprueba cobertura, precios y condiciones de uso
antes de activarlo.

Al abrir esta pestaña se hacen hasta 3 consultas por símbolo:

- `/v1/stocks/{ticker}/institutional-ownership?periods=8`
- `/v1/stocks/{ticker}/holder-mix?dimension=fundtype&periods=8`
- `/v1/stocks/{ticker}/ownership-signals?holders=1&peers=1`

La respuesta se cachea durante 24 horas. Los endpoints y campos se implementan
según <https://equibles.com/docs/api/endpoints/holdings>. Sin clave se muestra
N/D y una explicación. No existe una validación real de credenciales/permisos
sin la clave del propietario: las pruebas del adaptador usan respuestas
simuladas de acuerdo con el contrato publicado.

### Interpretación

- **Gestores 13F:** número de declarantes del proveedor. Puede incluir
  declarantes con posiciones en opciones. No equivale a fondos de inversión.
- **Acciones 13F:** acciones ordinarias agregadas; excluye opciones.
- **Fondos N-PORT:** series de fondos registrados, por trimestre, cuando
  el proveedor devuelve `fundQuarters[].total.seriesCount`. No es el
  recuento de los principales tenedores de Yahoo ni necesariamente el mismo
  universo de una pantalla de otro proveedor.
- Fondos y gestores **no se suman**: las posiciones de los fondos pueden
  estar dentro de las declaraciones de sus gestores.
- El cambio en acciones usa el campo comparable del proveedor, no la resta
  ingenua de totales con diferente cobertura.
- No se calcula cambio trimestral entre trimestres discontinuos, mixtos o con
  declaraciones confidenciales conocidas. No se interpolan meses sin datos.
- La participación institucional se refiere a acciones en circulación; la
  concentración de los diez principales se refiere a las acciones
  institucionales declaradas. Ambos conservan el trimestre de su propia fuente.
- Los formularios 13F pueden publicarse hasta 45 días después del cierre.
  Son posiciones declaradas, no operaciones ni una señal de compra.
- Se rechazan correspondencias no verificadas de mercados extranjeros: no se
  quita un sufijo europeo para consultar otra acción estadounidense.

## Despliegue y datos persistentes

El Dockerfile debe copiar todos los scripts Python, sus módulos y
`marketSymbols.json`. Monta un volumen persistente para `/app/prisma` y mantén
copias de seguridad: la caché y las correspondencias confirmadas usan SQLite.
La clave institucional no debe incluirse en la imagen ni en GitHub.

El service worker no almacena HTML, respuestas financieras ni bundles de
Next.js. En desarrollo se desregistra el worker propio para reducir mezclas
de versiones durante HMR. La primera recarga después de actualizar desde una
versión antigua todavía puede requerir cerrar/reabrir la pestaña.

## Comprobaciones

```powershell
node --test scripts/test-dashboard-improvements.cjs scripts/test-market-quotes.cjs scripts/test-revolut-trades.mjs
python -m unittest discover -s scripts -p "test_fundamental*.py"
npx tsc --noEmit --incremental false
npm run build
```

La vista 6M usa seis meses naturales, no un año dividido ni una ventana fija
de 180 días. Los gráficos principales mantienen la reconstrucción histórica
existente del proyecto: no sustituyen un historial de valoraciones de cuenta
exactas proporcionado por cada bróker.
