'use strict';

/* ════════════════════════════════════════════════════════════════════
   STATE
════════════════════════════════════════════════════════════════════ */
const State = {
  stream:    null,   // MediaStream
  mode:      null,   // 'camera' | 'upload'
  history:   JSON.parse(localStorage.getItem('fl_history') || '[]'),
  sessionStats: { total_scans: 0, fresh_count: 0, co2_saved: 0, waste_saved_g: 0 },
};

/* ════════════════════════════════════════════════════════════════════
   ELEMENT REFS
════════════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);

const El = {
  idleScreen:      $('idle-screen'),
  video:           $('video'),
  previewImg:      $('preview-img'),
  scanOverlay:     $('scan-overlay'),
  scanBadge:       $('scan-badge'),

  ctrlIdle:        $('controls-idle'),
  ctrlActive:      $('controls-active'),
  btnCamera:       $('btn-camera'),
  btnUpload:       $('btn-upload'),
  btnAnalyze:      $('btn-analyze'),
  btnReset:        $('btn-reset'),
  fileInput:       $('file-input'),

  reportEmpty:     $('report-empty'),
  reportContent:   $('report-content'),
  reportTs:        $('report-ts'),

  verdictBanner:   $('verdict-banner'),
  verdictIcon:     $('verdict-icon'),
  verdictLabel:    $('verdict-label'),
  verdictStatus:   $('verdict-status'),
  gradeBadge:      $('grade-badge'),
  confPct:         $('conf-pct'),
  confFill:        $('conf-fill'),
  expiryVal:       $('expiry-val'),
  co2Val:          $('co2-val'),
  nutritionVal:    $('nutrition-val'),
  storageVal:      $('storage-val'),
  recipeList:      $('recipe-list'),
  recipesSection:  $('recipes-section'),
  tipBox:          $('tip-box'),
  tipText:         $('tip-text'),

  historyList:     $('history-list'),
  btnClearHistory: $('btn-clear-history'),

  ssScanCount:     $('ss-scans'),
  ssFreshCount:    $('ss-fresh'),
  ssCo2:           $('ss-co2'),
  chipWaste:       $('chip-waste'),

  impCo2:          $('imp-co2'),
  impWaste:        $('imp-waste'),
  impScans:        $('imp-scans'),
  impFresh:        $('imp-fresh'),
  impKm:           $('imp-km'),
  barFresh:        $('bar-fresh'),
  barCo2:          $('bar-co2'),
  pctFresh:        $('pct-fresh'),
  pctCo2:          $('pct-co2'),
};

/* ════════════════════════════════════════════════════════════════════
   TAB NAVIGATION
════════════════════════════════════════════════════════════════════ */
document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', e => {
    e.preventDefault();
    const tab = item.dataset.tab;
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    item.classList.add('active');
    $('tab-' + tab)?.classList.add('active');

    const titles = { scanner: 'Food Analyzer', history: 'Scan History', impact: 'Eco Impact' };
    $('page-title').textContent = titles[tab] || '';
    $('page-sub').textContent = {
      scanner: 'Upload or capture food to assess freshness',
      history: 'Review your previous scans',
      impact:  'Your environmental contribution this session',
    }[tab] || '';

    if (tab === 'history') renderHistory();
    if (tab === 'impact')  renderImpact();
  });
});

/* ════════════════════════════════════════════════════════════════════
   CAMERA
════════════════════════════════════════════════════════════════════ */
El.btnCamera.addEventListener('click', async () => {
  try {
    State.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    El.video.srcObject = State.stream;
    El.video.style.display = 'block';
    El.idleScreen.style.display = 'none';
    El.previewImg.style.display = 'none';
    State.mode = 'camera';
    showActiveControls();
  } catch {
    showToast('Camera permission denied or unavailable.', 'error');
  }
});

/* ════════════════════════════════════════════════════════════════════
   UPLOAD
════════════════════════════════════════════════════════════════════ */
El.btnUpload.addEventListener('click', () => El.fileInput.click());

El.fileInput.addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showToast('Please select a valid image file.', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = ev => {
    El.previewImg.src = ev.target.result;
    El.previewImg.style.display = 'block';
    El.idleScreen.style.display = 'none';
    El.video.style.display = 'none';
    stopCamera();
    State.mode = 'upload';
    showActiveControls();
  };
  reader.readAsDataURL(file);
  El.fileInput.value = '';
});

/* ════════════════════════════════════════════════════════════════════
   ANALYZE
════════════════════════════════════════════════════════════════════ */
El.btnAnalyze.addEventListener('click', () => {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (State.mode === 'camera') {
    canvas.width  = El.video.videoWidth  || 640;
    canvas.height = El.video.videoHeight || 480;
    ctx.drawImage(El.video, 0, 0);
  } else {
    canvas.width  = El.previewImg.naturalWidth;
    canvas.height = El.previewImg.naturalHeight;
    ctx.drawImage(El.previewImg, 0, 0);
  }

  canvas.toBlob(blob => sendToServer(blob), 'image/jpeg', 0.92);
});

async function sendToServer(blob) {
  setScanState('scanning');

  const formData = new FormData();
  formData.append('file', blob, 'food.jpg');

  try {
    const res  = await fetch('/predict', { method: 'POST', body: formData });
    const data = await res.json();

    if (!res.ok) {
      showToast(data.error || 'Analysis failed. Please try again.', 'error');
      setScanState('ready');
      return;
    }

    setScanState('done');
    renderReport(data);
    addToHistory(data);
    renderHistory();          // keep history tab always in sync
    updateStats(data.session_stats);

  } catch {
    showToast('Cannot reach server. Is Flask running?', 'error');
    setScanState('ready');
  }
}

/* ════════════════════════════════════════════════════════════════════
   RESET
════════════════════════════════════════════════════════════════════ */
El.btnReset.addEventListener('click', resetUI);

function resetUI() {
  stopCamera();
  State.mode = null;

  El.video.style.display = 'none';
  El.previewImg.style.display = 'none';
  El.previewImg.src = '';
  El.idleScreen.style.display = 'flex';

  showIdleControls();
  setScanState('ready');
}

/* ════════════════════════════════════════════════════════════════════
   UI STATE HELPERS
════════════════════════════════════════════════════════════════════ */
function showActiveControls() {
  El.ctrlIdle.classList.add('hidden');
  El.ctrlActive.classList.remove('hidden');
}
function showIdleControls() {
  El.ctrlActive.classList.add('hidden');
  El.ctrlIdle.classList.remove('hidden');
}

function setScanState(state) {
  El.scanOverlay.style.display = state === 'scanning' ? 'flex' : 'none';
  El.scanBadge.textContent = { ready: 'Ready', scanning: 'Scanning…', done: 'Complete' }[state] || 'Ready';
  El.scanBadge.className = 'scan-badge' + (state === 'scanning' ? ' scanning' : '');
  El.btnAnalyze.disabled = state === 'scanning';
}

function stopCamera() {
  if (State.stream) {
    State.stream.getTracks().forEach(t => t.stop());
    State.stream = null;
  }
}

/* ════════════════════════════════════════════════════════════════════
   RENDER REPORT
════════════════════════════════════════════════════════════════════ */
function renderReport(data) {
  const isFresh = data.result === 'Fresh';
  const cls     = isFresh ? 'fresh' : 'rotten';

  El.reportEmpty.classList.add('hidden');
  El.reportContent.classList.remove('hidden');
  El.reportContent.classList.add('fade-in');

  El.reportTs.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Verdict
  El.verdictBanner.className = `verdict-banner ${cls}`;
  El.verdictIcon.className   = `verdict-icon ${cls}`;
  El.verdictIcon.textContent  = isFresh ? '✓' : '✕';
  El.verdictLabel.className  = `verdict-label ${cls}`;
  El.verdictLabel.textContent = data.result.toUpperCase();
  El.verdictStatus.textContent = data.status;
  El.gradeBadge.className    = `grade-badge ${cls}`;
  El.gradeBadge.textContent  = data.grade;

  // Confidence
  El.confPct.textContent = data.confidence + '%';
  setTimeout(() => {
    El.confFill.style.width = data.confidence + '%';
  }, 80);

  // Info cells
  El.expiryVal.textContent    = data.expiry;
  El.co2Val.textContent       = isFresh ? data.co2_saved + ' kg' : '0 kg';
  El.nutritionVal.textContent = data.nutrition;
  El.storageVal.textContent   = data.storage;

  // Recipes
  if (isFresh && data.recipes?.length) {
    El.recipeList.innerHTML = data.recipes.map(r => `
      <div class="recipe-card">
        <span class="recipe-name">${r.name}</span>
        <div class="recipe-meta">
          <span class="recipe-tag">${r.time}</span>
          <span class="recipe-tag">${r.difficulty}</span>
        </div>
      </div>
    `).join('');
  } else {
    El.recipeList.innerHTML = '<p class="no-recipe">No recipe suggestions — dispose of safely.</p>';
  }

  // Tip
  El.tipBox.className = `tip-box${isFresh ? '' : ' danger'}`;
  El.tipText.textContent = data.tip;
}

/* ════════════════════════════════════════════════════════════════════
   HISTORY
════════════════════════════════════════════════════════════════════ */
function addToHistory(data) {
  const entry = {
    result:        data.result,
    confidence:    data.confidence,
    grade:         data.grade,
    time:          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    date:          new Date().toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }),
    expiry:        data.expiry,
    status:        data.status,
    tip:           data.tip,
    storage:       data.storage,
    nutrition:     data.nutrition,
    recipes:       data.recipes || [],
    co2_saved:     data.co2_saved,
    waste_saved_g: data.waste_saved_g,
  };
  State.history.unshift(entry);
  if (State.history.length > 50) State.history.pop();
  localStorage.setItem('fl_history', JSON.stringify(State.history));
  updateHistoryBadge();
}

function updateHistoryBadge() {
  const navItem = document.querySelector('[data-tab="history"] span');
  if (!navItem) return;
  const count = State.history.length;
  navItem.textContent = count > 0 ? `History (${count})` : 'History';
}

function renderHistory() {
  if (!El.historyList) return;
  if (!State.history.length) {
    El.historyList.innerHTML = '<div class="empty-history">No scans yet. Analyze some food to see history here.</div>';
    return;
  }

  El.historyList.innerHTML = State.history.map((h, i) => {
    const cls      = h.result.toLowerCase();
    const scanNum  = State.history.length - i;
    const isFresh  = cls === 'fresh';

    const recipesHTML = (h.recipes && h.recipes.length)
      ? h.recipes.map(r => `<span class="hi-recipe-tag">${r.name || r}</span>`).join('')
      : '<span class="hi-recipe-tag muted">No recipes — dispose safely</span>';

    return `
    <div class="hi-card" id="hi-card-${i}">
      <!-- ── Header row (always visible, click to expand) ── -->
      <div class="hi-header" onclick="toggleHistoryCard(${i})">
        <span class="hi-index">#${scanNum}</span>
        <span class="hi-dot ${cls}"></span>
        <div class="hi-info">
          <div class="hi-result ${cls}">${h.result}
            <span class="hi-grade-badge ${cls}">${h.grade || (isFresh ? 'A' : 'F')}</span>
          </div>
          <div class="hi-conf">${h.status || ''} &nbsp;·&nbsp; ${h.confidence}% confidence</div>
        </div>
        <div class="hi-right">
          <span class="hi-time">${h.time}</span>
          <span class="hi-date">${h.date || ''}</span>
        </div>
        <span class="hi-chevron" id="hi-chev-${i}">›</span>
      </div>

      <!-- ── Detail panel (hidden by default) ── -->
      <div class="hi-detail" id="hi-detail-${i}" style="display:none;">
        <div class="hi-detail-grid">
          <div class="hi-detail-cell">
            <span class="hi-dl">Best Before</span>
            <span class="hi-dv">${h.expiry}</span>
          </div>
          <div class="hi-detail-cell">
            <span class="hi-dl">CO₂ Saved</span>
            <span class="hi-dv">${isFresh ? (h.co2_saved || 0.5) + ' kg' : '0 kg'}</span>
          </div>
          <div class="hi-detail-cell">
            <span class="hi-dl">Waste Diverted</span>
            <span class="hi-dv">${isFresh ? (h.waste_saved_g || 250) + ' g' : '0 g'}</span>
          </div>
          <div class="hi-detail-cell">
            <span class="hi-dl">AI Confidence</span>
            <span class="hi-dv">${h.confidence}%</span>
          </div>
          <div class="hi-detail-cell wide">
            <span class="hi-dl">Nutrition Note</span>
            <span class="hi-dv">${h.nutrition || '—'}</span>
          </div>
          <div class="hi-detail-cell wide">
            <span class="hi-dl">Storage Advice</span>
            <span class="hi-dv">${h.storage || '—'}</span>
          </div>
          <div class="hi-detail-cell wide">
            <span class="hi-dl">Tip</span>
            <span class="hi-dv tip-text">${h.tip || '—'}</span>
          </div>
          <div class="hi-detail-cell wide recipes">
            <span class="hi-dl">Recipe Suggestions</span>
            <div class="hi-recipes-row">${recipesHTML}</div>
          </div>
        </div>
      </div>
    </div>`;
  }).join('');
}

function toggleHistoryCard(i) {
  const detail = document.getElementById(`hi-detail-${i}`);
  const chev   = document.getElementById(`hi-chev-${i}`);
  const card   = document.getElementById(`hi-card-${i}`);
  if (!detail) return;
  const open = detail.style.display === 'none';
  detail.style.display  = open ? 'block' : 'none';
  chev.style.transform  = open ? 'rotate(90deg)' : 'rotate(0deg)';
  card.classList.toggle('expanded', open);
}

El.btnClearHistory.addEventListener('click', () => {
  State.history = [];
  localStorage.removeItem('fl_history');
  renderHistory();
  updateHistoryBadge();
});

/* ════════════════════════════════════════════════════════════════════
   STATS & ECO IMPACT
════════════════════════════════════════════════════════════════════ */
function updateStats(stats) {
  if (!stats) return;
  State.sessionStats = stats;

  El.ssScanCount.textContent = stats.total_scans;
  El.ssFreshCount.textContent = stats.fresh_count;
  El.ssCo2.innerHTML = stats.co2_saved.toFixed(1) + '<small>kg</small>';
  El.chipWaste.textContent = stats.waste_saved_g + 'g';
}

function renderImpact() {
  const s = State.sessionStats;
  El.impCo2.textContent   = s.co2_saved.toFixed(2) + ' kg';
  El.impWaste.textContent = s.waste_saved_g + ' g';
  El.impScans.textContent = s.total_scans;
  El.impFresh.textContent = s.fresh_count;
  El.impKm.textContent    = Math.round(s.co2_saved / 0.21 * 10) / 10 + ' km';  // avg car: 210g CO2/km

  const freshPct = s.total_scans ? Math.round(s.fresh_count / s.total_scans * 100) : 0;
  const co2Pct   = Math.min(100, Math.round(s.co2_saved / 1 * 100)); // target: 1 kg

  El.barFresh.style.width = freshPct + '%';
  El.barCo2.style.width   = co2Pct + '%';
  El.pctFresh.textContent = freshPct + '%';
  El.pctCo2.textContent   = co2Pct + '%';
}

/* ════════════════════════════════════════════════════════════════════
   TOAST
════════════════════════════════════════════════════════════════════ */
function showToast(msg, type = 'info') {
  const t = document.createElement('div');
  t.style.cssText = `
    position:fixed;bottom:24px;right:24px;z-index:9999;
    background:${type === 'error' ? 'var(--red-dim)' : 'var(--surface2)'};
    border:1px solid ${type === 'error' ? 'rgba(240,90,90,.3)' : 'var(--border2)'};
    color:${type === 'error' ? 'var(--red)' : 'var(--text)'};
    padding:10px 16px;border-radius:8px;font-size:13px;
    animation:fade-in .25s ease;max-width:320px;line-height:1.4;
  `;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

/* ════════════════════════════════════════════════════════════════════
   INIT — fetch session stats on load
════════════════════════════════════════════════════════════════════ */
(async () => {
  // Restore history badge from localStorage immediately
  updateHistoryBadge();

  try {
    const res  = await fetch('/stats');
    const data = await res.json();
    updateStats(data);
  } catch { /* silently ignore */ }
})();