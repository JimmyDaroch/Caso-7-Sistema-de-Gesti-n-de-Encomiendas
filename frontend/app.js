// ============================================================
// app.js — lógica compartida.
// Propósito: centraliza sesión, peticiones HTTP, escape de texto, mensajes y utilidades.
// Si se elimina: las vistas no podrían autenticar, llamar a la API ni mostrar estados comunes.
// ============================================================

/* ── Session ──────────────────────────────────────────────── */
function getSession() {
  try { return JSON.parse(localStorage.getItem('session') || 'null'); }
  catch { return null; }
}

function saveSession(data) {
  localStorage.setItem('session', JSON.stringify(data));
}

function clearSession() {
  localStorage.removeItem('session');
}

function requireSession(requiredRole) {
  const s = getSession();
  if (!s || !s.token) {
    window.location.href = 'index.html';
    return null;
  }
  if (requiredRole && s.rol !== requiredRole) {
    window.location.href = 'index.html';
    return null;
  }
  return s;
}

function logout() {
  fetchAPI('POST', '/api/logout').catch(() => {});
  clearSession();
  window.location.href = 'index.html';
}

/* ── Fetch helper ─────────────────────────────────────────── */
async function fetchAPI(method, path, body) {
  const s = getSession();
  const headers = { 'Content-Type': 'application/json' };
  if (s && s.token) headers['Authorization'] = 'Bearer ' + s.token;

  const opts = { method, headers };
  if (body && method !== 'GET') opts.body = JSON.stringify(body);

  const res = await fetch(path, opts);

  let data;
  try { data = await res.json(); } catch { data = {}; }

  if (!res.ok) {
    throw new Error(data.error || data.message || `HTTP ${res.status}`);
  }
  return data;
}

/* ── Date utils ───────────────────────────────────────────── */
function diasDesde(fechaStr) {
  if (!fechaStr) return 0;
  const diff = Date.now() - new Date(fechaStr).getTime();
  return Math.floor(diff / 86400000);
}

function formatDate(fechaStr) {
  if (!fechaStr) return '—';
  const d = new Date(fechaStr);
  return d.toLocaleDateString('es-CL', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

function formatDateShort(fechaStr) {
  if (!fechaStr) return '—';
  return new Date(fechaStr).toLocaleDateString('es-CL');
}

/* ── DOM helpers ─────────────────────────────────────────── */
function el(id) { return document.getElementById(id); }

// Escapa texto proveniente de la base de datos antes de renderizarlo como HTML.
// Evita que nombres, observaciones o mensajes se interpreten como JavaScript.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
}

function showError(containerId, msg) {
  const c = el(containerId);
  if (!c) return;
  c.textContent = msg;
  c.classList.add('show');
  setTimeout(() => c.classList.remove('show'), 5000);
}

function showSuccess(containerId, msg) {
  const c = el(containerId);
  if (!c) return;
  c.textContent = msg;
  c.className = 'alert alert-success show';
  setTimeout(() => { c.classList.remove('show'); c.className = 'alert alert-success'; }, 4000);
}

function statusBadge(estado) {
  const cls = estado === 'Entregada' ? 'badge-entregada' :
              estado === 'Rezagada'  ? 'badge-rezagada'  : 'badge-pendiente';
  return `<span class="badge-status ${cls}">${escapeHtml(estado)}</span>`;
}

/* ── Music (Web Audio API) ───────────────────────────────── */
let _audioCtx = null;
let _drone = null, _melody = null, _gainNode = null;
let _musicOn = false;

function initMusic() {
  const btn   = el('music-btn');
  const panel = el('music-panel');
  const vol   = el('music-volume');
  if (!btn) return;

  // Restore state
  _musicOn = localStorage.getItem('musicOn') === 'true';

  btn.addEventListener('click', () => {
    panel.classList.toggle('show');
  });

  el('music-toggle-btn')?.addEventListener('click', toggleMusic);

  if (vol) {
    vol.addEventListener('input', () => setMusicVolume(parseFloat(vol.value)));
  }

  if (_musicOn) _startMusic();
  _updateMusicUI();
}

function _startMusic() {
  if (_audioCtx) {
    if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {});
    return;
  }
  _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {});
  const volVal = parseFloat(el('music-volume')?.value ?? '0.5');
  _gainNode = _audioCtx.createGain();
  _gainNode.gain.setValueAtTime(0, _audioCtx.currentTime);
  _gainNode.gain.linearRampToValueAtTime(volVal * 0.15, _audioCtx.currentTime + 2);

  // Drone
  _drone = _audioCtx.createOscillator();
  _drone.type = 'sine';
  _drone.frequency.value = 40;
  _drone.connect(_gainNode);
  _drone.start();

  // Melody
  _melody = _audioCtx.createOscillator();
  _melody.type = 'sine';
  _melody.frequency.value = 220;
  const melGain = _audioCtx.createGain();
  melGain.gain.value = 0.4;
  _melody.connect(melGain);
  melGain.connect(_gainNode);
  _melody.start();

  _gainNode.connect(_audioCtx.destination);
}

function _stopMusic() {
  if (!_audioCtx) return;
  _gainNode.gain.linearRampToValueAtTime(0, _audioCtx.currentTime + 1.5);
  setTimeout(() => {
    try { _drone.stop(); _melody.stop(); _audioCtx.close(); } catch {}
    _audioCtx = null; _drone = null; _melody = null; _gainNode = null;
  }, 1600);
}

function toggleMusic() {
  _musicOn = !_musicOn;
  localStorage.setItem('musicOn', _musicOn);
  if (_musicOn) _startMusic(); else _stopMusic();
  _updateMusicUI();
}

function setMusicVolume(v) {
  if (_gainNode) _gainNode.gain.value = v * 0.15;
  const vol = el('music-volume');
  if (vol) vol.value = v;
}

function _updateMusicUI() {
  const btn = el('music-btn');
  const lbl = el('music-toggle-label');
  if (!btn) return;
  if (_musicOn) {
    btn.classList.add('playing');
    btn.title = 'Música: ON';
    if (lbl) lbl.textContent = 'Pausar';
  } else {
    btn.classList.remove('playing');
    btn.title = 'Música: OFF';
    if (lbl) lbl.textContent = 'Activar';
  }
}

/* ── Music widget HTML (injected by pages) ───────────────── */
function injectMusicWidget() {
  const btnEl = document.createElement('button');
  btnEl.id = 'music-btn';
  btnEl.title = 'Música ambiental';
  btnEl.textContent = '🎵';
  document.body.appendChild(btnEl);

  const panelEl = document.createElement('div');
  panelEl.id = 'music-panel';
  panelEl.innerHTML = `
    <label>🔈</label>
    <input type="range" id="music-volume" min="0" max="1" step="0.05" value="0.5" />
    <button id="music-toggle-btn" class="btn btn-sm btn-outline" style="color:#fff;border-color:rgba(255,255,255,.3)">
      <span id="music-toggle-label">Activar</span>
    </button>`;
  document.body.appendChild(panelEl);

  initMusic();
}
