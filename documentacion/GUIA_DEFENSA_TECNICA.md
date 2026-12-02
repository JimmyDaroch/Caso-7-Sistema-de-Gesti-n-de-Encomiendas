# Guía de defensa técnica — Caso 7

## Propósito

La plataforma administra las encomiendas de un edificio de 120 departamentos. Permite registrar la recepción, generar notificaciones internas, mantener comunicación persistente entre residente y conserjería, registrar la entrega física y consultar la trazabilidad.

## Estructura

- `backend/server.js`: Express, autenticación y montaje de rutas.
- `backend/db.js`: esquema, migraciones y datos de demostración SQLite.
- `backend/routes/auth.js`: login, sesiones, apertura de turno y logout.
- `backend/routes/encomiendas.js`: recepción, búsqueda, rezagadas y entrega.
- `backend/routes/residente.js`: perfil, encomiendas propias, notificaciones y mensajes.
- `backend/routes/turnos.js`: cierre y consulta de turnos.
- `backend/patterns/observer.js`: sujeto y observadores.
- `backend/patterns/state.js`: estados y transiciones.
- `backend/patterns/strategy.js`: estrategias de notificación.
- `frontend/conserje.*`: operación de conserjería.
- `frontend/residente.*`: portal del residente.
- `frontend/admin.*`: dashboard y administración.

## Flujo de demostración

1. Ingresar como `conserje1` / `pass123`.
2. Registrar una encomienda para el departamento 101.
3. Observer crea la notificación interna y la auditoría.
4. Ingresar como `residente101` / `residente123`.
5. Consultar la encomienda y la notificación.
6. Enviar un mensaje asociado a la encomienda.
7. El conserje abre Mensajes y responde.
8. El conserje registra quién retira.
9. State cambia a `Entregada` dentro de una transacción.
10. Repetir la entrega: el backend responde HTTP 400.
11. El administrador revisa métricas y auditoría.

## Observer

Está en `backend/patterns/observer.js`.

`EncomiendaSubject` mantiene observadores con `attach`, `detach` y `notify`. `NotificationObserver` selecciona una Strategy y persiste la notificación. `AuditObserver` persiste la trazabilidad. El sujeto no contiene el detalle SQL de cada reacción.

## State

Está en `backend/patterns/state.js`.

`EstadoPendiente` permite entregar o marcar rezagada. `EstadoRezagada` permite entregar. `EstadoEntregada` bloquea la doble entrega. `EncomiendaStateContext` delega las operaciones al estado vigente.

## Strategy

Está en `backend/patterns/strategy.js`.

`getNotificationStrategy` devuelve una estrategia intercambiable. `InternalNotificationStrategy` genera una notificación real visible en el portal. Los canales externos devuelven `No configurada`, porque no se debe declarar enviado un canal sin integración real.

## Seguridad y trazabilidad

- bcrypt protege las contraseñas.
- Las sesiones usan tokens aleatorios, hash, expiración y revocación.
- El backend valida roles, turno activo y pertenencia del residente.
- Las consultas usan parámetros.
- El residente solo accede a sus encomiendas, notificaciones y conversaciones.
- La entrega, actualización de estado y auditoría usan una transacción.

## Limitaciones pendientes

- El DOCX oficial, el enunciado y la actividad de la profesora no están dentro de este workspace; RF10–RF15 y RNF01–RNF07 deben cruzarse con esos documentos.
- Los canales externos no están integrados.
- Falta completar la gestión visual de cuentas de conserjes, residentes y turnos desde el administrador.
- `npm test` ejecuta las pruebas automatizadas de autenticación, patrones y registro en `backend/test/`.

## Etapa 2 — registro y aprobación

- `backend/routes/auth.js`: `POST /api/registro-residente` valida RUT módulo 11, correo, teléfono, contraseña, tipo de residente, duplicados y departamento. Nunca acepta un rol desde el navegador. `GET /api/departamentos-publicos` solo entrega número y piso.
- `backend/routes/residentes.js`: `GET /api/solicitudes-registro`, `PATCH /api/solicitudes-registro/:id/aprobar`, `PATCH /api/solicitudes-registro/:id/rechazar` y `PATCH /api/residentes/:id/estado` son operaciones administrativas protegidas por rol.
- `backend/db.js`: la migración no destructiva agrega `RESIDENTE.estado_cuenta` y `SOLICITUD_REGISTRO`. La contraseña se guarda con bcrypt. `DB_PATH` permite ejecutar pruebas con una SQLite separada.
- `frontend/index.html`: botón `Registrarse como residente`; el piso se obtiene del departamento devuelto por el backend.
- `frontend/admin.html` y `frontend/admin.js`: formulario de alta directa y bandeja de aprobación. La alta administrativa con credenciales comienza inactiva y se activa mediante el endpoint de estado.

## Pruebas técnicas ejecutables

Desde `backend/`, ejecutar `npm test`. Las pruebas permanentes están en `backend/test/registro.test.js`, usan una base temporal y verifican RUT inválido, solicitud pendiente, aprobación y login como residente. El recorrido manual continúa usando las rutas existentes de encomiendas, notificaciones, conversaciones y entrega.

El respaldo creado antes de esta migración fue `backend/encomiendas.db.backup-20261127-231827`. El DOCX oficial del informe no está presente en el workspace; por eso no se inventan identificadores oficiales de requerimientos.

## Preguntas para la defensa

**¿Dónde está Observer?** En `backend/patterns/observer.js`, con `EncomiendaSubject`, `NotificationObserver` y `AuditObserver`.

**¿Cómo se bloquea la doble entrega?** `EstadoEntregada` rechaza la transición y el endpoint devuelve HTTP 400.

**¿Por qué la notificación es interna?** Es el canal implementado realmente y visible para el residente. Los canales externos no se marcan como enviados.

**¿Cómo se protege un residente?** La sesión se relaciona con `id_residente` y las consultas filtran por ese identificador en backend.

**¿Qué pasa si falla la auditoría?** La transacción realiza rollback y evita una entrega parcialmente registrada.
