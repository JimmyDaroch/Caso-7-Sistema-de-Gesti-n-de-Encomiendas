// db.js — Inicializa SQLite, crea tablas, aplica migraciones y carga datos de ejemplo.
// Si se elimina: el backend no tendría persistencia ni estructura de datos.
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const path = require('path');

// En pruebas se puede usar DB_PATH para aislar los datos y no tocar la base real.
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'encomiendas.db');

let db;

function getDb() {
  // Propósito: abre una única conexión reutilizable y ejecuta la preparación inicial.
  // Si se elimina: cada ruta tendría que abrir su propia base y la aplicación fallaría.
  if (!db) {
    db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    initSchema();
    migrateSchema();
    seedData();
  }
  return db;
}

function initSchema() {
  // Propósito: crea las tablas base del sistema si todavía no existen.
  // Si se elimina: las consultas INSERT/SELECT fallarían en una base nueva.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ROL (
      id_rol   INTEGER PRIMARY KEY,
      nombre   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS USUARIO (
      id_usuario       INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre           TEXT NOT NULL,
      usuario          TEXT UNIQUE NOT NULL,
      password_hash    TEXT NOT NULL,
      id_rol           INTEGER NOT NULL REFERENCES ROL(id_rol),
      intentos_fallidos INTEGER DEFAULT 0,
      bloqueado_hasta  TEXT
      ,id_residente    INTEGER
    );

    CREATE TABLE IF NOT EXISTS TURNO (
      id_turno      INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario    INTEGER NOT NULL REFERENCES USUARIO(id_usuario),
      tipo_turno    TEXT NOT NULL,
      fecha_apertura TEXT NOT NULL,
      fecha_cierre  TEXT
    );

    CREATE TABLE IF NOT EXISTS DEPARTAMENTO (
      id_departamento INTEGER PRIMARY KEY AUTOINCREMENT,
      numero          INTEGER UNIQUE NOT NULL
    );

    CREATE TABLE IF NOT EXISTS RESIDENTE (
      id_residente    INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre          TEXT NOT NULL,
      id_departamento INTEGER NOT NULL REFERENCES DEPARTAMENTO(id_departamento),
      telefono        TEXT,
      correo          TEXT,
      medio_preferido TEXT NOT NULL DEFAULT 'mensaje'
      ,apellidos       TEXT
      ,rut             TEXT UNIQUE
      ,usuario_login   TEXT UNIQUE
      ,password_hash   TEXT
      ,tipo_residente  TEXT NOT NULL DEFAULT 'propietario'
      ,activo          INTEGER NOT NULL DEFAULT 1
      ,fecha_registro  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      ,estado_cuenta   TEXT NOT NULL DEFAULT 'Activa'
    );

    CREATE TABLE IF NOT EXISTS SOLICITUD_REGISTRO (
      id_solicitud INTEGER PRIMARY KEY AUTOINCREMENT,
      nombres TEXT NOT NULL,
      apellidos TEXT NOT NULL,
      rut TEXT NOT NULL,
      telefono TEXT NOT NULL,
      correo TEXT NOT NULL,
      id_departamento INTEGER NOT NULL REFERENCES DEPARTAMENTO(id_departamento),
      tipo_residente TEXT NOT NULL,
      usuario_login TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      medio_preferido TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'Pendiente',
      fecha_registro TEXT NOT NULL,
      fecha_resolucion TEXT,
      id_usuario_resolutor INTEGER REFERENCES USUARIO(id_usuario),
      motivo_rechazo TEXT
    );

    CREATE TABLE IF NOT EXISTS ENCOMIENDA (
      id_encomienda        INTEGER PRIMARY KEY AUTOINCREMENT,
      id_departamento      INTEGER NOT NULL REFERENCES DEPARTAMENTO(id_departamento),
      id_residente         INTEGER REFERENCES RESIDENTE(id_residente),
      nombre_destinatario  TEXT NOT NULL,
      tipo                 TEXT NOT NULL,
      tamano               TEXT NOT NULL,
      estado               TEXT NOT NULL DEFAULT 'Pendiente',
      fecha_recepcion      TEXT NOT NULL,
      id_usuario_recepcion INTEGER REFERENCES USUARIO(id_usuario),
      id_turno_recepcion   INTEGER REFERENCES TURNO(id_turno),
      observacion          TEXT
    );

    CREATE TABLE IF NOT EXISTS ENTREGA (
      id_entrega    INTEGER PRIMARY KEY AUTOINCREMENT,
      id_encomienda INTEGER NOT NULL REFERENCES ENCOMIENDA(id_encomienda),
      id_usuario    INTEGER REFERENCES USUARIO(id_usuario),
      id_turno      INTEGER REFERENCES TURNO(id_turno),
      id_residente  INTEGER REFERENCES RESIDENTE(id_residente),
      nombre_retira TEXT NOT NULL,
      fecha_entrega TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS NOTIFICACION (
      id_notificacion INTEGER PRIMARY KEY AUTOINCREMENT,
      id_encomienda   INTEGER NOT NULL REFERENCES ENCOMIENDA(id_encomienda),
      medio           TEXT NOT NULL,
      resultado       TEXT NOT NULL,
      fecha           TEXT NOT NULL,
      id_residente    INTEGER REFERENCES RESIDENTE(id_residente),
      contenido       TEXT,
      leida           INTEGER NOT NULL DEFAULT 0,
      fecha_lectura   TEXT
    );

    CREATE TABLE IF NOT EXISTS AUDITORIA (
      id_auditoria INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario   INTEGER REFERENCES USUARIO(id_usuario),
      id_turno     INTEGER,
      accion       TEXT NOT NULL,
      detalle      TEXT,
      fecha        TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS CONFIGURACION (
      clave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS SESION (
      id_sesion INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario INTEGER NOT NULL REFERENCES USUARIO(id_usuario),
      token_hash TEXT UNIQUE NOT NULL,
      fecha_creacion TEXT NOT NULL,
      fecha_expiracion TEXT NOT NULL,
      revocada INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS CONVERSACION (
      id_conversacion INTEGER PRIMARY KEY AUTOINCREMENT,
      id_residente INTEGER NOT NULL REFERENCES RESIDENTE(id_residente),
      id_encomienda INTEGER REFERENCES ENCOMIENDA(id_encomienda),
      fecha_creacion TEXT NOT NULL,
      activa INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS MENSAJE (
      id_mensaje INTEGER PRIMARY KEY AUTOINCREMENT,
      id_conversacion INTEGER NOT NULL REFERENCES CONVERSACION(id_conversacion),
      id_usuario_remitente INTEGER NOT NULL REFERENCES USUARIO(id_usuario),
      contenido TEXT NOT NULL,
      fecha TEXT NOT NULL,
      leido INTEGER NOT NULL DEFAULT 0,
      fecha_lectura TEXT
    );
  `);
}

function migrateSchema() {
  // Propósito: adapta bases antiguas agregando columnas e índices faltantes.
  // Si se elimina: instalaciones anteriores podrían quedar incompatibles con el código actual.
  const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const addColumn = (table, name, definition) => {
    if (!columns(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  };
  addColumn('USUARIO', 'id_residente', 'INTEGER');
  addColumn('RESIDENTE', 'apellidos', 'TEXT');
  addColumn('RESIDENTE', 'rut', 'TEXT');
  addColumn('RESIDENTE', 'usuario_login', 'TEXT');
  addColumn('RESIDENTE', 'password_hash', 'TEXT');
  addColumn('RESIDENTE', 'tipo_residente', "TEXT NOT NULL DEFAULT 'propietario'");
  addColumn('RESIDENTE', 'activo', 'INTEGER NOT NULL DEFAULT 1');
  addColumn('RESIDENTE', 'fecha_registro', 'TEXT');
  addColumn('RESIDENTE', 'estado_cuenta', "TEXT NOT NULL DEFAULT 'Activa'");
  addColumn('NOTIFICACION', 'id_residente', 'INTEGER');
  addColumn('NOTIFICACION', 'contenido', 'TEXT');
  addColumn('NOTIFICACION', 'leida', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('NOTIFICACION', 'fecha_lectura', 'TEXT');
  addColumn('AUDITORIA', 'detalle', 'TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_entrega_encomienda_unica ON ENTREGA(id_encomienda)');
  db.prepare("UPDATE RESIDENTE SET fecha_registro = COALESCE(fecha_registro, datetime('now')) WHERE fecha_registro IS NULL").run();
  db.prepare("UPDATE RESIDENTE SET estado_cuenta = CASE WHEN activo = 1 THEN 'Activa' ELSE 'Inactiva' END WHERE estado_cuenta IS NULL OR estado_cuenta = ''").run();
  db.prepare("INSERT OR IGNORE INTO ROL (id_rol, nombre) VALUES (3, 'Residente')").run();
  seedResidentAccounts();
}

function seedResidentAccounts() {
  const residentes = db.prepare('SELECT id_residente, nombre FROM RESIDENTE ORDER BY id_residente').all();
  const passwordHash = bcrypt.hashSync('residente123', 10);
  for (const residente of residentes) {
    const username = `residente${residente.id_residente}`;
    db.prepare(`UPDATE RESIDENTE SET usuario_login = COALESCE(usuario_login, ?),
      password_hash = COALESCE(password_hash, ?), rut = COALESCE(rut, ?),
      apellidos = COALESCE(apellidos, ''), fecha_registro = COALESCE(fecha_registro, ?)
      WHERE id_residente = ?`).run(username, passwordHash, `DEMO-${String(residente.id_residente).padStart(6, '0')}`, new Date().toISOString(), residente.id_residente);
    const exists = db.prepare('SELECT id_usuario FROM USUARIO WHERE usuario = ?').get(username);
    if (!exists) db.prepare('INSERT INTO USUARIO (nombre, usuario, password_hash, id_rol, id_residente) VALUES (?, ?, ?, 3, ?)')
      .run(residente.nombre, username, passwordHash, residente.id_residente);
  }
}

function seedAllDeptResidents() {
  const deptosSinRes = db.prepare(`
    SELECT d.id_departamento, d.numero
    FROM DEPARTAMENTO d
    LEFT JOIN RESIDENTE r ON r.id_departamento = d.id_departamento
    WHERE r.id_residente IS NULL
    ORDER BY d.numero
  `).all();
  if (!deptosSinRes.length) return;

  const nombres = [
    'Juan Soto', 'Camila Rojas', 'Matías Silva', 'Valentina Muñoz', 'Sebastián Díaz',
    'Javiera Morales', 'Tomás Contreras', 'Francisca Vargas', 'Nicolás Castro', 'Isidora Flores',
    'Benjamín Herrera', 'Antonia Ramírez', 'Vicente Torres', 'Catalina Araya', 'Martín Fuentes',
    'Constanza Espinoza', 'Joaquín Valenzuela', 'Fernanda Tapia', 'Diego Reyes', 'Paula Núñez'
  ];
  const medios = ['WhatsApp', 'mensaje', 'llamada', 'correo'];
  const insertResidente = db.prepare(
    'INSERT INTO RESIDENTE (nombre, id_departamento, telefono, correo, medio_preferido) VALUES (?, ?, ?, ?, ?)'
  );

  deptosSinRes.forEach((d, idx) => {
    const nombre = nombres[idx % nombres.length];
    const tel = `+569${String(10000000 + d.numero * 137).slice(0, 8)}`;
    const slug = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '.');
    const correo = `${slug}.${d.numero}@edificio.cl`;
    const medio = medios[idx % medios.length];
    insertResidente.run(nombre, d.id_departamento, tel, correo, medio);
  });
}

function seedData() {
  // Propósito: crea usuarios, departamentos, residentes, turnos y encomiendas de demostración.
  // Si se elimina: una instalación vacía no tendría datos para probar el sistema.
  // Solo insertar si no hay datos
  const rolCount = db.prepare('SELECT COUNT(*) as c FROM ROL').get().c;
  const deptCount = db.prepare('SELECT COUNT(*) as c FROM DEPARTAMENTO').get().c;
  if (rolCount > 0 && deptCount > 0) {
    seedAllDeptResidents();
    seedResidentAccounts();
    return; // ya tiene datos
  }

  // --- ROLES ---
  const insertRol = db.prepare('INSERT INTO ROL (id_rol, nombre) VALUES (?, ?)');
  db.prepare("INSERT OR IGNORE INTO ROL (id_rol, nombre) VALUES (1, 'Conserje')").run();
  db.prepare("INSERT OR IGNORE INTO ROL (id_rol, nombre) VALUES (2, 'Administrador')").run();

  // --- USUARIOS ---
  const insertUser = db.prepare(
    'INSERT INTO USUARIO (nombre, usuario, password_hash, id_rol) VALUES (?, ?, ?, ?)'
  );
  insertUser.run('Conserje Uno', 'conserje1', bcrypt.hashSync('pass123', 10), 1);
  insertUser.run('Conserje Dos', 'conserje2', bcrypt.hashSync('pass123', 10), 1);
  insertUser.run('Administrador', 'admin', bcrypt.hashSync('admin123', 10), 2);

  // --- DEPARTAMENTOS 101-110, 201-210, ... 1201-1210 ---
  const insertDepto = db.prepare('INSERT INTO DEPARTAMENTO (numero) VALUES (?)');
  for (let piso = 1; piso <= 12; piso++) {
    for (let num = 1; num <= 10; num++) {
      insertDepto.run(piso * 100 + num);
    }
  }

  // --- RESIDENTES ---
  const getDepto = db.prepare('SELECT id_departamento FROM DEPARTAMENTO WHERE numero = ?');
  const insertResidente = db.prepare(
    'INSERT INTO RESIDENTE (nombre, id_departamento, telefono, correo, medio_preferido) VALUES (?, ?, ?, ?, ?)'
  );
  const residentes = [
    { nombre: 'María González', depto: 101, tel: '+56912345678', correo: 'maria@email.com', medio: 'WhatsApp' },
    { nombre: 'Carlos Pérez', depto: 203, tel: '+56923456789', correo: 'carlos@email.com', medio: 'llamada' },
    { nombre: 'Ana Martínez', depto: 305, tel: '+56934567890', correo: 'ana@email.com', medio: 'correo' },
    { nombre: 'Luis Rodríguez', depto: 410, tel: '+56945678901', correo: 'luis@email.com', medio: 'mensaje' },
    { nombre: 'Sofía Hernández', depto: 502, tel: '+56956789012', correo: 'sofia@email.com', medio: 'WhatsApp' },
    { nombre: 'Diego López', depto: 608, tel: '+56967890123', correo: 'diego@email.com', medio: 'llamada' },
  ];
  for (const r of residentes) {
    const d = getDepto.run ? getDepto.get(r.depto) : db.prepare('SELECT id_departamento FROM DEPARTAMENTO WHERE numero = ?').get(r.depto);
    if (d) {
      insertResidente.run(r.nombre, d.id_departamento, r.tel, r.correo, r.medio);
    }
  }

  // Completar residentes para los demás departamentos del edificio
  seedAllDeptResidents();

  // Cuenta de demostración del residente del departamento 101.
  seedResidentAccounts();

  // --- TURNO inicial para datos de ejemplo ---
  const insertTurno = db.prepare(
    'INSERT INTO TURNO (id_usuario, tipo_turno, fecha_apertura, fecha_cierre) VALUES (?, ?, ?, ?)'
  );
  insertTurno.run(1, 'Mañana', new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(), new Date(Date.now() - 7.5 * 24 * 3600 * 1000).toISOString());
  insertTurno.run(1, 'Tarde', new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(), null);

  // Helper para fechas
  const daysAgo = (n) => new Date(Date.now() - n * 24 * 3600 * 1000).toISOString();

  // --- ENCOMIENDAS (15 variadas) ---
  const insertEnc = db.prepare(`
    INSERT INTO ENCOMIENDA (id_departamento, id_residente, nombre_destinatario, tipo, tamano, estado, fecha_recepcion, id_usuario_recepcion, id_turno_recepcion, observacion)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertNot = db.prepare(
    'INSERT INTO NOTIFICACION (id_encomienda, medio, resultado, fecha) VALUES (?, ?, ?, ?)'
  );
  const insertEntrega = db.prepare(
    'INSERT INTO ENTREGA (id_encomienda, id_usuario, id_turno, id_residente, nombre_retira, fecha_entrega) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const getDeptoById = (numero) => db.prepare('SELECT id_departamento FROM DEPARTAMENTO WHERE numero = ?').get(numero);
  const getResidente = (idx) => db.prepare('SELECT id_residente, medio_preferido FROM RESIDENTE LIMIT 1 OFFSET ?').get(idx);

  const encomiendas = [
    // Rezagadas (>7 días, estado Pendiente)
    { depto: 101, res: 0, dest: 'María González', tipo: 'Paquete', tam: 'Grande', est: 'Pendiente', dias: 10, obs: 'Caja frágil' },
    { depto: 203, res: 1, dest: 'Carlos Pérez', tipo: 'Documento', tam: 'Pequeño', est: 'Pendiente', dias: 8, obs: null },
    { depto: 305, res: 2, dest: 'Ana Martínez', tipo: 'Paquete', tam: 'Mediano', est: 'Pendiente', dias: 12, obs: 'Requiere firma' },
    // Pendientes recientes
    { depto: 410, res: 3, dest: 'Luis Rodríguez', tipo: 'Paquete', tam: 'Pequeño', est: 'Pendiente', dias: 1, obs: null },
    { depto: 502, res: 4, dest: 'Sofía Hernández', tipo: 'Documento', tam: 'Mediano', est: 'Pendiente', dias: 2, obs: 'Contiene documentos' },
    { depto: 608, res: 5, dest: 'Diego López', tipo: 'Paquete', tam: 'Grande', est: 'Pendiente', dias: 3, obs: null },
    { depto: 101, res: 0, dest: 'María González', tipo: 'Paquete', tam: 'Mediano', est: 'Pendiente', dias: 4, obs: null },
    { depto: 203, res: 1, dest: 'Carlos Pérez', tipo: 'Carta', tam: 'Grande', est: 'Pendiente', dias: 0, obs: 'Frágil' },
    // Entregadas
    { depto: 305, res: 2, dest: 'Ana Martínez', tipo: 'Paquete', tam: 'Pequeño', est: 'Entregada', dias: 15, obs: null },
    { depto: 410, res: 3, dest: 'Luis Rodríguez', tipo: 'Documento', tam: 'Mediano', est: 'Entregada', dias: 20, obs: null },
    { depto: 502, res: 4, dest: 'Sofía Hernández', tipo: 'Paquete', tam: 'Grande', est: 'Entregada', dias: 10, obs: null },
    { depto: 608, res: 5, dest: 'Diego López', tipo: 'Carta', tam: 'Pequeño', est: 'Entregada', dias: 7, obs: 'Recogido por familiar' },
    { depto: 101, res: 0, dest: 'María González', tipo: 'Documento', tam: 'Grande', est: 'Entregada', dias: 5, obs: null },
    { depto: 203, res: 1, dest: 'Carlos Pérez', tipo: 'Paquete', tam: 'Mediano', est: 'Entregada', dias: 6, obs: null },
    { depto: 305, res: 2, dest: 'Ana Martínez', tipo: 'Paquete', tam: 'Grande', est: 'Entregada', dias: 9, obs: 'Firmado' },
  ];

  for (let i = 0; i < encomiendas.length; i++) {
    const e = encomiendas[i];
    const d = getDeptoById(e.depto);
    const r = getResidente(e.res);
    if (!d || !r) continue;

    const result = insertEnc.run(
      d.id_departamento, r.id_residente, e.dest, e.tipo, e.tam, e.est,
      daysAgo(e.dias), 1, 1, e.obs
    );
    const encId = Number(result.lastInsertRowid);

    // Notificación
    insertNot.run(encId, r.medio_preferido, 'Enviada', daysAgo(e.dias));

    // Entrega si corresponde
    if (e.est === 'Entregada') {
      insertEntrega.run(encId, 1, 1, r.id_residente, e.dest, daysAgo(Math.max(0, e.dias - 2)));
    }
  }

  // --- CONFIGURACION ---
  db.prepare("INSERT INTO CONFIGURACION (clave, valor) VALUES (?, ?)").run('plazo_rezago_dias', '5');

  console.log('[db] Datos de ejemplo insertados correctamente.');
}

module.exports = { getDb };
