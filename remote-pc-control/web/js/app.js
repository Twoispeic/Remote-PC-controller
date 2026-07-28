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
      appendKeylog(msg.payload);
    }
  };
}

function sendCommand(action, payload = {}) {
  if (!selectedAgentId) {
    alert('Select an agent first');
    return Promise.reject(new Error('No agent selected'));
  }

  const requestId = crypto.randomUUID();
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
  if (!agents.length) {
    agentListEl.innerHTML = '<li class="empty">No agents connected</li>';
    controlPanel.hidden = true;
    selectedAgentId = null;
    return;
  }

  agentListEl.innerHTML = agents.map((agent) => `
    <li data-id="${agent.id}" class="${agent.id === selectedAgentId ? 'selected' : ''}">
      <strong>${agent.hostname}</strong>
      <div class="agent-meta">${agent.os}</div>
    </li>
  `).join('');

  agentListEl.querySelectorAll('li[data-id]').forEach((li) => {
    li.addEventListener('click', () => selectAgent(li.dataset.id, li.querySelector('strong').textContent));
  });

  if (!selectedAgentId && agents.length) {
    selectAgent(agents[0].id, agents[0].hostname);
  }
}

function selectAgent(id, name) {
  selectedAgentId = id;
  selectedAgentName.textContent = name;
  controlPanel.hidden = false;
  agentListEl.querySelectorAll('li[data-id]').forEach((li) => {
    li.classList.toggle('selected', li.dataset.id === id);
  });
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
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

function appendKeylog(payload) {
  const output = $('#keylog-output');
  output.textContent += `[${new Date(payload.at).toLocaleTimeString()}] ${payload.name}\n`;
  output.scrollTop = output.scrollHeight;
}

$('#btn-keylog-start').addEventListener('click', () => sendCommand('keylog_start').catch(alert));
$('#btn-keylog-stop').addEventListener('click', () => sendCommand('keylog_stop').catch(alert));
$('#btn-keylog-clear').addEventListener('click', () => { $('#keylog-output').textContent = ''; });

$('#btn-webcam').addEventListener('click', async () => {
  const data = await sendCommand('webcam_capture');
  $('#webcam-image').src = `data:image/jpeg;base64,${data.image}`;
});

$('#btn-shutdown').addEventListener('click', async () => {
  if (!confirm('Shutdown remote PC in 5 seconds?')) return;
  await sendCommand('shutdown');
});

$('#btn-restart').addEventListener('click', async () => {
  if (!confirm('Restart remote PC in 5 seconds?')) return;
  await sendCommand('restart');
});

async function browseFiles(dirPath) {
  const data = await sendCommand('list_files', { path: dirPath || undefined });
  $('#file-path').value = data.path;

  const list = $('#file-list');
  list.innerHTML = data.entries.map((entry) => `
    <li>
      <span>${entry.isDirectory ? '📁' : '📄'} ${entry.name}</span>
      <span>
        ${entry.isDirectory
          ? `<button class="open-dir" data-path="${data.path}/${entry.name}">Open</button>`
          : `<button class="download-file" data-path="${data.path}/${entry.name}">Download</button>`}
      </span>
    </li>
  `).join('');

  list.querySelectorAll('.open-dir').forEach((btn) => {
    btn.addEventListener('click', () => browseFiles(btn.dataset.path));
  });

  list.querySelectorAll('.download-file').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const file = await sendCommand('download_file', { path: btn.dataset.path });
      const blob = base64ToBlob(file.content, 'application/octet-stream');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
    });
  });
}

function base64ToBlob(base64, mime) {
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

$('#btn-list-files').addEventListener('click', () => {
  browseFiles($('#file-path').value.trim() || undefined).catch(alert);
});

$('#btn-upload').addEventListener('click', async () => {
  const fileInput = $('#upload-file');
  const savePath = $('#upload-path').value.trim();
  if (!fileInput.files.length || !savePath) {
    alert('Select a file and enter a save path');
    return;
  }

  const file = fileInput.files[0];
  const buffer = await file.arrayBuffer();
  const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
  await sendCommand('upload_file', { path: savePath, content: base64 });
  alert('Upload complete');
});

connect();
