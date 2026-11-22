# Segunda lectura de Fundamentales

## Uso

El círculo de destellos junto a la cotización abre un diálogo lateral y solicita
una lectura independiente. No hay llamadas al modelo al visitar Fundamentales.
Cerrar y reabrir, cambiar de empresa/período y recargar conserva la conversación,
sin generar otra lectura. Cada empresa y período tiene su propia conversación.
La animación respeta `prefers-reduced-motion`; el área
de pulsación permanece quieta aunque el círculo visual flote.

Después se pueden enviar preguntas. **Contrastar con mi tesis guardada** pide
confirmación antes de enviar a Gemini exclusivamente las cuatro notas guardadas
del ticker y su fecha. No transmite campos privados adicionales ni borradores.
La primera lectura nunca recibe la tesis. Después del consentimiento la tesis
forma parte del contexto hasta **Nueva lectura**.
El contraste usa instrucciones específicas: se dirige al autor de tú, revisa
sus afirmaciones reales, distingue lo respaldado de lo pendiente y propone
formas de investigar o reformular su argumento. No impone críticas ni elogios.

Cambiar empresa o período separa la conversación. El modelo usa una instantánea
fija. Web e IA comparan una huella del contenido financiero del servidor, no la
igualdad de las horas de consulta. Cambiar la hora sin cambiar las cifras no
genera un aviso. Una nueva lectura refresca también los datos de la web; si el
contenido difiere realmente, se mantiene el aviso. No se atribuyen a una
conversación antigua datos nuevos.

## Configuración

Se reutiliza `GEMINI_API_KEY`, solo en el servidor. El modelo predeterminado es
`gemini-3.1-flash-lite`, obtenido de la lista real del proveedor y fijado para
evitar cambios silenciosos del alias `latest`. Puede configurarse con
`GEMINI_FUNDAMENTALS_MODEL`. Un cambio de modelo requiere repetir la evaluación.
No cambia el modelo de otras funcionalidades existentes.

No se registran claves, tesis ni conversaciones en los logs de la aplicación.
La API key se transmite al proveedor en cabecera, no en parámetros de URL.
Gemini recibe datos financieros, preguntas y, únicamente tras autorizarla, la
tesis. Sus condiciones de conservación/tratamiento dependen de la cuenta
configurada; esta aplicación no promete retención cero por parte del proveedor.

## Datos y respuesta

`POST /api/ai/fundamentals` acepta `analyze`, `chat` o `review`.
Los datos financieros se cargan en el servidor con los mismos adaptadores y
cachés que usa la interfaz. No se aceptan cifras aportadas por el navegador.

La instantánea identifica fuente, divisas, cierres, fecha de consulta y método.
Incluye hasta seis cierres del período seleccionado, múltiplos actuales,
cobertura de múltiplos históricos y riesgo de mercado cuando están disponibles.
No incorpora noticias ni búsquedas web, no carga posiciones de cartera y no
inventa segmentos ni competidores. Los componentes opcionales que fallan quedan
identificados como no disponibles.

Los ratios adicionales, cambios interanuales y cambios absolutos de OCF/CapEx/FCF
son deterministas. No se confunden trimestres consecutivos con variación anual.
No se permite interpretar ausencia como cero. ROE, ROIC, BPA, márgenes, caja y
beta cuentan con definiciones dentro de la evidencia.

El modelo devuelve JSON con resumen, apartados y referencias por afirmación.
No escribe valores numéricos en su prosa: la interfaz muestra las cifras
directamente desde los hechos del servidor, bajo **Ver evidencia**. Esto evita
que la IA copie una cifra distinta sin que el usuario lo vea.

La validación rechaza formato incorrecto, referencias inexistentes, cifras en
la prosa, apartados duplicados, referencias vacías y determinados errores
detectados en pruebas. En el contraste exige citar conjuntamente la nota y la
evidencia en partes respaldadas/contradicciones/mejoras y exige un resumen
dirigido al autor con una referencia a su nota y otra verificable. Se distingue interpretación,
hipótesis y limitación. No hay nota global, semáforo ni orden de compra/venta.

**Validar referencias no demuestra que toda interpretación sea verdadera.**
No existe garantía de imparcialidad absoluta ni de ausencia de alucinaciones.
Las pruebas semánticas y la lectura crítica siguen siendo necesarias.

## Conversación, privacidad y límites

El cliente recibe un identificador aleatorio de sesión, el análisis y su
evidencia. Guarda la conversación y el borrador en localStorage, con un máximo
de treinta conversaciones recientes. La instantánea financiera se serializa una
sola vez; cada revisión conserva las notas concretas que se contrastaron para
no atribuir retrospectivamente a una respuesta una tesis posterior.

El servidor guarda la instantánea, los turnos y la tesis autorizada en SQLite,
en el espacio separado `private-analyst-conversation-v1:`, no en la caché
compartida del proveedor. Así puede recuperar su propio contexto tras un
reinicio. Nunca restaura cifras financieras o contexto enviados por el cliente.
No se ha añadido sincronización entre navegadores ni cifrado de la base de
datos; hay que proteger el archivo SQLite y sus copias como el resto de datos
privados de la aplicación.

- Caducidad del servidor: treinta días desde la última respuesta correcta.
  La limpieza de filas antiguas se ejecuta al guardar y al recuperar sesiones
  caducadas; no es un borrado programado a una hora exacta.
- Hasta cien sesiones en la caché de memoria, recuperables desde SQLite.
- Hasta veinte respuestas por conversación.
- Contexto del modelo: instantánea, tesis autorizada y últimos cuatro turnos.
- Cambiar de acción o desmontar el componente **no borra ni aborta** la
  conversación. Una generación pendiente pertenece a la conversación, evita
  peticiones duplicadas y guarda el resultado aunque se vea otra acción.
- Recuperar una conversación no llama al modelo. Si la sesión ya no existe,
  el historial local sigue legible y solo **Nueva lectura** autoriza recalcular.
- **Borrar conversación** elimina la copia del navegador y la del servidor para
  esa acción/período, sin borrar las notas de Mi tesis ni otras conversaciones.
- Un cierre completo durante una petición puede interrumpir su recepción; al
  recargar se avisa y no se reenvía automáticamente una consulta pendiente.
- Conservar revisiones en el chat no reconstruye versiones de tesis anteriores
  al uso de esta función, ni los datos que existían cuando se escribieron.

El endpoint controla origen de navegador, tamaños de entrada, consentimiento,
empresa y período. Limita tres solicitudes simultáneas y sesenta por hora por
proceso. Es un límite de protección de costes, no una cuota distribuida ni un
sustituto de autenticación/rate limiting del despliegue.

Cada respuesta permite como máximo dos intentos del proveedor, compartidos
entre reintento transitorio y reparación de formato. No hay reintentos
ilimitados. Saturación, cuota, configuración y rechazo de validación se
comunican sin sustituirlos por un análisis ficticio.
La reparación recibe el borrador rechazado y el error concreto para corregirlo,
en lugar de generar otra respuesta desde cero. Los logs solo registran una
categoría de fallo; nunca el contenido del borrador ni las notas personales.

## Pruebas reproducibles

Pruebas sin consumo del proveedor:

```powershell
node --test scripts/test-fundamental-ai.cjs scripts/test-fundamental-conversation.cjs
```

Evaluación real, explícita y con consumo de API:

```powershell
node scripts/evaluate-fundamental-ai.cjs --live --real
```

Sin `--live` no se hacen llamadas. `--real` usa la API local de Fundamentales
para añadir AAPL; las otras empresas de prueba son sintéticas y están marcadas
como tales. Se evalúan tensiones entre beneficio/caja, tesis falsa, datos
ausentes, intento de manipulación, tesis razonable y cuentas reales.

El informe generado se guarda fuera del repositorio en
`%LOCALAPPDATA%/Temp/opencode/fundamental-ai-evaluation.json`.
Conserva entradas, respuestas, intentos y fallos para revisión humana. Sus
comprobaciones automáticas son estructurales y señales mínimas, **no un juez
infalible de verdad financiera**.
