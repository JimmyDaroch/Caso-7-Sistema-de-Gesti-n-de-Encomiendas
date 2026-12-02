// server.js — Express principal.
// Propósito: inicia el servidor, sirve el frontend, autentica sesiones y monta la API.
// Si se elimina: la aplicación no tendría punto de entrada ni servidor HTTP.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { getDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Propósito: convierte cuerpos JSON en req.body y limita el tamaño de entrada.
// Si se elimina: los endpoints POST/PATCH no podrían leer JSON de forma segura.
app.use(express.json({ limit: '100kb' }));

// Propósito: publica HTML, JavaScript y CSS desde frontend/.
// Si se elimina: el navegador no podría cargar la interfaz.
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ── Middleware de autenticación ──────────────────────────────────────────────
function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    return res.status(401).json({ error: 'Se requiere autenticación' });
  }
  // Formato esperado: "Bearer <token>"  o solo "<token>"
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  if (!token) {
    return res.status(401).json({ error: 'Token inválido' });
  }
  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const user = db.prepare(`SELECT u.id_usuario, u.nombre, u.id_rol, u.id_residente, r.nombre AS rol,
    resident.activo AS residente_activo
    FROM SESION s JOIN USUARIO u ON u.id_usuario = s.id_usuario JOIN ROL r ON r.id_rol = u.id_rol
    LEFT JOIN RESIDENTE resident ON resident.id_residente = u.id_residente
    WHERE s.token_hash = ? AND s.revocada = 0 AND s.fecha_expiracion > ?`).get(tokenHash, new Date().toISOString());
  if (!user) {
    return res.status(401).json({ error: 'Usuario no encontrado' });
  }
  if (user.id_rol === 3 && user.residente_activo !== 1) return res.status(403).json({ error: 'La cuenta de residente está inactiva.' });
  req.user = user;
  next();
}

// Propósito: registra las rutas públicas y protegidas del sistema.
// Si se elimina una línea: desaparece el módulo API correspondiente.
app.use('/api', require('./routes/auth'));
app.use('/api', requireAuth, require('./routes/encomiendas'));
app.use('/api', requireAuth, require('./routes/dashboard'));
app.use('/api', requireAuth, require('./routes/residentes'));
app.use('/api', requireAuth, require('./routes/configuracion'));
app.use('/api', requireAuth, require('./routes/auditoria'));
app.use('/api', requireAuth, require('./routes/turnos'));
app.use('/api', requireAuth, require('./routes/levantamiento'));
app.use('/api', requireAuth, require('./routes/residente'));

// SPA fallback — devuelve index.html para rutas no encontradas
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta API no encontrada.' }));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && err.body) return res.status(400).json({ error: 'El cuerpo JSON no es válido.' });
  console.error('[server] Error no controlado:', err.message);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

// ── Arranque ─────────────────────────────────────────────────────────────────
// Inicializa la BD antes de escuchar
getDb();
app.listen(PORT, () => {
  console.log(`[server] Caso7 escuchando en http://localhost:${PORT}`);
});

module.exports = app;
