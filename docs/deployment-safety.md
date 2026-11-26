# Despliegue privado

No publicar esta versión antes de preparar el VPS:

1. Configurar `APP_ACCESS_USER` y `APP_ACCESS_PASSWORD` (contraseña de al menos 20 caracteres) **en el entorno del proceso en ejecución**, no como variables de build. Sin ambas, la aplicación responde `503` en producción.
2. Servir exclusivamente por HTTPS. HTTP Basic envía credenciales codificadas, **no cifradas**. Bloquear el acceso público directo al puerto 3000; hacer que el proxy sea la única entrada. Si el proxy autentica también, conservar ambas barreras o coordinar su configuración.
3. Verificar el volumen persistente de SQLite y su montaje real en `/app/prisma/portfolio.db` (Docker) o en la ruta resuelta por `DATABASE_URL` (PM2). Antes de actualizar, generar una copia consistente de SQLite incluyendo WAL y probar la restauración en un entorno aislado. **No** sobrescribir la base activa con la base incluida en la imagen.
4. **Pendiente antes de distribuir imágenes o hacer público el repositorio:** `Dockerfile` incorpora `prisma/portfolio.db` y un CSV personal en la imagen. El historial Git también contiene archivos personales: ignorarlos en un commit nuevo no borra versiones antiguas. Mover la lectura del extracto y la base a almacenamiento privado requiere comprobar primero la ruta usada en el VPS y la lógica de importación.
5. Tras desplegar, comprobar desde fuera que `/` y `/api/portfolio` devuelven `401` sin credenciales, `503` si faltan variables, y funcionan solo con credenciales válidas sobre HTTPS. Verificar que un redeploy preserva operaciones y snapshots.

La presencia de un volumen declarada por el operador no verifica por sí sola su ruta ni la existencia de respaldos. No se ha ejecutado ningún paso sobre el VPS.
