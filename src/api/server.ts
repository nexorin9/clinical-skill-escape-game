import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import { initDatabase, getOne, getAll } from '../db/database.js';
import { CaseParser, createSampleCases, saveSampleCases } from '../engine/case-parser.js';
import { GameEngine, GameState } from '../engine/game-engine.js';
import { ReviewGenerator } from '../engine/review.js';
import { wsManager, setupWebSocket, addWebSocketRoutes } from './websocket.js';

const app = express();
const PORT = 3000;
const WS_PORT = 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from public directory
app.use(express.static(path.join(process.cwd(), 'public')));

// Initialize components
let caseParser: CaseParser;
let gameEngine: GameEngine;
let reviewGenerator: ReviewGenerator;

// Error handling middleware
function errorHandler(err: Error, req: Request, res: Response, next: NextFunction) {
  console.error('API Error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
}

// Route: GET /api/cases - List all cases
app.get('/api/cases', async (req: Request, res: Response) => {
  try {
    // First try to load from database
    const dbCases = getAll<any>('SELECT id, title, category, difficulty, description FROM cases');

    if (dbCases.length > 0) {
      const caseList = dbCases.map(c => ({
        id: c.id,
        title: c.title,
        category: c.category,
        difficulty: c.difficulty,
        description: c.description
      }));
      res.json({ cases: caseList, total: caseList.length });
    } else {
      // Load sample cases if database is empty
      const casesDir = path.join(process.cwd(), 'cases');
      const samples = createSampleCases();

      // Save sample cases to files
      saveSampleCases(casesDir);

      // Also save to database
      for (const [name, data] of Object.entries(samples)) {
        const caseData = data as any;
        const caseObj = caseParser.parseCaseFromJSON(caseData);
        if (caseObj.success && caseObj.caseData) {
          // This would be better handled by a proper case loading function
        }
      }

      // Return built-in cases
      const caseList = Object.values(samples).map((c: any) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        difficulty: c.difficulty,
        description: c.description
      }));
      res.json({ cases: caseList, total: caseList.length, source: 'built-in' });
    }
  } catch (err) {
    const error = err as Error;
    res.status(500).json({ error: error.message });
  }
});

// Route: GET /api/cases/:id - Get case details
app.get('/api/cases/:id', async (req: Request, res: Response) => {
  try {
    const caseId = req.params.id;

    // Try database first
    const caseRow = getOne<any>('SELECT * FROM cases WHERE id = ?', [caseId]);

    if (caseRow) {
      try {
        const nodes = JSON.parse(caseRow.nodes);
        res.json({
          case: {
            id: caseRow.id,
            title: caseRow.title,
            category: caseRow.category,
            difficulty: caseRow.difficulty,
            description: caseRow.description,
            nodes
          }
        });
        return;
      } catch {
        res.status(500).json({ error: 'Failed to parse case data' });
        return;
      }
    }

    // Try loading from file
    const caseFilePath = path.join(process.cwd(), 'cases', `${caseId}.json`);
    const parseResult = caseParser.parseCaseFromFile(caseFilePath);

    if (parseResult.success && parseResult.caseData) {
      res.json({ case: parseResult.caseData });
    } else {
      res.status(404).json({ error: 'Case not found', details: parseResult.error });
    }
  } catch (err) {
    const error = err as Error;
    res.status(500).json({ error: error.message });
  }
});

// Route: POST /api/games - Create new game session
app.post('/api/games', async (req: Request, res: Response) => {
  try {
    const { playerId, caseId, difficulty } = req.body;

    if (!playerId || !caseId) {
      res.status(400).json({ error: 'playerId and caseId are required' });
      return;
    }

    // Initialize game engine if needed
    if (!gameEngine.getCurrentState()) {
      await gameEngine.initialize();
    }

    // Start game
    const state = await gameEngine.startGame(playerId, caseId, difficulty || 'normal');

    // Broadcast game state to session subscribers
    wsManager.sendGameState(state.sessionId, state);

    res.status(201).json({
      state: {
        sessionId: state.sessionId,
        playerId: state.playerId,
        caseId: state.caseId,
        currentNodeId: state.currentNodeId,
        state: state.state,
        score: state.score,
        difficulty: state.difficulty,
        decisionHistory: state.decisionHistory,
        hintsUsed: state.hintsUsed,
        timeSpent: state.timeSpent
      },
      message: 'Game session created successfully'
    });
  } catch (err) {
    const error = err as Error;
    res.status(500).json({ error: error.message });
  }
});

// Route: GET /api/games/:id - Get game state
app.get('/api/games/:id', async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;

    // Try to load the game state
    const state = await gameEngine.loadGame(sessionId);

    if (!state) {
      res.status(404).json({ error: 'Game session not found' });
      return;
    }

    res.json({
      state: {
        sessionId: state.sessionId,
        playerId: state.playerId,
        caseId: state.caseId,
        currentNodeId: state.currentNodeId,
        state: state.state,
        score: state.score,
        difficulty: state.difficulty,
        decisionHistory: state.decisionHistory,
        hintsUsed: state.hintsUsed,
        timeSpent: state.timeSpent
      }
    });
  } catch (err) {
    const error = err as Error;
    res.status(500).json({ error: error.message });
  }
});

// Route: POST /api/games/:id/decisions - Submit decision
app.post('/api/games/:id/decisions', async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const { decision, timeSpent } = req.body;

    if (!decision) {
      res.status(400).json({ error: 'decision is required' });
      return;
    }

    // Load the game first
    const loaded = await gameEngine.loadGame(sessionId);
    if (!loaded) {
      res.status(404).json({ error: 'Game session not found' });
      return;
    }

    const result = await gameEngine.makeDecision(decision);

    if (!result) {
      res.status(400).json({ error: 'Failed to process decision' });
      return;
    }

    // Broadcast decision result
    wsManager.sendDecisionResult(sessionId, result);

    // Broadcast updated game state
    const currentState = gameEngine.getCurrentState();
    if (currentState) {
      wsManager.sendGameState(sessionId, currentState);
    }

    // Broadcast score update if score changed
    if (result.scoreChange !== undefined) {
      const currentScore = gameEngine.getCurrentState()?.score || 0;
      wsManager.sendScoreUpdate(sessionId, currentScore, result.scoreChange);
    }

    res.json({ result });
  } catch (err) {
    const error = err as Error;
    res.status(500).json({ error: error.message });
  }
});

// Route: GET /api/games/:id/review - Get review report
app.get('/api/games/:id/review', async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const report = reviewGenerator.generateReview(sessionId);

    if (!report) {
      res.status(404).json({ error: 'Review not found or game not completed' });
      return;
    }

    res.json({ report });
  } catch (err) {
    const error = err as Error;
    res.status(500).json({ error: error.message });
  }
});

// Health check
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    websocket: {
      port: WS_PORT,
      clients: wsManager.getClientCount()
    }
  });
});

// WebSocket status endpoint
app.get('/ws/status', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    clients: wsManager.getClientCount(),
    port: WS_PORT
  });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Apply error handler
app.use(errorHandler);

// Initialize app and start server
async function initializeApp() {
  try {
    await initDatabase();
    caseParser = new CaseParser();
    gameEngine = new GameEngine();
    reviewGenerator = new ReviewGenerator();

    // Initialize WebSocket server
    setupWebSocket(app, WS_PORT);
    console.log(`WebSocket server running on ws://localhost:${WS_PORT}`);

    // Ensure cases directory exists with sample cases
    const casesDir = path.join(process.cwd(), 'cases');
    const fs = await import('fs');
    if (!fs.existsSync(casesDir)) {
      fs.mkdirSync(casesDir, { recursive: true });
      saveSampleCases(casesDir);
      console.log('Sample cases saved to:', casesDir);
    }

    console.log('Clinical Skill Escape Game API server initialized');
  } catch (err) {
    console.error('Initialization error:', err);
    throw err;
  }
}

async function startServer() {
  try {
    await initializeApp();
    app.listen(PORT, () => {
      console.log(`\nClinical Skill Escape Game API server running on http://localhost:${PORT}`);
      console.log('\nAvailable endpoints:');
      console.log('  GET  /api/cases           - List all cases');
      console.log('  GET  /api/cases/:id        - Get case details');
      console.log('  POST /api/games           - Create new game session');
      console.log('  GET  /api/games/:id       - Get game state');
      console.log('  POST /api/games/:id/decisions - Submit decision');
      console.log('  GET  /api/games/:id/review - Get review report');
      console.log('  GET  /api/health          - Health check');
      console.log('  GET  /ws/status           - WebSocket status\n');
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();

export { app };