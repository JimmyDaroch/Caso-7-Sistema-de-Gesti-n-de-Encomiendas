// ============================================================
// admin.js — Vista del Administrador.
// Propósito: controla dashboard, residentes, rezagadas, configuración, auditoría y levantamiento.
// Si se elimina: admin.html conservaría la estructura visual, pero no cargaría ni modificaría datos.
// ============================================================

let session = null;
let _deptosMap = {}; // id -> numero
let _dashData  = null;

/* ── Init ─────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', async () => {
  session = requireSession('Administrador');
  if (!session) return;

  el('hdr-name').textContent = session.nombre;

  await loadDepartamentosAdmin();
  showSection('dashboard');

  el('form-residente').addEventListener('submit', agregarResidente);
  el('form-editar-residente').addEventListener('submit', guardarEdicionResidente);

  injectMusicWidget();
});

/* ── Section navigation ───────────────────────────────────── */
const SECTIONS = ['dashboard','rezagadas','residentes','configuracion','auditoria','levantamiento'];

function showSection(name) {
  SECTIONS.forEach(s => {
    el(`section-${s}`).style.display = s === name ? '' : 'none';
    el(`nav-${s}`)?.classList.toggle('active', s === name);
  });
  switch (name) {
    case 'dashboard':     loadDashboard();      break;
    case 'rezagadas':     loadRezagadas();      break;
    case 'residentes':    loadResidentes();     break;
    case 'configuracion': loadConfiguracion();  break;
    case 'auditoria':     loadAuditoria();      break;
    case 'levantamiento': loadLevantamiento();  break;
  }
}

/* ── Departamentos (admin) ────────────────────────────────── */
async function loadDepartamentosAdmin() {
  try {
    const deptos = await fetchAPI('GET', '/api/departamentos');
    _deptosMap = {};
    deptos.forEach(d => { _deptosMap[d.id_departamento] = d.numero; });

    ['res-depto', 'edit-res-depto'].forEach(id => {
      const sel = el(id);
      if (!sel) return;
      sel.innerHTML = '<option value="">— Seleccione —</option>';
      deptos.forEach(d => {
        const o = document.createElement('option');
        o.value = d.id_departamento;
        o.textContent = d.numero;
        sel.appendChild(o);
      });
    });
  } catch (e) { console.warn('deptos load fail', e); }
}

/* ══════════════════════════════════════════════════════════
   SECCIÓN 1 — DASHBOARD
══════════════════════════════════════════════════════════ */
async function loadDashboard() {
  const desde = el('dash-desde').value;
  const hasta = el('dash-hasta').value;
  let url = '/api/dashboard';
  const params = [];
  if (desde) params.push(`desde=${desde}`);
  if (hasta) params.push(`hasta=${hasta}`);
  if (params.length) url += '?' + params.join('&');

  try {
    _dashData = await fetchAPI('GET', url);
    el('d-recibidas').textContent  = _dashData.total_recibidas  ?? 0;
    el('d-pendientes').textContent = _dashData.total_pendientes ?? 0;
    el('d-entregadas').textContent = _dashData.total_entregadas ?? 0;
    el('d-rezagadas').textContent  = _dashData.total_rezagadas  ?? 0;

    renderDeptoGrid(_dashData.por_departamento || []);
  } catch (err) {
    showError('main-alert', 'Error al cargar dashboard: ' + err.message);
  }
}

/* ── Depto Grid ───────────────────────────────────────────── */
function renderDeptoGrid(porDepto) {
  const grid      = el('depto-grid');
  const colLabels = el('col-labels');
  const rowLabels = el('row-labels');

  if (!grid) return;

  // Build lookup by numero_depto
  const lookup = {};
  porDepto.forEach(d => { lookup[d.numero_depto] = d; });

  // Column labels 01-10
  colLabels.innerHTML = Array.from({length:10},(_,i)=>`<span style="text-align:center;flex:1">${String(i+1).padStart(2,'0')}</span>`).join('');

  // Row labels 1-12 (flex-direction: column-reverse puts P12 at top and P1 at bottom)
  rowLabels.innerHTML = Array.from({length:12},(_,i)=>i+1).map(p=>`<span style="flex:1;display:flex;align-items:center">P${p}</span>`).join('');

  grid.innerHTML = '';

  // pisos 12 downto 1
  for (let piso = 12; piso >= 1; piso--) {
    for (let col = 1; col <= 10; col++) {
      const numero = piso * 100 + col;
      const info   = lookup[numero];
      let cls      = 'depto-normal';
      if (info) {
        if (info.rezagadas > 0)  cls = 'depto-rezagado';
        else if (info.pendientes > 0) cls = 'depto-pendiente';
      }
      const cell = document.createElement('div');
      cell.className = `depto-cell ${cls}`;
      cell.textContent = numero;
      cell.title = info
        ? `Depto ${numero} — Pendientes: ${info.pendientes}, Rezagadas: ${info.rezagadas}`
        : `Depto ${numero} — Sin encomiendas`;
      cell.addEventListener('click', () => openDeptoModal(numero));
      grid.appendChild(cell);
    }
  }
}

/* ── Depto modal ──────────────────────────────────────────── */
async function openDeptoModal(numero) {
  el('modal-depto-title').textContent = `Departamento ${numero}`;
  el('modal-depto-body').innerHTML = '<tr><td colspan="4" class="empty-state">Cargando…</td></tr>';
  el('modal-depto').classList.add('open');

  try {
    const list = await fetchAPI('GET', `/api/encomiendas?departamento=${encodeURIComponent(numero)}`);
    if (!list || list.length === 0) {
      el('modal-depto-body').innerHTML = '<tr><td colspan="4" class="empty-state">Sin encomiendas</td></tr>';
      return;
    }
    el('modal-depto-body').innerHTML = list.map(e => `
      <tr class="${e.estado==='Rezagada'?'rezagada-row':''}">
        <td>${e.nombre_destinatario}</td>
        <td>${e.tipo}</td>
        <td>${statusBadge(e.estado)}</td>
        <td>${formatDateShort(e.fecha_recepcion)}</td>
      </tr>`).join('');
  } catch (err) {
    el('modal-depto-body').innerHTML = `<tr><td colspan="4" class="empty-state text-danger">${err.message}</td></tr>`;
  }
}

function closeDeptoModal() {
  el('modal-depto').classList.remove('open');
}
document.addEventListener('click', e => {
  if (e.target.id === 'modal-depto') closeDeptoModal();
});

/* ══════════════════════════════════════════════════════════
   SECCIÓN 2 — REZAGADAS
══════════════════════════════════════════════════════════ */
async function loadRezagadas() {
  const tbody = el('tbody-rezagadas');
  tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Cargando…</td></tr>';

  try {
    const list = await fetchAPI('GET', '/api/rezagadas');
    el('rez-count').textContent = list.length + ' total';

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state"><div class="icon">✅</div>No hay encomiendas rezagadas</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(e => `
      <tr class="rezagada-row">
        <td><strong>${e.numero_departamento || e.id_departamento}</strong></td>
        <td>${e.nombre_destinatario}</td>
        <td style="font-weight:700">${e.dias_sin_retiro ?? diasDesde(e.fecha_recepcion)}</td>
        <td>${formatDateShort(e.fecha_recepcion)}</td>
        <td>${e.nombre_residente || '—'}</td>
        <td>${e.telefono || '—'}</td>
        <td>${e.observacion || '—'}</td>
      </tr>`).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state text-danger">${err.message}</td></tr>`;
  }
}

/* ══════════════════════════════════════════════════════════
   SECCIÓN 3 — RESIDENTES
══════════════════════════════════════════════════════════ */
async function loadResidentes() {
  const tbody = el('tbody-residentes');
  tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Cargando…</td></tr>';
  try {
    const list = await fetchAPI('GET', '/api/residentes');
    window._residentes = list;
    await loadSolicitudes();
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Sin residentes registrados</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(r => `
      <tr>
        <td>${escapeHtml(`${r.nombre || ''} ${r.apellidos || ''}`.trim())}</td>
        <td>${_deptosMap[r.id_departamento] || r.id_departamento}</td>
        <td>${escapeHtml(r.telefono || '—')}</td>
        <td>${escapeHtml(r.correo || '—')}</td>
        <td><span class="badge-status badge-pendiente">${escapeHtml(r.medio_preferido || '—')}</span></td>
        <td><span class="badge-status ${r.estado_cuenta === 'Activa' ? 'badge-entregada' : 'badge-rezagada'}">${escapeHtml(r.estado_cuenta || 'Inactiva')}</span></td>
        <td><button class="btn btn-outline btn-sm" onclick="editarResidente(${r.id_residente})">Editar</button> <button class="btn ${r.estado_cuenta === 'Activa' ? 'btn-danger' : 'btn-admin'} btn-sm" onclick="alternarEstadoResidente(${r.id_residente}, '${r.estado_cuenta === 'Activa' ? 'Inactiva' : 'Activa'}')">${r.estado_cuenta === 'Activa' ? 'Desactivar' : 'Activar'}</button></td>
      </tr>`).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state text-danger">${escapeHtml(err.message)}</td></tr>`;
  }
}

function editarResidente(id) {
  const residente = (window._residentes || []).find(r => Number(r.id_residente) === Number(id));
  if (!residente) return showError('main-alert', 'No se encontró el residente seleccionado.');
  el('edit-residente-id').value = residente.id_residente;
  el('edit-res-nombre').value = residente.nombre || '';
  el('edit-res-apellidos').value = residente.apellidos || '';
  el('edit-res-rut').value = residente.rut || '';
  el('edit-res-depto').value = residente.id_departamento || '';
  el('edit-res-tel').value = residente.telefono || '';
  el('edit-res-correo').value = residente.correo || '';
  el('edit-res-medio').value = residente.medio_preferido || 'mensaje';
  el('modal-residente').classList.add('open');
}

function closeResidenteModal() {
  el('modal-residente').classList.remove('open');
}

async function guardarEdicionResidente(e) {
  e.preventDefault();
  const id = el('edit-residente-id').value;
  const body = {
    nombre: el('edit-res-nombre').value.trim(),
    apellidos: el('edit-res-apellidos').value.trim(),
    rut: el('edit-res-rut').value.trim(),
    id_departamento: parseInt(el('edit-res-depto').value, 10),
    telefono: el('edit-res-tel').value.trim(),
    correo: el('edit-res-correo').value.trim(),
    medio_preferido: el('edit-res-medio').value
  };
  if (!body.nombre || !body.id_departamento) return showError('main-alert', 'Nombre y departamento son obligatorios.');
  try {
    await fetchAPI('PATCH', `/api/residentes/${id}`, body);
    closeResidenteModal();
    showSuccess('main-success', '✅ Datos del residente actualizados.');
    await loadResidentes();
  } catch (err) {
    showError('main-alert', err.message);
  }
}

async function alternarEstadoResidente(id, estado) {
  const accion = estado === 'Activa' ? 'activar' : 'desactivar';
  if (!confirm(`¿Desea ${accion} la cuenta de este residente?`)) return;
  try {
    await fetchAPI('PATCH', `/api/residentes/${id}/estado`, { estado });
    showSuccess('main-success', `✅ Cuenta ${estado === 'Activa' ? 'activada' : 'desactivada'}.`);
    await loadResidentes();
  } catch (err) {
    showError('main-alert', err.message);
  }
}

document.addEventListener('click', e => {
  if (e.target.id === 'modal-residente') closeResidenteModal();
});

async function agregarResidente(e) {
  e.preventDefault();
  const nombre       = el('res-nombre').value.trim();
  const id_departamento = parseInt(el('res-depto').value);
  const telefono     = el('res-tel').value.trim();
  const correo       = el('res-correo').value.trim();
  const medio_preferido = el('res-medio').value;
  const apellidos = el('res-apellidos')?.value.trim() || '';
  const rut = el('res-rut')?.value.trim() || '';
  const usuario = el('res-usuario')?.value.trim() || '';
  const password = el('res-password')?.value || '';

  if (!nombre || !id_departamento) {
    showError('main-alert', 'Nombre y departamento son obligatorios.');
    return;
  }
  try {
    await fetchAPI('POST', '/api/residentes', { nombre, apellidos, rut, usuario, password, id_departamento, telefono, correo, medio_preferido });
    showSuccess('main-success', '✅ Residente agregado.');
    el('form-residente').reset();
    el('res-depto').value = '';
    await loadResidentes();
  } catch (err) {
    showError('main-alert', err.message);
  }
}

async function loadSolicitudes() {
  const tbody = el('tbody-solicitudes'); if (!tbody) return;
  try {
    const list = await fetchAPI('GET', '/api/solicitudes-registro');
    const pendientes = list.filter(s => s.estado === 'Pendiente');
    tbody.innerHTML = pendientes.length ? pendientes.map(s => `<tr><td>${formatDate(s.fecha_registro)}</td><td>${s.nombres} ${s.apellidos}</td><td>${s.rut}</td><td>${s.numero_departamento}</td><td>${s.usuario_login}</td><td><button class="btn btn-admin btn-sm" onclick="aprobarSolicitud(${s.id_solicitud})">Aprobar</button> <button class="btn btn-outline btn-sm" onclick="rechazarSolicitud(${s.id_solicitud})">Rechazar</button></td></tr>`).join('') : '<tr><td colspan="6" class="empty-state">No hay solicitudes pendientes</td></tr>';
  } catch (err) { tbody.innerHTML = `<tr><td colspan="6" class="empty-state text-danger">${err.message}</td></tr>`; }
}

async function aprobarSolicitud(id) { try { await fetchAPI('PATCH', `/api/solicitudes-registro/${id}/aprobar`); showSuccess('main-success', 'Solicitud aprobada y cuenta activada.'); await loadResidentes(); } catch (e) { showError('main-alert', e.message); } }
async function rechazarSolicitud(id) { const motivo = prompt('Motivo del rechazo (opcional):') || 'No indicado'; try { await fetchAPI('PATCH', `/api/solicitudes-registro/${id}/rechazar`, { motivo }); showSuccess('main-success', 'Solicitud rechazada.'); await loadSolicitudes(); } catch (e) { showError('main-alert', e.message); } }

/* ══════════════════════════════════════════════════════════
   SECCIÓN 4 — CONFIGURACIÓN
══════════════════════════════════════════════════════════ */
async function loadConfiguracion() {
  try {
    const data = await fetchAPI('GET', '/api/configuracion/plazo_rezago');
    el('inp-plazo').value = data.valor ?? data.plazo_rezago_dias ?? 5;
  } catch (err) {
    console.warn('cfg load:', err);
  }
}

async function guardarPlazo() {
  const raw = el('inp-plazo').value;
  const valor = Number(raw);
  if (!Number.isInteger(valor) || valor < 1 || valor > 90) {
    showError('main-alert', 'Ingrese un plazo entero válido entre 1 y 90 días.');
    return;
  }
  try {
    await fetchAPI('PUT', '/api/configuracion/plazo_rezago', { valor: String(valor) });
    const s = el('cfg-success');
    s.textContent = '✅ Configuración guardada.';
    s.className   = 'alert alert-success show';
    setTimeout(() => s.classList.remove('show'), 3000);
  } catch (err) {
    showError('main-alert', err.message);
  }
}

/* ══════════════════════════════════════════════════════════
   SECCIÓN 5 — AUDITORÍA
══════════════════════════════════════════════════════════ */
async function loadAuditoria() {
  const tbody = el('tbody-auditoria');
  tbody.innerHTML = '<tr><td colspan="4" class="empty-state">Cargando…</td></tr>';
  try {
    const list = await fetchAPI('GET', '/api/auditoria');
    const slice = list.slice(0, 50);
    if (!slice.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state">Sin registros de auditoría</td></tr>';
      return;
    }
    tbody.innerHTML = slice.map(a => `
      <tr>
        <td>${formatDate(a.fecha)}</td>
        <td>${a.nombre_usuario || a.id_usuario}</td>
        <td><code style="background:#f1f5f9;padding:.1rem .3rem;border-radius:4px">${a.accion}</code></td>
        <td>${a.id_turno || '—'}</td>
      </tr>`).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state text-danger">${err.message}</td></tr>`;
  }
}

/* ══════════════════════════════════════════════════════════
   SECCIÓN 6 — LEVANTAMIENTO
══════════════════════════════════════════════════════════ */
async function loadLevantamiento() {
  try {
    const data = await fetchAPI('GET', '/api/levantamiento');

    // Entrevista Conserjes
    _renderQA('tbl-lev-conserjes', data.entrevistas_conserjes?.preguntas_respuestas || data.entrevista_conserjes || []);

    // Entrevista Admin
    _renderQA('tbl-lev-admin', data.entrevistas_administracion?.preguntas_respuestas || data.entrevista_administracion || []);

    // Encuesta Residentes
    _renderEncuesta(data.encuesta_residentes || {});

    // Observación directa
    _renderObservacion(data.observacion_directa || {});

    // Análisis
    _renderAnalisis(data.analisis_requerimientos?.requerimientos || data.analisis_requerimientos || []);

  } catch (err) {
    showError('main-alert', 'Error al cargar levantamiento: ' + err.message);
  }
}

function _renderQA(tableId, rows) {
  const tbody = document.querySelector(`#${tableId} tbody`);
  if (!tbody) return;
  if (!rows.length) { tbody.innerHTML = '<tr><td colspan="2" class="empty-state">Sin datos</td></tr>'; return; }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td style="font-weight:600;width:40%">${r.pregunta}</td>
      <td>${r.respuesta}</td>
    </tr>`).join('');
}

function _renderEncuesta(encuesta) {
  const c = el('encuesta-container');
  if (!c) return;

  // Support both array format and backend object format ({ n, resultados, comentarios_destacados })
  let preguntas = [];
  if (Array.isArray(encuesta)) {
    preguntas = encuesta;
  } else if (encuesta && encuesta.resultados) {
    const labels = {
      medio_preferido_notificacion: '¿Por qué medio prefiere recibir el aviso de una encomienda?',
      problemas_por_falta_de_aviso: '¿Ha tenido problemas por falta de aviso de una encomienda?',
      quiere_ver_estado_online: '¿Le gustaría consultar el estado de su encomienda en línea?',
      satisfaccion_actual: '¿Cómo califica el servicio actual de gestión de encomiendas?'
    };
    preguntas = Object.entries(encuesta.resultados).map(([key, optsObj]) => ({
      pregunta: labels[key] || key.replace(/_/g, ' '),
      opciones: Object.entries(optsObj).map(([opt, val]) => ({
        opcion: `${opt} (${val.n ?? 0} resp.)`,
        porcentaje: val.porcentaje ?? 0
      }))
    }));
  }

  if (!preguntas.length) { c.innerHTML = '<p class="empty-state">Sin datos</p>'; return; }

  const headerHtml = encuesta.descripcion
    ? `<p class="text-muted mb-2">${encuesta.descripcion}</p>`
    : '';

  const cardsHtml = preguntas.map(p => {
    const opts = p.opciones || [];
    const bars = opts.map(o => `
      <div class="progress-item">
        <label>${o.opcion}</label>
        <div class="progress-bar-wrap">
          <div class="progress-bar-bg">
            <div class="progress-bar" style="width:${o.porcentaje}%"></div>
          </div>
          <span class="progress-pct">${o.porcentaje}%</span>
        </div>
      </div>`).join('');
    return `<div class="card mb-2">
      <div class="card-title mb-2" style="font-weight:700">${p.pregunta}</div>
      ${bars}
    </div>`;
  }).join('');

  const comentarios = encuesta.comentarios_destacados?.length
    ? `<div class="card mb-2">
        <div class="card-title mb-2" style="font-weight:700">Comentarios destacados (n=${encuesta.n || 12})</div>
        <ul style="list-style:disc;padding-left:1.25rem;display:grid;gap:.4rem">
          ${encuesta.comentarios_destacados.map(cm => `<li>${cm}</li>`).join('')}
        </ul>
      </div>`
    : '';

  c.innerHTML = headerHtml + cardsHtml + comentarios;
}

function _renderObservacion(obs) {
  const tbody = document.querySelector('#tbl-lev-obs tbody');
  if (!tbody) return;

  let rows = [];
  if (Array.isArray(obs)) {
    rows = obs;
  } else if (obs && obs.tiempos_promedio_minutos) {
    const actLabels = {
      recepcion_paquete: 'Recepción de paquete y registro en cuaderno',
      busqueda_paquete_entrega: 'Búsqueda de paquete para entrega',
      aviso_residente: 'Aviso al residente (llamada / mensaje)',
      entrega_residente: 'Entrega y registro de retiro',
      consulta_estado_paquete: 'Consulta de estado de paquete'
    };
    const obsList = obs.observaciones || [];
    rows = Object.entries(obs.tiempos_promedio_minutos).map(([k, min], idx) => ({
      actividad: actLabels[k] || k.replace(/_/g, ' '),
      tiempo_promedio: `${min} min`,
      observacion: obsList[idx] || 'Cronometrado en conserjería'
    }));
  }

  if (!rows.length) { tbody.innerHTML = '<tr><td colspan="3" class="empty-state">Sin datos</td></tr>'; return; }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td style="font-weight:600">${r.actividad}</td>
      <td>${r.tiempo_promedio}</td>
      <td>${r.observacion}</td>
    </tr>`).join('');
}

function _renderAnalisis(rows) {
  const tbody = document.querySelector('#tbl-lev-analisis tbody');
  if (!tbody) return;
  if (!rows.length) { tbody.innerHTML = '<tr><td colspan="3" class="empty-state">Sin datos</td></tr>'; return; }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td>${r.hallazgo}</td>
      <td style="font-weight:600">${r.requerimiento || `${r.id}: ${r.nombre}`}</td>
      <td>${r.conexion || `${r.descripcion}${r.patron ? `<br><small class="text-muted"><strong>Patrón:</strong> ${r.patron}</small>` : ''}`}</td>
    </tr>`).join('');
}

/* ── Tab switcher ─────────────────────────────────────────── */
function switchTab(name, btn) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  el(`tab-${name}`)?.classList.add('active');
  btn.classList.add('active');
}
