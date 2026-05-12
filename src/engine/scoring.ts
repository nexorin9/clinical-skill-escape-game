import { getOne, getAll } from '../db/database';

// Score result interface
export interface ScoreResult {
  totalScore: number;
  timeBonus: number;
  accuracyBonus: number;
  hintsPenalty: number;
  decisionBreakdown: DecisionScoreItem[];
  grade: string;
}

// Individual decision score item
export interface DecisionScoreItem {
  nodeId: string;
  optionId: string;
  baseScore: number;
  timeBonus: number;
  accuracyBonus: number;
  totalScore: number;
  isCorrect: boolean;
}

// Weakness analysis result
export interface WeaknessAnalysis {
  category: string;
  score: number;
  suggestions: string[];
}

// Game session type (from database)
interface GameSessionRow {
  id: string;
  player_id: string;
  case_id: string;
  status: string;
  current_node_id: string;
  score: number;
  start_time: string;
  end_time?: string;
  difficulty: string;
  checkpoint?: string;
}

// Game event type (from database)
interface GameEventRow {
  id: string;
  session_id: string;
  node_id: string;
  event_type: string;
  event_data: string;
  timestamp: string;
  sequence: number;
}

// Player score type (from database)
interface PlayerScoreRow {
  id: string;
  player_id: string;
  session_id: string;
  case_id: string;
  total_score: number;
  time_spent: number;
  correct_decisions: number;
  total_decisions: number;
  grade: string;
  time_bonus: number;
  accuracy_bonus: number;
  hints_used: number;
  created_at: string;
}

// ScoringEngine class
export class ScoringEngine {
  // Time bonus thresholds (in seconds)
  private static readonly FAST_THRESHOLD = 60;   // Under 1 minute: +20 bonus per node
  private static readonly NORMAL_THRESHOLD = 120; // Under 2 minutes: +10 bonus per node
  private static readonly SLOW_THRESHOLD = 180;  // Under 3 minutes: no bonus
  // Over 3 minutes: -5 penalty per node

  // Accuracy bonus thresholds
  private static readonly PERFECT_ACCURACY = 1.0;   // 100% correct: +30 bonus
  private static readonly HIGH_ACCURACY = 0.8;      // 80%+ correct: +20 bonus
  private static readonly GOOD_ACCURACY = 0.6;      // 60%+ correct: +10 bonus
  private static readonly FAIL_ACCURACY = 0.5;     // Below 50%: -10 penalty

  // Hint penalty
  private static readonly HINT_PENALTY_PER_USE = 5;  // -5 points per hint used

  // Time bonus values
  private static readonly FAST_BONUS = 20;
  private static readonly NORMAL_BONUS = 10;

  // Calculate time bonus based on time spent on a node
  calculateTimeBonus(remainingTime: number, timeLimit: number): number {
    const timeSpent = timeLimit - remainingTime;

    if (timeSpent <= ScoringEngine.FAST_THRESHOLD) {
      return ScoringEngine.FAST_BONUS;
    } else if (timeSpent <= ScoringEngine.NORMAL_THRESHOLD) {
      return ScoringEngine.NORMAL_BONUS;
    } else if (timeSpent <= ScoringEngine.SLOW_THRESHOLD) {
      return 0;
    } else {
      // Over 3 minutes: -5 per full minute over
      const overMinutes = Math.floor((timeSpent - ScoringEngine.SLOW_THRESHOLD) / 60);
      return Math.max(-20, -5 * overMinutes); // Cap at -20
    }
  }

  // Calculate accuracy bonus
  calculateAccuracyBonus(isCorrect: boolean): number {
    return isCorrect ? 10 : 0;
  }

  // Calculate score for a single decision
  calculateScore(
    baseScore: number,
    timeSpent: number,
    timeLimit: number,
    isCorrect: boolean,
    hintsUsed: number = 0
  ): { scoreChange: number; breakdown: { base: number; timeBonus: number; accuracyBonus: number; hintPenalty: number } } {
    const timeBonus = this.calculateTimeBonus(timeLimit - timeSpent, timeLimit);
    const accuracyBonus = this.calculateAccuracyBonus(isCorrect);
    const hintPenalty = hintsUsed * ScoringEngine.HINT_PENALTY_PER_USE;

    let scoreChange = isCorrect ? baseScore : 0;
    scoreChange += timeBonus;
    scoreChange += accuracyBonus;
    scoreChange -= hintPenalty;

    return {
      scoreChange: Math.max(0, scoreChange), // Don't go below 0
      breakdown: {
        base: isCorrect ? baseScore : 0,
        timeBonus,
        accuracyBonus,
        hintPenalty
      }
    };
  }

  // Get grade based on total score and accuracy
  getGrade(score: number): string {
    if (score >= 90) return 'S';
    if (score >= 80) return 'A';
    if (score >= 70) return 'B';
    if (score >= 60) return 'C';
    if (score >= 50) return 'D';
    return 'F';
  }

  // Get score breakdown for a session
  getScoreBreakdown(sessionId: string): ScoreResult | null {
    const session = getOne<GameSessionRow>(
      `SELECT * FROM game_sessions WHERE id = ?`,
      [sessionId]
    );

    if (!session) {
      return null;
    }

    const events = getAll<GameEventRow>(
      `SELECT * FROM game_events WHERE session_id = ? ORDER BY sequence`,
      [sessionId]
    );

    const playerScore = getOne<PlayerScoreRow>(
      `SELECT * FROM player_scores WHERE session_id = ?`,
      [sessionId]
    );

    const decisionEvents = events.filter(e => e.event_type === 'decision_made');

    const decisionBreakdown: DecisionScoreItem[] = decisionEvents.map((event, index) => {
      const data = JSON.parse(event.event_data);
      const prevEvent = index > 0 ? events.filter(e => e.event_type === 'node_entered')[index - 1] : null;

      return {
        nodeId: data.nodeId || event.node_id,
        optionId: data.optionId || '',
        baseScore: data.isCorrect ? 10 : 0, // Simplified
        timeBonus: data.scoreChange > 0 ? Math.floor((data.scoreChange - 10) / 2) : 0,
        accuracyBonus: data.isCorrect ? 10 : 0,
        totalScore: data.scoreChange || 0,
        isCorrect: data.isCorrect || false
      };
    });

    const totalScore = playerScore?.total_score || session.score || 0;
    const timeBonus = playerScore?.time_bonus || 0;
    const accuracyBonus = playerScore?.accuracy_bonus || 0;
    const hintsUsed = playerScore?.hints_used || 0;

    return {
      totalScore,
      timeBonus,
      accuracyBonus,
      hintsPenalty: hintsUsed * ScoringEngine.HINT_PENALTY_PER_USE,
      decisionBreakdown,
      grade: playerScore?.grade || this.getGrade(totalScore)
    };
  }

  // Generate weakness report for a session
  getWeaknessReport(sessionId: string): { overallWeakness: WeaknessAnalysis[]; suggestions: string[] } | null {
    const scoreResult = this.getScoreBreakdown(sessionId);
    if (!scoreResult) {
      return null;
    }

    // Analyze weakness categories
    const categoryScores: Map<string, { correct: number; total: number; nodes: string[] }> = new Map();

    for (const decision of scoreResult.decisionBreakdown) {
      // Extract category from nodeId (simplified - in real implementation would query case data)
      const category = this.extractCategoryFromNodeId(decision.nodeId);

      if (!categoryScores.has(category)) {
        categoryScores.set(category, { correct: 0, total: 0, nodes: [] });
      }

      const catData = categoryScores.get(category)!;
      catData.total++;
      if (decision.isCorrect) {
        catData.correct++;
      }
      catData.nodes.push(decision.nodeId);
    }

    // Calculate weakness and generate suggestions
    const overallWeakness: WeaknessAnalysis[] = [];
    const suggestions: string[] = [];

    for (const [category, data] of categoryScores) {
      const accuracy = data.total > 0 ? data.correct / data.total : 0;
      const weaknessScore = Math.round((1 - accuracy) * 100);

      const analysis: WeaknessAnalysis = {
        category,
        score: weaknessScore,
        suggestions: this.generateSuggestions(category, accuracy, weaknessScore)
      };

      overallWeakness.push(analysis);
      suggestions.push(...analysis.suggestions);
    }

    // Sort by score descending (most problematic first)
    overallWeakness.sort((a, b) => b.score - a.score);

    return {
      overallWeakness,
      suggestions: [...new Set(suggestions)] // Remove duplicates
    };
  }

  // Extract category from node ID (simplified implementation)
  private extractCategoryFromNodeId(nodeId: string): string {
    // In a real implementation, this would query the case data to determine category
    // For now, we use a simple mapping based on common patterns
    if (nodeId.includes('diagnosis') || nodeId.includes('diag')) {
      return '诊断决策';
    } else if (nodeId.includes('treatment') || nodeId.includes('treat')) {
      return '治疗方案';
    } else if (nodeId.includes('test') || nodeId.includes('exam')) {
      return '检查选择';
    } else if (nodeId.includes('drug') || nodeId.includes('med')) {
      return '用药决策';
    } else if (nodeId.includes('emergency') || nodeId.includes('urgent')) {
      return '紧急处理';
    }
    return '综合判断';
  }

  // Generate improvement suggestions based on category and accuracy
  private generateSuggestions(category: string, accuracy: number, weaknessScore: number): string[] {
    const suggestions: string[] = [];

    if (accuracy < 0.6) {
      switch (category) {
        case '诊断决策':
          suggestions.push('建议加强常见疾病的鉴别诊断能力，熟悉各种疾病的典型表现和检查结果');
          suggestions.push('可参考临床指南中关于诊断标准的章节，重点学习症状-体征-检查的对应关系');
          break;
        case '治疗方案':
          suggestions.push('建议复习常见疾病的标准治疗方案，熟悉各类药物的适应症和禁忌症');
          suggestions.push('注意治疗原则：先救命后治病，识别需要紧急处理的情况');
          break;
        case '检查选择':
          suggestions.push('建议系统学习各类检查的适应症和临床意义，避免过度检查或漏查关键项目');
          suggestions.push('理解检查结果的时效性和局限性，综合判断而非机械对号入座');
          break;
        case '用药决策':
          suggestions.push('建议加强药理学基础，熟悉各类药物的作用机制、用法用量和不良反应');
          suggestions.push('注意药物相互作用和禁忌症，尤其是特殊人群（老人、孕妇、肝肾功能不全）');
          break;
        case '紧急处理':
          suggestions.push('建议强化急诊处理流程，熟练掌握心肺复苏、除颤、气管插管等操作');
          suggestions.push('熟悉急诊常见急症的识别和处理原则，做到快速反应、准确处置');
          break;
        default:
          suggestions.push('建议系统回顾相关临床知识，加强临床思维训练');
          suggestions.push('可结合病例讨论和模拟演练，提升临床决策能力');
      }
    }

    // Add general suggestions based on weakness score
    if (weaknessScore > 50) {
      suggestions.push('建议安排时间系统复习该领域基础知识，结合临床案例加深理解');
      suggestions.push('可以参加相关培训课程或学术会议，了解最新诊疗进展');
    }

    return suggestions;
  }

  // Calculate final score with all bonuses and penalties
  calculateFinalScore(
    baseScore: number,
    timeSpent: number,
    totalTimeLimit: number,
    correctCount: number,
    totalDecisions: number,
    hintsUsed: number
  ): { finalScore: number; timeBonus: number; accuracyBonus: number; hintPenalty: number; grade: string } {
    // Time bonus: full bonus if completed under half the expected time
    const expectedTime = totalDecisions * 90; // Assume average 90 seconds per node
    let timeBonus = 0;
    if (timeSpent < expectedTime * 0.5) {
      timeBonus = Math.floor((expectedTime * 0.5 - timeSpent) / 10) * 5;
    }

    // Accuracy bonus based on correct percentage
    const accuracy = totalDecisions > 0 ? correctCount / totalDecisions : 0;
    let accuracyBonus = 0;
    if (accuracy >= ScoringEngine.PERFECT_ACCURACY) {
      accuracyBonus = 30;
    } else if (accuracy >= ScoringEngine.HIGH_ACCURACY) {
      accuracyBonus = 20;
    } else if (accuracy >= ScoringEngine.GOOD_ACCURACY) {
      accuracyBonus = 10;
    } else if (accuracy < ScoringEngine.FAIL_ACCURACY) {
      accuracyBonus = -10;
    }

    // Hint penalty
    const hintPenalty = hintsUsed * ScoringEngine.HINT_PENALTY_PER_USE;

    // Final calculation
    const finalScore = Math.max(0, baseScore + timeBonus + accuracyBonus - hintPenalty);
    const grade = this.getGrade(finalScore);

    return {
      finalScore,
      timeBonus,
      accuracyBonus,
      hintPenalty,
      grade
    };
  }
}

// Export singleton
export const scoringEngine = new ScoringEngine();