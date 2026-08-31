/* Remote Unity Viewer - mobile client */
(() => {
  'use strict';

  const TOKEN_KEY = 'ruv_token';
  const LONG_PRESS_MS = 450;
  const MOVE_THRESHOLD = 8;       // CSS px before a tap becomes a drag
  const RECONNECT_MIN = 500;
  const RECONNECT_MAX = 8000;
  const STICK_DEADZONE = 0.35;

  const $ = (id) => document.getElementById(id);

  const canvas = $('screen');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const stage = $('stage');

  const state = {
    token: '',
    ws: null,
    connected: false,
    retry: RECONNECT_MIN,
    mode: 'direct',              // 'direct' | 'trackpad'
    holding: false,
    selecting: false,
    sensitivity: 1.5,
    region: { left: 0, top: 0, width: 1920, height: 1080 },
    settings: {},
    inputEnabled: true,
    stickKeys: new Set(),
    pointers: new Map(),
    pendingMove: null,
    rafPending: false,
    bytes: 0,
    frames: 0,
    lastStatsAt: performance.now(),
    rtt: 0,
    wakeLock: null,
    padVisible: false,
  };

  // ---------------------------------------------------------------- utils
  let toastTimer = 0;
  function toast(message, isError) {
    const el = $('toast');
    el.textContent = message;
    el.classList.toggle('err', !!isError);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, isError ? 4200 : 2200);
  }

  function hint(text) {
    const el = $('hint');
    if (!text) { el.hidden = true; return; }
    el.textContent = text;
    el.hidden = false;
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // ---------------------------------------------------------------- token
  function loadToken() {
    const url = new URL(location.href);
    const fromUrl = url.searchParams.get('t') || url.searchParams.get('token');
    if (fromUrl) {
      localStorage.setItem(TOKEN_KEY, fromUrl);
      url.searchParams.delete('t');
      url.searchParams.delete('token');
      history.replaceState({}, '', url.pathname + url.search + url.hash);
      return fromUrl;
    }
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function askForToken() {
    const entered = window.prompt('Zugangs-Token vom Rechner eingeben:');
    if (entered && entered.trim()) {
      state.token = entered.trim();
      localStorage.setItem(TOKEN_KEY, state.token);
      connect();
    }
  }

  async function api(path, options = {}) {
    const headers = Object.assign({ Authorization: 'Bearer ' + state.token }, options.headers || {});
    if (options.body) headers['Content-Type'] = 'application/json';
    const res = await fetch(path, Object.assign({}, options, { headers }));
    if (!res.ok) {
      const detail = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(detail.detail || res.statusText);
    }
    return res.json();
  }

  // ------------------------------------------------------------ websocket
  function setStatus(text, cls) {
    $('status-text').textContent = text;
    $('dot').className = 'dot' + (cls ? ' ' + cls : '');
  }

  function connect() {
    if (!state.token) { setStatus('kein Token', ''); askForToken(); return; }
    if (state.ws && (state.ws.readyState === 0 || state.ws.readyState === 1)) return;

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${location.host}/ws?t=${encodeURIComponent(state.token)}`;
    setStatus('verbinde…', 'warn');

    let ws;
    try { ws = new WebSocket(url); } catch (err) { scheduleReconnect(); return; }
    ws.binaryType = 'blob';
    state.ws = ws;

    ws.onopen = () => {
      state.connected = true;
      state.retry = RECONNECT_MIN;
      setStatus('verbunden', 'ok');
    };
    ws.onclose = (ev) => {
      state.connected = false;
      if (ev.code === 4401) {
        localStorage.removeItem(TOKEN_KEY);
        state.token = '';
        setStatus('Token ungültig', '');
        askForToken();
        return;
      }
      setStatus('getrennt', '');
      scheduleReconnect();
    };
    ws.onerror = () => { /* onclose follows */ };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') handleControl(ev.data);
      else handleFrame(ev.data);
    };
  }

  function scheduleReconnect() {
    setTimeout(connect, state.retry);
    state.retry = Math.min(RECONNECT_MAX, state.retry * 2);
  }

  function send(message) {
    const ws = state.ws;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
  }

  function handleControl(text) {
    let msg;
    try { msg = JSON.parse(text); } catch (err) { return; }
    switch (msg.t) {
      case 'hello':
        state.region = msg.region || state.region;
        state.settings = msg.settings || {};
        state.inputEnabled = !!msg.input_enabled;
        applySettingsToUi(state.settings);
        $('host-info').textContent =
          `Aufnahme: ${msg.backend} · Steuerung: ${state.inputEnabled ? 'aktiv' : 'deaktiviert'} · v${msg.version}`;
        if (!state.inputEnabled) toast('Steuerung ist am Rechner deaktiviert', true);
        break;
      case 'settings':
        state.settings = msg.settings || {};
        state.region = msg.region || state.region;
        applySettingsToUi(state.settings);
        break;
      case 'stats':
        state.serverStats = msg;
        break;
      case 'pong':
        if (msg.ts) state.rtt = Math.round(performance.now() - msg.ts);
        break;
      case 'released':
        state.stickKeys.clear();
        document.querySelectorAll('.pad-btn.on').forEach((b) => b.classList.remove('on'));
        if (msg.reason === 'idle') toast('Tasten automatisch gelöst');
        break;
      case 'error':
        toast(msg.msg, true);
        break;
    }
  }

  const supportsBitmap = typeof createImageBitmap === 'function';

  async function handleFrame(blob) {
    state.bytes += blob.size;
    state.frames += 1;
    try {
      if (supportsBitmap) {
        const bitmap = await createImageBitmap(blob);
        drawImage(bitmap, bitmap.width, bitmap.height);
        bitmap.close();
      } else {
        await drawViaImageElement(blob);
      }
    } catch (err) {
      /* a dropped frame is not worth reporting */
    } finally {
      requestAnimationFrame(() => send({ t: 'ack' }));
    }
  }

  function drawImage(source, width, height) {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.drawImage(source, 0, 0);
  }

  function drawViaImageElement(blob) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        drawImage(img, img.naturalWidth, img.naturalHeight);
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
      img.src = url;
    });
  }

  // ---------------------------------------------------------------- stats
  setInterval(() => {
    const now = performance.now();
    const seconds = (now - state.lastStatsAt) / 1000;
    if (seconds <= 0) return;
    const fps = state.frames / seconds;
    const kbit = (state.bytes * 8) / seconds / 1000;
    state.frames = 0;
    state.bytes = 0;
    state.lastStatsAt = now;
    $('stats').textContent = `${fps.toFixed(1)} fps · ${kbit.toFixed(0)} kbit/s · ${state.rtt} ms`;
    send({ t: 'ping', ts: now });
  }, 2000);

  // ------------------------------------------------------- pointer -> mouse
  function normFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: clamp01((ev.clientX - rect.left) / rect.width),
      y: clamp01((ev.clientY - rect.top) / rect.height),
    };
  }

  function queueMove(payload) {
    state.pendingMove = payload;
    if (state.rafPending) return;
    state.rafPending = true;
    requestAnimationFrame(() => {
      state.rafPending = false;
      if (state.pendingMove) {
        send(state.pendingMove);
        state.pendingMove = null;
      }
    });
  }

  function pointerCount() { return state.pointers.size; }

  canvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    const pos = normFromEvent(ev);
    const entry = {
      startX: ev.clientX, startY: ev.clientY,
      lastX: ev.clientX, lastY: ev.clientY,
      startNorm: pos, moved: false, dragging: false,
      longPress: 0, handled: false, at: performance.now(),
    };
    state.pointers.set(ev.pointerId, entry);

    if (state.selecting && pointerCount() === 1) {
      beginSelection(ev);
      return;
    }
    if (pointerCount() === 2) {                 // second finger -> scroll gesture
      state.pointers.forEach((p) => { clearTimeout(p.longPress); p.handled = true; });
      return;
    }
    if (state.mode === 'direct') {
      send({ t: 'pointer', a: 'move', x: pos.x, y: pos.y });
    }
    entry.longPress = setTimeout(() => {
      if (entry.moved || entry.handled) return;
      entry.handled = true;
      if (state.mode === 'direct') send({ t: 'pointer', a: 'move', x: pos.x, y: pos.y });
      send({ t: 'pointer', a: 'down', btn: 'right' });
      send({ t: 'pointer', a: 'up', btn: 'right' });
      navigator.vibrate && navigator.vibrate(15);
      toast('Rechtsklick');
    }, LONG_PRESS_MS);
  });

  canvas.addEventListener('pointermove', (ev) => {
    const entry = state.pointers.get(ev.pointerId);
    if (!entry) return;
    ev.preventDefault();
    const dx = ev.clientX - entry.lastX;
    const dy = ev.clientY - entry.lastY;
    entry.lastX = ev.clientX;
    entry.lastY = ev.clientY;
    if (Math.abs(ev.clientX - entry.startX) > MOVE_THRESHOLD ||
        Math.abs(ev.clientY - entry.startY) > MOVE_THRESHOLD) {
      if (!entry.moved) clearTimeout(entry.longPress);
      entry.moved = true;
    }

    if (state.selecting) { updateSelection(ev); return; }

    if (pointerCount() >= 2) {                  // two fingers = scroll wheel
      if (Math.abs(dy) < 2) return;
      send({ t: 'scroll', dx: 0, dy: dy > 0 ? -1 : 1 });
      return;
    }
    if (!entry.moved) return;

    if (state.mode === 'trackpad') {
      const rect = canvas.getBoundingClientRect();
      queueMove({
        t: 'pointer', a: 'rel',
        dx: (dx / Math.max(1, rect.width)) * state.sensitivity,
        dy: (dy / Math.max(1, rect.height)) * state.sensitivity,
      });
      return;
    }
    const pos = normFromEvent(ev);
    if (!entry.dragging && !state.holding) {
      entry.dragging = true;
      send({ t: 'pointer', a: 'down', x: entry.startNorm.x, y: entry.startNorm.y, btn: 'left' });
    }
    queueMove({ t: 'pointer', a: 'move', x: pos.x, y: pos.y });
  });

  function endPointer(ev) {
    const entry = state.pointers.get(ev.pointerId);
    if (!entry) return;
    state.pointers.delete(ev.pointerId);
    clearTimeout(entry.longPress);

    if (state.selecting) { finishSelection(ev); return; }
    if (entry.handled) return;

    if (entry.dragging) {
      const pos = normFromEvent(ev);
      send({ t: 'pointer', a: 'up', x: pos.x, y: pos.y, btn: 'left' });
      return;
    }
    if (entry.moved || state.holding) return;

    // A short tap without movement is a left click.
    const tap = state.mode === 'direct'
      ? { x: entry.startNorm.x, y: entry.startNorm.y }
      : {};
    send(Object.assign({ t: 'pointer', a: 'down', btn: 'left' }, tap));
    send({ t: 'pointer', a: 'up', btn: 'left' });
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', (ev) => {
    const entry = state.pointers.get(ev.pointerId);
    if (entry && entry.dragging) send({ t: 'pointer', a: 'up', btn: 'left' });
    state.pointers.delete(ev.pointerId);
    if (entry) clearTimeout(entry.longPress);
    if (state.selecting) cancelSelection();
  });
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    send({ t: 'scroll', dx: 0, dy: ev.deltaY > 0 ? -1 : 1 });
  }, { passive: false });
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  // ------------------------------------------------------- region selection
  let selection = null;

  function beginSelection(ev) {
    const rect = canvas.getBoundingClientRect();
    selection = { x0: ev.clientX, y0: ev.clientY, rect };
    const box = $('select-box');
    box.hidden = false;
    box.style.left = (ev.clientX - stage.getBoundingClientRect().left) + 'px';
    box.style.top = (ev.clientY - stage.getBoundingClientRect().top) + 'px';
    box.style.width = '0px';
    box.style.height = '0px';
  }

  function updateSelection(ev) {
    if (!selection) return;
    const stageRect = stage.getBoundingClientRect();
    const box = $('select-box');
    const left = Math.min(selection.x0, ev.clientX) - stageRect.left;
    const top = Math.min(selection.y0, ev.clientY) - stageRect.top;
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    box.style.width = Math.abs(ev.clientX - selection.x0) + 'px';
    box.style.height = Math.abs(ev.clientY - selection.y0) + 'px';
  }

  function finishSelection(ev) {
    if (!selection) { cancelSelection(); return; }
    const rect = selection.rect;
    const x0 = clamp01((Math.min(selection.x0, ev.clientX) - rect.left) / rect.width);
    const y0 = clamp01((Math.min(selection.y0, ev.clientY) - rect.top) / rect.height);
    const x1 = clamp01((Math.max(selection.x0, ev.clientX) - rect.left) / rect.width);
    const y1 = clamp01((Math.max(selection.y0, ev.clientY) - rect.top) / rect.height);
    const base = state.region;
    const region = [
      Math.round(base.left + x0 * base.width),
      Math.round(base.top + y0 * base.height),
      Math.round((x1 - x0) * base.width),
      Math.round((y1 - y0) * base.height),
    ];
    cancelSelection();
    if (region[2] < 60 || region[3] < 60) { toast('Ausschnitt zu klein', true); return; }
    send({ t: 'settings', region });
    toast('Ausschnitt gesetzt');
  }

  function cancelSelection() {
    selection = null;
    state.selecting = false;
    stage.classList.remove('selecting');
    $('select-box').hidden = true;
    hint('');
  }

  // ------------------------------------------------------------ virtual stick
  const stickEl = $('stick');
  const knobEl = $('stick-knob');
  let stickPointer = null;

  function updateStick(ev) {
    const base = stickEl.querySelector('.stick-base').getBoundingClientRect();
    const radius = base.width / 2;
    let dx = (ev.clientX - (base.left + radius)) / radius;
    let dy = (ev.clientY - (base.top + radius)) / radius;
    const magnitude = Math.hypot(dx, dy);
    if (magnitude > 1) { dx /= magnitude; dy /= magnitude; }
    knobEl.style.transform = `translate(${dx * radius * 0.62}px, ${dy * radius * 0.62}px)`;

    const wanted = new Set();
    if (dy < -STICK_DEADZONE) wanted.add('w');
    if (dy > STICK_DEADZONE) wanted.add('s');
    if (dx < -STICK_DEADZONE) wanted.add('a');
    if (dx > STICK_DEADZONE) wanted.add('d');
    syncKeys(wanted);
  }

  function syncKeys(wanted) {
    state.stickKeys.forEach((key) => {
      if (!wanted.has(key)) send({ t: 'key', a: 'up', k: key });
    });
    wanted.forEach((key) => {
      if (!state.stickKeys.has(key)) send({ t: 'key', a: 'down', k: key });
    });
    state.stickKeys = wanted;
  }

  stickEl.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    stickPointer = ev.pointerId;
    stickEl.setPointerCapture(ev.pointerId);
    updateStick(ev);
  });
  stickEl.addEventListener('pointermove', (ev) => {
    if (stickPointer !== ev.pointerId) return;
    ev.preventDefault();
    updateStick(ev);
  });
  function releaseStick(ev) {
    if (stickPointer !== ev.pointerId) return;
    stickPointer = null;
    knobEl.style.transform = 'translate(0px, 0px)';
    syncKeys(new Set());
  }
  stickEl.addEventListener('pointerup', releaseStick);
  stickEl.addEventListener('pointercancel', releaseStick);

  // ------------------------------------------------------------- action pad
  document.querySelectorAll('.pad-btn').forEach((btn) => {
    const key = btn.dataset.key;
    btn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      btn.setPointerCapture(ev.pointerId);
      btn.classList.add('on');
      send({ t: 'key', a: 'down', k: key });
    });
    const release = (ev) => {
      if (!btn.classList.contains('on')) return;
      btn.classList.remove('on');
      send({ t: 'key', a: 'up', k: key });
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  });

  // --------------------------------------------------------------- toolbar
  document.querySelectorAll('[data-shortcut]').forEach((btn) => {
    btn.addEventListener('click', () => {
      send({ t: 'shortcut', name: btn.dataset.shortcut });
      toast(btn.textContent.trim());
    });
  });
  document.querySelectorAll('[data-key-tap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.keyTap;
      send({ t: 'key', a: 'down', k: key });
      send({ t: 'key', a: 'up', k: key });
    });
  });

  $('btn-mode').addEventListener('click', () => {
    state.mode = state.mode === 'direct' ? 'trackpad' : 'direct';
    $('btn-mode').textContent = state.mode === 'direct' ? 'Direkt' : 'Trackpad';
    $('btn-mode').classList.toggle('on', state.mode === 'trackpad');
    toast(state.mode === 'direct' ? 'Tippen = klicken an der Stelle' : 'Wischen bewegt den Zeiger');
  });

  $('btn-hold').addEventListener('click', () => {
    state.holding = !state.holding;
    $('btn-hold').classList.toggle('on', state.holding);
    send({ t: 'pointer', a: state.holding ? 'down' : 'up', btn: 'left' });
    toast(state.holding ? 'Maustaste gehalten' : 'Maustaste losgelassen');
  });

  $('btn-rightclick').addEventListener('click', () => {
    send({ t: 'pointer', a: 'down', btn: 'right' });
    send({ t: 'pointer', a: 'up', btn: 'right' });
  });

  $('btn-pad').addEventListener('click', () => {
    state.padVisible = !state.padVisible;
    stickEl.hidden = !state.padVisible;
    $('action-pad').hidden = !state.padVisible;
    $('btn-pad').classList.toggle('on', state.padVisible);
    if (!state.padVisible) syncKeys(new Set());
  });

  $('btn-release').addEventListener('click', () => {
    send({ t: 'release_all' });
    state.holding = false;
    $('btn-hold').classList.remove('on');
    toast('Alle Tasten gelöst');
  });

  // ------------------------------------------------------- hardware keyboard
  const KEY_MAP = {
    ' ': 'space', Enter: 'enter', Escape: 'esc', Tab: 'tab', Backspace: 'backspace',
    Delete: 'delete', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    Shift: 'shift', Control: 'ctrl', Alt: 'alt', Meta: 'cmd', Home: 'home', End: 'end',
    PageUp: 'page_up', PageDown: 'page_down',
  };

  function mapKey(key) {
    if (KEY_MAP[key]) return KEY_MAP[key];
    if (key && key.length === 1) return key.toLowerCase();
    if (/^F([1-9]|1[0-2])$/.test(key)) return key.toLowerCase();
    return null;
  }

  const kbdProxy = $('kbd-proxy');
  $('btn-keyboard').addEventListener('click', () => {
    kbdProxy.focus();
    toast('Tastatur aktiv – Eingaben gehen an Unity');
  });

  function keyHandler(down) {
    return (ev) => {
      const key = mapKey(ev.key);
      if (!key) return;
      ev.preventDefault();
      send({ t: 'key', a: down ? 'down' : 'up', k: key });
    };
  }
  document.addEventListener('keydown', keyHandler(true));
  document.addEventListener('keyup', keyHandler(false));

  // Soft keyboards often report key="Unidentified"; use the inserted text.
  kbdProxy.addEventListener('input', () => {
    const text = kbdProxy.value;
    kbdProxy.value = '';
    for (const char of text) {
      const key = mapKey(char);
      if (!key) continue;
      send({ t: 'key', a: 'down', k: key });
      send({ t: 'key', a: 'up', k: key });
    }
  });

  // ---------------------------------------------------------------- panels
  function openPanel(id) {
    $(id).hidden = false;
    $('scrim').hidden = false;
    if (id === 'panel-projects') loadProjects(false);
    if (id === 'panel-settings') loadMonitors();
  }
  function closePanels() {
    $('panel-settings').hidden = true;
    $('panel-projects').hidden = true;
    $('scrim').hidden = true;
  }
  $('btn-settings').addEventListener('click', () => openPanel('panel-settings'));
  $('btn-menu').addEventListener('click', () => openPanel('panel-projects'));
  $('scrim').addEventListener('click', closePanels);
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', closePanels);
  });

  // -------------------------------------------------------------- settings
  let settingsTimer = 0;
  function pushSettings(patch) {
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => send(Object.assign({ t: 'settings' }, patch)), 180);
  }

  function applySettingsToUi(settings) {
    if (!settings) return;
    if (settings.fps) { $('set-fps').value = settings.fps; $('lbl-fps').textContent = settings.fps; }
    if (settings.quality) { $('set-quality').value = settings.quality; $('lbl-quality').textContent = settings.quality; }
    if (settings.max_width) { $('set-width').value = settings.max_width; $('lbl-width').textContent = settings.max_width; }
    if (typeof settings.idle_skip === 'boolean') $('set-idle').checked = settings.idle_skip;
    if (typeof settings.monitor === 'number') $('set-monitor').value = String(settings.monitor);
  }

  $('set-fps').addEventListener('input', (ev) => {
    $('lbl-fps').textContent = ev.target.value;
    pushSettings({ fps: Number(ev.target.value) });
  });
  $('set-quality').addEventListener('input', (ev) => {
    $('lbl-quality').textContent = ev.target.value;
    pushSettings({ quality: Number(ev.target.value) });
  });
  $('set-width').addEventListener('input', (ev) => {
    $('lbl-width').textContent = ev.target.value;
    pushSettings({ max_width: Number(ev.target.value) });
  });
  $('set-idle').addEventListener('change', (ev) => send({ t: 'settings', idle_skip: ev.target.checked }));
  $('set-monitor').addEventListener('change', (ev) => send({ t: 'settings', monitor: Number(ev.target.value) }));
  $('set-sens').addEventListener('input', (ev) => {
    state.sensitivity = Number(ev.target.value);
    $('lbl-sens').textContent = state.sensitivity.toFixed(1);
  });

  $('btn-region').addEventListener('click', () => {
    closePanels();
    state.selecting = true;
    stage.classList.add('selecting');
    hint('Rahmen über den gewünschten Bereich ziehen');
  });
  $('btn-region-reset').addEventListener('click', () => {
    send({ t: 'settings', region: null });
    toast('Ganzer Monitor');
  });
  $('btn-forget').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    toast('Token gelöscht – Seite neu laden');
  });

  async function loadMonitors() {
    try {
      const data = await api('/api/monitors');
      const select = $('set-monitor');
      select.innerHTML = '';
      data.monitors.forEach((monitor) => {
        const option = document.createElement('option');
        option.value = String(monitor.index);
        option.textContent = `${monitor.label} (${monitor.width}×${monitor.height})`;
        select.appendChild(option);
      });
      if (state.settings.monitor !== undefined) select.value = String(state.settings.monitor);
    } catch (err) {
      toast('Monitore: ' + err.message, true);
    }
  }

  // -------------------------------------------------------------- projects
  async function loadProjects(refresh) {
    const note = $('projects-note');
    const list = $('project-list');
    note.textContent = 'Suche Projekte…';
    list.innerHTML = '';
    try {
      const data = await api('/api/projects' + (refresh ? '?refresh=true' : ''));
      if (!data.projects.length) {
        note.textContent = 'Keine Projekte gefunden. Ordner am Rechner hinzufügen: run_host.py --add-root PFAD';
        return;
      }
      note.textContent = `${data.projects.length} Projekte · Editoren: ${data.editors.join(', ') || 'keine gefunden'}`;
      data.projects.forEach((project) => list.appendChild(renderProject(project, data.launch_enabled)));
    } catch (err) {
      note.textContent = 'Fehler: ' + err.message;
    }
  }

  function renderProject(project, launchEnabled) {
    const item = document.createElement('li');
    item.className = 'project-item';

    const title = document.createElement('h3');
    title.textContent = project.name;
    item.appendChild(title);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = project.path;
    item.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const version = document.createElement('span');
    version.className = 'badge' + (project.editor ? ' ok' : ' warn');
    version.textContent = project.version || 'Version ?';
    actions.appendChild(version);

    if (project.running) {
      const running = document.createElement('span');
      running.className = 'badge ok';
      running.textContent = 'läuft';
      actions.appendChild(running);
    }

    const button = document.createElement('button');
    button.className = 'tool';
    button.textContent = project.running ? 'Erneut öffnen' : 'Öffnen';
    button.disabled = !launchEnabled || !project.editor;
    button.title = project.editor ? project.editor : 'Passender Editor nicht installiert';
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Starte…';
      try {
        const result = await api('/api/projects/launch', {
          method: 'POST',
          body: JSON.stringify({ path: project.path }),
        });
        toast(result.status === 'already_running' ? 'Läuft bereits' : 'Unity startet…');
        closePanels();
      } catch (err) {
        toast(err.message, true);
        button.textContent = 'Öffnen';
        button.disabled = false;
      }
    });
    actions.appendChild(button);
    item.appendChild(actions);
    return item;
  }

  $('btn-refresh').addEventListener('click', () => loadProjects(true));

  // ------------------------------------------------------- screen and misc
  $('btn-fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (err) {
      toast('Vollbild nicht möglich', true);
    }
  });

  async function toggleWakeLock() {
    const button = $('btn-wakelock');
    if (state.wakeLock) {
      await state.wakeLock.release().catch(() => {});
      state.wakeLock = null;
      button.textContent = 'Display anlassen: aus';
      return;
    }
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => {
        state.wakeLock = null;
        button.textContent = 'Display anlassen: aus';
      });
      button.textContent = 'Display anlassen: an';
    } catch (err) {
      toast('Wake Lock nicht unterstützt', true);
    }
  }
  $('btn-wakelock').addEventListener('click', toggleWakeLock);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      send({ t: 'release_all' });
      syncKeys(new Set());
      state.holding = false;
      $('btn-hold').classList.remove('on');
    } else if (!state.connected) {
      state.retry = RECONNECT_MIN;
      connect();
    }
  });

  window.addEventListener('pagehide', () => send({ t: 'release_all' }));

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // ------------------------------------------------------------------ boot
  state.token = loadToken();
  connect();
})();
