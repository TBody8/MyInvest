# Regresiones de movimientos y calendario

## Cambios

- Depósitos `DEPOSIT` azul oscuro `#1e40af`, compras verdes y ventas rojas.
- Las ejecuciones reales de Trading 212 se obtienen de history/orders, con
  paginación validada, deduplicación por fill, caché y peticiones compartidas.
  Una orden cancelada sin ejecución nunca genera un marcador.
- Solo se muestran importes en EUR si proceden de walletImpact del fill;
  nunca se reconstruye su conversión usando el cambio actual.
- Los marcadores no alteran coste, saldo ni beneficio. Una venta no se trata
  como retirada de efectivo.
- Cada punto admite varios eventos. Si coinciden varios tipos, un único círculo
  con sectores de color permanece centrado sobre la curva: nunca se desplazan
  puntos verticalmente como si representasen otros valores. Los sectores
  indican tipos, no proporciones monetarias. El detalle conserva cada ejecución
  y su fecha, también en el consolidado.
  Los movimientos en días sin mercado se agrupan en el punto visible próximo,
  sin inventar una valoración nueva. La agrupación se explica bajo el gráfico.
- Si falla el histórico de órdenes, se muestra un aviso; su ausencia no se
  presenta como confirmación de que no hubo operaciones.
- Revolut aporta también ventas del ledger, incluidas operaciones de posiciones
  que ya no están abiertas. La selección de posiciones para valorar no elimina
  esos eventos.
- Movimientos recientes reconoce `INTEREST_ON_FREE_CASH`. El signo y el color
  se obtienen del importe original, con un solo signo; los ajustes negativos
  siguen siendo negativos y no se convierten en ingresos por su etiqueta.
- Earnings usa IDs con período fiscal: una misma empresa y hora con distintos
  trimestres conserva ambas filas, con etiquetas visibles de año y trimestre.
  Los duplicados del mismo evento sí se eliminan. Cachés versionadas para no
  reutilizar entradas con los identificadores antiguos.

## Regresión automática

```powershell
node --test scripts/test-portfolio-fixes.cjs scripts/test-calendars.cjs scripts/test-fundamental-ai.cjs
```

Incluye formas reales de fill, órdenes canceladas, varios tipos en un mismo
mes, fechas intradía, depósitos sin mercado, paginación, caché y huellas de datos.
El calendario reproduce el caso UBSFY con hora idéntica y Q1/Q2 distintos.

Las comprobaciones de navegador usan datos reales de la cartera capturados
fuera del repositorio y respuestas de IA simuladas para reproducir: mismo
contenido con distintas horas, cambio real del contenido, nueva lectura y cambio
de empresa. También se consulta el calendario real en escritorio y móvil.
Los artefactos con datos personales se mantienen en el directorio temporal
local de OpenCode, no en este repositorio.
