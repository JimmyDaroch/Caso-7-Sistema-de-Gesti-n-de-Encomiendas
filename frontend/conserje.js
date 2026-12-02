// ============================================================
// conserje.js — Vista del Conserje.
// Propósito: registra recepciones, consulta encomiendas y confirma entregas.
// Si se elimina: el conserje no podría operar las encomiendas desde la interfaz.
// ============================================================

let session = null;
let _entregaId = null;
let _entregaResidenteId = null;

/* ── Init ─────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', async () => {
  session = requireSession('Conserje');
  if (!session) return;

  // Header
  el('hdr-name').textContent  = session.nombre;
  el('hdr-turno').textContent = `Turno: ${session.tipo_turno || '—'}`;

  // Load departments
  await loadDepartamentos();

  // Load counters
  await loadCounters();

  // Enter key on search
  el('search-q').addEventListener('keydown', e => {
    if (e.key === 'Enter') buscarEncomiendas();
  });

  // Form submit
  el('form-recepcion').addEventListener('submit', registrarEncomienda);

  // Department change → load residents
  el('sel-depto').addEventListener('change', onDeptoChange);

  // Resident change → prefill name
  el('sel-residente').addEventListener('change', onResidenteChange);

  // Auto show search section and load on start
  showSection('recepcion');

  // Music widget
  injectMusicWidget();
});

/* ── Section navigation ───────────────────────────────────── */
function showSection(name) {
  ['recepcion','buscar','mensajes'].forEach(s => {
    el(`section-${s}`).style.display = s === name ? '' : 'none';
    el(`nav-${s}`)?.classList.toggle('active', s === name);
  });
  if (name === 'buscar') buscarEncomiendas();
  if (name === 'mensajes') loadConserjeConversations();
}

async function loadConserjeConversations() {
  const container = el('conserje-conversaciones');
  container.innerHTML = '<div class="empty-state">Cargando conversaciones…</div>';
  try {
    const list = await fetchAPI('GET', '/api/conversaciones');
    if (!list.length) { container.innerHTML = '<div class="empty-state">No hay mensajes pendientes.</div>'; return; }
    const blocks = [];
    for (const c of list) {
      const messages = await fetchAPI('GET', `/api/conversaciones/${c.id_conversacion}/mensajes`);
      blocks.push(`<div class="card"><div class="card-header"><strong>Depto ${c.numero_departamento} — ${c.nombre_residente}</strong></div>${messages.map(m => `<p><strong>${m.nombre_remitente}:</strong> ${m.contenido}<br><small>${formatDate(m.fecha)}</small></p>`).join('')}<form onsubmit="responderConversacion(event, ${c.id_conversacion})"><div class="d-flex gap-1"><input class="form-control" name="contenido" maxlength="1000" required placeholder="Responder al residente…"><button class="btn btn-primary btn-sm">Responder</button></div></form></div>`);
    }
    container.innerHTML = blocks.join('');
  } catch (err) { container.innerHTML = `<div class="empty-state text-danger">${err.message}</div>`; }
}

async function responderConversacion(event, id) {
  event.preventDefault();
  const contenido = new FormData(event.target).get('contenido');
  await fetchAPI('POST', `/api/conversaciones/${id}/mensajes`, { contenido });
  await loadConserjeConversations();
}

/* ── Counters ─────────────────────────────────────────────── */
async function loadCounters() {
  try {
    const data = await fetchAPI('GET', '/api/dashboard');
    el('cnt-pendientes').textContent  = data.total_pendientes  ?? '—';
    el('cnt-entregadas').textContent  = data.total_entregadas  ?? '—';
    el('cnt-rezagadas').textContent   = data.total_rezagadas   ?? '—';
  } catch (e) {
    console.warn('Counter load failed:', e.message);
  }
}

/* ── Departamentos ────────────────────────────────────────── */
async function loadDepartamentos() {
  try {
    const deptos = await fetchAPI('GET', '/api/departamentos');
    const sel = el('sel-depto');
    sel.innerHTML = '<option value="">— Seleccione departamento —</option>';
    deptos.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id_departamento;
      opt.textContent = d.numero;
      opt.dataset.numero = d.numero;
      sel.appendChild(opt);
    });
  } catch (e) {
    showError('main-alert', 'No se pudieron cargar los departamentos.');
  }
}

/* ── On depto change → load residentes ───────────────────── */
async function onDeptoChange() {
  const deptoId = el('sel-depto').value;
  const selRes  = el('sel-residente');
  selRes.innerHTML = '<option value="">— Cargando… —</option>';
  el('inp-destinatario').value = '';

  if (!deptoId) {
    selRes.innerHTML = '<option value="">— Seleccione residente —</option>';
    return;
  }

  try {
    const allResidentes = await fetchAPI('GET', `/api/residentes?departamento=${deptoId}`);
    const residentes = allResidentes.filter(r => Number(r.id_departamento) === Number(deptoId));

    if (residentes.length === 0) {
      selRes.innerHTML = '<option value="">— Sin residente registrado (ingrese nombre abajo) —</option>';
      return;
    }

    selRes.innerHTML = '<option value="">— Seleccione residente —</option>';
    residentes.forEach(r => {
      const opt = document.createElement('option');
      opt.value = r.id_residente;
      opt.textContent = `${r.nombre} (${r.medio_preferido})`;
      opt.dataset.nombre = r.nombre;
      selRes.appendChild(opt);
    });

    // Si hay un único residente en el depto, preseleccionarlo automáticamente
    if (residentes.length === 1) {
      selRes.value = residentes[0].id_residente;
      el('inp-destinatario').value = residentes[0].nombre;
    }
  } catch (e) {
    selRes.innerHTML = '<option value="">— Error al cargar —</option>';
  }
}

/* ── On residente change → prefill name ───────────────────── */
function onResidenteChange() {
  const sel  = el('sel-residente');
  const opt  = sel.options[sel.selectedIndex];
  if (opt && opt.dataset.nombre) {
    el('inp-destinatario').value = opt.dataset.nombre;
  }
}

/* ── Registrar encomienda ─────────────────────────────────── */
async function registrarEncomienda(e) {
  e.preventDefault();
  const btn = el('btn-registrar');

  const id_departamento   = el('sel-depto').value;
  const id_residente      = el('sel-residente').value || null;
  const nombre_destinatario = el('inp-destinatario').value.trim();
  const tipo              = el('sel-tipo').value;
  const tamano            = el('sel-tamano').value;
  const observacion       = el('inp-obs').value.trim();

  if (!id_departamento || !nombre_destinatario || !tipo || !tamano) {
    showError('main-alert', 'Complete los campos obligatorios (*).');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Registrando…';

  try {
    await fetchAPI('POST', '/api/encomiendas', {
      id_departamento: parseInt(id_departamento),
      id_residente: id_residente ? parseInt(id_residente) : null,
      nombre_destinatario,
      tipo,
      tamano,
      observacion,
      id_turno: session.id_turno
    });
    showSuccess('main-success', '✅ Encomienda registrada exitosamente.');
    el('form-recepcion').reset();
    el('sel-residente').innerHTML = '<option value="">— Seleccione residente —</option>';
    await loadCounters();
  } catch (err) {
    showError('main-alert', err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '📥 Registrar Encomienda';
  }
}

/* ── Buscar encomiendas ───────────────────────────────────── */
async function buscarEncomiendas() {
  const q     = el('search-q').value.trim();
  const tbody = el('tbody-encomiendas');
  tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Buscando…</td></tr>';

  try {
    const params = q ? `?q=${encodeURIComponent(q)}` : '';
    const encomiendas = await fetchAPI('GET', `/api/encomiendas${params}`);
    renderTabla(encomiendas);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state text-danger">Error: ${err.message}</td></tr>`;
  }
}

/* ── Render tabla ─────────────────────────────────────────── */
function renderTabla(list) {
  const tbody = el('tbody-encomiendas');
  if (!list || list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state"><div class="icon">📭</div>Sin resultados</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(e => {
    const dias  = diasDesde(e.fecha_recepcion);
    const rez   = e.estado === 'Rezagada';
    const pend  = e.estado === 'Pendiente' || rez;
    const rowCls = rez ? 'rezagada-row' : '';
    const accion = pend
      ? `<button class="btn btn-sm btn-primary" onclick="abrirModalEntrega(${e.id_encomienda}, ${e.id_residente || 'null'})">📤 Entregar</button>`
      : '<span class="text-muted">—</span>';

    return `<tr class="${rowCls}">
      <td><strong>${e.numero_departamento || e.id_departamento}</strong></td>
      <td>${e.nombre_destinatario}</td>
      <td>${e.tipo}</td>
      <td>${e.tamano}</td>
      <td>${statusBadge(e.estado)}</td>
      <td>${pend ? `<span style="font-weight:600">${dias} día${dias !== 1 ? 's' : ''}</span>` : formatDateShort(e.fecha_recepcion)}</td>
      <td>${accion}</td>
    </tr>`;
  }).join('');
}

/* ── Modal Entrega ────────────────────────────────────────── */
function abrirModalEntrega(id, residenteId) {
  _entregaId = id;
  _entregaResidenteId = residenteId;
  el('inp-retira').value = '';
  el('modal-alert').classList.remove('show');
  el('modal-entrega').classList.add('open');
  el('inp-retira').focus();
}

function closeModal() {
  el('modal-entrega').classList.remove('open');
  _entregaId = null;
}

async function confirmarEntrega() {
  const nombre_retira = el('inp-retira').value.trim();
  if (!nombre_retira) {
    showError('modal-alert', 'Ingrese el nombre de quien retira.');
    return;
  }

  const btn = el('btn-confirmar-entrega');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';

  try {
    await fetchAPI('PATCH', `/api/encomiendas/${_entregaId}/entregar`, {
      nombre_retira,
      id_turno: session.id_turno,
      id_residente: _entregaResidenteId
    });
    closeModal();
    showSuccess('main-success', '✅ Entrega registrada correctamente.');
    await loadCounters();
    buscarEncomiendas();
  } catch (err) {
    showError('modal-alert', err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '✅ Confirmar Entrega';
  }
}

// Close modal on overlay click
document.addEventListener('click', e => {
  if (e.target.id === 'modal-entrega') closeModal();
});
