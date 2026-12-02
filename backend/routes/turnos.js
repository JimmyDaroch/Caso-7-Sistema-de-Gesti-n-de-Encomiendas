/** Gestión de apertura, cierre y consulta de turnos. */
// routes/turnos.js.
// Propósito: cierra y consulta turnos de conserjería.
// Si se elimina: no habría trazabilidad correcta por turno.
const express = require('express');
const { getDb } = require('../db');

const router = express.Router();

router.post('/turnos/cerrar', (req, res) => {
  if (req.user.id_rol !== 1) return res.status(403).json({ error: 'Solo un conserje puede cerrar su turno' });
  const db = getDb();
  const result = db.prepare(`UPDATE TURNO SET fecha_cierre = ?
    WHERE id_turno = (SELECT id_turno FROM TURNO WHERE id_usuario = ? AND fecha_cierre IS NULL ORDER BY fecha_apertura DESC LIMIT 1)`)
    .run(new Date().toISOString(), req.user.id_usuario);
  if (!result.changes) return res.status(409).json({ error: 'No existe un turno activo' });
  db.prepare('INSERT INTO AUDITORIA (id_usuario, accion, detalle, fecha) VALUES (?, ?, ?, ?)')
    .run(req.user.id_usuario, 'CIERRE_TURNO', null, new Date().toISOString());
  res.json({ ok: true });
});

router.get('/turnos', (req, res) => {
  if (req.user.id_rol !== 2) return res.status(403).json({ error: 'Solo el Administrador puede consultar turnos' });
  res.json(getDb().prepare(`SELECT t.*, u.nombre AS nombre_usuario FROM TURNO t JOIN USUARIO u ON u.id_usuario = t.id_usuario ORDER BY t.fecha_apertura DESC`).all());
});

module.exports = router;
