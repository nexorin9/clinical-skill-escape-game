import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import path from 'path';
import { GameEngine, GameState } from '../engine/game-engine';
import { CaseParser, createSampleCases } from '../engine/case-parser';
import { scoringEngine } from '../engine/scoring';
import { ReviewGenerator } from '../engine/review';
import { initDatabase, getAll, getOne } from '../db/database';
import fs from 'fs';

// Initialize game engine
const engine = new GameEngine();

// Helper function for console output
function printTitle(title: string): void {
  console.log(chalk.bold.cyan(`\n=== ${title} ===`));
}

function printSuccess(msg: string): void {
  console.log(chalk.green(`✓ ${msg}`));
}

function printError(msg: string): void {
  console.log(chalk.red(`✗ ${msg}`));
}

function printInfo(msg: string): void {
  console.log(chalk.blue(`ℹ ${msg}`));
}

function printWarning(msg: string): void {
  console.log(chalk.yellow(`⚠ ${msg}`));
}

// Format time in mm:ss
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Display game banner
function showBanner(): void {
  console.log(chalk.bold.cyan(`
  ╔═══════════════════════════════════════════════════════════╗
  ║     临床技能密室逃脱闯关游戏 - CLI 版本                    ║
  ║     Clinical Skill Escape Game                           ║
  ╚═══════════════════════════════════════════════════════════╝
  `));
}

// Display current game state
function displayGameState(state: any): void {
  console.log(chalk.yellow(`\n当前关卡: ${state.currentNodeId}`));
  console.log(chalk.yellow(`得分: ${state.score}`));
  console.log(chalk.yellow(`难度: ${state.difficulty}`));
  console.log(chalk.yellow(`状态: ${state.state}`));
}

// Case list command
async function listCases(): Promise<void> {
  printTitle('可用病例库');

  // Ensure cases directory exists
  const casesDir = path.join(process.cwd(), 'cases');
  if (!fs.existsSync(casesDir)) {
    fs.mkdirSync(casesDir, { recursive: true });
    // Create sample cases
    const samples = createSampleCases();
    for (const [name, data] of Object.entries(samples)) {
      fs.writeFileSync(
        path.join(casesDir, `${name}.json`),
        JSON.stringify(data, null, 2)
      );
    }
    printSuccess('已生成示例病例');
  }

  const files = fs.readdirSync(casesDir).filter(f => f.endsWith('.json'));

  if (files.length === 0) {
    printWarning('病例库为空，请先添加病例 JSON 文件');
    return;
  }

  const parser = new CaseParser();

  for (const file of files) {
    const filePath = path.join(casesDir, file);
    const result = parser.parseCaseFromFile(filePath);

    if (result.success && result.caseData) {
      const caseData = result.caseData;
      const difficultyColor = caseData.difficulty === 'easy' ? chalk.green :
                              caseData.difficulty === 'hard' ? chalk.red : chalk.yellow;

      console.log(chalk.white(`\n[${file.replace('.json', '')}]`));
      console.log(`  标题: ${chalk.bold(caseData.title)}`);
      console.log(`  分类: ${caseData.category}`);
      console.log(`  难度: ${difficultyColor(caseData.difficulty)}`);
      console.log(`  关卡数: ${caseData.nodes.length}`);
      console.log(`  描述: ${caseData.description}`);
    } else {
      printError(`加载失败: ${file} - ${result.error}`);
    }
  }
}

// Case show command
async function showCase(caseId: string): Promise<void> {
  printTitle(`病例详情: ${caseId}`);

  const casesDir = path.join(process.cwd(), 'cases');
  const parser = new CaseParser();

  // Try loading from file
  let result = parser.parseCaseFromFile(path.join(casesDir, `${caseId}.json`));

  // If file not found, check sample cases
  if (!result.success) {
    const samples = createSampleCases();
    const sampleKeys: Record<string, string> = {
      'acute-abdomen': 'acuteAbdomen',
      'heart-attack': 'heartAttack',
      'pneumonia': 'pneumonia'
    };

    if (sampleKeys[caseId] && samples[sampleKeys[caseId] as keyof typeof samples]) {
      result = parser.parseCaseFromJSON(samples[sampleKeys[caseId] as keyof typeof samples]);
    }
  }

  if (!result.success || !result.caseData) {
    printError(`病例不存在: ${caseId}`);
    return;
  }

  const caseData = result.caseData;

  console.log(chalk.bold(`\n标题: ${caseData.title}`));
  console.log(`分类: ${caseData.category}`);
  console.log(`难度: ${caseData.difficulty}`);
  console.log(`关卡数: ${caseData.nodes.length}`);
  console.log(`\n描述: ${caseData.description}`);

  printTitle('关卡节点');
  for (const node of caseData.nodes) {
    console.log(chalk.cyan(`\n[node: ${node.id}]`));
    console.log(`  描述: ${node.description.substring(0, 80)}...`);
    console.log(`  时限: ${node.timeLimit}秒`);
    console.log(`  分值: ${node.score}`);
    console.log(`  选项数: ${node.options.length}`);
    console.log(`  终节点: ${node.isEndNode ? chalk.green('是') : chalk.yellow('否')}`);

    if (node.narrative) {
      console.log(`  叙事: ${node.narrative}`);
    }
  }
}

// Game start command
async function startGame(playerId: string, caseId: string, difficulty: string): Promise<void> {
  printTitle('启动游戏');

  try {
    // Initialize engine
    await engine.initialize();

    // Set difficulty
    const diff = (difficulty as 'easy' | 'normal' | 'hard') || 'normal';

    printInfo(`加载病例: ${caseId}`);
    printInfo(`玩家ID: ${playerId}`);
    printInfo(`难度: ${diff}`);

    // Start game
    const state = await engine.startGame(playerId, caseId, diff);
    printSuccess(`游戏开始！会话ID: ${state.sessionId}`);

    // Display first node
    const currentNode = engine.getCurrentNode();
    if (currentNode) {
      await displayNode(currentNode, state);
    }

    // Start interactive game loop
    await gameLoop(state.sessionId);

  } catch (error) {
    printError(`游戏启动失败: ${(error as Error).message}`);
  }
}

// Display a game node
async function displayNode(node: any, state: any): Promise<void> {
  console.log(chalk.bold.cyan(`\n--- 关卡: ${node.id} ---`));
  console.log(chalk.white(node.description));

  if (node.narrative) {
    console.log(chalk.italic.yellow(`\n📖 ${node.narrative}`));
  }

  console.log(chalk.yellow(`\n⏱ 时限: ${node.timeLimit}秒 | ⭐ 分值: ${node.score}`));

  // Show options
  if (node.options && node.options.length > 0) {
    console.log(chalk.bold('\n选项:'));
    for (let i = 0; i < node.options.length; i++) {
      const opt = node.options[i];
      console.log(chalk.white(`  [${i + 1}] ${opt.text}`));
    }
  }
}

// Main game loop
async function gameLoop(sessionId: string): Promise<void> {
  while (true) {
    const state = engine.getCurrentState();

    if (!state || state.state === GameState.GAME_OVER) {
      break;
    }

    const currentNode = engine.getCurrentNode();
    if (!currentNode) break;

    // Check if end node
    if (currentNode.isEndNode) {
      const result = await engine.endGame();
      if (result) {
        printTitle('游戏结束');
        console.log(chalk.green(`\n最终得分: ${result.totalScore}`));
        console.log(`等级: ${chalk.bold.yellow(result.grade)}`);
        console.log(`用时: ${formatTime(result.totalTime)}`);
        console.log(`决策正确率: ${result.correctCount}/${result.decisionCount}`);
        console.log(`时间奖励: +${result.timeBonus}`);
        console.log(`准确率奖励: +${result.accuracyBonus}`);
        printSuccess('恭喜通关！');
      }
      break;
    }

    // Prompt for decision
    const currentState = engine.getCurrentState();
    if (!currentState) break;

    // Calculate remaining time
    const remaining = engine.getRemainingTime();

    console.log(chalk.bold.cyan(`\n剩余时间: ${chalk.yellow(formatTime(remaining))}`));
    console.log(chalk.bold.cyan(`当前得分: ${chalk.yellow(currentState.score)}`));

    // Get available options
    const node = engine.getCurrentNode();
    if (!node || !node.options || node.options.length === 0) {
      printError('当前节点没有选项');
      break;
    }

    const answers = await inquirer.prompt([{
      type: 'list',
      name: 'option',
      message: chalk.bold('请选择你的决策:'),
      choices: [
        ...node.options.map((opt: any, idx: number) => ({
          name: `${idx + 1}. ${opt.text}`,
          value: opt.id
        })),
        new inquirer.Separator(),
        { name: '查看提示 (扣分)', value: 'hint' },
        { name: '退出游戏', value: 'quit' }
      ]
    }]);

    if (answers.option === 'quit') {
      printWarning('游戏已退出');
      break;
    }

    if (answers.option === 'hint') {
      // Show hint
      const hintNode = engine.getCurrentNode();
      if (hintNode) {
        printInfo('提示: ' + (hintNode.narrative || '当前没有可用的提示'));
      }
      continue;
    }

    // Make decision
    const result = await engine.makeDecision(answers.option);

    if (result) {
      // Show feedback
      if (result.isCorrect) {
        printSuccess(result.feedback);
      } else {
        printError(result.feedback);
      }

      console.log(chalk.yellow(`\n分数变化: ${result.scoreChange > 0 ? '+' : ''}${result.scoreChange}`));

      // Check if game ended
      if (result.isEndNode) {
        // Game ended, get final result
        const session = getOne<any>('SELECT * FROM game_sessions WHERE id = ?', [sessionId]);
        if (session) {
          printTitle('游戏结束');
          console.log(chalk.green(`\n最终得分: ${session.score}`));
          const grade = scoringEngine.getGrade(session.score);
          console.log(`等级: ${chalk.bold.yellow(grade)}`);
          printSuccess('恭喜通关！');
        }
        break;
      }
    }
  }
}

// Game review command
async function reviewGame(sessionId: string): Promise<void> {
  printTitle('复盘报告');

  const generator = new ReviewGenerator();
  const report = generator.generateReview(sessionId);

  if (!report) {
    printError('未找到游戏记录');
    return;
  }

  console.log(chalk.bold.cyan('\n========== 复盘报告 =========='));
  console.log(chalk.white(`\n总得分: ${chalk.bold.yellow(report.totalScore)}`));
  console.log(`等级: ${chalk.bold.yellow(report.grade)}`);
  console.log(`用时: ${formatTime(report.totalTime)}`);
  console.log(`正确率: ${report.correctCount}/${report.decisionCount} (${Math.round(report.correctCount / report.decisionCount * 100)}%)`);

  if (report.timeBonus > 0) {
    console.log(`时间奖励: +${report.timeBonus}`);
  }
  if (report.accuracyBonus > 0) {
    console.log(`准确率奖励: +${report.accuracyBonus}`);
  }

  // Show decision history
  printTitle('决策历史');
  for (const item of report.decisionHistory) {
    const icon = item.isCorrect ? chalk.green('✓') : chalk.red('✗');
    console.log(`\n${icon} [${item.nodeId}] ${item.feedback}`);
    console.log(`   决策: ${item.selectedOptionText}`);
    console.log(`   用时: ${item.timeSpent}秒`);
  }

  // Show weakness analysis
  if (report.weaknessAnalysis && report.weaknessAnalysis.length > 0) {
    printTitle('弱点分析');
    for (const w of report.weaknessAnalysis) {
      console.log(chalk.red(`\n⚠ ${w.category}: ${w.score}%`));
      for (const s of w.suggestions) {
        console.log(chalk.gray(`   → ${s}`));
      }
    }
  }

  // Show improvement suggestions
  if (report.suggestions && report.suggestions.length > 0) {
    printTitle('改进建议');
    for (const s of report.suggestions) {
      console.log(chalk.green(`  • ${s}`));
    }
  }

  // Export to markdown
  const md = generator.exportToMarkdown(report);
  const mdPath = path.join(process.cwd(), 'data', `review-${sessionId}.md`);
  fs.writeFileSync(mdPath, md, 'utf-8');
  printSuccess(`复盘报告已导出至: ${mdPath}`);
}

// Main CLI program
async function main(): Promise<void> {
  const program = new Command();

  program
    .name('clinical-skill-escape-game')
    .description('临床技能密室逃脱闯关游戏 - CLI 版本')
    .version('1.0.0');

  // Game start command
  program
    .command('start')
    .description('开始一个新游戏')
    .option('-p, --player <id>', '玩家ID', 'player-001')
    .option('-c, --case <id>', '病例ID', 'acute-abdomen')
    .option('-d, --difficulty <level>', '难度 (easy/normal/hard)', 'normal')
    .action(async (options) => {
      showBanner();
      await startGame(options.player, options.case, options.difficulty);
    });

  // Game review command
  program
    .command('review')
    .description('查看游戏复盘报告')
    .option('-s, --session <id>', '会话ID')
    .action(async (options) => {
      if (!options.session) {
        // List recent sessions
        printTitle('最近游戏记录');

        const sessions = getAll<any>(
          'SELECT * FROM game_sessions ORDER BY created_at DESC LIMIT 10'
        );

        if (sessions.length === 0) {
          printWarning('暂无游戏记录');
          return;
        }

        for (const session of sessions) {
          console.log(chalk.white(`\n[${session.id}]`));
          console.log(`  病例: ${session.case_id}`);
          console.log(`  玩家: ${session.player_id}`);
          console.log(`  分数: ${session.score}`);
          console.log(`  状态: ${session.status}`);
          console.log(`  时间: ${session.created_at}`);
        }
        printInfo('\n使用 --session <id> 查看具体复盘');
      } else {
        await reviewGame(options.session);
      }
    });

  // Case list command
  program
    .command('cases')
    .description('列出所有可用病例')
    .action(async () => {
      await listCases();
    });

  // Case show command
  program
    .command('case')
    .description('显示病例详情')
    .argument('<id>', '病例ID')
    .action(async (caseId) => {
      await showCase(caseId);
    });

  // Initialize database first
  program
    .command('init')
    .description('初始化数据库和示例病例')
    .action(async () => {
      printTitle('初始化');
      try {
        await initDatabase();
        printSuccess('数据库初始化完成');

        // Create sample cases
        const casesDir = path.join(process.cwd(), 'cases');
        if (!fs.existsSync(casesDir)) {
          fs.mkdirSync(casesDir, { recursive: true });
        }

        const samples = createSampleCases();
        for (const [name, data] of Object.entries(samples)) {
          const filePath = path.join(casesDir, `${name}.json`);
          if (!fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
            printSuccess(`创建病例: ${name}.json`);
          }
        }

        printSuccess('示例病例创建完成');
      } catch (error) {
        printError(`初始化失败: ${(error as Error).message}`);
      }
    });

  // Default action - show help
  program.action(() => {
    showBanner();
    program.help();
  });

  // Handle uncaught errors
  process.on('uncaughtException', (error) => {
    printError(`未处理的错误: ${error.message}`);
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    printError(`未处理的Promise拒绝: ${reason}`);
    process.exit(1);
  });

  await program.parseAsync(process.argv);
}

// Export for testing
export { startGame, reviewGame, listCases, showCase };

// Run main
main().catch((error) => {
  console.error(chalk.red(`Fatal error: ${error.message}`));
  process.exit(1);
});