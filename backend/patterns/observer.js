/**
 * Observer para eventos de encomiendas.
 * Propósito: desacopla la recepción de los avisos y la auditoría.
 * Si se elimina: registrar una encomienda dejaría de generar historial y notificación.
 */

class EncomiendaSubject {
  constructor() { this.observers = new Set(); }
  attach(observer) { this.observers.add(observer); }
  detach(observer) { this.observers.delete(observer); }
  notify(event) { return [...this.observers].map(observer => observer.update(event)); }
}

class NotificationObserver {
  constructor(db, strategyResolver) { this.db = db; this.strategyResolver = strategyResolver; }

  update(event) {
    const strategy = this.strategyResolver(event.medio);
    let data = strategy.send(event);
    if (data.resultado === 'No configurada') {
      data = { medio: 'interna', resultado: 'Enviada', contenido: `Aviso interno: ${data.contenido}` };
    }
    this.db.prepare(`
      INSERT INTO NOTIFICACION (id_encomienda, id_residente, medio, resultado, contenido, fecha)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(event.encomienda.id_encomienda, event.residente.id_residente || null, data.medio, data.resultado, data.contenido, new Date().toISOString());
    return data;
  }
}

class AuditObserver {
  constructor(db) { this.db = db; }

  update(event) {
    this.db.prepare(`
      INSERT INTO AUDITORIA (id_usuario, id_turno, accion, detalle, fecha)
      VALUES (?, ?, ?, ?, ?)
    `).run(event.userId, event.turnoId || null, event.accion || 'REGISTRO_ENCOMIENDA', JSON.stringify({ id_encomienda: event.encomienda.id_encomienda }), new Date().toISOString());
    return { accion: event.accion || 'REGISTRO_ENCOMIENDA' };
  }
}

module.exports = { EncomiendaSubject, NotificationObserver, AuditObserver };
