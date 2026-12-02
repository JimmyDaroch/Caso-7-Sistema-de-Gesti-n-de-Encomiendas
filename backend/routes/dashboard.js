// routes/dashboard.js — GET /api/dashboard.
// Propósito: calcula las métricas y el resumen por departamento.
// Si se elimina: el panel administrativo no mostraría estadísticas.
const express = require('express');
const { getDb } = require('../db');

const router = express.Router();

function getPlazo(db) {
  const cfg = db.prepare("SELECT valor FROM CONFIGURACION WHERE clave = 'plazo_rezago_dias'").get();
  return cfg ? parseInt(cfg.valor, 10) : 5;
}

router.get('/dashboard', (req, res) => {
  if (![1, 2].includes(req.user.id_rol)) return res.status(403).json({ error: 'No tiene permiso para consultar métricas' });
  const db = getDb();
  const { desde, hasta } = req.query;
  const plazo = getPlazo(db);

  // Construir filtro de fechas
  let filtroFecha = '';
  const params = [];
  if (desde) {
    filtroFecha += ' AND e.fecha_recepcion >= ?';
    params.push(desde);
  }
  if (hasta) {
    filtroFecha += ' AND e.fecha_recepcion <= ?';
    params.push(hasta + 'T23:59:59');
  }

  // Total recibidas en periodo
  const total_recibidas = db.prepare(
    `SELECT COUNT(*) AS c FROM ENCOMIENDA e WHERE 1=1 ${filtroFecha}`
  ).get(...params).c;

  // Total entregadas en periodo
  const total_entregadas = db.prepare(
    `SELECT COUNT(*) AS c FROM ENCOMIENDA e WHERE e.estado = 'Entregada' ${filtroFecha}`
  ).get(...params).c;

  // Encomiendas pendientes (en BD)
  const pendientesRaw = db.prepare(
    `SELECT e.id_encomienda, e.fecha_recepcion FROM ENCOMIENDA e WHERE e.estado = 'Pendiente' ${filtroFecha}`
  ).all(...params);

  let total_pendientes = 0;
  let total_rezagadas = 0;
  for (const enc of pendientesRaw) {
    const dias = Math.floor((Date.now() - new Date(enc.fecha_recepcion).getTime()) / (1000 * 3600 * 24));
    if (dias >= plazo) {
      total_rezagadas++;
    } else {
      total_pendientes++;
    }
  }

  // Por departamento
  const deptos = db.prepare(`
    SELECT d.numero AS numero_depto,
           SUM(CASE WHEN e.estado = 'Pendiente' THEN 1 ELSE 0 END) AS pendientes_raw,
           GROUP_CONCAT(e.fecha_recepcion) AS fechas
    FROM ENCOMIENDA e
    JOIN DEPARTAMENTO d ON d.id_departamento = e.id_departamento
    WHERE e.estado = 'Pendiente' ${filtroFecha}
    GROUP BY d.id_departamento, d.numero
    ORDER BY d.numero
  `).all(...params);

  const por_departamento = deptos.map(row => {
    let pendientes = 0;
    let rezagadas = 0;
    if (row.fechas) {
      for (const f of row.fechas.split(',')) {
        const dias = Math.floor((Date.now() - new Date(f).getTime()) / (1000 * 3600 * 24));
        if (dias >= plazo) rezagadas++;
        else pendientes++;
      }
    }
    return { numero_depto: row.numero_depto, pendientes, rezagadas };
  }).filter(r => r.pendientes > 0 || r.rezagadas > 0);

  return res.json({
    total_recibidas,
    total_entregadas,
    total_pendientes,
    total_rezagadas,
    por_departamento,
  });
});

module.exports = router;
