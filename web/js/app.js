const GATEWAY_WS = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

let ws;
let selectedAgentId = null;
let pendingRequests = new Map();
let screenshotInterval = null;

const $ = (sel) => document.querySelector(sel);
const statusEl = $('#connection-status');
const agentListEl = $('#agent-list');
const controlPanel = $('#control-panel');
const selectedAgentName = $('#selected-agent-name');

let agentsMap = new Map();

function connect() {
  ws = new WebSocket(GATEWAY_WS);

  ws.onopen = () => {
    statusEl.textContent = 'Connected';
    statusEl.className = 'status connected';
    ws.send(JSON.stringify({ type: 'register', role: 'controller' }));
  };

  ws.onclose = () => {
    statusEl.textContent = 'Disconnected';
    statusEl.className = 'status disconnected';
    setTimeout(connect, 3000);
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === 'agents') {
      renderAgents(msg.agents);
    } else if (msg.type === 'response') {
      handleResponse(msg);
    } else if (msg.type === 'event' && msg.action === 'keylog') {
      if (!selectedAgentId || msg.agentId === selectedAgentId) {
        appendKeylog(msg.payload);
      }
    } else if (msg.type === 'authorization_request') {
      openConsentModal(msg);
    }
  };
}

function generateUUID() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function sendCommand(action, payload = {}) {
  if (!selectedAgentId) {
    alert('Select an agent first');
    return Promise.reject(new Error('No agent selected'));
  }

  const requestId = generateUUID();
  return new Promise((resolve, reject) => {
    pendingRequests.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({
      type: 'command',
      requestId,
      agentId: selectedAgentId,
      action,
      payload,
    }));
    setTimeout(() => {
      if (pendingRequests.has(requestId)) {
        pendingRequests.delete(requestId);
        reject(new Error('Request timed out'));
      }
    }, 30000);
  });
}

function handleResponse(msg) {
  const pending = pendingRequests.get(msg.requestId);
  if (!pending) return;
  pendingRequests.delete(msg.requestId);

  if (msg.success) {
    pending.resolve(msg.data);
  } else {
    pending.reject(new Error(msg.error || 'Unknown error'));
  }
}

function renderAgents(agents) {
  agentsMap.clear();
  agents.forEach(a => agentsMap.set(a.id, a));

  if (!agents.length) {
    agentListEl.innerHTML = '<li class="empty">Chưa có máy Agent kết nối</li>';
    controlPanel.hidden = true;
    selectedAgentId = null;
    return;
  }

  agentListEl.innerHTML = agents.map((agent) => {
    let badgeHtml = '';
    if (agent.authStatus === 'authorized') {
      badgeHtml = '<span class="auth-badge authorized">🟢 Đã cấp quyền</span>';
    } else if (agent.authStatus === 'denied') {
      badgeHtml = '<span class="auth-badge denied">🔴 Bị từ chối</span>';
    } else if (agent.authStatus === 'waiting_consent') {
      badgeHtml = '<span class="auth-badge pending">⏳ Chờ bấm Popup</span>';
    } else {
      badgeHtml = '<span class="auth-badge pending">🟡 Chưa cấp quyền</span>';
    }

    return `
      <li data-id="${agent.id}" class="${agent.id === selectedAgentId ? 'selected' : ''}">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <strong>${agent.hostname}</strong>
          ${badgeHtml}
        </div>
        <div class="agent-meta">${agent.os}</div>
      </li>
    `;
  }).join('');

  agentListEl.querySelectorAll('li[data-id]').forEach((li) => {
    li.addEventListener('click', () => selectAgent(li.dataset.id));
  });

  if (!selectedAgentId && agents.length) {
    selectAgent(agents[0].id);
  } else if (selectedAgentId && agentsMap.has(selectedAgentId)) {
    updateControlPanelAuthStatus(agentsMap.get(selectedAgentId));
  }
}

function selectAgent(id) {
  const agent = agentsMap.get(id);
  if (!agent) return;

  selectedAgentId = id;
  selectedAgentName.textContent = agent.hostname;
  controlPanel.hidden = false;

  agentListEl.querySelectorAll('li[data-id]').forEach((li) => {
    li.classList.toggle('selected', li.dataset.id === id);
  });

  updateControlPanelAuthStatus(agent);
}

function updateControlPanelAuthStatus(agent) {
  const badge = $('#auth-badge');
  const banner = $('#auth-banner');
  const bannerTitle = $('#auth-banner-title');
  const bannerDesc = $('#auth-banner-desc');
  const requestBtn = $('#btn-request-auth');

  if (agent.authStatus === 'authorized') {
    badge.className = 'auth-badge authorized';
    badge.textContent = '🟢 Đã cấp quyền';
    banner.className = 'auth-banner success';
    bannerTitle.textContent = 'Đã sẵn sàng điều khiển!';
    bannerDesc.textContent = 'Máy Agent đã chấp nhận cấp quyền điều khiển từ xa. Tất cả tính năng đã sẵn sàng sử dụng.';
    requestBtn.style.display = 'none';
  } else if (agent.authStatus === 'waiting_consent') {
    badge.className = 'auth-badge pending';
    badge.textContent = '⏳ Đang chờ xác nhận...';
    banner.className = 'auth-banner warning';
    bannerTitle.textContent = 'Đã gửi yêu cầu cấp quyền!';
    bannerDesc.textContent = 'Đang chờ người dùng ở máy Agent bấm "Chấp nhận" trên Popup xác nhận.';
    requestBtn.style.display = 'inline-block';
    requestBtn.textContent = '💻 Mở Popup Xác Nhận Machine';
  } else if (agent.authStatus === 'denied') {
    badge.className = 'auth-badge denied';
    badge.textContent = '🔴 Bị từ chối';
    banner.className = 'auth-banner danger';
    bannerTitle.textContent = 'Yêu cầu bị từ chối!';
    bannerDesc.textContent = 'Người dùng trên máy bị điều khiển đã bấm Từ chối. Bạn không thể thực thi lệnh.';
    requestBtn.style.display = 'inline-block';
    requestBtn.textContent = '🔑 Gửi Lại Yêu Cầu Cấp Quyền';
  } else {
    badge.className = 'auth-badge pending';
    badge.textContent = '🟡 Chưa cấp quyền';
    banner.className = 'auth-banner warning';
    bannerTitle.textContent = 'Cần sự đồng ý của máy Agent!';
    bannerDesc.textContent = 'Theo cơ chế an toàn, máy Agent phải xuất hiện Popup xác nhận đồng ý điều khiển từ xa trước.';
    requestBtn.style.display = 'inline-block';
    requestBtn.textContent = '🔑 Gửi Yêu Cầu Cấp Quyền';
  }
}

// Handler for Requesting Authorization
$('#btn-request-auth').addEventListener('click', () => {
  if (!selectedAgentId) return;
  const agent = agentsMap.get(selectedAgentId);
  if (!agent) return;

  // Send authorization request to Gateway
  ws.send(JSON.stringify({
    type: 'request_authorization',
    agentId: selectedAgentId
  }));

  // Automatically open simulated popup modal so user can test and demonstrate consent flow
  openConsentModal({
    agentId: selectedAgentId,
    prompt: 'Máy tính điều khiển đang yêu cầu quyền truy cập và điều khiển từ xa. Bạn có chấp nhận không?'
  });
});

// Consent Modal Management
const consentModal = $('#agent-consent-modal');

function openConsentModal(info = {}) {
  const agent = agentsMap.get(selectedAgentId || info.agentId);
  $('#popup-agent-name').textContent = agent ? agent.hostname : 'Local Agent PC';

  if (info.action) {
    let actionTitle = info.actionName || info.action;
    let icon = '⚡';
    if (info.action === 'shutdown' || info.action === 'restart') icon = '⚠️';
    else if (info.action === 'keylog_start') icon = '⌨️';
    else if (info.action === 'kill_process' || info.action === 'start_process') icon = '⚙️';

    $('#popup-icon').textContent = icon;
    $('#popup-title').textContent = 'XÁC NHẬN HÀNH ĐỘNG NHẠY CẢM';
    $('#popup-desc').textContent = `Máy tính điều khiển muốn thực thi lệnh nhạy cảm [${actionTitle}] trên PC của bạn.`;
    $('#popup-action-name').textContent = actionTitle;
    $('#popup-action-name').style.color = '#ef4444';
    $('#popup-prompt-text').innerHTML = `<strong>Bạn có đồng ý cho phép thực hiện lệnh [${actionTitle}] này không?</strong>`;
  } else {
    $('#popup-icon').textContent = '🔔';
    $('#popup-title').textContent = 'YÊU CẦU ĐIỀU KHIỂN TỪ XA';
    $('#popup-desc').textContent = 'Thiết bị điều khiển (Browser Controller) từ xa đang yêu cầu kết nối và thực thi lệnh trên PC của bạn.';
    $('#popup-action-name').textContent = 'Cấp quyền kết nối hệ thống';
    $('#popup-action-name').style.color = '#eab308';
    $('#popup-prompt-text').innerHTML = '<strong>Bạn có chấp nhận cho phép thiết bị này điều khiển không?</strong>';
  }

  $('#popup-consent-status').textContent = '🔔 Đang chờ bạn bấm Chấp nhận trên máy Agent...';
  consentModal.hidden = false;
}

$('#btn-open-agent-sim').addEventListener('click', () => {
  openConsentModal();
});

$('#btn-close-modal').addEventListener('click', () => {
  consentModal.hidden = true;
});

// Click "Chấp nhận (Accept)" on Agent Popup
$('#btn-consent-accept').addEventListener('click', () => {
  const activeAgentId = selectedAgentId;
  // Send authorization response directly over WebSocket as Agent
  ws.send(JSON.stringify({
    type: 'register',
    role: 'agent',
    agentId: activeAgentId
  }));

  // Give brief moment then send acceptance
  setTimeout(() => {
    ws.send(JSON.stringify({
      type: 'authorization_response',
      accepted: true
    }));

    // Re-register back as controller
    ws.send(JSON.stringify({
      type: 'register',
      role: 'controller'
    }));
  }, 100);

  consentModal.hidden = true;
});

// Click "Từ chối (Decline)" on Agent Popup
$('#btn-consent-decline').addEventListener('click', () => {
  const activeAgentId = selectedAgentId;
  ws.send(JSON.stringify({
    type: 'register',
    role: 'agent',
    agentId: activeAgentId
  }));

  setTimeout(() => {
    ws.send(JSON.stringify({
      type: 'authorization_response',
      accepted: false
    }));

    ws.send(JSON.stringify({
      type: 'register',
      role: 'controller'
    }));
  }, 100);

  consentModal.hidden = true;
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');

    if (tab.dataset.tab === 'files' && !currentEntries.length && selectedAgentId) {
      browseFiles(currentDirectory || '');
    }
  });
});

async function loadProcesses() {
  const tbody = $('#process-table');
  tbody.innerHTML = '<tr><td colspan="3">Loading...</td></tr>';
  try {
    const processes = await sendCommand('list_processes');
    tbody.innerHTML = processes.map((p) => `
      <tr>
        <td>${p.pid}</td>
        <td>${p.name}</td>
        <td><button data-pid="${p.pid}" class="kill-btn">Stop</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.kill-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`Stop process ${btn.dataset.pid}?`)) return;
        await sendCommand('kill_process', { pid: Number(btn.dataset.pid) });
        loadProcesses();
      });
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="3">Error: ${err.message}</td></tr>`;
  }
}

$('#btn-refresh-processes').addEventListener('click', loadProcesses);

$('#btn-start-process').addEventListener('click', async () => {
  const command = $('#start-command').value.trim();
  if (!command) return;
  await sendCommand('start_process', { command });
  loadProcesses();
});

async function captureScreen() {
  const data = await sendCommand('screenshot');
  $('#screen-image').src = `data:image/png;base64,${data.image}`;
}

$('#btn-screenshot').addEventListener('click', () => captureScreen().catch(alert));

$('#auto-screenshot').addEventListener('change', (e) => {
  if (e.target.checked) {
    screenshotInterval = setInterval(() => captureScreen().catch(() => {}), 2000);
  } else {
    clearInterval(screenshotInterval);
    screenshotInterval = null;
  }
});

let webcamInterval = null;

function appendKeylog(payload) {
  const output = $('#keylog-output');
  if (!output) return;
  const timeStr = new Date(payload.at || Date.now()).toLocaleTimeString();
  const name = payload.name || '';

  if (name.startsWith('===')) {
    if (!output.textContent.endsWith('\n') && output.textContent.length > 0) {
      output.textContent += '\n';
    }
    output.textContent += `[${timeStr}] ${name}\n`;
  } else if (name === '\n') {
    output.textContent += ' ↵\n';
  } else if (name === '[BACKSPACE]') {
    output.textContent += ' [⌫] ';
  } else if (name.startsWith('[') && name.endsWith(']')) {
    output.textContent += ` ${name} `;
  } else {
    output.textContent += name;
  }

  output.scrollTop = output.scrollHeight;
}

$('#btn-keylog-start')?.addEventListener('click', () => {
  const statusEl = $('#keylog-status');
  sendCommand('keylog_start')
    .then(() => {
      if (statusEl) {
        statusEl.textContent = '🔴 Đang ghi phím (LIVE)...';
        statusEl.style.color = '#ef4444';
      }
      appendKeylog({ name: '=== KEYLOGGER STARTED (Đang ghi phím...) ===', at: Date.now() });
    })
    .catch((err) => alert(err.message));
});

$('#btn-keylog-stop')?.addEventListener('click', () => {
  const statusEl = $('#keylog-status');
  sendCommand('keylog_stop')
    .then(() => {
      if (statusEl) {
        statusEl.textContent = '⏹️ Đã dừng ghi phím.';
        statusEl.style.color = 'var(--muted)';
      }
      appendKeylog({ name: '=== KEYLOGGER STOPPED (Đã dừng) ===', at: Date.now() });
    })
    .catch((err) => alert(err.message));
});

$('#btn-keylog-clear')?.addEventListener('click', () => {
  const output = $('#keylog-output');
  if (output) output.textContent = '';
});

async function captureWebcam() {
  const statusEl = $('#webcam-status');
  if (statusEl) statusEl.textContent = '⏳ Đang truyền tín hiệu webcam...';
  try {
    const data = await sendCommand('webcam_capture');
    const imgEl = $('#webcam-image');
    const placeholderEl = $('#webcam-placeholder');
    if (imgEl && data.image) {
      const mime = data.format === 'png' ? 'image/png' : 'image/jpeg';
      imgEl.src = `data:${mime};base64,${data.image}`;
      imgEl.style.display = 'inline-block';
      if (placeholderEl) placeholderEl.style.display = 'none';
    }
    if (statusEl) statusEl.textContent = `✅ Cập nhật lúc ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    if (statusEl) statusEl.textContent = `❌ Lỗi: ${err.message}`;
  }
}

$('#btn-webcam')?.addEventListener('click', () => captureWebcam());

$('#auto-webcam')?.addEventListener('change', (e) => {
  if (e.target.checked) {
    captureWebcam();
    webcamInterval = setInterval(() => captureWebcam(), 3000);
  } else {
    if (webcamInterval) {
      clearInterval(webcamInterval);
      webcamInterval = null;
    }
    const statusEl = $('#webcam-status');
    if (statusEl) statusEl.textContent = '⏹️ Đã dừng tự động chụp webcam';
  }
});

$('#btn-shutdown').addEventListener('click', async () => {
  if (!confirm('Xác nhận gửi lệnh Tắt Máy (Shutdown) đến Agent?')) return;
  openConsentModal({ action: 'shutdown', actionName: 'Shutdown / Tắt máy PC' });
  await sendCommand('shutdown');
});

$('#btn-restart').addEventListener('click', async () => {
  if (!confirm('Xác nhận gửi lệnh Khởi động lại (Restart) đến Agent?')) return;
  openConsentModal({ action: 'restart', actionName: 'Restart / Khởi động lại PC' });
  await sendCommand('restart');
});

let currentDirectory = '';
let currentEntries = [];

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function joinPath(dir, name) {
  if (!dir) return name;
  const sep = dir.includes('\\') ? '\\' : '/';
  if (dir.endsWith('/') || dir.endsWith('\\')) {
    return dir + name;
  }
  return dir + sep + name;
}

function getParentPath(dir) {
  if (!dir) return '';
  const trimmed = dir.replace(/[/\\]+$/, '');
  const lastSep = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (lastSep <= 0) {
    if (dir.includes(':')) return dir.substring(0, 3);
    return '/';
  }
  return trimmed.substring(0, lastSep);
}

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  const chunkSize = 0x8000; // 32KB
  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

async function base64ToBlob(base64, mime = 'application/octet-stream') {
  const dataUrl = `data:${mime};base64,${base64}`;
  const res = await fetch(dataUrl);
  return await res.blob();
}

function showFileStatus(msg, isSuccess = true) {
  const bar = $('#file-status-bar');
  if (!bar) return;
  bar.style.display = 'block';
  bar.style.color = isSuccess ? '#38bdf8' : '#ef4444';
  bar.innerHTML = msg;
}

async function browseFiles(dirPath) {
  const tbody = $('#file-list-body');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--muted); padding: 1.5rem;">⏳ Đang tải danh sách file từ Agent...</td></tr>`;
  }
  showFileStatus(`⏳ Đang duyệt thư mục: <b>${dirPath || 'Mặc định'}</b>...`);

  try {
    const data = await sendCommand('list_files', { path: dirPath || undefined });
    currentDirectory = data.path;
    currentEntries = data.entries || [];
    $('#file-path').value = currentDirectory;

    showFileStatus(`✅ Thư mục hiện tại: <b>${currentDirectory}</b> (${currentEntries.length} mục)`);
    renderFileTable(currentEntries, $('#file-search')?.value || '');

    // Auto update upload target path if file selected
    const uploadInput = $('#upload-file');
    if (uploadInput && uploadInput.files.length) {
      $('#upload-path').value = joinPath(currentDirectory, uploadInput.files[0].name);
    }
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--danger); padding: 1.5rem;">❌ Lỗi: ${err.message}</td></tr>`;
    }
    showFileStatus(`❌ Lỗi mở thư mục: ${err.message}`, false);
  }
}

function renderFileTable(entries, filterText = '') {
  const tbody = $('#file-list-body');
  if (!tbody) return;

  const search = filterText.toLowerCase().trim();
  const filtered = entries.filter((e) => e.name.toLowerCase().includes(search));

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--muted); padding: 1.5rem;">Không tìm thấy tệp hoặc thư mục nào trong danh sách.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((entry) => {
    const isDir = entry.isDirectory;
    const icon = isDir ? '📁' : '📄';
    const fullPath = joinPath(currentDirectory, entry.name);
    const sizeStr = isDir ? '<span style="color:var(--muted);">-</span>' : formatFileSize(entry.size);

    return `
      <tr style="border-bottom: 1px solid var(--border);">
        <td style="padding: 0.5rem; font-weight: ${isDir ? '600' : '400'}; color: ${isDir ? '#38bdf8' : '#e8eaed'};">
          <span>${icon}</span>
          <span class="file-item-name" style="cursor: pointer; margin-left: 0.25rem;" data-isdir="${isDir}" data-path="${fullPath}">${entry.name}</span>
        </td>
        <td style="padding: 0.5rem; font-size: 0.8rem; color: var(--muted);">${sizeStr}</td>
        <td style="padding: 0.5rem; text-align: right;">
          ${isDir
            ? `<button class="btn-secondary open-dir" data-path="${fullPath}" style="padding: 0.2rem 0.5rem; font-size: 0.75rem;">📂 Mở</button>`
            : `<button class="btn-primary download-file" data-path="${fullPath}" data-name="${entry.name}" style="padding: 0.2rem 0.5rem; font-size: 0.75rem;">⬇️ Tải về</button>`
          }
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.open-dir, .file-item-name[data-isdir="true"]').forEach((el) => {
    el.addEventListener('click', () => browseFiles(el.dataset.path));
  });

  tbody.querySelectorAll('.download-file').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const filePath = btn.dataset.path;
      const fileName = btn.dataset.name;
      showFileStatus(`⏳ Đang tải file <b>${fileName}</b> từ máy Agent...`);
      try {
        const fileData = await sendCommand('download_file', { path: filePath });
        const blob = await base64ToBlob(fileData.content);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileData.name || fileName;
        a.click();
        URL.revokeObjectURL(url);
        showFileStatus(`✅ Tải file <b>${fileName}</b> về máy thành công!`);
      } catch (err) {
        showFileStatus(`❌ Lỗi tải file: ${err.message}`, false);
      }
    });
  });
}

// Navigation & Search listeners
$('#btn-list-files')?.addEventListener('click', () => {
  browseFiles($('#file-path').value.trim() || undefined);
});

$('#btn-file-up')?.addEventListener('click', () => {
  const parent = getParentPath(currentDirectory || $('#file-path').value.trim());
  if (parent) browseFiles(parent);
});

$('#file-search')?.addEventListener('input', (e) => {
  renderFileTable(currentEntries, e.target.value);
});

document.querySelectorAll('.btn-quick-path').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.path;
    if (target === 'HOME') browseFiles('');
    else if (target === 'ROOT') browseFiles(currentDirectory.includes('\\') ? 'C:\\' : '/');
    else if (target === 'DESKTOP') browseFiles(joinPath(currentDirectory.split(/[\/\\]/)[0] ? getParentPath(currentDirectory) : '', 'Desktop'));
    else if (target === 'DOWNLOADS') browseFiles(joinPath(currentDirectory.split(/[\/\\]/)[0] ? getParentPath(currentDirectory) : '', 'Downloads'));
  });
});

$('#upload-file')?.addEventListener('change', (e) => {
  if (e.target.files.length) {
    const file = e.target.files[0];
    const curDir = currentDirectory || $('#file-path').value.trim() || 'C:\\';
    $('#upload-path').value = joinPath(curDir, file.name);
    $('#upload-status').textContent = `📁 Đã chọn file: ${file.name} (${formatFileSize(file.size)})`;
  }
});

$('#btn-upload')?.addEventListener('click', async () => {
  const fileInput = $('#upload-file');
  const savePath = $('#upload-path').value.trim();
  const statusDiv = $('#upload-status');

  if (!fileInput.files.length) {
    alert('Vui lòng chọn 1 tệp tin từ thiết bị của bạn!');
    return;
  }
  if (!savePath) {
    alert('Vui lòng nhập hoặc kiểm tra đường dẫn lưu trên máy Agent!');
    return;
  }

  const file = fileInput.files[0];
  if (statusDiv) statusDiv.innerHTML = `⏳ Đang đọc và mã hóa file <b>${file.name}</b> (${formatFileSize(file.size)})...`;

  try {
    const buffer = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);

    if (statusDiv) statusDiv.innerHTML = `⏳ Đang gửi file đến Agent lưu tại <b>${savePath}</b>...`;
    await sendCommand('upload_file', { path: savePath, content: base64 });

    if (statusDiv) statusDiv.innerHTML = `✅ Tải lên Agent thành công file <b>${file.name}</b>!`;
    browseFiles(currentDirectory);
  } catch (err) {
    if (statusDiv) statusDiv.innerHTML = `❌ Lỗi khi tải file lên Agent: ${err.message}`;
  }
});

connect();
