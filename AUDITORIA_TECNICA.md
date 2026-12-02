# Auditoría técnica — Caso 7

Fecha de ejecución: 27-11-2026  
Entorno: Windows, Node.js v22.23.5, Express 4, SQLite `node:sqlite`, navegador integrado.

## Resumen

- Pruebas automatizadas: 11 ejecutadas, 11 aprobadas, 0 fallidas.
- Pruebas manuales de navegador: ejecutadas sobre inicio de sesión, registro público y dashboard administrativo.
- Flujo E2E con base temporal: ejecutado con notificación, mensajería, entrega, doble entrega y reinicio.
- Integridad SQLite: `PRAGMA integrity_check = ok`.
- Claves foráneas: `PRAGMA foreign_key_check` sin registros.
- Departamentos verificados: 120.
- Medición local: departamentos públicos promedio 3,95 ms; búsqueda de encomiendas promedio 3,22 ms en 20 solicitudes secuenciales. No representa disponibilidad de producción ni una prueba de carga de cinco usuarios simultáneos.

## Correcciones aplicadas

| Gravedad | Archivo | Problema | Corrección y evidencia |
|---|---|---|---|
| Alta | `backend/server.js` | Una sesión de residente podía continuar después de desactivar la cuenta. | `requireAuth` ahora consulta `RESIDENTE.activo` y responde 403. Cubierto por login/autorización y prueba manual de permisos. |
| Alta | `backend/db.js`, `backend/routes/encomiendas.js` | No existía restricción única contra una segunda entrega concurrente. | Índice único `idx_entrega_encomienda_unica` y respuesta 409 para conflicto. El State también bloquea la doble entrega. |
| Alta | `backend/routes/encomiendas.js` | La encomienda podía quedar insertada si fallaba notificación o auditoría. | Registro, Observer y auditoría quedaron dentro de una transacción con rollback. |
| Media | `backend/patterns/observer.js` | Un medio externo no configurado no generaba un aviso interno efectivo. | Los canales externos siguen marcándose como no configurados en Strategy; Observer persiste un aviso interno enviado al residente. |
| Media | `frontend/app.js`, `frontend/residente.js` | Renderizado dinámico con datos de usuario o BD sin escape suficiente. | Se agregó `escapeHtml`, se reemplazó `insertAdjacentHTML` de opciones y se escaparon campos del portal residente. Aún quedan bloques administrativos y de conserjería por convertir completamente a creación DOM segura. |
| Media | `backend/server.js` | JSON inválido o rutas API inexistentes podían producir respuestas HTML inesperadas. | Límite de cuerpo de 100 KB, respuesta JSON para errores de JSON y 404 JSON para `/api`. |

## Pruebas automatizadas

### `backend/test/auth.test.js`

- Acceso sin token: aprobado, HTTP 401.
- Token inválido: aprobado, HTTP 401.
- Login válido de administrador: aprobado.
- Ruta de residente desde administrador: rechazada, HTTP 403.
- Logout y revocación de token: aprobados.
- Contraseña incorrecta: rechazada, HTTP 401.

### `backend/test/patterns.test.js`

- Observer notifica observadores registrados.
- State permite entrega válida y bloquea doble entrega.
- State permite transición a rezagada.
- Strategy externa permanece `No configurada` y Strategy interna entrega `Enviada`.

### `backend/test/registro.test.js`

- RUT inválido: rechazado.
- Registro válido: solicitud pendiente.
- Aprobación administrativa: aprobada.
- Login del residente recién aprobado: aprobado.

Comando utilizado:

```powershell
cd D:\caso7\backend
npm test
```

## Flujo E2E manual

Se utilizó una base SQLite temporal independiente. El primer intento usó deliberadamente una cuenta distinta del residente seleccionado; el backend rechazó correctamente la conversación por pertenencia. El segundo intento usó la cuenta exacta y obtuvo:

- Notificación interna: `Enviada`.
- Mensaje residente-conserje: creado y respondido.
- Entrega: estado `Entregada`.
- Segundo intento de entrega: HTTP 400, bloqueado por State.
- Reinicio del servidor: los datos permanecieron disponibles en el dashboard.

La base temporal fue eliminada al finalizar.

## Auditoría pendiente

- Completar la conversión de todos los `innerHTML` dinámicos de `frontend/admin.js` y `frontend/conserje.js` a `textContent`/DOM seguro.
- Completar interfaz visual para editar residentes y activar/desactivar cuentas.
- Completar gestión visual de conserjes y turnos.
- Agregar pruebas API específicas de turnos, encomiendas y mensajería en archivos separados.
- Ejecutar prueba de carga concurrente con cinco usuarios y 10.000 registros si se requiere evidencia de rendimiento bajo esa condición.
- Git no está instalado en el entorno, por lo que no se generó ni inventó historial.
- El DOCX oficial no está disponible; no se inventaron identificadores de requerimientos.

## Respaldos

- Proyecto completo: `D:\caso7-backup-20261127-232845`
- Base anterior a la migración: `D:\caso7\backend\encomiendas.db.backup-20261127-231827`
