/**
 * Lógica del portal de residente: datos propios, notificaciones y mensajería.
 * Si se elimina: el residente solo vería el HTML, sin cargar información ni enviar mensajes.
 */
let residentSession;

document.addEventListener('DOMContentLoaded', async () => {
  residentSession = requireSession('Residente');
  if (!residentSession) return;
  document.getElementById('hdr-name').textContent = residentSession.nombre;
  await Promise.all([loadEncomiendas(), loadPerfil(), loadNotificaciones(), loadConversaciones()]);
  document.getElementById('form-mensaje').addEventListener('submit', sendMessage);
});

function showSection(name) {
  ['resumen', 'notificaciones', 'mensajes', 'perfil'].forEach(section => {
    document.getElementById(`section-${section}`).style.display = section === name ? '' : 'none';
    document.getElementById(`nav-${section}`)?.classList.toggle('active', section === name);
  });
  if (name === 'notificaciones') loadNotificaciones();
  if (name === 'mensajes') loadConversaciones();
}

async function loadEncomiendas() {
  const list = await fetchAPI('GET', '/api/residente/encomiendas');
  const select = document.getElementById('msg-encomienda');
  select.innerHTML = '<option value="">Consulta general</option>';
  list.forEach(e => { const option = document.createElement('option'); option.value = e.id_encomienda; option.textContent = `#${e.id_encomienda} — ${e.tipo} — ${e.estado}`; select.appendChild(option); });
  document.getElementById('tbody-encomiendas').innerHTML = list.length ? list.map(e => `<tr><td>${formatDate(e.fecha_recepcion)}</td><td>${escapeHtml(e.tipo)} (${escapeHtml(e.tamano)})</td><td>${escapeHtml(e.departamento)}</td><td>${statusBadge(e.estado)}</td><td>${escapeHtml(e.nombre_conserje || '—')}</td><td>${escapeHtml(e.observacion || '—')}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-state">No tienes encomiendas registradas</td></tr>';
}

async function loadPerfil() {
  const p = await fetchAPI('GET', '/api/residente/me');
  document.getElementById('perfil-data').innerHTML = `<p><strong>Nombre:</strong> ${escapeHtml(p.nombre)} ${escapeHtml(p.apellidos || '')}</p><p><strong>Departamento:</strong> ${escapeHtml(p.departamento)} (piso ${escapeHtml(p.piso)})</p><p><strong>RUT:</strong> ${escapeHtml(p.rut || '—')}</p><p><strong>Teléfono:</strong> ${escapeHtml(p.telefono || '—')}</p><p><strong>Correo:</strong> ${escapeHtml(p.correo || '—')}</p><p><strong>Medio preferido:</strong> ${escapeHtml(p.medio_preferido)}</p>`;
}

async function loadNotificaciones() {
  const list = await fetchAPI('GET', '/api/residente/notificaciones');
  document.getElementById('notificaciones-list').innerHTML = list.length ? list.map(n => `<div class="card"><div class="card-header"><strong>${n.leida ? 'Leída' : 'Nueva'} — ${formatDate(n.fecha)}</strong>${n.leida ? '' : `<button class="btn btn-admin btn-sm" onclick="markRead(${Number(n.id_notificacion)})">Marcar como leída</button>`}</div><p>${escapeHtml(n.contenido || 'Notificación de encomienda')}</p><small>Resultado: ${escapeHtml(n.resultado)} | Medio: ${escapeHtml(n.medio)}</small></div>`).join('') : '<div class="empty-state">No tienes notificaciones</div>';
}

async function markRead(id) { await fetchAPI('PATCH', `/api/residente/notificaciones/${id}/leer`); await loadNotificaciones(); }

async function loadConversaciones() {
  const list = await fetchAPI('GET', '/api/conversaciones');
  const container = document.getElementById('conversaciones-list');
  if (!list.length) { container.innerHTML = '<div class="empty-state">Aún no hay conversaciones</div>'; return; }
  const blocks = [];
  for (const c of list) {
    const messages = await fetchAPI('GET', `/api/conversaciones/${c.id_conversacion}/mensajes`);
    blocks.push(`<div class="card"><div class="card-header"><strong>Conversación #${Number(c.id_conversacion)}</strong></div>${messages.map(m => `<p><strong>${escapeHtml(m.nombre_remitente)}:</strong> ${escapeHtml(m.contenido)}<br><small>${formatDate(m.fecha)}</small></p>`).join('')}<form onsubmit="replyMessage(event, ${Number(c.id_conversacion)})"><div class="d-flex gap-1"><input class="form-control" name="contenido" maxlength="1000" required placeholder="Responder…"><button class="btn btn-admin btn-sm">Enviar</button></div></form></div>`);
  }
  container.innerHTML = blocks.join('');
}

async function sendMessage(event) {
  event.preventDefault();
  const contenido = document.getElementById('msg-contenido').value.trim();
  const id_encomienda = document.getElementById('msg-encomienda').value || null;
  await fetchAPI('POST', '/api/conversaciones', { contenido, id_encomienda: id_encomienda ? Number(id_encomienda) : null });
  event.target.reset(); showSuccess('main-success', 'Mensaje enviado a conserjería.'); await loadConversaciones();
}

async function replyMessage(event, id) { event.preventDefault(); const contenido = new FormData(event.target).get('contenido'); await fetchAPI('POST', `/api/conversaciones/${id}/mensajes`, { contenido }); event.target.reset(); await loadConversaciones(); }
