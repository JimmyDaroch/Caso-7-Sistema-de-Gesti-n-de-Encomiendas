// routes/residentes.js — GET /api/residentes, POST /api/residentes, GET /api/departamentos
const express = require('express');
const { getDb } = require('../db');

const router = express.Router();

// GET /api/residentes (opcional ?departamento=id_departamento)
router.get('/residentes', (req, res) => {
  if (![1, 2].includes(req.user.id_rol)) return res.status(403).json({ error: 'No tiene permiso para consultar residentes' });
  const db = getDb();
  const { departamento, nombre, rut, piso, estado } = req.query;
  if (nombre || rut || piso || estado) {
    const clauses = []; const params = [];
    if (nombre) { clauses.push('(r.nombre LIKE ? OR r.apellidos LIKE ?)'); params.push(`%${nombre}%`, `%${nombre}%`); }
    if (rut) { clauses.push('r.rut LIKE ?'); params.push(`%${rut.replace(/[^0-9kK]/g, '')}%`); }
    if (piso) { clauses.push('CAST(d.numero / 100 AS INTEGER) = ?'); params.push(Number(piso)); }
    if (estado) { clauses.push('r.estado_cuenta = ?'); params.push(estado); }
    return res.json(db.prepare(`SELECT r.*, d.numero AS numero_departamento, CAST(d.numero / 100 AS INTEGER) AS piso FROM RESIDENTE r JOIN DEPARTAMENTO d ON d.id_departamento = r.id_departamento WHERE ${clauses.join(' AND ')} ORDER BY r.nombre`).all(...params));
  }
  if (departamento) {
    const deptoNum = parseInt(departamento, 10);
    if (!deptoNum || deptoNum < 1) return res.json([]);
    const residentes = db.prepare(`
      SELECT r.*, d.numero AS numero_departamento
      FROM RESIDENTE r
      JOIN DEPARTAMENTO d ON d.id_departamento = r.id_departamento
      WHERE r.id_departamento = ? OR d.numero = ?
      ORDER BY r.nombre
    `).all(deptoNum, deptoNum);
    return res.json(residentes);
  }
  const residentes = db.prepare(`
    SELECT r.*, d.numero AS numero_departamento
    FROM RESIDENTE r
    JOIN DEPARTAMENTO d ON d.id_departamento = r.id_departamento
    ORDER BY r.nombre
  `).all();
  return res.json(residentes);
});

const MEDIOS_VALIDOS = ['mensaje', 'llamada', 'correo', 'WhatsApp'];

// POST /api/residentes (solo Administrador)
router.post('/residentes', (req, res) => {
  if (req.user.id_rol !== 2) {
    return res.status(403).json({ error: 'Solo el Administrador puede registrar residentes' });
  }
  const db = getDb();
  const { nombre, nombres, apellidos, rut, usuario, password, id_departamento, telefono, correo, medio_preferido, tipo_residente } = req.body;
  const nombreTrim = typeof (nombres || nombre) === 'string' ? String(nombres || nombre).trim() : '';
  const deptoId = parseInt(id_departamento, 10);
  const medio = medio_preferido || 'mensaje';

  if (!nombreTrim || !deptoId || deptoId < 1) {
    return res.status(400).json({ error: 'nombre e id_departamento válidos son requeridos' });
  }
  if (!MEDIOS_VALIDOS.includes(medio)) {
    return res.status(400).json({ error: 'medio_preferido inválido' });
  }
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(correo).trim())) {
    return res.status(400).json({ error: 'Formato de correo inválido' });
  }
  if (rut && !/^\d{7,8}[0-9Kk]$/.test(String(rut).replace(/[^0-9kK]/g, ''))) return res.status(400).json({ error: 'El RUT chileno no es válido' });
  if (password && String(password).length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });
  if (tipo_residente && !['propietario', 'arrendatario'].includes(tipo_residente)) return res.status(400).json({ error: 'Tipo de residente inválido' });
  if (rut && db.prepare('SELECT 1 FROM RESIDENTE WHERE rut = ?').get(String(rut).replace(/[^0-9kK]/g, '').toUpperCase())) return res.status(409).json({ error: 'El RUT ya está registrado' });
  if (usuario && db.prepare('SELECT 1 FROM USUARIO WHERE usuario = ?').get(String(usuario).trim())) return res.status(409).json({ error: 'El nombre de usuario ya está registrado' });

  const deptoExiste = db.prepare('SELECT id_departamento FROM DEPARTAMENTO WHERE id_departamento = ?').get(deptoId);
  if (!deptoExiste) {
    return res.status(400).json({ error: 'El departamento seleccionado no existe' });
  }

  const dbtx = db;
  const result = dbtx.prepare(`INSERT INTO RESIDENTE (nombre, apellidos, rut, usuario_login, password_hash, id_departamento, telefono, correo, medio_preferido, tipo_residente, activo, estado_cuenta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(nombreTrim, apellidos || '', rut ? String(rut).replace(/[^0-9kK]/g, '').toUpperCase() : null, usuario || null, password ? require('bcryptjs').hashSync(String(password), 10) : null, deptoId, telefono ? String(telefono).trim() : null, correo ? String(correo).trim() : null, medio, tipo_residente || 'propietario', usuario && password ? 0 : 1, usuario && password ? 'Inactiva' : 'Activa');
  if (usuario && password) dbtx.prepare('INSERT INTO USUARIO (nombre, usuario, password_hash, id_rol, id_residente) VALUES (?, ?, ?, 3, ?)').run(`${nombreTrim} ${apellidos || ''}`.trim(), usuario.trim(), dbtx.prepare('SELECT password_hash FROM RESIDENTE WHERE id_residente = ?').get(Number(result.lastInsertRowid)).password_hash, Number(result.lastInsertRowid));

  const residente = db.prepare(`
    SELECT r.*, d.numero AS numero_departamento
    FROM RESIDENTE r
    JOIN DEPARTAMENTO d ON d.id_departamento = r.id_departamento
    WHERE r.id_residente = ?
  `).get(Number(result.lastInsertRowid));

  return res.status(201).json(residente);
});

// Bandeja administrativa de solicitudes de registro público.
router.get('/solicitudes-registro', (req, res) => {
  if (req.user.id_rol !== 2) return res.status(403).json({ error: 'Solo el Administrador puede revisar solicitudes' });
  res.json(getDb().prepare(`SELECT s.*, d.numero AS numero_departamento, CAST(d.numero / 100 AS INTEGER) AS piso FROM SOLICITUD_REGISTRO s JOIN DEPARTAMENTO d ON d.id_departamento = s.id_departamento ORDER BY s.fecha_registro DESC`).all());
});

router.patch('/solicitudes-registro/:id/aprobar', (req, res) => {
  if (req.user.id_rol !== 2) return res.status(403).json({ error: 'Solo el Administrador puede aprobar solicitudes' });
  const db = getDb(); const id = Number(req.params.id); const s = db.prepare("SELECT * FROM SOLICITUD_REGISTRO WHERE id_solicitud = ? AND estado = 'Pendiente'").get(id);
  if (!s) return res.status(404).json({ error: 'Solicitud pendiente no encontrada' });
  try {
    db.exec('BEGIN');
    const r = db.prepare(`INSERT INTO RESIDENTE (nombre, apellidos, rut, usuario_login, password_hash, id_departamento, telefono, correo, medio_preferido, tipo_residente, activo, estado_cuenta, fecha_registro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Activa', ?)`).run(s.nombres, s.apellidos, s.rut, s.usuario_login, s.password_hash, s.id_departamento, s.telefono, s.correo, s.medio_preferido, s.tipo_residente, s.fecha_registro);
    db.prepare('INSERT INTO USUARIO (nombre, usuario, password_hash, id_rol, id_residente) VALUES (?, ?, ?, 3, ?)').run(`${s.nombres} ${s.apellidos}`, s.usuario_login, s.password_hash, Number(r.lastInsertRowid));
    db.prepare("UPDATE SOLICITUD_REGISTRO SET estado = 'Aprobada', fecha_resolucion = ?, id_usuario_resolutor = ? WHERE id_solicitud = ?").run(new Date().toISOString(), req.user.id_usuario, id);
    db.prepare('INSERT INTO AUDITORIA (id_usuario, accion, detalle, fecha) VALUES (?, ?, ?, ?)').run(req.user.id_usuario, 'APROBAR_SOLICITUD_RESIDENTE', `Solicitud ${id}`, new Date().toISOString());
    db.exec('COMMIT'); return res.json({ ok: true, id_residente: Number(r.lastInsertRowid) });
  } catch (e) { try { db.exec('ROLLBACK'); } catch {} return res.status(409).json({ error: 'No se pudo aprobar: RUT o usuario duplicado.' }); }
});

router.patch('/solicitudes-registro/:id/rechazar', (req, res) => {
  if (req.user.id_rol !== 2) return res.status(403).json({ error: 'Solo el Administrador puede rechazar solicitudes' });
  const result = getDb().prepare("UPDATE SOLICITUD_REGISTRO SET estado = 'Rechazada', motivo_rechazo = ?, fecha_resolucion = ?, id_usuario_resolutor = ? WHERE id_solicitud = ? AND estado = 'Pendiente'").run(String(req.body.motivo || 'No indicado').slice(0, 500), new Date().toISOString(), req.user.id_usuario, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Solicitud pendiente no encontrada' }); res.json({ ok: true });
});

router.patch('/residentes/:id/estado', (req, res) => {
  if (req.user.id_rol !== 2) return res.status(403).json({ error: 'Solo el Administrador puede cambiar estados' });
  const estado = req.body.estado === 'Activa' ? 'Activa' : req.body.estado === 'Inactiva' ? 'Inactiva' : null;
  if (!estado) return res.status(400).json({ error: 'Estado inválido' }); const db = getDb(); const id = Number(req.params.id);
  const result = db.prepare('UPDATE RESIDENTE SET activo = ?, estado_cuenta = ? WHERE id_residente = ?').run(estado === 'Activa' ? 1 : 0, estado, id);
  db.prepare('UPDATE USUARIO SET bloqueado_hasta = ? WHERE id_residente = ?').run(estado === 'Activa' ? null : '2999-12-31T00:00:00.000Z', id);
  if (!result.changes) return res.status(404).json({ error: 'Residente no encontrado' }); res.json({ ok: true, estado });
});

// GET /api/departamentos
router.get('/departamentos', (req, res) => {
  if (![1, 2].includes(req.user.id_rol)) return res.status(403).json({ error: 'No tiene permiso para consultar departamentos' });
  const db = getDb();
  const departamentos = db.prepare('SELECT * FROM DEPARTAMENTO ORDER BY numero').all();
  return res.json(departamentos);
});

module.exports = router;
