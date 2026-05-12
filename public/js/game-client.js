// Game Client for game.html
let currentSession = null;
let currentState = null;
let ws = null;
let timerInterval = null;
let totalNodes = 0;
let currentNodeIndex = 0;

// DOM Elements
const loadingState = document.getElementById('loadingState');
const gameContent = document.getElementById('gameContent');
const gameOverSection = document.getElementById('gameOverSection');
const caseTitle = document.getElementById('caseTitle');
const scoreValue = document.getElementById('scoreValue');
const timerValue = document.getElementById('timerValue');
const narrativeSection = document.getElementById('narrativeSection');
const narrativeText = document.getElementById('narrativeText');
const cardSection = document.getElementById('cardSection');
const cardContent = document.getElementById('cardContent');
const optionsSection = document.getElementById('optionsSection');
const optionsList = document.getElementById('optionsList');
const feedbackSection = document.getElementById('feedbackSection');
const feedbackIcon = document.getElementById('feedbackIcon');
const feedbackTitle = document.getElementById('feedbackTitle');
const feedbackScore = document.getElementById('feedbackScore');
const feedbackText = document.getElementById('feedbackText');
const nextBtn = document.getElementById('nextBtn');
const progressBar = document.getElementById('progressBar');
const wsStatus = document.getElementById('wsStatus');
const wsStatusText = document.getElementById('wsStatusText');

// Game Over DOM
const gameOverGrade = document.getElementById('gameOverGrade');
const finalScore = document.getElementById('finalScore');
const gameOverStats = document.getElementById('gameOverStats');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const sessionId = params.get('sessionId');

  if (!sessionId) {
    showToast('游戏会话ID无效', 'error');
    setTimeout(() => window.location.href = '/', 2000);
    return;
  }

  // Try to get session from sessionStorage first
  const stored = sessionStorage.getItem('currentSession');
  if (stored) {
    try {
      currentSession = JSON.parse(stored);
      // Verify sessionId matches
      if (currentSession.sessionId !== sessionId) {
        currentSession = { sessionId };
      }
    } catch {
      currentSession = { sessionId };
    }
  } else {
    currentSession = { sessionId };
  }

  loadGameState();
  setupWebSocket();
});

async function loadGameState() {
  try {
    // First load the session to get player info
    const response = await fetch(`/api/games/${currentSession.sessionId}`);
    const data = await response.json();

    if (!response.ok || !data.state) {
      showToast('游戏会话不存在', 'error');
      setTimeout(() => window.location.href = '/', 2000);
      return;
    }

    currentState = data.state;
    currentSession = {
      ...currentSession,
      playerId: currentState.playerId,
      caseId: currentState.caseId
    };

    // Load case details to get the full case info
    const caseResponse = await fetch(`/api/cases/${currentState.caseId}`);
    const caseData = await caseResponse.json();

    if (caseData.case) {
      caseTitle.textContent = caseData.case.title;
      totalNodes = caseData.case.nodes ? caseData.case.nodes.length : 5;
    }

    // If game is already over, show game over screen
    if (currentState.state === 'game_over') {
      showGameOver();
      return;
    }

    // Render the game UI
    renderGame();

    // Subscribe to WebSocket session
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        action: 'SUBSCRIBE',
        sessionId: currentSession.sessionId
      }));
    }
  } catch (err) {
    console.error('Failed to load game state:', err);
    showToast('加载游戏失败', 'error');
    setTimeout(() => window.location.href = '/', 2000);
  }
}

function renderGame() {
  loadingState.style.display = 'none';
  gameContent.style.display = 'grid';
  gameOverSection.classList.remove('show');

  scoreValue.textContent = currentState.score || 0;
  updateProgress();

  // The game state from API contains currentNodeId
  // We need to fetch the node details to render options
  fetchAndRenderCurrentNode();
}

async function fetchAndRenderCurrentNode() {
  try {
    // Get case details for node data
    const caseResponse = await fetch(`/api/cases/${currentState.caseId}`);
    const caseData = await caseResponse.json();

    if (!caseData.case || !caseData.case.nodes) {
      showToast('无法加载病例数据', 'error');
      return;
    }

    const currentNode = caseData.case.nodes.find(n => n.id === currentState.currentNodeId);

    if (!currentNode) {
      // This might be a game over state
      showGameOver();
      return;
    }

    // Check if this is the final node
    if (currentNode.isEndNode) {
      // Show narrative if present
      if (currentNode.narrative) {
        narrativeSection.style.display = 'block';
        narrativeText.textContent = currentNode.narrative;
      } else {
        narrativeSection.style.display = 'block';
        narrativeText.textContent = '恭喜您完成了本次诊疗！';
      }

      optionsSection.style.display = 'none';
      cardSection.classList.remove('show');

      // End the game after viewing the final narrative
      setTimeout(() => {
        endGameAndShowResult();
      }, 2000);
      return;
    }

    // Show narrative if present
    if (currentNode.narrative) {
      narrativeSection.style.display = 'block';
      narrativeText.textContent = currentNode.narrative;
    } else {
      narrativeSection.style.display = 'block';
      narrativeText.textContent = currentNode.description;
    }

    // Check if there's card data to show (from card deck events)
    if (currentState.lastCard) {
      cardSection.classList.add('show');
      cardContent.textContent = currentState.lastCard;
    } else {
      cardSection.classList.remove('show');
    }

    // Render options
    renderOptions(currentNode.options);

    // Update timer display
    // The timer value should come from WebSocket TICK events
    timerValue.textContent = '--';
    timerValue.className = 'timer-value';

  } catch (err) {
    console.error('Failed to fetch node:', err);
    showToast('加载关卡失败', 'error');
  }
}

function renderOptions(options) {
  optionsList.innerHTML = '';

  if (!options || options.length === 0) {
    optionsSection.style.display = 'none';
    return;
  }

  optionsSection.style.display = 'block';
  feedbackSection.classList.remove('show');

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  options.forEach((option, index) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.innerHTML = `
      <span class="option-letter">${letters[index]}</span>
      <span class="option-text">${option.text}</span>
    `;
    btn.onclick = () => submitDecision(option.id);
    optionsList.appendChild(btn);
  });
}

async function submitDecision(optionId) {
  // Disable all option buttons
  const buttons = optionsList.querySelectorAll('.option-btn');
  buttons.forEach(btn => btn.disabled = true);

  try {
    const response = await fetch(`/api/games/${currentSession.sessionId}/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: optionId,
        timeSpent: 0
      })
    });

    const data = await response.json();

    if (!response.ok) {
      showToast(data.error || '提交决策失败', 'error');
      buttons.forEach(btn => btn.disabled = false);
      return;
    }

    // Show feedback
    showFeedback(data.result);

    // Update score immediately
    if (data.result.scoreChange !== undefined) {
      scoreValue.textContent = currentState.score + data.result.scoreChange;
    }

    // If game over, show game over screen
    if (data.result.isEndNode) {
      setTimeout(() => {
        showGameOver();
      }, 3000);
    }

  } catch (err) {
    console.error('Failed to submit decision:', err);
    showToast('网络错误，请重试', 'error');
    buttons.forEach(btn => btn.disabled = false);
  }
}

function showFeedback(result) {
  feedbackSection.classList.add('show');
  optionsSection.style.display = 'none';

  if (result.isCorrect) {
    feedbackIcon.className = 'feedback-icon correct';
    feedbackIcon.textContent = '✓';
    feedbackTitle.textContent = '正确！';
    feedbackTitle.style.color = '#2ecc71';
  } else {
    feedbackIcon.className = 'feedback-icon incorrect';
    feedbackIcon.textContent = '✗';
    feedbackTitle.textContent = '错误';
    feedbackTitle.style.color = '#e74c3c';
  }

  feedbackText.textContent = result.feedback;

  if (result.scoreChange !== undefined) {
    const sign = result.scoreChange >= 0 ? '+' : '';
    feedbackScore.textContent = `分数变化: ${sign}${result.scoreChange}`;
    feedbackScore.style.color = result.scoreChange >= 0 ? '#2ecc71' : '#e74c3c';
  }

  // Setup next button
  nextBtn.onclick = () => {
    if (result.isEndNode) {
      showGameOver();
    } else {
      // Fetch updated game state
      loadGameState();
    }
  };

  // Auto advance for non-end nodes after showing feedback
  if (!result.isEndNode && result.nextNodeId) {
    nextBtn.textContent = '下一关 →';
    nextBtn.style.display = 'inline-block';
  } else {
    nextBtn.textContent = '查看结果';
    nextBtn.style.display = 'inline-block';
  }
}

async function endGameAndShowResult() {
  try {
    const response = await fetch(`/api/games/${currentSession.sessionId}/review`);
    const data = await response.json();

    if (data.report) {
      currentState.score = data.report.totalScore;
      showGameOver();
    } else {
      showGameOver();
    }
  } catch {
    showGameOver();
  }
}

function showGameOver() {
  loadingState.style.display = 'none';
  gameContent.style.display = 'none';
  gameOverSection.classList.add('show');

  // Fetch final review
  fetch(`/api/games/${currentSession.sessionId}/review`)
    .then(res => res.json())
    .then(data => {
      if (data.report) {
        const report = data.report;
        finalScore.textContent = report.totalScore || currentState.score || 0;
        gameOverStats.textContent = `决策次数: ${report.decisionCount || 0} | 正确: ${report.correctCount || 0} | 用时: ${report.totalTime || 0}秒`;

        // Calculate grade
        const grade = report.grade || calculateGrade(report);
        gameOverGrade.textContent = grade;
        gameOverGrade.className = `game-over-grade grade-${grade.toLowerCase()}`;
      } else {
        finalScore.textContent = currentState.score || 0;
        gameOverStats.textContent = '无法获取详细统计';
        gameOverGrade.textContent = '?';
      }
    })
    .catch(() => {
      finalScore.textContent = currentState.score || 0;
      gameOverStats.textContent = '';
      gameOverGrade.textContent = '?';
    });
}

function calculateGrade(report) {
  const accuracy = report.decisionCount > 0 ? report.correctCount / report.decisionCount : 0;
  if (accuracy >= 0.9) return 'S';
  if (accuracy >= 0.8) return 'A';
  if (accuracy >= 0.7) return 'B';
  if (accuracy >= 0.6) return 'C';
  if (accuracy >= 0.5) return 'D';
  return 'F';
}

function updateProgress() {
  progressBar.innerHTML = '';

  // Simple progress based on decision history length
  const completed = currentState.decisionHistory ? currentState.decisionHistory.length : 0;

  // Estimate total nodes (will be updated when case loads)
  const estimatedNodes = Math.max(totalNodes, completed + 1);

  for (let i = 0; i < estimatedNodes; i++) {
    const step = document.createElement('div');
    step.className = 'progress-step';
    if (i < completed) {
      step.classList.add('completed');
    } else if (i === completed) {
      step.classList.add('current');
    }
    progressBar.appendChild(step);
  }
}

function setupWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.hostname}:3001`;

  try {
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log('WebSocket connected');
      wsStatus.className = 'status-dot connected';
      wsStatusText.textContent = '已连接';

      // Subscribe to the current session
      if (currentSession.sessionId) {
        ws.send(JSON.stringify({
          action: 'SUBSCRIBE',
          sessionId: currentSession.sessionId
        }));
      }
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      wsStatus.className = 'status-dot disconnected';
      wsStatusText.textContent = '已断开';
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
      wsStatus.className = 'status-dot disconnected';
      wsStatusText.textContent = '连接错误';
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        handleWebSocketMessage(message);
      } catch (err) {
        console.error('Failed to parse WebSocket message:', err);
      }
    };

  } catch (err) {
    console.warn('WebSocket not available:', err);
  }
}

function handleWebSocketMessage(message) {
  switch (message.type) {
    case 'TICK':
      handleTimerTick(message.payload);
      break;
    case 'SCORE_UPDATE':
      handleScoreUpdate(message.payload);
      break;
    case 'GAME_STATE':
      handleGameStateUpdate(message.payload);
      break;
    case 'DECISION_RESULT':
      handleDecisionResult(message.payload);
      break;
    case 'TIME_UP':
      handleTimeUp(message.payload);
      break;
    case 'NARRATIVE':
      handleNarrative(message.payload);
      break;
  }
}

function handleTimerTick(payload) {
  if (payload.sessionId !== currentSession.sessionId) return;

  const remaining = payload.remainingTime;
  timerValue.textContent = formatTime(remaining);

  // Update timer color based on remaining time
  timerValue.className = 'timer-value';
  if (remaining <= 10) {
    timerValue.classList.add('danger');
  } else if (remaining <= 30) {
    timerValue.classList.add('warning');
  }
}

function handleScoreUpdate(payload) {
  if (payload.sessionId !== currentSession.sessionId) return;

  scoreValue.textContent = payload.score;

  // Flash effect
  scoreValue.style.transform = 'scale(1.2)';
  setTimeout(() => {
    scoreValue.style.transform = 'scale(1)';
  }, 200);
}

function handleGameStateUpdate(payload) {
  if (payload.sessionId !== currentSession.sessionId) return;

  currentState = payload.state;
  updateProgress();

  // Update UI
  scoreValue.textContent = currentState.score || 0;

  // If game is over
  if (currentState.state === 'game_over') {
    showGameOver();
    return;
  }

  // Fetch and render current node
  fetchAndRenderCurrentNode();
}

function handleDecisionResult(payload) {
  if (payload.sessionId !== currentSession.sessionId) return;

  // Show feedback if we haven't already
  if (!feedbackSection.classList.contains('show')) {
    showFeedback(payload.result);
  }
}

function handleTimeUp(payload) {
  if (payload.sessionId !== currentSession.sessionId) return;

  showToast('时间到！', 'error');
  timerValue.textContent = '00:00';
  timerValue.className = 'timer-value danger';
}

function handleNarrative(payload) {
  if (payload.sessionId !== currentSession.sessionId) return;

  narrativeSection.style.display = 'block';
  narrativeText.textContent = payload.text;
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function viewReview() {
  window.location.href = `/review.html?sessionId=${currentSession.sessionId}`;
}

function backToLobby() {
  window.location.href = '/';
}

function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast show ${type}`;

  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}