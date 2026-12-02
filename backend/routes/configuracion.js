// routes/configuracion.js — GET/PUT /api/configuracion/plazo_rezago.
// Propósito: consulta y actualiza el umbral de días para marcar rezagos.
// Si se elimina: el plazo dejaría de ser configurable desde Administración.
const express = require('express');
const { getDb } = require('../db');

const router = express.Router();

// GET /api/configuracion/plazo_rezago
router.get('/configuracion/plazo_rezago', (req, res) => {
  const db = getDb();
  const cfg = db.prepare("SELECT valor FROM CONFIGURACION WHERE clave = 'plazo_rezago_dias'").get();
  if (!cfg) {
    return res.status(404).json({ error: 'Configuración no encontrada' });
  }
  return res.json({ clave: 'plazo_rezago_dias', valor: parseInt(cfg.valor, 10) });
});

// PUT /api/configuracion/plazo_rezago (solo Administrador)
router.put('/configuracion/plazo_rezago', (req, res) => {
  if (req.user.id_rol !== 2) {
    return res.status(403).json({ error: 'Solo el Administrador puede modificar la configuración' });
  }
  const db = getDb();
  const { valor } = req.body;

  if (valor === undefined || valor === null) {
    return res.status(400).json({ error: 'valor es requerido' });
  }

  const valorNum = Number(valor);
  if (!Number.isInteger(valorNum) || valorNum < 1 || valorNum > 90) {
    return res.status(400).json({ error: 'valor debe ser un número entero entre 1 y 90 días' });
  }

  db.prepare("UPDATE CONFIGURACION SET valor = ? WHERE clave = 'plazo_rezago_dias'")
    .run(String(valorNum));

  // Auditoría
  db.prepare(
    'INSERT INTO AUDITORIA (id_usuario, id_turno, accion, fecha) VALUES (?, ?, ?, ?)'
  ).run(req.user.id_usuario, null, 'CAMBIO_CONFIGURACION_PLAZO', new Date().toISOString());

  return res.json({ clave: 'plazo_rezago_dias', valor: valorNum });
});

module.exports = router;
