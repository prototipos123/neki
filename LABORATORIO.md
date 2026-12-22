# Panel de simulación

`/laboratorio.html` en `nequi-ys45.onrender.com` abre el panel de Nequi del backend de simulación alojado en `tradelab-bot-vcnw.onrender.com/integration-lab/panel?app=nequi`. El servicio de TradeLab debe autorizar el origen de Nequi en `LAB_FRAME_ORIGINS`.

Consulta `de/integration-lab/README.md` para la configuración HTTPS y las pruebas locales. Los eventos se reconocen automáticamente al llegar al panel y quedan registrados en la base del laboratorio.

Para conectar los sitios desde sus menús, abre **Tu info → Estado de conexión** y pulsa **Generar código**. Pega el código `CON-…` en **Datos personales → Vincular Nequi de prueba** en TradeLab antes de que caduque. El estado se actualiza en ambos sitios. Esta conexión usa la sesión y la base de datos de TradeLab.

Si el backend de TradeLab tiene Web Push configurado, selecciona **Abrir el panel para activar avisos** y concede permiso en la pestaña nueva. El aviso identifica el evento como simulación y abre su detalle.

Los retiros simulados enviados desde TradeLab aparecen en **Actividad de prueba**, dentro del estado de conexión. El sitio muestra la solicitud en estado **Pendiente**, con el neto después del 15 %, su estimación de prueba en pesos y una cuenta regresiva de cuatro minutos. Al terminar el contador, el registro pasa de **Pendientes** a **Movimientos de prueba** dentro de la misma pantalla. El detalle conserva la referencia de prueba y las horas en Bogotá.

Pulsa **Cargar retiros de prueba anteriores** para consultar el resto del historial de la vinculación activa. Los retiros nuevos aparecen automáticamente.

En **Tiempo de espera**, escribe entre 0 y 1.440 minutos enteros y pulsa **Aplicar a pendientes**. El tiempo cuenta desde ese momento y solo cambia los retiros pendientes de este dispositivo. Con 0 aparecen de inmediato. Los próximos retiros mantienen el tiempo del servidor.

## Avisos de simulación

Desde la campana o en **Editar saldo**, pulsa **Permitir notificaciones**. El navegador necesita HTTPS o localhost. Si bloqueaste los avisos, vuelve a habilitarlos en los permisos del sitio. En iPhone, abre la app desde la pantalla de inicio.

- En **Notificaciones de Deriv** puedes activar los avisos y editar el título, el nombre y el mensaje. El campo `{monto}` se sustituye por el valor en pesos que se suma al saldo simulado. El historial anterior a la primera sincronización no genera avisos.
- En **Notificaciones falsas** aparece la plantilla guardada de Deriv. La vista previa está encima de los campos. Puedes cambiar el título, el nombre, el mensaje y el monto de ejemplo ($ 50.000,00), programar el aviso con fecha y hora local, modificarlo o cancelarlo. **Usar plantilla guardada de Deriv** recupera el título, el nombre y el mensaje sin cambiar el monto ni la fecha. Solo puede haber uno pendiente por navegador. No altera el saldo ni crea movimientos.
- **Avisos recientes** muestra los últimos diez avisos en este navegador, incluso sin permiso para mostrarlos en el sistema. Todos llevan la marca **Simulación**.

Pulsa **Probar aviso del sistema** para comprobar los permisos. Con alojamiento estático, el navegador puede mostrar avisos mientras la página funciona en segundo plano. Si el sistema la suspende o cierras la app, los avisos vencidos se comprueban al volver.

### Entrega con la app cerrada

El servicio opcional incluido en `avisos/` sirve la aplicación y la API en el mismo origen. Es independiente del panel de TradeLab. Para usarlo en local, con Node.js 22.13 o superior, ejecuta desde la raíz del repositorio:

```sh
npm ci --prefix avisos
npm test --prefix avisos
npm start --prefix avisos
```

Abre `http://127.0.0.1:3000/`. El proceso escucha en `PORT`. Si usas otro origen, define `APP_ORIGIN` con el esquema y el dominio exactos, sin ruta. Para publicar en Render, usa un Web Service Node con la raíz del repositorio, `npm ci --prefix avisos` para compilar y `npm start --prefix avisos` para iniciar. Conserva el dominio autorizado por TradeLab y el mismo origen para que el navegador mantenga los datos. El servicio utiliza `RENDER_EXTERNAL_URL` cuando no se define `APP_ORIGIN`.

Configura una sola instancia siempre activa con `PUSH_DB` en un volumen persistente privado. La base SQLite guarda los horarios y las suscripciones de avisos pendientes, además de las claves VAPID que genera en el primer arranque. No publiques el archivo ni lo sirvas desde un directorio estático. Si el servicio duerme, la entrega puede retrasarse. Para usar un contacto propio en VAPID, define `VAPID_SUBJECT` con una URL HTTPS o una dirección `mailto:`.

Concede permiso y pulsa **Activar con la app cerrada**. La opción aparece cuando el navegador admite Web Push y el servicio responde en `/api/avisos`. El dispositivo comparte la suscripción, la categoría y los horarios. El mensaje y el importe se guardan localmente. El servidor envía una señal al vencer el plazo y el service worker busca la plantilla en el dispositivo. Una edición reemplaza el horario anterior.

La entrega cubre avisos programados y retiros pendientes que este navegador ya sincronizó. Si un retiro se inicia con la app cerrada, se detecta al volver a sincronizar con TradeLab. Para los retiros, el importe del aviso con la app cerrada usa la última tasa disponible al programarlo. El saldo se actualiza al volver a la app.
