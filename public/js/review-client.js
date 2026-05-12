// Review Client for review.html
let currentReport = null;
let currentSessionId = null;

// DOM Elements
const loadingState = document.getElementById('loadingState');
const reportContent = document.getElementById('reportContent');
const caseTitle = document.getElementById('caseTitle');
const totalScore = document.getElementById('totalScore');
const gradeDisplay = document.getElementById('gradeDisplay');
const decisionCount = document.getElementById('decisionCount');
const correctCount = document.getElementById('correctCount');
const accuracy = document.getElementById('accuracy');
const totalTime = document.getElementById('totalTime');
const radarCanvas = document.getElementById('radarCanvas');
const weaknessList = document.getElementById('weaknessList');
const decisionTimeline = document.getElementById('decisionTimeline');
const suggestionsList = document.getElementById('suggestionsList');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  currentSessionId = params.get('sessionId');

  if (!currentSessionId) {
    showToast('缺少会话ID参数', 'error');
    setTimeout(() => window.location.href = '/', 2000);
    return;
  }

  loadReviewReport();
});

async function loadReviewReport() {
  try {
    const response = await fetch(`/api/games/${currentSessionId}/review`);
    const data = await response.json();

    if (!response.ok || !data.report) {
      showToast('无法加载复盘报告', 'error');
      setTimeout(() => window.location.href = '/', 2000);
      return;
    }

    currentReport = data.report;
    renderReport();
  } catch (err) {
    console.error('Failed to load review report:', err);
    showToast('加载失败，请重试', 'error');
    setTimeout(() => window.location.href = '/', 2000);
  }
}

function renderReport() {
  loadingState.style.display = 'none';
  reportContent.style.display = 'block';

  // Render basic info
  caseTitle.textContent = currentReport.caseTitle || '未知病例';
  totalScore.textContent = currentReport.totalScore || 0;
  gradeDisplay.textContent = currentReport.grade || '?';
  gradeDisplay.className = `grade-display grade-${(currentReport.grade || 'f').toLowerCase()}`;

  // Render stats
  decisionCount.textContent = currentReport.decisionCount || 0;
  correctCount.textContent = currentReport.correctCount || 0;
  accuracy.textContent = `${currentReport.accuracy || 0}%`;
  totalTime.textContent = formatTime(currentReport.totalTime || 0);

  // Render radar chart
  renderRadarChart();

  // Render weakness analysis
  renderWeaknessList();

  // Render decision timeline
  renderDecisionTimeline();

  // Render suggestions
  renderSuggestions();
}

function renderRadarChart() {
  const ctx = radarCanvas.getContext('2d');
  const centerX = radarCanvas.width / 2;
  const centerY = radarCanvas.height / 2;
  const radius = Math.min(centerX, centerY) - 60;

  // Clear canvas
  ctx.clearRect(0, 0, radarCanvas.width, radarCanvas.height);

  // Draw background circles
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 5; i++) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, (radius / 5) * i, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Draw axes
  const weaknessAnalysis = currentReport.weaknessAnalysis || [];
  const numAxes = weaknessAnalysis.length || 1;
  const angleStep = (Math.PI * 2) / numAxes;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1;
  for (let i = 0; i < numAxes; i++) {
    const angle = i * angleStep - Math.PI / 2;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  // Draw data polygon
  if (weaknessAnalysis.length > 0) {
    ctx.beginPath();
    weaknessAnalysis.forEach((item, i) => {
      const angle = i * angleStep - Math.PI / 2;
      const value = (item.accuracy || 0) / 100;
      const x = centerX + Math.cos(angle) * radius * value;
      const y = centerY + Math.sin(angle) * radius * value;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.closePath();

    ctx.fillStyle = 'rgba(52, 152, 219, 0.3)';
    ctx.fill();
    ctx.strokeStyle = '#3498db';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw data points
    weaknessAnalysis.forEach((item, i) => {
      const angle = i * angleStep - Math.PI / 2;
      const value = (item.accuracy || 0) / 100;
      const x = centerX + Math.cos(angle) * radius * value;
      const y = centerY + Math.sin(angle) * radius * value;

      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#3498db';
      ctx.fill();
    });
  } else {
    // Draw placeholder circle
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Draw labels
  ctx.fillStyle = '#ecf0f1';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  weaknessAnalysis.forEach((item, i) => {
    const angle = i * angleStep - Math.PI / 2;
    const labelRadius = radius + 30;
    const x = centerX + Math.cos(angle) * labelRadius;
    const y = centerY + Math.sin(angle) * labelRadius;

    // Truncate long category names
    let label = item.category || '未知';
    if (label.length > 6) {
      label = label.substring(0, 6) + '...';
    }
    ctx.fillText(label, x, y);
  });
}

function renderWeaknessList() {
  const weaknesses = currentReport.weaknessAnalysis || [];

  if (weaknesses.length === 0) {
    weaknessList.innerHTML = '<p style="color: #7f8c8d; text-align: center;">暂无弱点数据</p>';
    return;
  }

  weaknessList.innerHTML = weaknesses.map(item => {
    const accuracyValue = item.accuracy || 0;
    let accuracyClass = 'poor';
    if (accuracyValue >= 70) accuracyClass = 'good';
    else if (accuracyValue >= 50) accuracyClass = 'medium';

    const suggestions = item.suggestions || [];

    return `
      <div class="weakness-item">
        <div class="weakness-header">
          <span class="weakness-category">${item.category || '未知类别'}</span>
          <span class="weakness-accuracy ${accuracyClass}">${accuracyValue}%</span>
        </div>
        <div class="weakness-stats">正确: ${item.correctCount || 0}/${item.totalCount || 0}</div>
        ${suggestions.length > 0 ? `
          <ul class="weakness-suggestions">
            ${suggestions.map(s => `<li>${s}</li>`).join('')}
          </ul>
        ` : ''}
      </div>
    `;
  }).join('');
}

function renderDecisionTimeline() {
  const decisions = currentReport.decisionHistory || [];

  if (decisions.length === 0) {
    decisionTimeline.innerHTML = '<p style="color: #7f8c8d; text-align: center;">暂无决策记录</p>';
    return;
  }

  decisionTimeline.innerHTML = decisions.map((decision, index) => {
    const isCorrect = decision.isCorrect;
    const scoreClass = decision.scoreChange >= 0 ? 'positive' : 'negative';
    const scoreSign = decision.scoreChange >= 0 ? '+' : '';

    return `
      <div class="timeline-item ${isCorrect ? 'correct' : 'incorrect'}">
        <div class="timeline-index">${index + 1}</div>
        <div class="timeline-content">
          <div class="timeline-desc">${decision.nodeDescription || '未知场景'}</div>
          <div class="timeline-choice">选择: ${decision.selectedOptionText || decision.selectedOption || '未知'}</div>
          ${decision.feedback ? `<div class="timeline-feedback">${decision.feedback}</div>` : ''}
        </div>
        <div class="timeline-score ${scoreClass}">${scoreSign}${decision.scoreChange || 0}</div>
      </div>
    `;
  }).join('');
}

function renderSuggestions() {
  const suggestions = currentReport.suggestions || [];

  if (suggestions.length === 0) {
    suggestionsList.innerHTML = '<p style="color: #7f8c8d; text-align: center;">暂无建议</p>';
    return;
  }

  suggestionsList.innerHTML = suggestions.map((suggestion, index) => `
    <li>
      <span class="suggestion-number">${index + 1}</span>
      <span>${suggestion}</span>
    </li>
  `).join('');
}

function formatTime(seconds) {
  if (seconds < 60) {
    return `${seconds}秒`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}分${secs}秒`;
}

function exportMarkdown() {
  if (!currentReport) return;

  // Use the export function from review generator on the server
  // For now, we'll just show a toast since server-side export would need additional API
  showToast('Markdown 导出功能开发中', 'error');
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