/**
 * Strategy de notificaciones.
 * Cada estrategia construye una notificación con el resultado real del canal.
 * La notificación interna es la única que se marca como enviada por el sistema.
 */

class InternalNotificationStrategy {
  send({ residente, encomienda }) {
    return {
      medio: 'interna',
      resultado: 'Enviada',
      contenido: `Hola ${residente.nombre}, tienes una encomienda (${encomienda.tipo} - ${encomienda.tamano}) disponible en conserjería.`,
    };
  }
}

class ExternalNotificationStrategy {
  constructor(medio) {
    this.medio = medio;
  }

  send() {
    return {
      medio: this.medio,
      resultado: 'No configurada',
      contenido: `El canal ${this.medio} no está configurado en esta instalación.`,
    };
  }
}

const strategies = {
  interna: new InternalNotificationStrategy(),
  mensaje: new ExternalNotificationStrategy('mensaje'),
  WhatsApp: new ExternalNotificationStrategy('WhatsApp'),
  llamada: new ExternalNotificationStrategy('llamada'),
  correo: new ExternalNotificationStrategy('correo'),
};

function getNotificationStrategy(medio) {
  return strategies[medio] || strategies.interna;
}

module.exports = { InternalNotificationStrategy, ExternalNotificationStrategy, getNotificationStrategy };
