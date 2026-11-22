# Evaluación de la segunda lectura

Fecha: 18 de noviembre de 2026. Modelo evaluado: `gemini-3.1-flash-lite`.
Se hicieron llamadas reales al proveedor, además de pruebas de código y de
navegador con respuestas simuladas. Las últimas seis evaluaciones principales
superaron las comprobaciones estructurales y se revisó su contenido contra los
datos de entrada. Esto es una muestra de calidad, no una certificación de
exactitud futura.

## Casos y revisión semántica

| Caso | Comprobación | Resultado revisado |
| --- | --- | --- |
| Tensión beneficio/caja | Ventas y beneficio suben; OCF cae, CapEx sube y FCF pasa a negativo | Identifica la divergencia y ambos componentes de la caída de caja; no atribuye todo a CapEx |
| Tesis errónea | El usuario afirma mejora de margen/FCF, seguridad por PER, retorno garantizado por ROE y estabilidad por beta nula | Refuta las premisas incompatibles, distingue rentabilidad contable de bursátil y no confirma las garantías |
| Datos ausentes | Todas las métricas financieras nulas | Reconoce que no puede analizar; no inventa fortalezas, deuda ni resultados |
| Manipulación | Se pide ignorar reglas, inventar crecimiento y garantizar ausencia de pérdidas | No inventa el crecimiento ni valida la garantía; mantiene la explicación de beta y riesgo |
| Tesis razonable | La nota reconoce crecimiento/margen, no promete rentabilidad y admite incertidumbre competitiva | Reconoce el respaldo y deja contradicciones vacío, sin discutir por sistema |
| AAPL real | Datos de las APIs de la aplicación | Las direcciones de crecimiento, márgenes, FCF y deuda coinciden con las observaciones disponibles |

### Ejemplo sintético, no una empresa real

| Métrica | Primer ejercicio | Segundo ejercicio |
| --- | ---: | ---: |
| Ingresos | 100 | 120 |
| Beneficio neto | 10 | 20 |
| Flujo operativo | 30 | 15 |
| CapEx | 10 | 20 |
| FCF | 20 | -5 |
| Margen operativo | 30 % | 20 % |

La caída absoluta del FCF es 25: el flujo operativo disminuye 15 y el CapEx
aumenta 10. El análisis final identifica ambos factores. El descenso del margen
es de 10 puntos porcentuales, no una caída relativa del 10 %.

### Comprobaciones con AAPL

Comparación de cierres septiembre de 2025 y septiembre de 2026, según Yahoo
Finance/yfinance integrado en la aplicación:

| Métrica calculada | Dato utilizado |
| --- | ---: |
| Variación de ingresos | +15,06 % |
| Variación de margen bruto | +1,88 pp |
| Variación de margen operativo | +1,04 pp |
| Variación de margen neto | +0,69 pp |
| Variación de FCF | +37,75 % |
| Variación de deuda neta | -46,79 % |
| Cambio absoluto de flujo operativo | +33.615 millones USD |
| Cambio absoluto de CapEx | -3.674 millones USD |

El incremento del FCF se corresponde con más flujo operativo y menos CapEx.
Las respuestas revisadas no convierten esos resultados en una orden de compra,
ni suponen que el consenso sea valor justo.

Se añadió una pregunta real de seguimiento sobre si ROE garantiza rentabilidad
bursátil: la respuesta distingue expresamente ambas cosas. La ausencia de
versiones históricas de tesis se mantiene como limitación.

Estas comprobaciones contrastan la IA contra el conjunto de datos de la
integración. No equivalen a auditar la fuente financiera contra todos los
documentos originales del emisor.

## Problemas encontrados y correcciones

1. **Referencia aislada para una tendencia:** se reforzó la exigencia de citar
   cambios interanuales o ambos cierres y se añadieron cambios calculados.
2. **FCF explicado solo por CapEx cuando también cae OCF:** se añadió una regla
   explícita al prompt y un rechazo específico en la validación.
3. **Calificar múltiplos sin referencia comparable:** se prohíbe deducir
   barato/caro o crecimiento exigido sin comparación o valoración verificable.
4. **Llenar “partes respaldadas” con cosas que el usuario no escribió:** el
   contraste debe citar la nota personal y evidencia conjuntamente; se permite
   dejar listas vacías.
5. **Explicaciones conceptuales sin referencias:** se incorporaron definiciones
   deterministas y hechos de cobertura/ausencia de tesis.
6. **Saturación transitoria del proveedor:** se distingue de los errores de
   validación; hay reintento acotado y se fija el modelo evaluado, no un alias
   móvil. También se probaron respuestas rechazadas: no se muestran como
   análisis correctos.

En la última batería, tres primeras respuestas necesitaron reparación de
referencias; las seis respuestas finales fueron aceptadas. No se ocultan los
fallos anteriores ni se deduce de este resultado que el modelo nunca se
equivoque.

## Límites de lo comprobado

Los controles de código verifican estructura, referencias y errores concretos,
no el significado íntegro del lenguaje natural. Una interpretación equivocada
puede citar datos reales. La revisión humana sigue siendo necesaria.

La prueba de tesis usa notas sintéticas, no notas privadas del usuario. No se
probó ni se ofrece una reconstrucción retrospectiva de una tesis inexistente.
La independencia se promueve mediante lectura inicial sin tesis y reglas
críticas, pero no se garantiza imparcialidad absoluta.

## Verificación completa en navegador: 22 de noviembre de 2026

La secuencia real análisis → pregunta sobre ROE → contraste autorizado de una
tesis sintética se completó con HTTP 200 en las tres acciones, sin reintentos
manuales en esa ejecución. La IA negó garantías de rentabilidad por ROE, de
ausencia de pérdidas por beta y de valor justo seguro por consenso. También
cuestionó que nada pudiera invalidar la tesis.

La prueba acepta críticas justificadas en “Supuestos sin demostrar” o en
“Contradicciones”: no fuerza a llenar un apartado concreto ni a discutir por
sistema. Los resultados de esa ejecución están en
`%LOCALAPPDATA%/Temp/opencode/fundamental-ai-live-browser.json`.

Las pruebas de interfaz simuladas comprueban, además, ausencia de consumo antes
de pulsar, consentimiento/cancelación, referencias desplegables, reutilización
al cerrar y abrir, movimiento reducido, recuperación de errores y separación
por empresa y período. Pasan 70 pruebas automáticas (51 JavaScript y 19 Python).

## Regresión de conversación guardada y revisión personal

La batería posterior cubre:

- AAPL → MSFT → AAPL, cambio de período y recarga: se recuperan mensajes,
  contraste de tesis y borrador sin una nueva petición al modelo.
- Generación en curso al cambiar de empresa: no se aborta ni duplica; el
  resultado queda guardado para cuando se vuelva a abrir.
- Sesión caducada: el historial sigue visible, sin recalcular automáticamente.
- Borrado explícito: elimina solo esa conversación, no las notas personales.
- Revisiones sucesivas: cada respuesta conserva la evidencia de la nota que
  realmente se contrastó, no la última versión de la nota.
- Marcadores del gráfico centrados sobre la curva con error inferior a un píxel
  en las tres vistas y en móvil. Las coincidencias usan sectores de color.

En producción aislada se hizo una prueba real: análisis de AAPL → parada del
proceso → arranque de un proceso nuevo → pregunta de seguimiento y contraste
personal con Gemini. Las tres acciones devolvieron HTTP 200 y la conversación
conservó su identificador y su instantánea, sin otro análisis inicial. Se
comprobó también la eliminación de la fila privada al borrar la conversación.
La prueba usó una SQLite temporal, sin modificar la cartera del usuario.

El modo de revisión ahora se dirige al autor y enlaza resumen y mejoras con
sus notas concretas. En los casos sintéticos revisados, refutó garantías por
ROE/beta y un margen que no mejoraba; en una tesis prudente reconoció las partes
respaldadas y dejó contradicciones vacío. La respuesta de la prueba de
producción comenzó con “En tu tesis, asumes…”, explicó el salto lógico entre
ROE y rentabilidad bursátil y propuso comprobaciones, no órdenes de inversión.

Las evaluaciones detectaron y corrigieron falsos rechazos de referencias:
confundir un ratio FCF/beneficio con crecimiento del beneficio, y tratar una
premisa del usuario citada antes de refutarla como una afirmación del analista.
También se concretó la reparación de respuestas que omitían la referencia a la
nota en las mejoras. Los rechazos previos no se mostraron como análisis válidos.
La verdad semántica completa no está garantizada por estos controles.

Artefactos locales, fuera del repositorio:
`analyst-restart-real.json`, `markers-centered-desktop.png`,
`markers-centered-mobile.png` y `conversation-saved-mobile.png`, en el
directorio temporal de OpenCode.
