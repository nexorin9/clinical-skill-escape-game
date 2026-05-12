/**
 * Clinical Skill Escape Game - Lobby App
 * Game大厅交互逻辑
 */

(function() {
  'use strict';

  // Game state
  let currentCases = [];
  let selectedCaseId = null;
  let ws = null;

  // DOM Ready
  document.addEventListener('DOMContentLoaded', init);

  function init() {
    loadCases();
    loadPlayerStats();
    loadHistory();
    setupWebSocket();
    setupEventListeners();
  }

  function setupEventListeners() {
    const startGameBtn = document.getElementById('startGameBtn');
    const caseSelect = document.getElementById('caseSelect');
    const playerNameInput = document.getElementById('playerName');

    if (startGameBtn) {
      startGameBtn.addEventListener('click', handleStartGame);
    }

    if (caseSelect) {
      caseSelect.addEventListener('change', (e) => {
        selectedCaseId = e.target.value;
      });
    }
  }

  async function loadCases() {
    const casesList = document.getElementById('casesList');
    if (!casesList) return;

    try {
      const response = await fetch('/api/cases');
      const data = await response.json();

      if (data.cases && data.cases.length > 0) {
        currentCases = data.cases;
        renderCases(data.cases);
        updateCaseSelect(data.cases);
      } else {
        casesList.innerHTML = '<div class="loading">病例库为空，请稍后再试</div>';
      }
    } catch (err) {
      console.error('Failed to load cases:', err);
      casesList.innerHTML = '<div class="loading">加载失败，请刷新页面</div>';
    }
  }

  function renderCases(cases) {
    const casesList = document.getElementById('casesList');
    if (!casesList) return;

    casesList.innerHTML = cases.map(c => `
      <div class="case-card" onclick="window.selectCase('${c.id}')">
        <div class="case-header">
          <span class="case-title">${escapeHtml(c.title)}</span>
          <span class="case-difficulty ${getDifficultyClass(c.difficulty)}">${getDifficultyText(c.difficulty)}</span>
        </div>
        <div class="case-meta">
          <span>📁 ${escapeHtml(c.category || '通用')}</span>
          <span>📊 ${escapeHtml(c.difficulty || 'normal')}</span>
        </div>
        <p class="case-description">${escapeHtml(c.description || '暂无描述')}</p>
        <button class="play-btn" onclick="event.stopPropagation(); window.quickStart('${c.id}')">▶ 快速开始</button>
      </div>
    `).join('');
  }

  function updateCaseSelect(cases) {
    const caseSelect = document.getElementById('caseSelect');
    if (!caseSelect) return;

    caseSelect.innerHTML = '<option value="">-- 选择病例 --</option>' +
      cases.map(c => `<option value="${c.id}">${escapeHtml(c.title)} (${getDifficultyText(c.difficulty)})</option>`).join('');
  }

  function handleStartGame() {
    const playerNameInput = document.getElementById('playerName');
    const caseSelect = document.getElementById('caseSelect');
    const difficultySelect = document.getElementById('difficultySelect');

    const playerName = playerNameInput?.value.trim();
    const caseId = caseSelect?.value;
    const difficulty = difficultySelect?.value || 'normal';

    if (!playerName) {
      showToast('请输入玩家名称', 'error');
      playerNameInput?.focus();
      return;
    }

    if (!caseId) {
      showToast('请选择病例', 'error');
      return;
    }

    const caseInfo = currentCases.find(c => c.id === caseId);
    if (caseInfo) {
      const modalCaseName = document.getElementById('modalCaseName');
      if (modalCaseName) {
        modalCaseName.textContent = `病例: ${caseInfo.title} (${getDifficultyText(caseInfo.difficulty)})`;
      }
      selectedCaseId = caseId;
      openModal();
    }
  }

  async function startGame() {
    const playerNameInput = document.getElementById('playerName');
    const difficultySelect = document.getElementById('difficultySelect');

    const playerName = playerNameInput?.value.trim();
    const difficulty = difficultySelect?.value || 'normal';

    closeModal();
    await startGameWithCase(playerName, selectedCaseId, difficulty);
  }

  async function startGameWithCase(playerName, caseId, difficulty) {
    try {
      const response = await fetch('/api/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: playerName,
          caseId: caseId,
          difficulty: difficulty
        })
      });

      const data = await response.json();

      if (response.ok) {
        sessionStorage.setItem('currentSession', JSON.stringify({
          sessionId: data.state.sessionId,
          playerId: playerName,
          caseId: caseId,
          difficulty: difficulty
        }));
        window.location.href = `/game.html?sessionId=${data.state.sessionId}`;
      } else {
        showToast(data.error || '创建游戏失败', 'error');
      }
    } catch (err) {
      console.error('Failed to start game:', err);
      showToast('网络错误，请重试', 'error');
    }
  }

  function quickStart(caseId) {
    startGameWithCase('玩家', caseId, 'normal');
  }

  function selectCase(caseId) {
    const caseSelect = document.getElementById('caseSelect');
    if (caseSelect) {
      caseSelect.value = caseId;
      selectedCaseId = caseId;
    }
    const playerNameInput = document.getElementById('playerName');
    playerNameInput?.focus();
  }

  function loadPlayerStats() {
    // Initialize with demo data
    const totalGames = document.getElementById('totalGames');
    const avgScore = document.getElementById('avgScore');
    const bestScore = document.getElementById('bestScore');
    const completionRate = document.getElementById('completionRate');

    if (totalGames) totalGames.textContent = '0';
    if (avgScore) avgScore.textContent = '0';
    if (bestScore) bestScore.textContent = '0';
    if (completionRate) completionRate.textContent = '0%';
  }

  function loadHistory() {
    const historyList = document.getElementById('historyList');
    if (historyList) {
      historyList.innerHTML = '<div class="history-item" style="text-align: center; color: #7f8c8d;">暂无游戏记录</div>';
    }
  }

  function setupWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.hostname}:3001`;

    try {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('WebSocket connected');
      };

      ws.onclose = () => {
        console.log('WebSocket disconnected');
      };

      ws.onerror = (err) => {
        console.warn('WebSocket error (non-critical):', err);
      };
    } catch (err) {
      console.warn('WebSocket not available:', err);
    }
  }

  function openModal() {
    const modal = document.getElementById('gameModeModal');
    if (modal) modal.classList.add('active');
  }

  function closeModal() {
    const modal = document.getElementById('gameModeModal');
    if (modal) modal.classList.remove('active');
  }

  function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    if (toast) {
      toast.textContent = message;
      toast.className = `toast show ${type}`;

      setTimeout(() => {
        toast.classList.remove('show');
      }, 3000);
    }
  }

  function getDifficultyText(difficulty) {
    const map = {
      'easy': '简单',
      'normal': '普通',
      'hard': '困难'
    };
    return map[difficulty] || '普通';
  }

  function getDifficultyClass(difficulty) {
    return `difficulty-${difficulty || 'normal'}`;
  }

  function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Expose functions to global scope for inline handlers
  window.selectCase = selectCase;
  window.quickStart = quickStart;
  window.startGame = startGame;
  window.closeModal = closeModal;
  window.showToast = showToast;

})();