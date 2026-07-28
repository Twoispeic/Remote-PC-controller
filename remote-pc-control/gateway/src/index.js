const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { v4: uuidv4 } = require('uuid');

const PORT = process.env.PORT || 8080;
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.use(express.static(path.join(__dirname, '../../web')));

/** @type {Map<string, { ws: import('ws').WebSocket, hostname: string, os: string }>} */
const agents = new Map();

/** @type {Set<import('ws').WebSocket>} */
const controllers = new Set();

function send(ws, message) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function broadcastAgents() {
  const list = [...agents.entries()].map(([id, agent]) => ({
    id,
    hostname: agent.hostname,
    os: agent.os,
  }));

  for (const controller of controllers) {
    send(controller, { type: 'agents', agents: list });
  }
}

wss.on('connection', (ws) => {
  ws.clientId = uuidv4();
  ws.role = null;

  ws.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: 'error', error: 'Invalid JSON' });
      return;
    }

    switch (message.type) {
      case 'register': {
        if (message.role === 'agent') {
          ws.role = 'agent';
          ws.agentId = message.agentId || uuidv4();
          agents.set(ws.agentId, {
            ws,
            hostname: message.hostname || 'unknown',
            os: message.os || 'unknown',
          });
          send(ws, { type: 'registered', agentId: ws.agentId, role: 'agent' });
          broadcastAgents();
        } else if (message.role === 'controller') {
          ws.role = 'controller';
          controllers.add(ws);
          send(ws, { type: 'registered', role: 'controller' });
          broadcastAgents();
        } else {
          send(ws, { type: 'error', error: 'Unknown role' });
        }
        break;
      }

      case 'command': {
        if (ws.role !== 'controller') {
          send(ws, { type: 'error', error: 'Only controllers can send commands' });
          return;
        }
        const agent = agents.get(message.agentId);
        if (!agent) {
          send(ws, {
            type: 'response',
            requestId: message.requestId,
            success: false,
            error: 'Agent not found',
          });
          return;
        }
        send(agent.ws, {
          type: 'command',
          requestId: message.requestId,
          action: message.action,
          payload: message.payload || {},
          controllerId: ws.clientId,
        });
        break;
      }

      case 'response':
      case 'event': {
        if (ws.role !== 'agent') {
          send(ws, { type: 'error', error: 'Only agents can send responses/events' });
          return;
        }
        for (const controller of controllers) {
          send(controller, {
            ...message,
            agentId: ws.agentId,
          });
        }
        break;
      }

      default:
        send(ws, { type: 'error', error: `Unknown message type: ${message.type}` });
    }
  });

  ws.on('close', () => {
    if (ws.role === 'agent' && ws.agentId) {
      agents.delete(ws.agentId);
      broadcastAgents();
    } else if (ws.role === 'controller') {
      controllers.delete(ws);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Gateway running at http://localhost:${PORT}`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws`);
});
