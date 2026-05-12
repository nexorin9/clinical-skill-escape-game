import { getOne, getAll } from '../db/database';

// Review report interface
export interface ReviewReport {
  sessionId: string;
  playerId: string;
  caseId: string;
  caseTitle: string;
  totalScore: number;
  grade: string;
  totalTime: number;
  decisionCount: number;
  correctCount: number;
  accuracy: number;
  timeBonus: number;
  accuracyBonus: number;
  hintsUsed: number;
  weaknessAnalysis: WeaknessItem[];
  suggestions: string[];
  decisionHistory: DecisionHistoryItem[];
  scoreChart: ScoreChartItem[];
  createdAt: string;
}

// Individual weakness item
export interface WeaknessItem {
  category: string;
  correctCount: number;
  totalCount: number;
  accuracy: number;
  score: number;
  suggestions: string[];
}

// Decision history item
export interface DecisionHistoryItem {
  nodeId: string;
  nodeDescription: string;
  selectedOption: string;
  selectedOptionText: string;
  isCorrect: boolean;
  scoreChange: number;
  timeSpent: number;
  feedback: string;
  timestamp: string;
}

// Score chart item for visualization
export interface ScoreChartItem {
  nodeId: string;
  nodeIndex: number;
  score: number;
  isCorrect: boolean;
  timeSpent: number;
}

// Game session row from database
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
  created_at: string;
}

// Game event row from database
interface GameEventRow {
  id: string;
  session_id: string;
  node_id: string;
  event_type: string;
  event_data: string;
  timestamp: string;
  sequence: number;
}

// Player score row from database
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

// Case row from database
interface CaseRow {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  description: string;
  nodes: string;
  created_at: string;
  updated_at: string;
}

// ReviewGenerator class
export class ReviewGenerator {
  // Generate complete review report for a session
  generateReview(sessionId: string): ReviewReport | null {
    // Get game session
    const session = getOne<GameSessionRow>(
      `SELECT * FROM game_sessions WHERE id = ?`,
      [sessionId]
    );

    if (!session) {
      return null;
    }

    // Get player score
    const playerScore = getOne<PlayerScoreRow>(
      `SELECT * FROM player_scores WHERE session_id = ?`,
      [sessionId]
    );

    // Get case data
    const caseRow = getOne<CaseRow>(
      `SELECT * FROM cases WHERE id = ?`,
      [session.case_id]
    );

    // Get all events for this session
    const events = getAll<GameEventRow>(
      `SELECT * FROM game_events WHERE session_id = ? ORDER BY sequence`,
      [sessionId]
    );

    // Parse case nodes
    let caseNodes: any[] = [];
    if (caseRow && caseRow.nodes) {
      try {
        caseNodes = JSON.parse(caseRow.nodes);
      } catch (e) {
        // If parsing fails, use empty array
      }
    }

    // Calculate statistics
    const totalTime = playerScore?.time_spent || 0;
    const decisionCount = playerScore?.total_decisions || 0;
    const correctCount = playerScore?.correct_decisions || 0;
    const accuracy = decisionCount > 0 ? Math.round((correctCount / decisionCount) * 100) : 0;
    const totalScore = playerScore?.total_score || session.score || 0;
    const grade = playerScore?.grade || this.calculateGrade(accuracy);
    const timeBonus = playerScore?.time_bonus || 0;
    const accuracyBonus = playerScore?.accuracy_bonus || 0;
    const hintsUsed = playerScore?.hints_used || 0;

    // Get decision history
    const decisionHistory = this.getDecisionHistory(events, caseNodes);

    // Analyze weaknesses
    const weaknessAnalysis = this.getWeaknessAnalysis(decisionHistory);

    // Generate suggestions
    const suggestions = this.getImprovementSuggestions(weaknessAnalysis, accuracy);

    // Generate score chart
    const scoreChart = this.getScoreChart(decisionHistory);

    // Build report
    const report: ReviewReport = {
      sessionId: session.id,
      playerId: session.player_id,
      caseId: session.case_id,
      caseTitle: caseRow?.title || 'Unknown Case',
      totalScore,
      grade,
      totalTime,
      decisionCount,
      correctCount,
      accuracy,
      timeBonus,
      accuracyBonus,
      hintsUsed,
      weaknessAnalysis,
      suggestions,
      decisionHistory,
      scoreChart,
      createdAt: playerScore?.created_at || session.created_at
    };

    return report;
  }

  // Get decision history from events
  private getDecisionHistory(events: GameEventRow[], caseNodes: any[]): DecisionHistoryItem[] {
    const history: DecisionHistoryItem[] = [];
    const nodeMap = new Map<string, any>();
    caseNodes.forEach(node => nodeMap.set(node.id, node));

    // Filter decision events
    const decisionEvents = events.filter(e => e.event_type === 'decision_made');

    decisionEvents.forEach((event, index) => {
      const data = JSON.parse(event.event_data);
      const node = nodeMap.get(data.nodeId || event.node_id);

      // Find the selected option text
      let selectedOptionText = data.optionId || '';
      let feedback = '';

      if (node) {
        const option = node.options?.find((o: any) => o.id === data.optionId);
        if (option) {
          selectedOptionText = option.text || '';
          feedback = option.feedback || '';
        }
      }

      // Calculate time spent (simplified - would need node_entered events)
      const timeSpent = 60; // Default 60 seconds

      history.push({
        nodeId: data.nodeId || event.node_id,
        nodeDescription: node?.description?.substring(0, 100) + '...' || 'Unknown node',
        selectedOption: data.optionId || '',
        selectedOptionText,
        isCorrect: data.isCorrect || false,
        scoreChange: data.scoreChange || 0,
        timeSpent,
        feedback,
        timestamp: event.timestamp
      });
    });

    return history;
  }

  // Analyze weaknesses by category
  private getWeaknessAnalysis(history: DecisionHistoryItem[]): WeaknessItem[] {
    const categoryMap = new Map<string, { correct: number; total: number; nodes: string[] }>();

    history.forEach(decision => {
      // Extract category from node description (simplified)
      const category = this.extractCategory(decision.nodeDescription);

      if (!categoryMap.has(category)) {
        categoryMap.set(category, { correct: 0, total: 0, nodes: [] });
      }

      const cat = categoryMap.get(category)!;
      cat.total++;
      if (decision.isCorrect) {
        cat.correct++;
      }
      cat.nodes.push(decision.nodeId);
    });

    const analysis: WeaknessItem[] = [];

    categoryMap.forEach((data, category) => {
      const accuracy = data.total > 0 ? data.correct / data.total : 0;
      const score = Math.round((1 - accuracy) * 100);

      analysis.push({
        category,
        correctCount: data.correct,
        totalCount: data.total,
        accuracy: Math.round(accuracy * 100),
        score,
        suggestions: this.generateSuggestions(category, accuracy)
      });
    });

    // Sort by score descending (most problematic first)
    analysis.sort((a, b) => b.score - a.score);

    return analysis;
  }

  // Extract category from node description
  private extractCategory(description: string): string {
    const text = description.toLowerCase();

    if (text.includes('诊断') || text.includes('检查') || text.includes('化验')) {
      return '诊断决策';
    } else if (text.includes('治疗') || text.includes('用药') || text.includes('手术')) {
      return '治疗方案';
    } else if (text.includes('紧急') || text.includes('急救') || text.includes('抢救')) {
      return '紧急处理';
    } else if (text.includes('护理') || text.includes('监护')) {
      return '护理措施';
    } else if (text.includes('会诊') || text.includes('转科') || text.includes('转院')) {
      return '协调决策';
    }
    return '综合判断';
  }

  // Generate suggestions for improvement
  private generateSuggestions(category: string, accuracy: number): string[] {
    const suggestions: string[] = [];

    if (accuracy < 0.6) {
      switch (category) {
        case '诊断决策':
          suggestions.push('建议系统学习常见疾病的诊断标准和鉴别诊断要点');
          suggestions.push('注意结合患者症状、体征和检查结果进行综合分析');
          break;
        case '治疗方案':
          suggestions.push('建议复习常见疾病的标准治疗方案和最新指南');
          suggestions.push('注意治疗原则的个体化应用');
          break;
        case '紧急处理':
          suggestions.push('建议强化急诊处理流程和抢救技能');
          suggestions.push('熟悉各种急症的识别和处理原则');
          break;
        case '护理措施':
          suggestions.push('建议加强护理评估和病情观察能力');
          suggestions.push('注意规范护理操作和记录');
          break;
        case '协调决策':
          suggestions.push('建议熟悉院内会诊和转科转院流程');
          suggestions.push('注意多学科协作的时机和方式');
          break;
        default:
          suggestions.push('建议加强临床思维训练和病例学习');
      }
    }

    return suggestions;
  }

  // Get improvement suggestions based on overall performance
  private getImprovementSuggestions(weaknessAnalysis: WeaknessItem[], accuracy: number): string[] {
    const suggestions: string[] = [];

    // Add suggestions for each weak category
    const weakCategories = weaknessAnalysis.filter(w => w.score >= 50);
    if (weakCategories.length > 0) {
      suggestions.push(`在 ${weakCategories.map(w => w.category).join('、')} 等方面需要加强学习`);
    }

    // General suggestions based on accuracy
    if (accuracy < 0.5) {
      suggestions.push('建议重新系统学习相关基础知识，可参考临床指南和教科书');
      suggestions.push('可以通过模拟演练和病例讨论加深理解');
    } else if (accuracy < 0.7) {
      suggestions.push('建议针对薄弱环节进行专项训练');
      suggestions.push('可以参加相关病例讨论或学术活动');
    } else if (accuracy >= 0.8) {
      suggestions.push('整体表现良好，可尝试更高难度的病例挑战');
    }

    return suggestions;
  }

  // Generate score chart data
  private getScoreChart(history: DecisionHistoryItem[]): ScoreChartItem[] {
    return history.map((decision, index) => ({
      nodeId: decision.nodeId,
      nodeIndex: index + 1,
      score: decision.scoreChange,
      isCorrect: decision.isCorrect,
      timeSpent: decision.timeSpent
    }));
  }

  // Calculate grade based on accuracy
  private calculateGrade(accuracy: number): string {
    if (accuracy >= 90) return 'S';
    if (accuracy >= 80) return 'A';
    if (accuracy >= 70) return 'B';
    if (accuracy >= 60) return 'C';
    if (accuracy >= 50) return 'D';
    return 'F';
  }

  // Get score breakdown chart (text mode)
  getScoreChartText(report: ReviewReport): string {
    const lines: string[] = [];
    lines.push('='.repeat(50));
    lines.push(`病例: ${report.caseTitle}`);
    lines.push(`总分: ${report.totalScore} | 等级: ${report.grade}`);
    lines.push(`正确率: ${report.correctCount}/${report.decisionCount} (${report.accuracy}%)`);
    lines.push(`用时: ${Math.floor(report.totalTime / 60)}分${report.totalTime % 60}秒`);
    lines.push('='.repeat(50));
    lines.push('');
    lines.push('得分明细:');

    report.scoreChart.forEach((item, index) => {
      const correctMark = item.isCorrect ? '✓' : '✗';
      const scoreStr = item.score >= 0 ? `+${item.score}` : `${item.score}`;
      lines.push(`  ${index + 1}. [${correctMark}] ${scoreStr}分 (用时${item.timeSpent}秒)`);
    });

    lines.push('');
    lines.push('弱点分析:');

    report.weaknessAnalysis.forEach((weakness, index) => {
      lines.push(`  ${index + 1}. ${weakness.category}: ${weakness.correctCount}/${weakness.totalCount} (${weakness.accuracy}%)`);
      weakness.suggestions.forEach(suggestion => {
        lines.push(`     - ${suggestion}`);
      });
    });

    return lines.join('\n');
  }

  // Get decision history text
  getDecisionHistoryText(report: ReviewReport): string {
    const lines: string[] = [];
    lines.push('决策历史:');

    report.decisionHistory.forEach((decision, index) => {
      const correctMark = decision.isCorrect ? '✓' : '✗';
      lines.push(`  第${index + 1}关: ${correctMark}`);
      lines.push(`    描述: ${decision.nodeDescription}`);
      lines.push(`    选择: ${decision.selectedOptionText}`);
      if (decision.feedback) {
        lines.push(`    反馈: ${decision.feedback}`);
      }
    });

    return lines.join('\n');
  }

  // Export review report to Markdown
  exportToMarkdown(report: ReviewReport): string {
    const lines: string[] = [];

    lines.push(`# ${report.caseTitle} - 游戏复盘报告`);
    lines.push('');
    lines.push(`## 基本信息`);
    lines.push(`- **玩家ID**: ${report.playerId}`);
    lines.push(`- **病例**: ${report.caseTitle}`);
    lines.push(`- **游戏时间**: ${new Date(report.createdAt).toLocaleString('zh-CN')}`);
    lines.push('');
    lines.push(`## 成绩概览`);
    lines.push(`| 指标 | 数值 |`);
    lines.push(`|------|------|`);
    lines.push(`| 总分 | ${report.totalScore} |`);
    lines.push(`| 等级 | ${report.grade} |`);
    lines.push(`| 总用时 | ${Math.floor(report.totalTime / 60)}分${report.totalTime % 60}秒 |`);
    lines.push(`| 决策数 | ${report.decisionCount} |`);
    lines.push(`| 正确数 | ${report.correctCount} |`);
    lines.push(`| 正确率 | ${report.accuracy}% |`);
    lines.push(`| 时间奖励 | ${report.timeBonus} |`);
    lines.push(`| 准确率奖励 | ${report.accuracyBonus} |`);
    lines.push(`| 使用提示 | ${report.hintsUsed}次 |`);
    lines.push('');

    lines.push(`## 弱点分析`);

    report.weaknessAnalysis.forEach((weakness, index) => {
      lines.push(`### ${index + 1}. ${weakness.category}`);
      lines.push(`- 正确率: ${weakness.accuracy}% (${weakness.correctCount}/${weakness.totalCount})`);
      lines.push(`- 薄弱度: ${weakness.score}/100`);
      if (weakness.suggestions.length > 0) {
        lines.push('- 改进建议:');
        weakness.suggestions.forEach(suggestion => {
          lines.push(`  - ${suggestion}`);
        });
      }
      lines.push('');
    });

    lines.push(`## 决策历史`);
    lines.push('');

    report.decisionHistory.forEach((decision, index) => {
      const correctMark = decision.isCorrect ? '✓ 正确' : '✗ 错误';
      lines.push(`### 第${index + 1}关 ${correctMark}`);
      lines.push('');
      lines.push(`**场景**: ${decision.nodeDescription}`);
      lines.push('');
      lines.push(`**选择**: ${decision.selectedOptionText}`);
      lines.push('');
      lines.push(`**得分变化**: ${decision.scoreChange >= 0 ? '+' : ''}${decision.scoreChange}`);
      lines.push('');
      if (decision.feedback) {
        lines.push(`**反馈**: ${decision.feedback}`);
        lines.push('');
      }
    });

    lines.push(`## 综合建议`);
    report.suggestions.forEach((suggestion, index) => {
      lines.push(`${index + 1}. ${suggestion}`);
    });

    lines.push('');
    lines.push('---');
    lines.push(`*报告生成时间: ${new Date().toLocaleString('zh-CN')}*`);

    return lines.join('\n');
  }

  // Export review report to JSON
  exportToJSON(report: ReviewReport): string {
    return JSON.stringify(report, null, 2);
  }
}

// Export singleton
export const reviewGenerator = new ReviewGenerator();