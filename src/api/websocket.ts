import { WebSocketServer, WebSocket } from 'ws';
import { EventEmitter } from 'events';
import express from 'express';

export interface GameEvent {
  type: 'TICK' | 'CARD_DRAWN' | 'SCORE_UPDATE' | 'GAME_STATE' | 'TIME_UP' | 'NARRATIVE' | 'DECISION_RESULT';
  payload: any;
  timestamp: number;
}

export interface WSClient {
  id: string;
  ws: WebSocket;
  sessionId?: string;
}

export class WebSocketManager extends EventEmitter {
  private wss: WebSocketServer | null = null;
  private clients: Map<string, WSClient> = new Map();
  private sessionClients: Map<string, Set<string>> = new Map();

  getWSS(): WebSocketServer | null {
    return this.wss;
  }

  constructor() {
    super();
  }

  initialize(port: number = 3001): void {
    if (this.wss) {
      console.log('WebSocket server already initialized');
      return;
    }

    this.wss = new WebSocketServer({ port });
    console.log(`WebSocket server running on ws://localhost:${port}`);

    this.wss.on('connection', (ws: WebSocket) => {
      const clientId = this.generateClientId();
      const client: WSClient = { id: clientId, ws };
      this.clients.set(clientId, client);

      console.log(`Client connected: ${clientId}`);

      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleMessage(clientId, message);
        } catch (err) {
          console.error('Failed to parse WebSocket message:', err);
        }
      });

      ws.on('close', () => {
        this.handleDisconnect(clientId);
      });

      ws.on('error', (err) => {
        console.error(`WebSocket error for client ${clientId}:`, err);
      });

      // Send welcome message
      ws.send(JSON.stringify({
        type: 'CONNECTED',
        payload: { clientId }
      }));
    });

    this.wss.on('error', (err) => {
      console.error('WebSocket server error:', err);
    });
  }

  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private handleMessage(clientId: string, message: any): void {
    const { action, sessionId, payload } = message;

    switch (action) {
      case 'SUBSCRIBE':
        this.subscribeToSession(clientId, sessionId);
        break;
      case 'UNSUBSCRIBE':
        this.unsubscribeFromSession(clientId, sessionId);
        break;
      case 'PING':
        this.sendToClient(clientId, { type: 'PONG', payload: { timestamp: Date.now() } });
        break;
      default:
        this.emit('message', { clientId, action, payload });
    }
  }

  private subscribeToSession(clientId: string, sessionId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.sessionId = sessionId;

    if (!this.sessionClients.has(sessionId)) {
      this.sessionClients.set(sessionId, new Set());
    }
    this.sessionClients.get(sessionId)!.add(clientId);

    this.sendToClient(clientId, {
      type: 'SUBSCRIBED',
      payload: { sessionId, message: `Subscribed to session ${sessionId}` }
    });

    console.log(`Client ${clientId} subscribed to session ${sessionId}`);
  }

  private unsubscribeFromSession(clientId: string, sessionId: string): void {
    const sessionClients = this.sessionClients.get(sessionId);
    if (sessionClients) {
      sessionClients.delete(clientId);
    }

    const client = this.clients.get(clientId);
    if (client) {
      client.sessionId = undefined;
    }
  }

  private handleDisconnect(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client?.sessionId) {
      const sessionClients = this.sessionClients.get(client.sessionId);
      if (sessionClients) {
        sessionClients.delete(clientId);
      }
    }

    this.clients.delete(clientId);
    console.log(`Client disconnected: ${clientId}`);
  }

  private sendToClient(clientId: string, data: any): void {
    const client = this.clients.get(clientId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(data));
    }
  }

  broadcast(event: GameEvent): void {
    const message = JSON.stringify(event);

    this.clients.forEach((client) => {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(message);
      }
    });
  }

  broadcastToSession(sessionId: string, event: GameEvent): void {
    const sessionClients = this.sessionClients.get(sessionId);
    if (!sessionClients) return;

    const message = JSON.stringify(event);

    sessionClients.forEach((clientId) => {
      const client = this.clients.get(clientId);
      if (client && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(message);
      }
    });
  }

  sendTimerTick(sessionId: string, remainingTime: number): void {
    this.broadcastToSession(sessionId, {
      type: 'TICK',
      payload: { remainingTime, sessionId },
      timestamp: Date.now()
    });
  }

  sendCardDrawn(sessionId: string, card: any): void {
    this.broadcastToSession(sessionId, {
      type: 'CARD_DRAWN',
      payload: { card, sessionId },
      timestamp: Date.now()
    });
  }

  sendScoreUpdate(sessionId: string, score: number, delta: number): void {
    this.broadcastToSession(sessionId, {
      type: 'SCORE_UPDATE',
      payload: { score, delta, sessionId },
      timestamp: Date.now()
    });
  }

  sendGameState(sessionId: string, state: any): void {
    this.broadcastToSession(sessionId, {
      type: 'GAME_STATE',
      payload: { state, sessionId },
      timestamp: Date.now()
    });
  }

  sendTimeUp(sessionId: string): void {
    this.broadcastToSession(sessionId, {
      type: 'TIME_UP',
      payload: { sessionId, message: 'Time is up!' },
      timestamp: Date.now()
    });
  }

  sendNarrative(sessionId: string, text: string): void {
    this.broadcastToSession(sessionId, {
      type: 'NARRATIVE',
      payload: { text, sessionId },
      timestamp: Date.now()
    });
  }

  sendDecisionResult(sessionId: string, result: any): void {
    this.broadcastToSession(sessionId, {
      type: 'DECISION_RESULT',
      payload: { result, sessionId },
      timestamp: Date.now()
    });
  }

  getClientCount(): number {
    return this.clients.size;
  }

  close(): void {
    if (this.wss) {
      this.clients.forEach((client) => {
        client.ws.close();
      });
      this.wss.close();
      this.wss = null;
      this.clients.clear();
      this.sessionClients.clear();
      console.log('WebSocket server closed');
    }
  }
}

// Global WebSocket manager instance
export const wsManager = new WebSocketManager();

// Helper function to integrate with Express
export function setupWebSocket(app: express.Application, wsPort: number = 3001): WebSocketServer {
  wsManager.initialize(wsPort);
  return wsManager.getWSS()!;
}

// Express route for WebSocket status
export function addWebSocketRoutes(app: express.Application): void {
  app.get('/ws/status', (req, res) => {
    res.json({
      status: 'ok',
      clients: wsManager.getClientCount(),
      port: 3001
    });
  });
}