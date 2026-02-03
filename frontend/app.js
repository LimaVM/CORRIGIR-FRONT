// ============================================
// VEGA CLOUD - Frontend Application
// ============================================

const API = '/api';
const REFRESH_INTERVAL = 3000;

// State
let currentUser = null;
let containers = [];
let selectedContainer = null;
let terminal = null;
let terminalSocket = null;
let fitAddon = null;
let terminalInitialized = false;
let timerIntervals = {};
let containerRefreshInterval = null;
let modalTimerInterval = null;
let modalPollInterval = null;
let pollInterval = null;
let cpuChart = null;
let memChart = null;
let currentPath = '/';
let editorPath = '';
let editorContainerId = null;
let templateCatalog = [];
let selectedTemplate = 'ubuntu';
let adminUsersCache = [];
let adminContainersCache = [];

// DOM Elements
let authPage, dashboardPage, loginForm, registerForm, containersGrid, noContainers, containerModal;

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
  initDOMElements();
  setupAuthTabs();
  setupAuthForms();
  setupDashboard();
  setupSidebar();
  setupModalTabs();
  setupFirewall();
  setupSliders();
  setupAdminFilters();
  await checkAuth();
});

function initDOMElements() {
  authPage = document.getElementById('auth-page');
  dashboardPage = document.getElementById('dashboard-page');
  loginForm = document.getElementById('login-form');
  registerForm = document.getElementById('register-form');
  containersGrid = document.getElementById('containers-grid');
  noContainers = document.getElementById('no-containers');
  containerModal = document.getElementById('container-modal');
}

// ==========================================
// API HELPER
// ==========================================

function apiFetch(url, options = {}) {
  return fetch(url, { credentials: 'include', ...options });
}

// ==========================================
// AUTHENTICATION
// ==========================================

async function checkAuth() {
  try {
    const res = await apiFetch(`${API}/auth/me`);
    if (res.ok) {
      currentUser = await res.json();
      showDashboard();
      startStatusPoller();
    } else {
      currentUser = null;
      showAuth();
    }
  } catch (err) {
    console.error('Auth check error:', err);
    currentUser = null;
    showAuth();
  }
}

function startStatusPoller() {
  if (pollInterval) clearInterval(pollInterval);
  pollInterval = setInterval(async () => {
    if (!currentUser) return;
    try {
      const res = await apiFetch(`${API}/auth/me`);
      if (res.ok) {
        const user = await res.json();
        if (user.is_banned) {
          alert('Sua conta foi banida: ' + (user.ban_reason || 'Violacao dos termos'));
          logout();
          return;
        }
        if (user.is_premium !== currentUser.is_premium) {
          currentUser.is_premium = user.is_premium;
          location.reload();
        }
      } else if (res.status === 401 || res.status === 403) {
        logout();
      }
    } catch (e) { console.error('Poll error:', e); }
  }, 5000);
}

function showAuth() {
  authPage.classList.add('active');
  dashboardPage.classList.remove('active');
  if (location.pathname !== '/login') {
    history.replaceState({}, '', '/login');
  }
}

function showDashboard() {
  authPage.classList.remove('active');
  dashboardPage.classList.add('active');
  if (location.pathname === '/login') {
    history.replaceState({}, '', '/');
  }

  // Update user display
  document.getElementById('user-avatar').textContent = currentUser.username.charAt(0).toUpperCase();
  document.getElementById('user-name').textContent = currentUser.username;
  
  // Update role badge
  const roleEl = document.getElementById('user-role');
  if (currentUser.is_admin) {
    roleEl.textContent = 'Admin';
  } else if (currentUser.is_premium) {
    roleEl.textContent = 'Premium';
  } else {
    roleEl.textContent = 'Free Tier';
  }

  // Show/hide admin nav
  const adminNav = document.querySelector('.nav-admin');
  if (adminNav) {
    if (currentUser.is_admin) {
      adminNav.classList.remove('hidden');
    } else {
      adminNav.classList.add('hidden');
    }
  }

  updateSummaryCounts({
    planLabel: currentUser.is_premium ? 'Premium' : 'Free'
  });

  loadContainers();

  // Auto refresh containers
  if (containerRefreshInterval) clearInterval(containerRefreshInterval);
  containerRefreshInterval = setInterval(() => {
    const viewContainers = document.getElementById('view-containers');
    if (viewContainers && !viewContainers.classList.contains('hidden') && !selectedContainer) {
      loadContainers();
    }
  }, REFRESH_INTERVAL);
}

function setupAuthTabs() {
  const tabs = document.querySelectorAll('.auth-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
      const targetForm = document.getElementById(`${tab.dataset.tab}-form`);
      if (targetForm) targetForm.classList.add('active');
    });
  });
}

function setupAuthForms() {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = loginForm.querySelector('button[type="submit"]');
    const originalContent = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Entrando...';

    try {
      const res = await apiFetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: document.getElementById('login-username').value.trim(),
          password: document.getElementById('login-password').value
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no login');

      currentUser = data;
      showToast('Login realizado com sucesso!', 'success');
      showDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalContent;
    }
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = registerForm.querySelector('button[type="submit"]');
    const originalContent = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Criando...';

    try {
      const res = await apiFetch(`${API}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: document.getElementById('register-username').value.trim(),
          password: document.getElementById('register-password').value
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao criar conta');

      currentUser = data;
      showToast('Conta criada com sucesso!', 'success');
      showDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalContent;
    }
  });
}

async function logout() {
  await apiFetch(`${API}/auth/logout`, { method: 'POST' }).catch(() => {});
  currentUser = null;
  containers = [];
  Object.values(timerIntervals).forEach(clearInterval);
  timerIntervals = {};
  if (containerRefreshInterval) clearInterval(containerRefreshInterval);
  if (pollInterval) clearInterval(pollInterval);
  showAuth();
  showToast('Logout realizado!', 'success');
}

// ==========================================
// DASHBOARD & NAVIGATION
// ==========================================

function setupDashboard() {
  document.getElementById('btn-logout').addEventListener('click', logout);
  document.getElementById('btn-new-container').addEventListener('click', showNewContainerModal);
  document.querySelector('.btn-create-first')?.addEventListener('click', showNewContainerModal);
  document.querySelector('.modal-backdrop')?.addEventListener('click', closeModal);
  document.getElementById('modal-btn-reset')?.addEventListener('click', () => resetTimer(selectedContainer?.id));
  document.getElementById('modal-btn-reset-big')?.addEventListener('click', () => resetTimer(selectedContainer?.id));
  document.getElementById('modal-btn-delete')?.addEventListener('click', () => deleteContainer(selectedContainer?.id));
  document.getElementById('modal-btn-start')?.addEventListener('click', startContainer);
  document.getElementById('modal-btn-stop')?.addEventListener('click', stopContainer);
  document.getElementById('modal-btn-restart')?.addEventListener('click', restartContainer);
}

function setupSidebar() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const view = item.dataset.view;
      if (!view) return;

      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      item.classList.add('active');

      document.querySelectorAll('.dashboard-view').forEach(v => v.classList.add('hidden'));
      const targetView = document.getElementById(`view-${view}`);
      if (targetView) {
        targetView.classList.remove('hidden');

        if (view === 'firewall') loadFirewallView();
        if (view === 'admin' && currentUser?.is_admin) loadAdminView();
      }
    });
  });
}

function updateSummaryCounts({ containerCount, firewallCount, planLabel } = {}) {
  if (containerCount !== undefined) {
    document.getElementById('summary-containers').textContent = containerCount;
  }
  if (firewallCount !== undefined) {
    document.getElementById('summary-firewall').textContent = firewallCount;
  }
  if (planLabel) {
    document.getElementById('summary-plan').textContent = planLabel;
  }
}

// ==========================================
// CONTAINERS
// ==========================================

async function loadContainers() {
  try {
    const res = await apiFetch(`${API}/vm/my`);
    const data = await res.json();
    containers = Array.isArray(data) ? data : [];
    renderContainers();
    updateSummaryCounts({ containerCount: containers.length });
  } catch (err) {
    console.error('Error loading containers:', err);
    containers = [];
    renderContainers();
  }
}

function renderContainers() {
  Object.values(timerIntervals).forEach(clearInterval);
  timerIntervals = {};
  containersGrid.innerHTML = '';

  if (containers.length === 0) {
    noContainers.classList.remove('hidden');
    return;
  }

  noContainers.classList.add('hidden');
  const isPremium = currentUser && (currentUser.is_premium || currentUser.is_admin);

  containers.forEach(ct => {
    const card = document.createElement('div');
    card.className = 'container-card';
    card.onclick = () => openModal(ct);

    card.innerHTML = `
      <div class="container-card-header">
        <span class="container-name">${ct.name}</span>
        <div class="container-status ${ct.state}">
          <span class="status-dot"></span>
          ${getStatusText(ct.state)}
        </div>
      </div>
      <div class="container-details">
        <div class="container-detail">
          <span class="container-detail-label">IP</span>
          <span class="container-detail-value">${ct.ip || 'Aguardando...'}</span>
        </div>
        <div class="container-detail">
          <span class="container-detail-label">Specs</span>
          <span class="container-detail-value">${ct.cores || 2} vCPUs / ${Math.round((ct.memory || 2048) / 1024)}GB RAM</span>
        </div>
        ${getStatsHtml(ct)}
        ${isPremium ? '' : `<div class="container-timer" id="timer-${ct.id}">${formatTime(ct.time_remaining)}</div>`}
      </div>
    `;

    containersGrid.appendChild(card);
    if (!isPremium) startCardTimer(ct);
  });
}

function getStatsHtml(ct) {
  if (ct.state !== 'running') return '';

  const cpu = ct.cpu_usage ? ct.cpu_usage.toFixed(1) : '0.0';
  let ramPercent = 0;
  let ramText = '0 MB';

  if (ct.memory_usage && ct.memory) {
    const totalBytes = ct.memory * 1024 * 1024;
    ramPercent = (ct.memory_usage / totalBytes) * 100;
    const usedMB = ct.memory_usage / 1024 / 1024;
    ramText = usedMB >= 1024 ? `${(usedMB / 1024).toFixed(1)} GB` : `${usedMB.toFixed(0)} MB`;
  }

  return `
    <div class="container-stats">
      <div class="stat-row">
        <span class="stat-label">CPU</span>
        <div class="stat-bar-bg">
          <div class="stat-bar-fill" style="width: ${Math.min(cpu, 100)}%"></div>
        </div>
        <span class="stat-value">${cpu}%</span>
      </div>
      <div class="stat-row">
        <span class="stat-label">RAM</span>
        <div class="stat-bar-bg">
          <div class="stat-bar-fill" style="width: ${Math.min(ramPercent, 100)}%"></div>
        </div>
        <span class="stat-value">${ramText}</span>
      </div>
    </div>
  `;
}

function startCardTimer(ct) {
  if (timerIntervals[ct.id]) clearInterval(timerIntervals[ct.id]);

  let remaining = ct.time_remaining;
  const timerEl = document.getElementById(`timer-${ct.id}`);

  timerIntervals[ct.id] = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(timerIntervals[ct.id]);
      loadContainers();
      return;
    }
    if (timerEl) timerEl.textContent = formatTime(remaining);
  }, 1000);
}

function getStatusText(state) {
  const texts = {
    running: 'Rodando',
    stopped: 'Parado',
    creating: 'Criando...',
    provisioning: 'Configurando...',
    error: 'Erro'
  };
  return texts[state] || state;
}

function formatTime(seconds) {
  if (!seconds || seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ==========================================
// CONTAINER ACTIONS
// ==========================================

async function resetTimer(ctid) {
  if (!ctid) return;

  try {
    const res = await apiFetch(`${API}/vm/${ctid}/reset`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao resetar timer');

    showToast('Timer resetado! +2 horas adicionadas', 'success');
    if (selectedContainer) {
      selectedContainer.time_remaining = data.time_remaining;
      updateModalTimer();
    }
    loadContainers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteContainer(ctid) {
  if (!ctid) return;
  if (!confirm('Tem certeza que deseja destruir este container? Esta acao nao pode ser desfeita.')) return;

  try {
    const res = await apiFetch(`${API}/vm/${ctid}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Erro ao deletar container');
    }

    showToast('Container destruido com sucesso', 'success');
    closeModal();
    loadContainers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function startContainer() {
  if (!selectedContainer) return;
  showToast('Iniciando container...', 'info');
  try {
    const res = await apiFetch(`${API}/vm/${selectedContainer.id}/start`, { method: 'POST' });
    if (!res.ok) throw new Error('Erro ao iniciar');

    showToast('Container iniciado', 'success');
    selectedContainer.state = 'running';
    updatePowerButtons();
    loadContainers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function stopContainer() {
  if (!selectedContainer) return;
  if (!confirm('Deseja parar o container?')) return;
  showToast('Parando container...', 'info');
  try {
    const res = await apiFetch(`${API}/vm/${selectedContainer.id}/stop`, { method: 'POST' });
    if (!res.ok) throw new Error('Erro ao parar');

    showToast('Container parado', 'success');
    selectedContainer.state = 'stopped';
    updatePowerButtons();
    loadContainers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function restartContainer() {
  if (!selectedContainer) return;
  if (!confirm('Deseja reiniciar o container?')) return;
  showToast('Reiniciando...', 'info');
  try {
    const res = await apiFetch(`${API}/vm/${selectedContainer.id}/restart`, { method: 'POST' });
    if (!res.ok) throw new Error('Erro ao reiniciar');
    showToast('Container reiniciado', 'success');
    selectedContainer.state = 'running';
    updatePowerButtons();
    loadContainers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function updatePowerButtons() {
  const btnStart = document.getElementById('modal-btn-start');
  const btnStop = document.getElementById('modal-btn-stop');
  const btnRestart = document.getElementById('modal-btn-restart');
  const btnReset = document.getElementById('modal-btn-reset-big');

  if (!selectedContainer) return;

  const isRunning = selectedContainer.state === 'running';
  const isPremium = currentUser && (currentUser.is_premium || currentUser.is_admin);

  if (isPremium) {
    btnReset.style.display = 'none';
    if (isRunning) {
      btnStart.style.display = 'none';
      btnStop.style.display = 'inline-flex';
      btnRestart.style.display = 'inline-flex';
    } else {
      btnStart.style.display = 'inline-flex';
      btnStop.style.display = 'none';
      btnRestart.style.display = 'none';
    }
  } else {
    btnReset.style.display = 'inline-flex';
    if (isRunning) {
      btnStart.style.display = 'none';
      btnStop.style.display = 'inline-flex';
      btnRestart.style.display = 'inline-flex';
    } else {
      btnStart.style.display = 'none';
      btnStop.style.display = 'none';
      btnRestart.style.display = 'none';
    }
  }
}

// ==========================================
// NEW CONTAINER MODAL
// ==========================================

function setupSliders() {
  const cpuSlider = document.getElementById('cpu-slider');
  const ramSlider = document.getElementById('ram-slider');

  if (cpuSlider) {
    cpuSlider.addEventListener('input', () => {
      document.getElementById('cpu-display').textContent = `${cpuSlider.value} vCPUs`;
    });
  }

  if (ramSlider) {
    ramSlider.addEventListener('input', () => {
      document.getElementById('ram-display').textContent = `${Math.round(ramSlider.value / 1024)} GB`;
    });
  }
}

async function showNewContainerModal() {
  const maxContainers = currentUser?.max_containers ?? 3;
  if (containers.length >= maxContainers) {
    showToast(`Limite de containers atingido (max: ${maxContainers})`, 'error');
    return;
  }

  await updateResourceLimitsDisplay();

  if (!templateCatalog.length) {
    await loadTemplates();
  } else {
    renderTemplateOptions();
  }

  const cpuSlider = document.getElementById('cpu-slider');
  const ramSlider = document.getElementById('ram-slider');
  if (cpuSlider) cpuSlider.value = 2;
  if (ramSlider) ramSlider.value = 2048;
  document.getElementById('cpu-display').textContent = '2 vCPUs';
  document.getElementById('ram-display').textContent = '2 GB';

  document.getElementById('new-container-modal').classList.add('active');
}

function closeNewContainerModal() {
  document.getElementById('new-container-modal').classList.remove('active');
}

async function loadTemplates() {
  try {
    const res = await apiFetch(`${API}/vm/templates`);
    if (!res.ok) return;
    const data = await res.json();
    templateCatalog = Array.isArray(data) ? data : [];
    renderTemplateOptions();
  } catch (err) {
    console.error(err);
  }
}

function renderTemplateOptions() {
  const container = document.getElementById('template-options');
  if (!container) return;

  if (!templateCatalog.length) {
    container.innerHTML = '<div class="table-empty">Nenhum template disponivel.</div>';
    return;
  }

  if (!templateCatalog.find(t => t.id === selectedTemplate)) {
    selectedTemplate = templateCatalog[0].id;
  }

  container.innerHTML = templateCatalog.map(tmpl => {
    const isSelected = tmpl.id === selectedTemplate;
    return `
      <div class="template-option ${isSelected ? 'selected' : ''}" data-template="${tmpl.id}">
        <div class="template-icon"><i class="fab fa-ubuntu"></i></div>
        <div class="template-info">
          <span class="template-name">${tmpl.name || tmpl.id}</span>
          <span class="template-desc">${tmpl.description || 'Template disponivel'}</span>
        </div>
        <div class="template-check">
          ${isSelected ? '<i class="fas fa-check"></i>' : ''}
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.template-option').forEach(el => {
    el.addEventListener('click', () => {
      selectedTemplate = el.dataset.template;
      renderTemplateOptions();
    });
  });
}

async function updateResourceLimitsDisplay() {
  try {
    const res = await apiFetch(`${API}/account/resources`);
    if (!res.ok) return;
    const data = await res.json();

    document.getElementById('cpu-available').textContent = data.available_cores;
    const availMem = Math.max(0, data.available_memory || 0);
    document.getElementById('ram-available').textContent = (availMem / 1024).toFixed(1);

    const cpuMaxLabel = document.getElementById('cpu-max-label');
    const ramMaxLabel = document.getElementById('ram-max-label');
    if (cpuMaxLabel) cpuMaxLabel.textContent = `Max: ${data.max_cores_per_container}`;
    if (ramMaxLabel) ramMaxLabel.textContent = `Max: ${data.max_memory_per_container / 1024} GB`;

    const cpuSlider = document.getElementById('cpu-slider');
    const ramSlider = document.getElementById('ram-slider');
    if (cpuSlider) cpuSlider.max = data.max_cores_per_container;
    if (ramSlider) ramSlider.max = data.max_memory_per_container;
  } catch (err) {
    console.error(err);
  }
}

async function handleCreateContainer(e) {
  e.preventDefault();

  const btn = document.getElementById('btn-create-submit');
  const originalContent = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Criando...';

  const cores = parseInt(document.getElementById('cpu-slider').value);
  const memory = parseInt(document.getElementById('ram-slider').value);

  try {
    const res = await apiFetch(`${API}/vm/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template: selectedTemplate,
        cores: cores,
        memory: memory
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao criar container');

    showToast('Container criado com sucesso!', 'success');
    closeNewContainerModal();
    document.querySelector('[data-view="containers"]')?.click();
    await loadContainers();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalContent;
  }
}

// ==========================================
// CONTAINER MODAL
// ==========================================

function setupModalTabs() {
  document.querySelectorAll('.modal-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.modal-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.modal-tab-content').forEach(c => c.classList.remove('active'));

      tab.classList.add('active');
      const targetId = `tab-${tab.dataset.tab}`;
      const target = document.getElementById(targetId);
      if (target) target.classList.add('active');

      if (tab.dataset.tab === 'terminal' && selectedContainer) {
        ensureTerminalReady(selectedContainer.id);
      }
      if (tab.dataset.tab === 'snapshots') {
        loadSnapshots(selectedContainer?.id);
      }
      if (tab.dataset.tab === 'monitoring') {
        loadMonitoring(selectedContainer?.id);
      }
      if (tab.dataset.tab === 'files') {
        loadFiles(selectedContainer?.id, currentPath);
      }
    });
  });
}

function openModal(ct) {
  selectedContainer = ct;
  currentPath = '/';
  terminalInitialized = false;
  containerModal.classList.add('active');

  document.getElementById('modal-title').textContent = ct.name;

  const statusEl = document.getElementById('modal-status');
  statusEl.className = `status-badge ${ct.state}`;
  document.getElementById('modal-status-text').textContent = getStatusText(ct.state);

  document.getElementById('modal-ip').textContent = ct.ip || 'Aguardando...';
  document.getElementById('modal-password').textContent = ct.password || '******';

  // Reset tabs
  document.querySelectorAll('.modal-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.modal-tab-content').forEach(c => c.classList.remove('active'));
  document.querySelector('.modal-tab[data-tab="info"]')?.classList.add('active');
  document.getElementById('tab-info')?.classList.add('active');

  const isPremium = currentUser && (currentUser.is_premium || currentUser.is_admin);
  const timerCard = document.getElementById('timer-card');
  const resetBtnSmall = document.getElementById('modal-btn-reset');
  const resetBtnBig = document.getElementById('modal-btn-reset-big');

  if (isPremium) {
    if (timerCard) timerCard.style.display = 'none';
    if (resetBtnSmall) resetBtnSmall.style.display = 'none';
    if (resetBtnBig) resetBtnBig.style.display = 'none';
  } else {
    if (timerCard) timerCard.style.display = 'flex';
    if (resetBtnSmall) resetBtnSmall.style.display = 'flex';
    if (resetBtnBig) resetBtnBig.style.display = 'inline-flex';
    updateModalTimer();
  }

  updateExternalSSH(ct);
  updatePowerButtons();
  startModalPolling();
}

function closeModal() {
  containerModal.classList.remove('active');
  if (terminalSocket) terminalSocket.close();
  if (terminal) terminal.dispose();
  terminal = null;
  terminalSocket = null;
  fitAddon = null;
  terminalInitialized = false;
  selectedContainer = null;

  if (modalTimerInterval) clearInterval(modalTimerInterval);
  if (modalPollInterval) clearInterval(modalPollInterval);
}

function updateModalTimer() {
  if (modalTimerInterval) clearInterval(modalTimerInterval);
  if (!selectedContainer) return;

  let remaining = selectedContainer.time_remaining;
  const timerEl = document.getElementById('modal-timer');
  if (timerEl) timerEl.textContent = formatTime(remaining);

  modalTimerInterval = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(modalTimerInterval);
      return;
    }
    if (timerEl) timerEl.textContent = formatTime(remaining);
  }, 1000);
}

function startModalPolling() {
  if (modalPollInterval) clearInterval(modalPollInterval);

  modalPollInterval = setInterval(async () => {
    if (!selectedContainer) return;
    try {
      const res = await apiFetch(`${API}/vm/${selectedContainer.id}`);
      if (res.ok) {
        const data = await res.json();
        selectedContainer.state = data.state || selectedContainer.state;
        if (typeof data.time_remaining === 'number') {
          selectedContainer.time_remaining = data.time_remaining;
        }
        document.getElementById('modal-ip').textContent = data.ip || 'Aguardando...';
        document.getElementById('modal-password').textContent = data.password || '******';
        
        const statusEl = document.getElementById('modal-status');
        statusEl.className = `status-badge ${data.state}`;
        document.getElementById('modal-status-text').textContent = getStatusText(data.state);
        
        updateExternalSSH(data);
        updatePowerButtons();
      }
    } catch (e) {}
  }, 5000);
}

function updateExternalSSH(ct) {
  const card = document.getElementById('card-external-ssh');
  const valueEl = document.getElementById('modal-external-ssh');

  if (ct.external_port && ct.external_port > 0 && ct.public_ip) {
    card.style.display = 'flex';
    valueEl.textContent = `ssh root@${ct.public_ip} -p ${ct.external_port}`;
  } else {
    card.style.display = 'none';
  }
}

// ==========================================
// TERMINAL
// ==========================================

function ensureTerminalReady(vmId) {
  if (!vmId) return;
  if (!terminalInitialized) {
    initTerminal(vmId);
    terminalInitialized = true;
  }
  setTimeout(() => {
    if (fitAddon) fitAddon.fit();
    terminal?.focus();
  }, 200);
}

function initTerminal(vmId) {
  if (terminal) terminal.dispose();

  terminal = new Terminal({
    cursorBlink: true,
    fontSize: 14,
    fontFamily: 'Menlo, Monaco, "Courier New", monospace',
    theme: {
      background: '#0d1117',
      foreground: '#c9d1d9',
    }
  });

  fitAddon = new FitAddon.FitAddon();
  terminal.loadAddon(fitAddon);
  terminal.open(document.getElementById('terminal-container'));
  fitAddon.fit();

  terminal.onData(data => {
    if (terminalSocket && terminalSocket.readyState === WebSocket.OPEN) {
      terminalSocket.send(data);
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    try {
      fitAddon.fit();
      if (terminalSocket && terminalSocket.readyState === WebSocket.OPEN) {
        terminalSocket.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }));
      }
    } catch (e) {}
  });
  resizeObserver.observe(document.getElementById('terminal-container'));

  connectTerminalWS(vmId);

  setTimeout(() => {
    try {
      fitAddon.fit();
      if (terminalSocket && terminalSocket.readyState === WebSocket.OPEN) {
        terminalSocket.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }));
      }
    } catch (e) {}
    terminal.focus();
  }, 300);
}

function connectTerminalWS(vmId) {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${location.host}/api/vm/${vmId}/terminal`;
  if (terminalSocket) terminalSocket.close();
  terminalSocket = new WebSocket(wsUrl, 'binary');
  terminalSocket.binaryType = 'arraybuffer';

  terminalSocket.onmessage = (e) => {
    if (terminal) {
      if (e.data instanceof ArrayBuffer) {
        terminal.write(new Uint8Array(e.data));
      } else {
        terminal.write(e.data);
      }
    }
  };
  terminalSocket.onopen = () => terminal?.writeln('\r\n\x1b[32mConectado via WebSocket!\x1b[0m\r\n');
  terminalSocket.onclose = () => terminal?.writeln('\r\n\x1b[31mDesconectado.\x1b[0m\r\n');
}

window.terminalPaste = async function() {
  try {
    const text = await navigator.clipboard.readText();
    if (terminalSocket && terminalSocket.readyState === WebSocket.OPEN) {
      terminalSocket.send(text);
    }
  } catch (e) {
    showToast('Erro ao acessar clipboard', 'error');
  }
};

window.terminalClear = function() {
  terminal?.clear();
};

window.terminalReconnect = function() {
  if (!selectedContainer?.id) return;
  connectTerminalWS(selectedContainer.id);
  showToast('Reconectando terminal...', 'info');
};

// ==========================================
// SNAPSHOTS
// ==========================================

async function loadSnapshots(ctid) {
  const tbody = document.getElementById('snapshots-tbody');
  const loading = document.getElementById('snapshots-loading');
  const empty = document.getElementById('snapshots-empty');
  if (!ctid || !tbody) return;

  loading?.classList.remove('hidden');
  empty?.classList.add('hidden');
  tbody.innerHTML = '';

  try {
    const res = await apiFetch(`${API}/vm/${ctid}/snapshots`);
    if (!res.ok) throw new Error('Erro ao carregar snapshots');

    const data = await res.json();
    const snapshots = Array.isArray(data) ? data : [];
    loading?.classList.add('hidden');

    if (!snapshots.length) {
      empty?.classList.remove('hidden');
      return;
    }

    snapshots.forEach(snap => {
      const safeName = JSON.stringify(snap.name || '');
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${snap.name || 'snapshot'}</td>
        <td>${snap.snaptime ? new Date(snap.snaptime * 1000).toLocaleString() : '-'}</td>
        <td>
          <button class="btn-icon-sm" onclick="restoreSnapshot(${safeName})"><i class="fas fa-undo"></i></button>
          <button class="btn-icon-sm" onclick="deleteSnapshot(${safeName})"><i class="fas fa-trash"></i></button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    loading?.classList.add('hidden');
    empty?.classList.remove('hidden');
    showToast(err.message, 'error');
  }
}

window.createSnapshot = async function() {
  if (!selectedContainer) return;
  const name = prompt('Nome do snapshot:');
  if (!name) return;

  try {
    const res = await apiFetch(`${API}/vm/${selectedContainer.id}/snapshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Erro ao criar snapshot');
    }
    showToast('Snapshot criado!', 'success');
    loadSnapshots(selectedContainer.id);
  } catch (err) {
    showToast(err.message, 'error');
  }
};

window.restoreSnapshot = async function(name) {
  if (!selectedContainer || !name) return;
  if (!confirm(`Restaurar snapshot "${name}"?`)) return;

  try {
    const res = await apiFetch(`${API}/vm/${selectedContainer.id}/snapshots/${encodeURIComponent(name)}/restore`, {
      method: 'POST'
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Erro ao restaurar');
    }
    showToast('Snapshot restaurado!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
};

window.deleteSnapshot = async function(name) {
  if (!selectedContainer || !name) return;
  if (!confirm(`Deletar snapshot "${name}"?`)) return;

  try {
    const res = await apiFetch(`${API}/vm/${selectedContainer.id}/snapshots/${encodeURIComponent(name)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Erro ao deletar');
    }
    showToast('Snapshot removido!', 'success');
    loadSnapshots(selectedContainer.id);
  } catch (err) {
    showToast(err.message, 'error');
  }
};

// ==========================================
// MONITORING
// ==========================================

async function loadMonitoring(ctid) {
  const status = document.getElementById('monitoring-status');
  const cpuCurrent = document.getElementById('monitoring-cpu-current');
  const ramCurrent = document.getElementById('monitoring-ram-current');
  const timeframeSelect = document.getElementById('monitoring-timeframe');
  if (!ctid) return;

  if (status) status.textContent = 'Carregando...';
  const timeframe = timeframeSelect?.value || 'hour';

  try {
    const res = await apiFetch(`${API}/vm/${ctid}/graphs?timeframe=${encodeURIComponent(timeframe)}`);
    if (!res.ok) throw new Error('Erro ao carregar metricas');

    const points = await res.json();
    if (status) status.textContent = points.length ? 'Atualizado' : 'Sem dados';

    const labels = points.map(p => new Date(p.time * 1000).toLocaleTimeString());
    const cpuSeries = points.map(p => (p.cpu || 0) * 100);
    const memSeries = points.map(p => {
      if (!p.mem || !p.maxmem) return 0;
      return (p.mem / p.maxmem) * 100;
    });

    const latestCpu = cpuSeries[cpuSeries.length - 1] || 0;
    const latestMem = memSeries[memSeries.length - 1] || 0;
    if (cpuCurrent) cpuCurrent.textContent = `${latestCpu.toFixed(1)}%`;
    if (ramCurrent) ramCurrent.textContent = `${latestMem.toFixed(1)}%`;

    updateChart('cpu', labels, cpuSeries, 'CPU (%)', 'rgba(255, 77, 0, 0.6)');
    updateChart('memory', labels, memSeries, 'Memoria (%)', 'rgba(59, 130, 246, 0.6)');
  } catch (err) {
    if (status) status.textContent = 'Erro';
    showToast(err.message, 'error');
  }
}

function updateChart(type, labels, data, label, color) {
  const canvasId = type === 'cpu' ? 'cpu-chart' : 'memory-chart';
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;

  const chartRef = type === 'cpu' ? cpuChart : memChart;
  if (chartRef) chartRef.destroy();

  const chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label,
        data,
        borderColor: color,
        backgroundColor: color.replace('0.6', '0.15'),
        fill: true,
        tension: 0.25,
        pointRadius: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { color: '#9ca3af' },
          grid: { color: 'rgba(255,255,255,0.05)' }
        },
        x: {
          ticks: { color: '#9ca3af', maxTicksLimit: 6 },
          grid: { color: 'rgba(255,255,255,0.05)' }
        }
      }
    }
  });

  if (type === 'cpu') cpuChart = chart;
  else memChart = chart;
}

// ==========================================
// FILE MANAGER
// ==========================================

async function loadFiles(ctid, path) {
  currentPath = path || '/';
  const tbody = document.getElementById('files-tbody');
  const loading = document.getElementById('files-loading');
  const error = document.getElementById('files-error');
  const backBtn = document.getElementById('files-back-btn');

  if (!tbody) return;

  tbody.innerHTML = '';
  loading?.classList.remove('hidden');
  error?.classList.add('hidden');

  updateBreadcrumbs(ctid);
  if (backBtn) {
    backBtn.disabled = currentPath === '/';
    backBtn.style.opacity = currentPath === '/' ? '0.5' : '1';
  }

  try {
    const res = await apiFetch(`${API}/vm/${ctid}/files?path=${encodeURIComponent(currentPath)}`);
    if (res.ok) {
      const data = await res.json();
      const files = Array.isArray(data) ? data : [];
      loading?.classList.add('hidden');

      files.sort((a, b) => {
        if (a.is_dir && !b.is_dir) return -1;
        if (!a.is_dir && b.is_dir) return 1;
        return a.name.localeCompare(b.name);
      });

      if (currentPath !== '/') {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><i class="fas fa-folder" style="color:var(--warning);"></i></td>
          <td><a href="#" onclick="navigateUp(${ctid}); return false;">..</a></td>
          <td>-</td><td>-</td><td>-</td><td></td>
        `;
        tbody.appendChild(tr);
      }

      if (!files.length && currentPath === '/') {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="6" style="text-align:center;color:var(--text-muted);padding:1rem;">Nenhum arquivo encontrado.</td>`;
        tbody.appendChild(tr);
        return;
      }

      files.forEach(f => {
        const entryPath = joinPath(currentPath, f.name);
        const safeEntryPath = JSON.stringify(entryPath);
        let size = f.size + ' B';
        if (f.size > 1024) size = (f.size / 1024).toFixed(1) + ' KB';
        if (f.size > 1024 * 1024) size = (f.size / 1024 / 1024).toFixed(1) + ' MB';

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><i class="fas ${f.is_dir ? 'fa-folder' : 'fa-file-alt'}" style="color:${f.is_dir ? 'var(--warning)' : 'var(--text-muted)'};"></i></td>
          <td><a href="#" onclick="${f.is_dir ? `loadFiles(${ctid}, ${safeEntryPath})` : `openEditor(${ctid}, ${safeEntryPath})`}; return false;">${f.name}</a></td>
          <td>${size}</td>
          <td style="font-family:var(--font-mono);font-size:0.8rem;">${f.permissions}</td>
          <td>${f.mod_time}</td>
          <td>${!f.is_dir ? `<button class="btn-icon-sm" onclick="openEditor(${ctid}, ${safeEntryPath})"><i class="fas fa-edit"></i></button>` : ''}</td>
        `;
        tbody.appendChild(tr);
      });
    } else {
      throw new Error('Erro ao carregar arquivos');
    }
  } catch (e) {
    loading?.classList.add('hidden');
    error?.classList.remove('hidden');
    showToast(e.message, 'error');
  }
}

function updateBreadcrumbs(ctid) {
  const el = document.getElementById('file-breadcrumbs');
  if (!el) return;

  const parts = currentPath.split('/').filter(p => p);
  let html = `<a href="#" onclick="loadFiles(${ctid}, '/'); return false;">/</a>`;
  let buildPath = '';

  parts.forEach(p => {
    buildPath += '/' + p;
    const safePath = JSON.stringify(buildPath);
    html += ` <span>/</span> <a href="#" onclick="loadFiles(${ctid}, ${safePath}); return false;">${p}</a>`;
  });

  el.innerHTML = html;
}

function navigateUp(ctid) {
  if (!ctid || currentPath === '/') return;
  const parts = currentPath.split('/').filter(p => p);
  parts.pop();
  const newPath = '/' + parts.join('/') || '/';
  loadFiles(ctid, newPath);
}

function joinPath(base, name) {
  return base === '/' ? '/' + name : base + '/' + name;
}

window.openEditor = async function(ctid, path) {
  const modal = document.getElementById('editor-modal');
  const contentArea = document.getElementById('editor-content');
  const title = document.getElementById('editor-filename');

  contentArea.value = 'Carregando...';
  title.textContent = path;
  editorPath = path;
  editorContainerId = ctid;

  modal.classList.add('active');

  try {
    const res = await apiFetch(`${API}/vm/${ctid}/files/content?path=${encodeURIComponent(path)}`);
    if (res.ok) {
      const data = await res.json();
      contentArea.value = data.content;
    } else {
      contentArea.value = 'Erro ao carregar arquivo.';
    }
  } catch (e) {
    contentArea.value = 'Erro de conexao.';
  }
};

window.saveFile = async function() {
  const content = document.getElementById('editor-content').value;

  try {
    const res = await apiFetch(`${API}/vm/${editorContainerId}/files/content`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: editorPath, content: content })
    });

    if (res.ok) {
      showToast('Arquivo salvo!', 'success');
      closeEditorModal();
    } else {
      showToast('Erro ao salvar arquivo', 'error');
    }
  } catch (e) {
    showToast('Erro de conexao', 'error');
  }
};

window.closeEditorModal = function() {
  document.getElementById('editor-modal').classList.remove('active');
};

// ==========================================
// FIREWALL
// ==========================================

function setupFirewall() {
  document.getElementById('btn-add-rule')?.addEventListener('click', openFirewallModal);
  document.getElementById('firewall-form')?.addEventListener('submit', handleCreateFirewallRule);
}

async function loadFirewallView() {
  await loadContainers();
  loadAllFirewallRules();
}

async function loadAllFirewallRules() {
  const tbody = document.querySelector('#firewall-table tbody');
  const loading = document.getElementById('firewall-loading');
  const empty = document.getElementById('firewall-empty');

  if (!tbody) return;

  loading?.classList.remove('hidden');
  tbody.innerHTML = '';
  empty?.classList.add('hidden');

  let allRules = [];

  for (const ct of containers) {
    try {
      const res = await apiFetch(`${API}/firewall?container_id=${ct.id}`);
      if (res.ok) {
        const rules = await res.json();
        rules.forEach(r => r.containerName = ct.name);
        allRules = [...allRules, ...rules];
      }
    } catch (e) {}
  }

  loading?.classList.add('hidden');
  
  if (allRules.length === 0) {
    empty?.classList.remove('hidden');
    updateSummaryCounts({ firewallCount: 0 });
  } else {
    renderFirewallRules(allRules);
  }
}

function renderFirewallRules(rules) {
  const tbody = document.querySelector('#firewall-table tbody');
  tbody.innerHTML = '';
  updateSummaryCounts({ firewallCount: rules.length });

  rules.forEach(rule => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${rule.id}</td>
      <td>${rule.containerName || rule.container_id}</td>
      <td><span class="badge badge-${rule.protocol}">${rule.protocol.toUpperCase()}</span></td>
      <td>${rule.internal_port}</td>
      <td class="mono" style="color:var(--accent-primary);">${rule.external_port}</td>
      <td>
        <button class="btn-danger btn-sm" onclick="deleteFirewallRule(${rule.id})">
          <i class="fas fa-trash"></i> Excluir
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function openFirewallModal() {
  const select = document.getElementById('fw-container-select');
  select.innerHTML = '<option value="">Selecione...</option>';

  containers.forEach(ct => {
    const opt = document.createElement('option');
    opt.value = ct.id;
    opt.textContent = `${ct.name} (${ct.ip})`;
    select.appendChild(opt);
  });

  document.getElementById('firewall-modal').classList.add('active');
}

function closeFirewallModal() {
  document.getElementById('firewall-modal').classList.remove('active');
}

async function handleCreateFirewallRule(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const oldText = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Criando...';

  const containerId = parseInt(document.getElementById('fw-container-select').value);
  const protocol = document.querySelector('input[name="protocol"]:checked').value;
  const port = parseInt(document.getElementById('fw-internal-port').value);

  try {
    const res = await apiFetch(`${API}/firewall/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        container_id: containerId,
        internal_port: port,
        protocol: protocol
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao criar regra');

    showToast('Regra criada!', 'success');
    closeFirewallModal();
    loadAllFirewallRules();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = oldText;
  }
}

window.deleteFirewallRule = async function(id) {
  if (!confirm('Remover esta regra de firewall?')) return;

  try {
    const res = await apiFetch(`${API}/firewall/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Erro ao deletar regra');

    showToast('Regra removida!', 'success');
    loadAllFirewallRules();
  } catch (err) {
    showToast(err.message, 'error');
  }
};

// ==========================================
// ADMIN PANEL
// ==========================================

async function loadAdminView() {
  await Promise.all([
    fetchAdminStats(),
    fetchAdminUsers(),
    fetchAdminContainers()
  ]);
}

async function fetchAdminStats() {
  try {
    const res = await apiFetch(`${API}/admin/stats`);
    if (res.ok) {
      const stats = await res.json();
      const node = stats.node || stats;
      document.getElementById('admin-cpu').textContent = (node.cpu * 100).toFixed(1) + '%';

      const totalRam = (node.memory.total / 1024 / 1024 / 1024).toFixed(1);
      const usedRam = (node.memory.used / 1024 / 1024 / 1024).toFixed(1);
      document.getElementById('admin-ram').textContent = `${usedRam}/${totalRam} GB`;

      const uptimeDays = Math.floor(node.uptime / 86400);
      document.getElementById('admin-uptime').textContent = `${uptimeDays} dias`;

      document.getElementById('admin-users-count').textContent = stats.total_users ?? '-';
      document.getElementById('admin-containers-count').textContent = stats.total_containers ?? '-';
      document.getElementById('admin-running-count').textContent = stats.running_containers ?? '-';
    }
  } catch (e) { console.error(e); }
}

async function fetchAdminUsers() {
  try {
    const res = await apiFetch(`${API}/admin/users`);
    if (res.ok) {
      adminUsersCache = await res.json();
      renderAdminUsers(getFilteredAdminUsers());
    }
  } catch (err) {
    showToast('Erro ao carregar usuarios', 'error');
  }
}

async function fetchAdminContainers() {
  try {
    const res = await apiFetch(`${API}/admin/containers`);
    if (res.ok) {
      adminContainersCache = await res.json();
      renderAdminContainers(getFilteredAdminContainers());
    }
  } catch (e) { console.error(e); }
}

function setupAdminFilters() {
  document.getElementById('admin-user-search')?.addEventListener('input', () => renderAdminUsers(getFilteredAdminUsers()));
  document.getElementById('admin-user-filter')?.addEventListener('change', () => renderAdminUsers(getFilteredAdminUsers()));
  document.getElementById('admin-container-search')?.addEventListener('input', () => renderAdminContainers(getFilteredAdminContainers()));
  document.getElementById('admin-container-filter')?.addEventListener('change', () => renderAdminContainers(getFilteredAdminContainers()));
}

function getFilteredAdminUsers() {
  const query = (document.getElementById('admin-user-search')?.value || '').toLowerCase();
  const filter = document.getElementById('admin-user-filter')?.value || 'all';

  return adminUsersCache.filter(user => {
    const matchesQuery = !query || [user.username, String(user.id), user.register_ip || ''].some(f => f.toLowerCase().includes(query));
    if (!matchesQuery) return false;
    if (filter === 'premium') return user.is_premium;
    if (filter === 'admin') return user.is_admin;
    if (filter === 'banned') return user.is_banned;
    return true;
  });
}

function getFilteredAdminContainers() {
  const query = (document.getElementById('admin-container-search')?.value || '').toLowerCase();
  const filter = document.getElementById('admin-container-filter')?.value || 'all';

  return adminContainersCache.filter(ct => {
    const matchesQuery = !query || [ct.name, ct.owner, String(ct.id)].some(f => (f || '').toLowerCase().includes(query));
    if (!matchesQuery) return false;
    if (filter === 'all') return true;
    return ct.state === filter;
  });
}

function renderAdminUsers(users) {
  const tbody = document.querySelector('#admin-users-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  users.forEach(u => {
    const tr = document.createElement('tr');
    const safeUsername = JSON.stringify(u.username);
    const isSuperAdmin = u.username === 'vega-admin';
    const isSelf = currentUser && currentUser.id === u.id;
    const badges = [
      u.is_admin ? '<span class="badge badge-admin">ADMIN</span>' : '',
      u.is_premium ? '<span class="badge badge-warning">PREMIUM</span>' : '',
      u.is_banned ? '<span class="badge badge-danger">BANIDO</span>' : ''
    ].filter(Boolean).join(' ');

    tr.innerHTML = `
      <td>${u.id}</td>
      <td>${u.username}</td>
      <td>${u.register_ip || '-'}</td>
      <td>${u.container_count || 0}</td>
      <td>${u.last_login || '-'}</td>
      <td>${badges || '-'}</td>
      <td style="display:flex;gap:0.25rem;justify-content:flex-end;">
        <button class="btn-icon-sm" onclick="handleResetUserPassword(${u.id}, ${safeUsername})" title="Resetar senha"><i class="fas fa-key"></i></button>
        <button class="btn-icon-sm" ${isSuperAdmin ? 'disabled' : ''} onclick="toggleUserAdmin(${u.id}, ${u.is_admin})" title="${u.is_admin ? 'Remover Admin' : 'Tornar Admin'}"><i class="fas fa-shield-alt" style="color:${u.is_admin ? 'var(--accent-primary)' : 'var(--text-muted)'}"></i></button>
        <button class="btn-icon-sm" onclick="toggleUserPremium(${u.id}, ${u.is_premium})" title="${u.is_premium ? 'Remover Premium' : 'Dar Premium'}"><i class="fas fa-crown" style="color:${u.is_premium ? 'gold' : 'var(--text-muted)'}"></i></button>
        <button class="btn-icon-sm" onclick="toggleUserBan(${u.id}, ${u.is_banned}, ${safeUsername})" title="${u.is_banned ? 'Desbanir' : 'Banir'}"><i class="fas fa-gavel" style="color:${u.is_banned ? 'var(--success)' : 'var(--danger)'}"></i></button>
        <button class="btn-icon-sm" ${isSelf ? 'disabled' : ''} onclick="revokeUserSessions(${u.id}, ${safeUsername})" title="Revogar sessoes"><i class="fas fa-user-lock"></i></button>
        <button class="btn-icon-sm" ${isSuperAdmin ? 'disabled' : ''} onclick="deleteUser(${u.id}, ${safeUsername})" title="Deletar"><i class="fas fa-trash" style="color:var(--danger)"></i></button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function renderAdminContainers(list) {
  const tbody = document.querySelector('#admin-containers-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  list.forEach(c => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${c.id}</td>
      <td>${c.name}</td>
      <td>${c.owner}</td>
      <td>${c.ip}</td>
      <td><span class="badge badge-${c.state}">${c.state}</span></td>
      <td>${Math.round(c.memory / 1024)}GB / ${c.cores}vCPU</td>
      <td>
        <button class="btn-icon-sm" onclick="openAdminContainer(${c.id})"><i class="fas fa-terminal"></i></button>
        <button class="btn-icon-sm" onclick="adminDeleteContainer(${c.id})"><i class="fas fa-trash" style="color:var(--danger)"></i></button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

window.openAdminContainer = async function(ctid) {
  try {
    const res = await apiFetch(`${API}/vm/${ctid}`);
    if (!res.ok) throw new Error('Erro ao carregar container');
    const container = await res.json();
    openModal(container);
  } catch (err) {
    showToast(err.message, 'error');
  }
};

window.adminDeleteContainer = async function(ctid) {
  if (!confirm(`Deletar container ${ctid}?`)) return;
  try {
    const res = await apiFetch(`${API}/vm/${ctid}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Erro ao deletar');
    showToast('Container deletado!', 'success');
    loadAdminView();
  } catch (err) {
    showToast(err.message, 'error');
  }
};

window.handleResetUserPassword = async function(userId, username) {
  const newPass = prompt(`Nova senha para ${username}:`);
  if (!newPass || newPass.length < 6) {
    if (newPass) alert('Senha deve ter no minimo 6 caracteres');
    return;
  }

  try {
    const res = await apiFetch(`${API}/admin/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, new_password: newPass })
    });
    if (res.ok) {
      showToast('Senha alterada!', 'success');
    } else {
      const d = await res.json();
      showToast(d.error, 'error');
    }
  } catch (e) {
    showToast('Erro ao resetar senha', 'error');
  }
};

window.toggleUserPremium = async function(userId, isPremium) {
  if (!confirm(`${isPremium ? 'Remover' : 'Adicionar'} status Premium?`)) return;

  try {
    const res = await apiFetch(`${API}/admin/users/${userId}/premium`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ premium: !isPremium })
    });
    if (res.ok) {
      showToast('Status atualizado!', 'success');
      loadAdminView();
    } else {
      const d = await res.json();
      showToast(d.error || 'Erro', 'error');
    }
  } catch (e) {
    showToast('Erro de conexao', 'error');
  }
};

window.toggleUserAdmin = async function(userId, isAdmin) {
  if (!confirm(`${isAdmin ? 'Remover' : 'Conceder'} privilegios admin?`)) return;

  try {
    const res = await apiFetch(`${API}/admin/users/${userId}/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin: !isAdmin })
    });
    if (res.ok) {
      showToast('Permissao atualizada!', 'success');
      loadAdminView();
    } else {
      const d = await res.json();
      showToast(d.error || 'Erro', 'error');
    }
  } catch (e) {
    showToast('Erro de conexao', 'error');
  }
};

window.toggleUserBan = async function(userId, isBanned, username) {
  let ban = !isBanned;
  let reason = '';

  if (ban) {
    reason = prompt('Motivo do banimento:');
    if (!reason) return;
  } else {
    if (!confirm('Desbanir este usuario?')) return;
  }

  try {
    const res = await apiFetch(`${API}/admin/users/${userId}/ban`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ban: ban, reason: reason })
    });
    if (res.ok) {
      showToast(ban ? 'Usuario banido!' : 'Usuario desbanido!', 'success');
      loadAdminView();
    } else {
      const d = await res.json();
      showToast(d.error, 'error');
    }
  } catch (e) {
    showToast('Erro de conexao', 'error');
  }
};

window.revokeUserSessions = async function(userId, username) {
  if (!confirm(`Revogar todas as sessoes de ${username}?`)) return;

  try {
    const res = await apiFetch(`${API}/admin/users/${userId}/sessions/revoke`, { method: 'POST' });
    if (res.ok) {
      showToast('Sessoes revogadas!', 'success');
    } else {
      const d = await res.json();
      showToast(d.error || 'Erro', 'error');
    }
  } catch (e) {
    showToast('Erro de conexao', 'error');
  }
};

window.deleteUser = async function(uid, username) {
  if (!confirm(`PERIGO: Deletar usuario "${username}" e todos os seus dados?`)) return;

  try {
    const res = await apiFetch(`${API}/admin/users/${uid}`, { method: 'DELETE' });
    if (!res.ok) {
      const d = await res.json();
      throw new Error(d.error || 'Erro ao deletar');
    }
    showToast('Usuario deletado!', 'success');
    loadAdminView();
  } catch (err) {
    showToast(err.message, 'error');
  }
};

// ==========================================
// NODE TERMINAL
// ==========================================

let nodeTerminal = null;
let nodeSocket = null;
let nodeFitAddon = null;

window.openNodeTerminal = function() {
  document.getElementById('node-terminal-modal').classList.add('active');
  setTimeout(() => initNodeTerminal(), 300);
};

window.closeNodeTerminalModal = function() {
  document.getElementById('node-terminal-modal').classList.remove('active');
  if (nodeSocket) nodeSocket.close();
  if (nodeTerminal) nodeTerminal.dispose();
  nodeTerminal = null;
  nodeSocket = null;
};

function initNodeTerminal() {
  const container = document.getElementById('node-terminal-container');
  container.innerHTML = '';

  if (nodeTerminal) nodeTerminal.dispose();

  nodeTerminal = new Terminal({
    cursorBlink: true,
    fontSize: 14,
    fontFamily: 'Menlo, Monaco, "Courier New", monospace',
    theme: { background: '#0d1117', foreground: '#c9d1d9' }
  });

  nodeFitAddon = new FitAddon.FitAddon();
  nodeTerminal.loadAddon(nodeFitAddon);
  nodeTerminal.open(container);
  nodeFitAddon.fit();

  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${location.host}/api/admin/node-terminal`;

  nodeSocket = new WebSocket(wsUrl);
  nodeSocket.binaryType = 'arraybuffer';

  nodeSocket.onopen = () => {
    nodeTerminal.writeln('\r\n\x1b[32mConectado ao Proxmox Node!\x1b[0m\r\n');
    nodeFitAddon.fit();
  };

  nodeSocket.onmessage = (e) => {
    if (typeof e.data === 'string') {
      nodeTerminal.write(e.data);
    } else {
      nodeTerminal.write(new Uint8Array(e.data));
    }
  };

  nodeSocket.onclose = () => {
    nodeTerminal?.writeln('\r\n\x1b[31mDesconectado.\x1b[0m\r\n');
  };

  nodeTerminal.onData(data => {
    if (nodeSocket && nodeSocket.readyState === WebSocket.OPEN) {
      nodeSocket.send(data);
    }
  });

  window.addEventListener('resize', () => {
    try { nodeFitAddon.fit(); } catch (e) {}
  });
}

// ==========================================
// UTILITIES
// ==========================================

function copyText(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  navigator.clipboard.writeText(el.textContent).then(() => showToast('Copiado!', 'success'));
}

function showToast(msg, type = 'info') {
  const box = document.createElement('div');
  box.className = `toast ${type}`;
  box.textContent = msg;
  document.getElementById('toast-container').appendChild(box);
  setTimeout(() => box.remove(), 3000);
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal();
    closeNewContainerModal();
    closeFirewallModal();
    closeEditorModal();
    closeNodeTerminalModal();
  }
});
