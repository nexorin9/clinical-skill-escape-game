import { EventEmitter } from 'events';
import { CaseData, DecisionTreeNode } from './case-parser';
import { initDatabase, saveDatabase, getOne, getAll, runQuery } from '../db/database';

// Game state enum
export enum GameState {
  WAITING_START = 'waiting',
  PLAYING = 'playing',
  PAUSED = 'paused',
  GAME_OVER = 'game_over'
}

// Event types for the game engine
export enum GameEventType {
  GAME_STARTED = 'game_started',
  NODE_ENTERED = 'node_entered',
  DECISION_MADE = 'decision_made',
  TIME_UP = 'time_up',
  GAME_PAUSED = 'game_paused',
  GAME_RESUMED = 'game_resumed',
  GAME_ENDED = 'game_ended',
  SCORE_UPDATED = 'score_updated',
  TICK = 'tick'
}

// Interface for game state
export interface GameEngineState {
  sessionId: string;
  playerId: string;
  caseId: string;
  currentNodeId: string;
  state: GameState;
  score: number;
  startTime: string;
  endTime?: string;
  difficulty: 'easy' | 'normal' | 'hard';
  decisionHistory: DecisionRecord[];
  hintsUsed: number;
  timeSpent: number;
}

// Decision record for history
export interface DecisionRecord {
  nodeId: string;
  optionId: string;
  isCorrect: boolean;
  scoreChange: number;
  timeSpent: number;
  timestamp: string;
}

// Interface for decision result
export interface DecisionResult {
  isCorrect: boolean;
  feedback: string;
  scoreChange: number;
  nextNodeId?: string;
  isEndNode: boolean;
}

// Interface for game over result
export interface GameOverResult {
  totalScore: number;
  totalTime: number;
  decisionCount: number;
  correctCount: number;
  grade: string;
  timeBonus: number;
  accuracyBonus: number;
}

// Game Engine class
export class GameEngine extends EventEmitter {
  private currentState: GameEngineState | null = null;
  private caseData: CaseData | null = null;
  private tickInterval: NodeJS.Timeout | null = null;
  private remainingTime: number = 0;
  private nodeStartTime: number = 0;

  constructor() {
    super();
  }

  // Initialize engine with database
  async initialize(): Promise<void> {
    await initDatabase();
  }

  // Get current game state
  getCurrentState(): GameEngineState | null {
    return this.currentState;
  }

  // Get current node
  getCurrentNode(): DecisionTreeNode | null {
    if (!this.currentState || !this.caseData) return null;
    return this.caseData.nodes.find(n => n.id === this.currentState!.currentNodeId) || null;
  }

  // Start a new game
  async startGame(playerId: string, caseId: string, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): Promise<GameEngineState> {
    // Load case data
    const caseResult = await this.loadCase(caseId);
    if (!caseResult.success || !caseResult.caseData) {
      throw new Error(`Failed to load case: ${caseResult.error}`);
    }
    this.caseData = caseResult.caseData;

    // Create session in database
    const sessionId = `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = new Date().toISOString();

    runQuery(
      `INSERT INTO game_sessions (id, player_id, case_id, status, current_node_id, score, start_time, difficulty, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sessionId, playerId, caseId, GameState.WAITING_START, this.caseData.rootNodeId, 0, startTime, difficulty, startTime]
    );

    // Calculate time limit based on difficulty
    const rootNode = this.caseData.nodes.find(n => n.id === this.caseData!.rootNodeId);
    const timeLimit = this.adjustTimeLimit(rootNode?.timeLimit || 60, difficulty);

    // Initialize game state
    this.currentState = {
      sessionId,
      playerId,
      caseId,
      currentNodeId: this.caseData.rootNodeId,
      state: GameState.WAITING_START,
      score: 0,
      startTime,
      difficulty,
      decisionHistory: [],
      hintsUsed: 0,
      timeSpent: 0
    };

    this.remainingTime = timeLimit;
    this.nodeStartTime = Date.now();

    // Update session status to playing
    runQuery(
      `UPDATE game_sessions SET status = ? WHERE id = ?`,
      [GameState.PLAYING, sessionId]
    );
    this.currentState.state = GameState.PLAYING;

    // Record game start event
    await this.recordEvent(GameEventType.GAME_STARTED, { nodeId: this.caseData.rootNodeId });

    // Emit game started event
    this.emit(GameEventType.GAME_STARTED, {
      sessionId,
      playerId,
      caseId,
      difficulty
    });

    // Start tick timer
    this.startTickTimer();

    return this.currentState;
  }

  // Pause the game
  pauseGame(): GameEngineState | null {
    if (!this.currentState || this.currentState.state !== GameState.PLAYING) {
      return null;
    }

    // Stop tick timer
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }

    // Update state
    this.currentState.state = GameState.PAUSED;
    this.currentState.timeSpent += Math.floor((Date.now() - this.nodeStartTime) / 1000);

    // Update database
    runQuery(
      `UPDATE game_sessions SET status = ?, checkpoint = ? WHERE id = ?`,
      [GameState.PAUSED, JSON.stringify(this.getCheckpoint()), this.currentState.sessionId]
    );

    // Record event
    this.recordEvent(GameEventType.GAME_PAUSED, { nodeId: this.currentState.currentNodeId });

    this.emit(GameEventType.GAME_PAUSED, { sessionId: this.currentState.sessionId });

    return this.currentState;
  }

  // Resume the game
  resumeGame(): GameEngineState | null {
    if (!this.currentState || this.currentState.state !== GameState.PAUSED) {
      return null;
    }

    // Update state
    this.currentState.state = GameState.PLAYING;
    this.nodeStartTime = Date.now();

    // Get current node for time remaining
    const currentNode = this.getCurrentNode();
    if (currentNode) {
      this.remainingTime = currentNode.timeLimit;
    }

    // Update database
    runQuery(
      `UPDATE game_sessions SET status = ? WHERE id = ?`,
      [GameState.PLAYING, this.currentState.sessionId]
    );

    // Record event
    this.recordEvent(GameEventType.GAME_RESUMED, { nodeId: this.currentState.currentNodeId });

    this.emit(GameEventType.GAME_RESUMED, { sessionId: this.currentState.sessionId });

    // Restart tick timer
    this.startTickTimer();

    return this.currentState;
  }

  // Make a decision
  async makeDecision(optionId: string): Promise<DecisionResult | null> {
    if (!this.currentState || this.currentState.state !== GameState.PLAYING) {
      return null;
    }

    const currentNode = this.getCurrentNode();
    if (!currentNode) {
      return null;
    }

    // Find the selected option
    const selectedOption = currentNode.options.find(o => o.id === optionId);
    if (!selectedOption) {
      return null;
    }

    // Calculate time spent on this node
    const timeSpent = Math.floor((Date.now() - this.nodeStartTime) / 1000);
    this.currentState.timeSpent += timeSpent;

    // Determine if decision is correct
    const isCorrect = selectedOption.isCorrect;
    const scoreChange = isCorrect ? currentNode.score + selectedOption.scoreModifier : selectedOption.scoreModifier;

    // Update score
    this.currentState.score = Math.max(0, this.currentState.score + scoreChange);

    // Record decision in history
    const decisionRecord: DecisionRecord = {
      nodeId: currentNode.id,
      optionId,
      isCorrect,
      scoreChange,
      timeSpent,
      timestamp: new Date().toISOString()
    };
    this.currentState.decisionHistory.push(decisionRecord);

    // Determine next node
    let nextNodeId: string | undefined;
    let isEndNode = currentNode.isEndNode;

    if (!isEndNode) {
      nextNodeId = selectedOption.nextNodeId || (currentNode.nextNodes.length > 0 ? currentNode.nextNodes[0] : undefined);

      // If no nextNodeId from option, check narrative or end node
      if (!nextNodeId && currentNode.nextNodes.length > 0) {
        nextNodeId = currentNode.nextNodes[0];
      }
    }

    // Record decision event
    await this.recordEvent(GameEventType.DECISION_MADE, {
      nodeId: currentNode.id,
      optionId,
      isCorrect,
      scoreChange
    });

    // Emit decision made event
    this.emit(GameEventType.DECISION_MADE, {
      sessionId: this.currentState.sessionId,
      nodeId: currentNode.id,
      optionId,
      isCorrect,
      scoreChange,
      feedback: selectedOption.feedback
    });

    // Update current node
    if (nextNodeId && !isEndNode) {
      this.currentState.currentNodeId = nextNodeId;

      // Record node entered event
      await this.recordEvent(GameEventType.NODE_ENTERED, { nodeId: nextNodeId });

      // Update database
      runQuery(
        `UPDATE game_sessions SET current_node_id = ?, score = ? WHERE id = ?`,
        [nextNodeId, this.currentState.score, this.currentState.sessionId]
      );

      // Start new node timer
      const nextNode = this.caseData?.nodes.find(n => n.id === nextNodeId);
      if (nextNode) {
        this.remainingTime = this.adjustTimeLimit(nextNode.timeLimit, this.currentState.difficulty);
      }
      this.nodeStartTime = Date.now();

      // Emit node entered event
      this.emit(GameEventType.NODE_ENTERED, {
        sessionId: this.currentState.sessionId,
        nodeId: nextNodeId,
        narrative: nextNode?.narrative
      });
    } else {
      // End of game - convert GameOverResult to DecisionResult for return type compatibility
      const gameResult = await this.endGame();
      if (gameResult) {
        return {
          isCorrect: gameResult.correctCount >= gameResult.decisionCount * 0.6,
          feedback: `游戏结束！最终得分：${gameResult.totalScore}，等级：${gameResult.grade}`,
          scoreChange: gameResult.totalScore - this.currentState.score,
          nextNodeId: undefined,
          isEndNode: true
        };
      }
      return null;
    }

    return {
      isCorrect,
      feedback: selectedOption.feedback,
      scoreChange,
      nextNodeId,
      isEndNode
    };
  }

  // End the game
  async endGame(): Promise<GameOverResult | null> {
    if (!this.currentState) {
      return null;
    }

    // Stop tick timer
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }

    // Calculate final stats
    const totalTime = Math.floor((Date.now() - new Date(this.currentState.startTime).getTime()) / 1000);
    const decisionCount = this.currentState.decisionHistory.length;
    const correctCount = this.currentState.decisionHistory.filter(d => d.isCorrect).length;

    // Calculate grades
    const accuracy = decisionCount > 0 ? correctCount / decisionCount : 0;
    const grade = this.calculateGrade(accuracy, totalTime);

    // Calculate bonuses
    const timeBonus = this.calculateTimeBonus(totalTime);
    const accuracyBonus = this.calculateAccuracyBonus(accuracy);

    const finalScore = this.currentState.score + timeBonus + accuracyBonus;

    // Update state
    this.currentState.state = GameState.GAME_OVER;
    this.currentState.endTime = new Date().toISOString();

    // Update database
    runQuery(
      `UPDATE game_sessions SET status = ?, end_time = ?, score = ? WHERE id = ?`,
      [GameState.GAME_OVER, this.currentState.endTime, finalScore, this.currentState.sessionId]
    );

    // Save player score
    const scoreId = `score-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    runQuery(
      `INSERT INTO player_scores (id, player_id, session_id, case_id, total_score, time_spent, correct_decisions, total_decisions, grade, time_bonus, accuracy_bonus, hints_used, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [scoreId, this.currentState.playerId, this.currentState.sessionId, this.currentState.caseId, finalScore, totalTime, correctCount, decisionCount, grade, timeBonus, accuracyBonus, this.currentState.hintsUsed, new Date().toISOString()]
    );

    const result: GameOverResult = {
      totalScore: finalScore,
      totalTime,
      decisionCount,
      correctCount,
      grade,
      timeBonus,
      accuracyBonus
    };

    // Emit game ended event
    this.emit(GameEventType.GAME_ENDED, {
      sessionId: this.currentState.sessionId,
      ...result
    });

    return result;
  }

  // Handle time up
  async handleTimeUp(): Promise<void> {
    if (!this.currentState || this.currentState.state !== GameState.PLAYING) {
      return;
    }

    // Record time up event
    await this.recordEvent(GameEventType.TIME_UP, {
      nodeId: this.currentState.currentNodeId,
      scorePenalty: 10
    });

    // Apply time penalty
    this.currentState.score = Math.max(0, this.currentState.score - 10);

    // Emit time up event
    this.emit(GameEventType.TIME_UP, {
      sessionId: this.currentState.sessionId,
      nodeId: this.currentState.currentNodeId
    });

    // Move to next node or end game
    const currentNode = this.getCurrentNode();
    if (currentNode && currentNode.nextNodes.length > 0) {
      const nextNodeId = currentNode.nextNodes[0];
      this.currentState.currentNodeId = nextNodeId;

      // Record node entered event
      await this.recordEvent(GameEventType.NODE_ENTERED, { nodeId: nextNodeId });

      // Update database
      runQuery(
        `UPDATE game_sessions SET current_node_id = ?, score = ? WHERE id = ?`,
        [nextNodeId, this.currentState.score, this.currentState.sessionId]
      );

      // Start new node timer
      const nextNode = this.caseData?.nodes.find(n => n.id === nextNodeId);
      if (nextNode) {
        this.remainingTime = this.adjustTimeLimit(nextNode.timeLimit, this.currentState.difficulty);
      }
      this.nodeStartTime = Date.now();

      // Emit node entered event
      this.emit(GameEventType.NODE_ENTERED, {
        sessionId: this.currentState.sessionId,
        nodeId: nextNodeId
      });
    } else {
      // End game if no next node
      await this.endGame();
    }
  }

  // Get remaining time
  getRemainingTime(): number {
    if (this.currentState?.state === GameState.PAUSED) {
      return this.remainingTime;
    }
    if (!this.currentState || this.currentState.state !== GameState.PLAYING) {
      return 0;
    }
    const currentNode = this.getCurrentNode();
    if (!currentNode) return 0;
    const elapsed = Math.floor((Date.now() - this.nodeStartTime) / 1000);
    return Math.max(0, this.remainingTime - elapsed);
  }

  // Private methods
  private adjustTimeLimit(baseLimit: number, difficulty: 'easy' | 'normal' | 'hard'): number {
    switch (difficulty) {
      case 'easy':
        return Math.floor(baseLimit * 1.5);
      case 'hard':
        return Math.floor(baseLimit * 0.7);
      default:
        return baseLimit;
    }
  }

  private calculateGrade(accuracy: number, timeSpent: number): string {
    if (accuracy >= 0.9 && timeSpent < 300) return 'S';
    if (accuracy >= 0.8) return 'A';
    if (accuracy >= 0.7) return 'B';
    if (accuracy >= 0.6) return 'C';
    if (accuracy >= 0.5) return 'D';
    return 'F';
  }

  private calculateTimeBonus(totalTime: number): number {
    // Bonus for finishing quickly (under 5 minutes)
    if (totalTime < 300) {
      return Math.floor((300 - totalTime) / 10);
    }
    return 0;
  }

  private calculateAccuracyBonus(accuracy: number): number {
    return Math.floor(accuracy * 50);
  }

  private async loadCase(caseId: string): Promise<{ success: boolean; caseData?: CaseData; error?: string }> {
    const caseRow = getOne<any>(
      `SELECT * FROM cases WHERE id = ?`,
      [caseId]
    );

    if (caseRow) {
      try {
        const nodes = JSON.parse(caseRow.nodes);
        return {
          success: true,
          caseData: {
            id: caseRow.id,
            title: caseRow.title,
            category: caseRow.category,
            difficulty: caseRow.difficulty as 'easy' | 'normal' | 'hard',
            description: caseRow.description,
            nodes,
            rootNodeId: nodes[0]?.id || ''
          }
        };
      } catch {
        return { success: false, error: 'Failed to parse case data' };
      }
    }

    // Try to load from file
    const { CaseParser, createSampleCases } = await import('./case-parser');
    const parser = new CaseParser();

    // First try file in cases/
    const result = parser.parseCaseFromFile(`cases/${caseId}.json`);
    if (result.success && result.caseData) {
      return { success: true, caseData: result.caseData };
    }

    // Check built-in sample cases
    const samples = createSampleCases();
    const caseIdMap: Record<string, keyof typeof samples> = {
      'acute-abdomen': 'acuteAbdomen',
      'heart-attack': 'heartAttack',
      'pneumonia': 'pneumonia'
    };

    const sampleKey = caseIdMap[caseId];
    if (sampleKey && samples[sampleKey]) {
      const parseResult = parser.parseCaseFromJSON(samples[sampleKey]);
      if (parseResult.success && parseResult.caseData) {
        return { success: true, caseData: parseResult.caseData };
      }
    }

    return { success: false, error: `Case not found: ${caseId}` };
  }

  private async recordEvent(eventType: GameEventType, eventData: object): Promise<void> {
    if (!this.currentState) return;

    const eventId = `event-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const sequence = this.currentState.decisionHistory.length + 1;

    runQuery(
      `INSERT INTO game_events (id, session_id, node_id, event_type, event_data, timestamp, sequence)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [eventId, this.currentState.sessionId, this.currentState.currentNodeId, eventType, JSON.stringify(eventData), new Date().toISOString(), sequence]
    );
  }

  private getCheckpoint(): object {
    if (!this.currentState) return {};
    return {
      currentNodeId: this.currentState.currentNodeId,
      score: this.currentState.score,
      decisionHistory: this.currentState.decisionHistory,
      timeSpent: this.currentState.timeSpent
    };
  }

  private startTickTimer(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
    }

    this.tickInterval = setInterval(() => {
      if (!this.currentState || this.currentState.state !== GameState.PLAYING) {
        return;
      }

      const remaining = this.getRemainingTime();

      this.emit(GameEventType.TICK, {
        sessionId: this.currentState.sessionId,
        remaining
      });

      if (remaining <= 0) {
        this.handleTimeUp();
      }
    }, 1000);
  }

  // Load game from session
  async loadGame(sessionId: string): Promise<GameEngineState | null> {
    const session = getOne<any>(
      `SELECT * FROM game_sessions WHERE id = ?`,
      [sessionId]
    );

    if (!session) {
      return null;
    }

    // Load case data
    const caseResult = await this.loadCase(session.case_id);
    if (!caseResult.success || !caseResult.caseData) {
      return null;
    }
    this.caseData = caseResult.caseData;

    // Load decision history
    const events = getAll<any>(
      `SELECT * FROM game_events WHERE session_id = ? ORDER BY sequence`,
      [sessionId]
    );

    const decisionHistory: DecisionRecord[] = events
      .filter(e => e.event_type === GameEventType.DECISION_MADE)
      .map(e => {
        const data = JSON.parse(e.event_data);
        return {
          nodeId: data.nodeId,
          optionId: data.optionId,
          isCorrect: data.isCorrect,
          scoreChange: data.scoreChange,
          timeSpent: 0,
          timestamp: e.timestamp
        };
      });

    // Get checkpoint if exists
    let checkpoint = {};
    if (session.checkpoint) {
      try {
        checkpoint = JSON.parse(session.checkpoint);
      } catch {}
    }

    // Initialize state
    this.currentState = {
      sessionId: session.id,
      playerId: session.player_id,
      caseId: session.case_id,
      currentNodeId: (checkpoint as any).currentNodeId || session.current_node_id,
      state: session.status as GameState,
      score: (checkpoint as any).score || session.score,
      startTime: session.start_time,
      endTime: session.end_time,
      difficulty: session.difficulty as 'easy' | 'normal' | 'hard',
      decisionHistory,
      hintsUsed: 0,
      timeSpent: (checkpoint as any).timeSpent || 0
    };

    // Set up timer for current node
    const currentNode = this.getCurrentNode();
    if (currentNode) {
      this.remainingTime = currentNode.timeLimit;
    }
    this.nodeStartTime = Date.now();

    // Start tick timer if playing
    if (this.currentState.state === GameState.PLAYING) {
      this.startTickTimer();
    }

    return this.currentState;
  }

  // Get game session history
  getSessionHistory(playerId: string): any[] {
    return getAll<any>(
      `SELECT gs.*, c.title as case_title, c.category
       FROM game_sessions gs
       JOIN cases c ON gs.case_id = c.id
       WHERE gs.player_id = ?
       ORDER BY gs.created_at DESC`,
      [playerId]
    );
  }
}

// Export singleton for easy access
export const gameEngine = new GameEngine();
