# Caso 7 — Sistema de Gestión de Encomiendas

Aplicación web para registrar, avisar, consultar y entregar encomiendas de un edificio residencial. El sistema reemplaza los registros manuales de conserjería por una base de datos centralizada, con control de usuarios, turnos, estados, notificaciones, auditoría y paneles diferenciados para conserjes, administración y residentes.

## 1. Requisitos

- Windows, macOS o Linux.
- Node.js 22 o superior. El proyecto utiliza \`node:sqlite\`, disponible en las versiones modernas de Node.js.
- npm, incluido con Node.js.
- Un navegador web actualizado.

Comprobar las versiones:

~~~bash
node --version
npm --version
~~~

## 2. Estructura principal

~~~text
Caso7/
├─ backend/
│  ├─ server.js                 # Servidor Express y rutas principales
│  ├─ db.js                     # SQLite, esquema, migraciones y datos iniciales
│  ├─ routes/                   # Endpoints de autenticación y módulos del sistema
│  ├─ patterns/                 # Observer, State y Strategy
│  ├─ test/                     # Pruebas automatizadas
│  ├─ package.json
│  └─ encomiendas.db            # Base local; se crea o actualiza al iniciar
├─ frontend/
│  ├─ index.html                # Inicio de sesión y resumen del edificio
│  ├─ conserje.html/js          # Recepción, búsqueda y entrega
│  ├─ admin.html/js             # Dashboard, residentes, rezagadas y configuración
│  ├─ residente.html/js         # Portal del residente
│  ├─ app.js                    # Sesión, peticiones HTTP y utilidades compartidas
│  └─ style.css                 # Estilos comunes
├─ documentacion/
│  └─ GUIA_DEFENSA_TECNICA.md   # Apoyo para explicar el proyecto
└─ AUDITORIA_TECNICA.md         # Hallazgos técnicos y decisiones de revisión
~~~

## 3. Instalación

Abrir una terminal en la carpeta del proyecto y ejecutar:

~~~bash
cd backend
npm install
~~~

\`npm install\` instala Express, bcryptjs, uuid y las dependencias necesarias. No es necesario instalar un servidor de base de datos externo: el proyecto usa SQLite.

## 4. Iniciar la aplicación

Desde \`backend/\`:

~~~bash
npm start
~~~

Luego abrir:

~~~text
http://localhost:3000
~~~

El servidor:

1. Carga Express.
2. Configura el cuerpo JSON de las peticiones.
3. Sirve los archivos de \`frontend/\`.
4. Inicializa SQLite mediante \`db.js\`.
5. Crea tablas y aplica migraciones pendientes.
6. Inserta datos de ejemplo si la base está vacía.
7. Registra las rutas públicas y protegidas.
8. Escucha en el puerto 3000, salvo que se indique otro con \`PORT\`.

Para usar otro puerto:

~~~powershell
$env:PORT=3001
npm start
~~~

## 5. Usuarios de demostración

Los usuarios de ejemplo se crean desde \`backend/db.js\` cuando corresponde:

| Rol | Usuario | Contraseña |
|---|---|---|
| Administrador | \`admin\` | \`admin123\` |
| Conserje | \`conserje1\` | \`pass123\` |
| Conserje | \`conserje2\` | \`pass123\` |
| Residente | \`residente1\`, \`residente2\`, etc. | \`residente123\` |

Las cuentas de residentes se relacionan con sus propios departamentos. En un entorno real se deben cambiar estas credenciales y no reutilizar las contraseñas de demostración.

## 6. Flujo funcional

### 6.1 Inicio de sesión

\`frontend/index.html\` permite elegir Conserje, Administrador o Residente. El turno solo se envía cuando el perfil es Conserje. El backend valida las credenciales, crea una sesión con token y redirige a la pantalla correspondiente.

### 6.2 Conserje

Desde \`frontend/conserje.html\` se puede:

1. Seleccionar departamento y destinatario.
2. Registrar una recepción.
3. Elegir el tipo de ítem: Carta, Documento, Paquete o Encomienda.
4. Elegir el tamaño: Pequeño, Mediano o Grande.
5. Guardar la encomienda como Pendiente.
6. Registrar la notificación al residente.
7. Buscar por departamento, nombre o estado.
8. Entregar a un residente o a otra persona del departamento.

El backend bloquea tipos inválidos, departamentos inexistentes, entregas duplicadas y operaciones sin turno activo.

### 6.3 Administrador

Desde \`frontend/admin.html\` se puede:

- Consultar métricas.
- Revisar encomiendas rezagadas.
- Gestionar residentes y departamentos.
- Editar los datos de un residente.
- Activar o desactivar una cuenta.
- Aprobar o rechazar solicitudes públicas.
- Configurar el plazo de rezago.
- Consultar la auditoría.
- Revisar la información levantada para el proyecto.

La edición de residentes usa \`PATCH /api/residentes/:id\`. El cambio de estado usa \`PATCH /api/residentes/:id/estado\`.

### 6.4 Residente

Desde \`frontend/residente.html\` el residente puede consultar sus encomiendas, leer notificaciones y comunicarse con conserjería mediante conversaciones.

## 7. Arquitectura backend

### \`server.js\`

Es el punto de entrada. Configura Express, sirve el frontend, valida tokens de sesión y monta las rutas \`/api\`.

### \`db.js\`

Gestiona SQLite:

- \`initSchema()\` crea las tablas.
- \`migrateSchema()\` agrega columnas de versiones anteriores.
- \`seedData()\` inserta roles, usuarios, departamentos, residentes, turnos y encomiendas de prueba.
- \`getDb()\` entrega una conexión reutilizable.

### Rutas

| Archivo | Función |
|---|---|
| \`auth.js\` | Registro público, login y logout |
| \`encomiendas.js\` | Recepción, consulta, entrega y rezagadas |
| \`residentes.js\` | Residentes, solicitudes y estados de cuenta |
| \`residente.js\` | Portal privado del residente |
| \`dashboard.js\` | Métricas del edificio |
| \`configuracion.js\` | Plazo de rezago |
| \`auditoria.js\` | Registro de operaciones |
| \`turnos.js\` | Cierre y consulta de turnos |
| \`levantamiento.js\` | Datos del levantamiento de información |

## 8. Patrones de diseño

- **Observer:** notifica al residente y registra auditoría después de una recepción.
- **State:** controla las transiciones Pendiente → Rezagada y Pendiente/Rezagada → Entregada.
- **Strategy:** selecciona el medio de notificación, como mensaje, llamada, correo o WhatsApp.

## 9. API principal

Todas las rutas protegidas requieren:

~~~http
Authorization: Bearer <token>
~~~

Rutas principales:

~~~text
POST  /api/login
POST  /api/logout
GET   /api/encomiendas
POST  /api/encomiendas
PATCH /api/encomiendas/:id/entregar
GET   /api/rezagadas
GET   /api/residentes
POST  /api/residentes
PATCH /api/residentes/:id
PATCH /api/residentes/:id/estado
GET   /api/dashboard
GET   /api/configuracion/plazo_rezago
PUT   /api/configuracion/plazo_rezago
GET   /api/auditoria
~~~

Las respuestas públicas de residentes solo incluyen columnas seguras. No deben devolver \`password_hash\` ni \`usuario_login\`.

## 10. Base de datos

Las tablas principales son:

- \`ROL\`: roles del sistema.
- \`USUARIO\`: credenciales y sesiones de usuarios internos.
- \`TURNO\`: turnos de conserjes.
- \`DEPARTAMENTO\`: los 120 departamentos.
- \`RESIDENTE\`: datos personales y estado de cuenta.
- \`ENCOMIENDA\`: recepción, tipo, tamaño, estado y trazabilidad.
- \`ENTREGA\`: quién retiró y quién registró la entrega.
- \`NOTIFICACION\`: historial de avisos.
- \`AUDITORIA\`: operaciones realizadas por usuarios.
- \`CONFIGURACION\`: parámetros como el plazo de rezago.

Para ejecutar pruebas con otra base sin modificar la base local:

~~~powershell
$env:DB_PATH='backend/test-local.db'
npm test
~~~

## 11. Ejecutar las pruebas

Desde \`backend/\`:

~~~bash
npm test
~~~

El comando ejecuta las pruebas de autenticación, registro, autorización, sesiones y patrones. El resultado esperado actual es:

~~~text
tests 11
pass 11
fail 0
~~~

## 12. Comentarios dentro del código

El pedido original menciona usar \`#\`. En JavaScript, HTML y CSS \`#\` no es un comentario válido: puede producir errores de sintaxis o interpretarse como selector/color. Por eso los comentarios se escriben con la sintaxis correcta:

~~~js
// Propósito: valida el tipo de ítem antes de guardar.
// Si se elimina: podrían almacenarse valores que no reconoce el informe.
~~~

~~~html
<!-- Propósito: formulario para editar residentes.
     Si se elimina: el administrador no tendría interfaz para modificar datos. -->
~~~

~~~css
/* Propósito: da formato al modal de edición.
   Si se elimina: el modal seguiría existiendo, pero perdería su presentación. */
~~~

Los comentarios deben explicar bloques funcionales importantes, no repetir cada palabra del código. No se deben agregar comentarios a \`node_modules\`, archivos binarios, bases SQLite ni archivos generados.

## 13. Solución de problemas

### El puerto 3000 está ocupado

Usar otro puerto:

~~~powershell
$env:PORT=3001
npm start
~~~

### La base tiene datos antiguos

\`db.js\` aplica migraciones al iniciar. No se debe borrar la base real sin respaldo. Para una prueba limpia, usar un \`DB_PATH\` temporal.

### El frontend muestra una sesión anterior

Cerrar sesión, borrar el almacenamiento local del navegador y volver a iniciar sesión.

### Las pruebas no inician el servidor

Comprobar que se esté usando Node.js 22 o superior y ejecutar:

~~~bash
cd backend
npm install
npm test
~~~

## 14. Cambios funcionales recientes

- Catálogo de tipos alineado con RF01.
- Respuestas de residentes protegidas contra exposición de credenciales.
- Edición y activación/desactivación de residentes en CU11.
- Eliminación del reproductor MP3 y de la etiqueta innecesaria de estado.
- Fondo inicial reemplazado por un gradiente sin referencia a una imagen inexistente.
- Eliminación de validaciones muertas en el registro de encomiendas.

