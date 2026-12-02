// routes/encomiendas.js
// Patrones: State (validateTransition), Observer (notifyAndAudit), Strategy (NOTIFICATION_STRATEGIES)
const express = require('express');
const { getDb } = require('../db');
const { getNotificationStrategy } = require('../patterns/strategy');
const { EncomiendaStateContext } = require('../patterns/state');
const { EncomiendaSubject, NotificationObserver, AuditObserver } = require('../patterns/observer');

const router = express.Router();

function notifyAndAudit(db, userId, turnoId, medio, encomienda, residente) {
  const subject = new EncomiendaSubject();
  subject.attach(new NotificationObserver(db, getNotificationStrategy));
  subject.attach(new AuditObserver(db));
  return subject.notify({ userId, turnoId, medio, encomienda, residente, accion: 'REGISTRO_ENCOMIENDA' });
}

// ── Helper: calcular estado real (Rezagada) ───────────────────────────────────
function calcularEstadoReal(encomienda, plazo) {
  if (encomienda.estado !== 'Pendiente') return encomienda.estado;
  const fechaRec = new Date(encomienda.fecha_recepcion);
  const diasSinRetiro = Math.floor((Date.now() - fechaRec.getTime()) / (1000 * 3600 * 24));
  if (diasSinRetiro >= plazo) return 'Rezagada';
  return 'Pendiente';
}

function getPlazo(db) {
  const cfg = db.prepare("SELECT valor FROM CONFIGURACION WHERE clave = 'plazo_rezago_dias'").get();
  return cfg ? parseInt(cfg.valor, 10) : 5;
}

function getActiveTurn(db, userId) {
  return db.prepare(`SELECT id_turno FROM TURNO WHERE id_usuario = ? AND fecha_cierre IS NULL
    ORDER BY fecha_apertura DESC LIMIT 1`).get(userId);
}

// ── GET /api/encomiendas ──────────────────────────────────────────────────────
router.get('/encomiendas', (req, res) => {
  if (![1, 2].includes(req.user.id_rol)) return res.status(403).json({ error: 'No tiene permiso para consultar esta vista' });
  const db = getDb();
  const { departamento, estado, q } = req.query;
  const plazo = getPlazo(db);

  let sql = `
    SELECT e.*, d.numero AS numero_departamento, r.nombre AS nombre_residente, r.medio_preferido
    FROM ENCOMIENDA e
    JOIN DEPARTAMENTO d ON d.id_departamento = e.id_departamento
    LEFT JOIN RESIDENTE r ON r.id_residente = e.id_residente
    WHERE 1=1
  `;
  const params = [];

  if (departamento) {
    sql += ' AND d.numero = ?';
    params.push(parseInt(departamento, 10));
  }

  if (q) {
    sql += ' AND (e.nombre_destinatario LIKE ? OR CAST(d.numero AS TEXT) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }

  sql += ' ORDER BY e.fecha_recepcion DESC';

  let encomiendas = db.prepare(sql).all(...params);

  // Recalcular estado real sin modificar BD
  encomiendas = encomiendas.map(enc => ({
    ...enc,
    estado: calcularEstadoReal(enc, plazo),
    dias_sin_retiro: Math.floor((Date.now() - new Date(enc.fecha_recepcion).getTime()) / (1000 * 3600 * 24)),
  }));

  // Filtrar por estado calculado
  if (estado) {
    encomiendas = encomiendas.filter(e => e.estado === estado);
  }

  return res.json(encomiendas);
});

const TIPOS_VALIDOS = ['Caja', 'Sobre', 'Encomienda', 'Electrónico', 'Otro', 'Paquete'];
const TAMANOS_VALIDOS = ['Pequeño', 'Mediano', 'Grande'];

// ── POST /api/encomiendas ─────────────────────────────────────────────────────
router.post('/encomiendas', (req, res) => {
  const db = getDb();
  if (req.user.id_rol !== 1) return res.status(403).json({ error: 'Solo un conserje puede registrar encomiendas' });
  const { id_departamento, id_residente, nombre_destinatario, tipo, tamano, observacion } = req.body;
  const turno = getActiveTurn(db, req.user.id_usuario);
  if (!turno) return res.status(409).json({ error: 'El conserje no tiene un turno activo' });

  const deptoId = parseInt(id_departamento, 10);
  const destTrim = typeof nombre_destinatario === 'string' ? nombre_destinatario.trim() : '';
  const obsTrim = typeof observacion === 'string' ? observacion.trim().slice(0, 200) : null;
  const tipoEntrada = tipo === 'Elect\\u00f3nico' ? 'Electr\\u00f3nico' : tipo;
  const tamanoEntrada = tamano === 'Peque\\u00f1o' ? 'Peque\\u00f1o' : tamano;

  if (!deptoId || deptoId < 1 || !destTrim || !tipo || !tamano) {
    return res.status(400).json({ error: 'Faltan campos requeridos: id_departamento, nombre_destinatario, tipo, tamano' });
  }
  if (destTrim.length > 80) {
    return res.status(400).json({ error: 'nombre_destinatario no puede superar 80 caracteres' });
  }
  if (!TIPOS_VALIDOS.includes(tipo) && tipoEntrada !== 'Electr\\u00f3nico') {
    return res.status(400).json({ error: 'Tipo de encomienda inválido' });
  }
  if (!TAMANOS_VALIDOS.includes(tamano) && tamanoEntrada !== 'Peque\\u00f1o') {
    return res.status(400).json({ error: 'Tamaño de encomienda inválido' });
  }

  const deptoExiste = db.prepare('SELECT id_departamento FROM DEPARTAMENTO WHERE id_departamento = ?').get(deptoId);
  if (!deptoExiste) {
    return res.status(400).json({ error: 'El departamento seleccionado no existe' });
  }

  let resIdValid = null;
  if (id_residente) {
    const resIdNum = parseInt(id_residente, 10);
    const resExiste = db.prepare('SELECT id_residente FROM RESIDENTE WHERE id_residente = ? AND id_departamento = ? AND activo = 1').get(resIdNum, deptoId);
    if (!resExiste) {
      return res.status(400).json({ error: 'El residente seleccionado no existe' });
    }
    resIdValid = resIdNum;
  }

  const fechaRecepcion = new Date().toISOString();
  const userId = req.user.id_usuario;

  db.exec('BEGIN');
  try {
    const result = db.prepare(`
      INSERT INTO ENCOMIENDA (id_departamento, id_residente, nombre_destinatario, tipo, tamano, estado, fecha_recepcion, id_usuario_recepcion, id_turno_recepcion, observacion)
      VALUES (?, ?, ?, ?, ?, 'Pendiente', ?, ?, ?, ?)
    `).run(deptoId, resIdValid, destTrim, tipoEntrada, tamanoEntrada, fechaRecepcion, userId, turno.id_turno, obsTrim || null);

    const encomiendaId = Number(result.lastInsertRowid);
    const encomienda = db.prepare('SELECT * FROM ENCOMIENDA WHERE id_encomienda = ?').get(encomiendaId);

  // Obtener residente para notificación (Observer + Strategy)
  let medio = 'interna';
  let residente = { nombre: destTrim, telefono: '', correo: '' };
  if (resIdValid) {
    const res_data = db.prepare('SELECT * FROM RESIDENTE WHERE id_residente = ?').get(resIdValid);
    if (res_data) {
      medio = res_data.medio_preferido;
      residente = res_data;
    }
  }

    notifyAndAudit(db, userId, turno.id_turno, medio, encomienda, residente);
    db.exec('COMMIT');
    return res.status(201).json(encomienda);
  } catch (error) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'No se pudo registrar la encomienda y su trazabilidad.' });
  }
});

// ── PATCH /api/encomiendas/:id/entregar ──────────────────────────────────────
router.patch('/encomiendas/:id/entregar', (req, res) => {
  const db = getDb();
  if (req.user.id_rol !== 1) return res.status(403).json({ error: 'Solo un conserje puede registrar entregas' });
  const encId = parseInt(req.params.id, 10);
  const { nombre_retira } = req.body;
  const turno = getActiveTurn(db, req.user.id_usuario);
  if (!turno) return res.status(409).json({ error: 'El conserje no tiene un turno activo' });
  const retiraTrim = typeof nombre_retira === 'string' ? nombre_retira.trim() : '';

  if (!encId || encId < 1) {
    return res.status(400).json({ error: 'ID de encomienda inválido' });
  }
  if (!retiraTrim) {
    return res.status(400).json({ error: 'nombre_retira es requerido' });
  }
  if (retiraTrim.length > 80) {
    return res.status(400).json({ error: 'nombre_retira no puede superar 80 caracteres' });
  }

  const encomienda = db.prepare('SELECT * FROM ENCOMIENDA WHERE id_encomienda = ?').get(encId);
  if (!encomienda) {
    return res.status(404).json({ error: 'Encomienda no encontrada' });
  }

  const state = new EncomiendaStateContext(encomienda.estado);
  const transition = state.entregar();
  if (!transition.ok) return res.status(400).json({ error: transition.error });

  const fechaEntrega = new Date().toISOString();
  const userId = req.user.id_usuario;

  // La entrega, el cambio de estado y la auditoría deben confirmarse juntos.
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO ENTREGA (id_encomienda, id_usuario, id_turno, id_residente, nombre_retira, fecha_entrega)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(encId, userId, turno.id_turno, encomienda.id_residente || null, retiraTrim, fechaEntrega);
    db.prepare("UPDATE ENCOMIENDA SET estado = 'Entregada' WHERE id_encomienda = ?").run(encId);
    db.prepare(
      'INSERT INTO AUDITORIA (id_usuario, id_turno, accion, detalle, fecha) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, turno.id_turno, 'ENTREGA_ENCOMIENDA', JSON.stringify({ id_encomienda: encId, nombre_retira: retiraTrim }), fechaEntrega);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    if (String(error.message).includes('idx_entrega_encomienda_unica') || String(error.message).includes('UNIQUE constraint')) return res.status(409).json({ error: 'La encomienda ya tiene una entrega registrada.' });
    return res.status(500).json({ error: 'No se pudo registrar la entrega.' });
  }

  const encomiendaActualizada = db.prepare(`
    SELECT e.*, d.numero AS numero_departamento, r.nombre AS nombre_residente
    FROM ENCOMIENDA e
    JOIN DEPARTAMENTO d ON d.id_departamento = e.id_departamento
    LEFT JOIN RESIDENTE r ON r.id_residente = e.id_residente
    WHERE e.id_encomienda = ?
  `).get(encId);

  return res.json(encomiendaActualizada);
});

// ── GET /api/rezagadas ────────────────────────────────────────────────────────
router.get('/rezagadas', (req, res) => {
  if (![1, 2].includes(req.user.id_rol)) return res.status(403).json({ error: 'No tiene permiso para consultar rezagadas' });
  const db = getDb();
  const plazo = getPlazo(db);

  const encomiendas = db.prepare(`
    SELECT e.*, d.numero AS numero_departamento, r.nombre AS nombre_residente,
           CAST((julianday('now') - julianday(e.fecha_recepcion)) AS INTEGER) AS dias_sin_retiro
    FROM ENCOMIENDA e
    JOIN DEPARTAMENTO d ON d.id_departamento = e.id_departamento
    LEFT JOIN RESIDENTE r ON r.id_residente = e.id_residente
    WHERE e.estado = 'Pendiente'
      AND CAST((julianday('now') - julianday(e.fecha_recepcion)) AS INTEGER) >= ?
    ORDER BY dias_sin_retiro DESC
  `).all(plazo);

  return res.json(encomiendas);
});

module.exports = router;
