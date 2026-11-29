const clients = new Map();

function subscribe(res, principal) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  clients.set(id, { res, principal });
  return () => clients.delete(id);
}

function writeEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function broadcastToCitizen(citizenId, event, data) {
  for (const client of clients.values()) {
    if (client.principal.kind === 'citizen' && client.principal.id === citizenId) {
      writeEvent(client.res, event, data);
    }
  }
}

function broadcastToOperators(event, data) {
  for (const client of clients.values()) {
    if (client.principal.kind === 'operator') {
      writeEvent(client.res, event, data);
    }
  }
}

function heartbeat() {
  for (const client of clients.values()) {
    try {
      client.res.write(': heartbeat\n\n');
    } catch {
      // The connection close handler removes stale clients.
    }
  }
}

setInterval(heartbeat, 25000).unref();

module.exports = { subscribe, broadcastToCitizen, broadcastToOperators };
