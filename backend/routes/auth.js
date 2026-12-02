// routes/auth.js — registro público, login y logout.
// Propósito: controla identidad, credenciales, sesiones y permisos iniciales.
// Si se elimina: nadie podría iniciar sesión ni registrar una solicitud de residente.
const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const crypto = require('crypto');

const router = express.Router();

// Valida el RUT chileno mediante módulo 11. Se normaliza antes de comparar
// para impedir duplicados escritos con puntos, guion o mayúsculas distintas.
function normalizarRut(rut) { return String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase(); }
function rutValido(rut) {
  const limpio = normalizarRut(rut);
  if (!/^\d{7,8}[0-9K]$/.test(limpio)) return false;
  const cuerpo = limpio.slice(0, -1); let factor = 2; let suma = 0;
  for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * factor; factor = factor === 7 ? 2 : factor + 1; }
  const esperado = 11 - (suma % 11); const dv = esperado === 11 ? '0' : esperado === 10 ? 'K' : String(esperado);
  return dv === limpio.slice(-1);
}

const MEDIOS_VALIDOS = ['mensaje', 'llamada', 'correo', 'WhatsApp'];
const TIPOS_RESIDENTE = ['propietario', 'arrendatario'];

// Solo expone el número y piso; no entrega información personal.
router.get('/departamentos-publicos', (req, res) => {
  res.json(getDb().prepare('SELECT numero, CAST(numero / 100 AS INTEGER) AS piso FROM DEPARTAMENTO ORDER BY numero').all());
});

// Registro público: nunca recibe un rol desde el cliente. Toda solicitud queda pendiente.
router.post('/registro-residente', (req, res) => {
  const b = req.body || {}; const db = getDb();
  const nombres = String(b.nombres || '').trim(); const apellidos = String(b.apellidos || '').trim();
  const rut = normalizarRut(b.rut); const usuario = String(b.usuario || '').trim();
  const correo = String(b.correo || '').trim().toLowerCase(); const telefono = String(b.telefono || '').trim();
  const tipo = String(b.tipo_residente || '').toLowerCase(); const medio = b.medio_preferido || 'mensaje';
  const depto = db.prepare('SELECT id_departamento FROM DEPARTAMENTO WHERE numero = ?').get(Number(b.departamento));
  if (!nombres || !apellidos || !rut || !usuario || !correo || !telefono || !b.password || !b.confirmacion || !depto) return res.status(400).json({ error: 'Complete todos los campos obligatorios y seleccione un departamento existente.' });
  if (!rutValido(rut)) return res.status(400).json({ error: 'El RUT chileno no es válido.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return res.status(400).json({ error: 'El correo electrónico no es válido.' });
  if (!/^\+?56\s?9\s?\d{8}$/.test(telefono.replace(/-/g, ''))) return res.status(400).json({ error: 'El teléfono debe tener formato chileno (+56912345678).' });
  if (String(b.password).length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  if (b.password !== b.confirmacion) return res.status(400).json({ error: 'La confirmación de contraseña no coincide.' });
  if (!TIPOS_RESIDENTE.includes(tipo)) return res.status(400).json({ error: 'El tipo de residente debe ser propietario o arrendatario.' });
  if (!MEDIOS_VALIDOS.includes(medio)) return res.status(400).json({ error: 'El medio de notificación seleccionado no es válido.' });
  const duplicado = db.prepare(`SELECT 1 FROM RESIDENTE WHERE rut = ? OR usuario_login = ? UNION SELECT 1 FROM SOLICITUD_REGISTRO WHERE (rut = ? OR usuario_login = ?) AND estado = 'Pendiente'`).get(rut, usuario, rut, usuario);
  if (duplicado) return res.status(409).json({ error: 'El RUT o nombre de usuario ya está registrado o tiene una solicitud pendiente.' });
  const now = new Date().toISOString(); const hash = bcrypt.hashSync(String(b.password), 10);
  const result = db.prepare(`INSERT INTO SOLICITUD_REGISTRO (nombres, apellidos, rut, telefono, correo, id_departamento, tipo_residente, usuario_login, password_hash, medio_preferido, fecha_registro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(nombres, apellidos, rut, telefono, correo, depto.id_departamento, tipo, usuario, hash, medio, now);
  res.status(201).json({ id_solicitud: Number(result.lastInsertRowid), estado: 'Pendiente', mensaje: 'Solicitud enviada. Queda pendiente de aprobación administrativa.' });
});

router.post('/login', (req, res) => {
  const { usuario, password, tipo_turno, perfil } = req.body;
  if (!usuario || !password) {
    return res.status(400).json({ error: 'usuario y password son requeridos' });
  }

  const db = getDb();

  const user = db.prepare(`
    SELECT u.id_usuario, u.nombre, u.password_hash, u.id_rol, u.id_residente, resident.activo,
           u.intentos_fallidos, u.bloqueado_hasta, r.nombre AS rol
    FROM USUARIO u
    JOIN ROL r ON r.id_rol = u.id_rol
    LEFT JOIN RESIDENTE resident ON resident.id_residente = u.id_residente
    WHERE u.usuario = ?
  `).get(usuario);

  if (!user) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }
  if (user.id_rol === 3 && user.activo === 0) return res.status(403).json({ error: 'La cuenta de residente está inactiva.' });

  const perfilPorRol = { 1: 'Conserje', 2: 'Administrador', 3: 'Residente' };
  if (perfil && perfilPorRol[user.id_rol] !== perfil) {
    return res.status(403).json({ error: 'El tipo de acceso no corresponde a esta cuenta' });
  }

  // Verificar bloqueo temporal
  if (user.bloqueado_hasta) {
    const bloqueadoHasta = new Date(user.bloqueado_hasta);
    if (bloqueadoHasta > new Date()) {
      return res.status(403).json({ error: `Cuenta bloqueada hasta ${user.bloqueado_hasta}` });
    }
  }

  const passwordOk = bcrypt.compareSync(password, user.password_hash);
  if (!passwordOk) {
    const nuevoIntentos = user.intentos_fallidos + 1;
    if (nuevoIntentos >= 5) {
      const bloqueadoHasta = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      db.prepare('UPDATE USUARIO SET intentos_fallidos = ?, bloqueado_hasta = ? WHERE id_usuario = ?')
        .run(nuevoIntentos, bloqueadoHasta, user.id_usuario);
      return res.status(403).json({ error: 'Cuenta bloqueada por 15 minutos por múltiples intentos fallidos' });
    }
    db.prepare('UPDATE USUARIO SET intentos_fallidos = ? WHERE id_usuario = ?')
      .run(nuevoIntentos, user.id_usuario);
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  // Resetear intentos fallidos
  db.prepare('UPDATE USUARIO SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = ?')
    .run(user.id_usuario);

  // Abrir turno exclusivamente para conserjería.
  let id_turno = null;
  if (user.id_rol === 1) {
    const tiposTurno = ['Mañana', 'Tarde', 'Noche'];
    const turnoTipo = tiposTurno.includes(tipo_turno) ? tipo_turno : 'Mañana';
    db.prepare('UPDATE TURNO SET fecha_cierre = ? WHERE id_usuario = ? AND fecha_cierre IS NULL')
      .run(new Date().toISOString(), user.id_usuario);
    const turnoResult = db.prepare(
      'INSERT INTO TURNO (id_usuario, tipo_turno, fecha_apertura, fecha_cierre) VALUES (?, ?, ?, NULL)'
    ).run(user.id_usuario, turnoTipo, new Date().toISOString());
    id_turno = Number(turnoResult.lastInsertRowid);
  }

  // Auditoría LOGIN
  db.prepare(
    'INSERT INTO AUDITORIA (id_usuario, id_turno, accion, fecha) VALUES (?, ?, ?, ?)'
  ).run(user.id_usuario, id_turno, 'LOGIN', new Date().toISOString());

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expira = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO SESION (id_usuario, token_hash, fecha_creacion, fecha_expiracion)
    VALUES (?, ?, ?, ?)`).run(user.id_usuario, tokenHash, new Date().toISOString(), expira);

  return res.json({
    id_usuario: user.id_usuario,
    nombre: user.nombre,
    rol: user.rol,
    id_residente: user.id_residente || null,
    id_turno,
    token,
    expira,
  });
});

router.post('/logout', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  if (token) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    getDb().prepare('UPDATE SESION SET revocada = 1 WHERE token_hash = ?').run(hash);
  }
  res.status(204).end();
});

module.exports = router;
