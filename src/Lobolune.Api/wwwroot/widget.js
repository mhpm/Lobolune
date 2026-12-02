/*!
 * Lobolune widget
 * Uso:
 *   <script src="https://TU-AGENTE/widget.js" data-key="pk_..." async></script>
 * Atributos opcionales:
 *   data-api         URL base de la API (por defecto, el origen de este script)
 *   data-user-token  token del usuario logueado (para tools con auth EndUserToken)
 *   data-user-id     id del usuario en tu sistema
 * API JS:
 *   window.Lobolune.open() / .close() / .setUserToken(token) / .reset()
 */
(function () {
  'use strict';

  // currentScript es null en algunos cargadores; se busca la etiqueta como respaldo.
  var script = document.currentScript || document.querySelector('script[src*="widget.js"][data-key]');
  if (!script || window.Lobolune) return;

  var apiKey = script.getAttribute('data-key');
  if (!apiKey) {
    console.error('[lobolune] falta el atributo data-key');
    return;
  }

  var apiBase = (script.getAttribute('data-api') || new URL(script.src).origin).replace(/\/$/, '');
  // El sitio puede dejar el token antes de que cargue el widget: window.LoboluneConfig = { userToken }.
  var preset = window.LoboluneConfig || {};
  var userToken = preset.userToken || script.getAttribute('data-user-token') || null;
  var externalUserId = script.getAttribute('data-user-id') || null;
  var storageKey = 'lobolune:' + apiKey;

  var state = { config: null, conversationId: null, open: false, busy: false, humanSeen: 0, watching: false, timer: null };
  var POLL_MS = 8000;

  function storageGet() {
    try { return sessionStorage.getItem(storageKey); } catch (e) { return null; }
  }
  function storageSet(value) {
    try {
      if (value) sessionStorage.setItem(storageKey, value);
      else sessionStorage.removeItem(storageKey);
    } catch (e) { /* almacenamiento bloqueado: seguimos sin persistir */ }
  }

  async function api(path, method, body) {
    var headers = { 'X-Api-Key': apiKey };
    if (body) headers['Content-Type'] = 'application/json';
    if (userToken) headers['X-End-User-Token'] = userToken;
    var res = await fetch(apiBase + path, {
      method: method || 'GET',
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      var error = new Error('HTTP ' + res.status);
      error.status = res.status;
      throw error;
    }
    return res.status === 204 ? null : res.json();
  }

  // ---------- UI (Shadow DOM para no chocar con los estilos del sitio) ----------

  var host = document.createElement('div');
  host.id = 'lobolune-widget';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' +
    ':host{all:initial}' +
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '.launcher{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;' +
    'background:var(--sa-color);color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;z-index:2147483646}' +
    '.launcher svg{width:26px;height:26px}' +
    '.panel{position:fixed;right:20px;bottom:88px;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 120px));' +
    'background:#fff;color:#111;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden;z-index:2147483647}' +
    '.panel.open{display:flex}' +
    '.header{background:var(--sa-color);color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between}' +
    '.header strong{font-size:15px}.header button{background:none;border:0;color:#fff;font-size:20px;cursor:pointer;line-height:1}' +
    '.messages{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#f7f7f8}' +
    '.msg{max-width:85%;padding:9px 12px;border-radius:12px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}' +
    '.msg.assistant{background:#fff;border:1px solid #e5e5e5;align-self:flex-start;border-bottom-left-radius:4px}' +
    '.msg.user{background:var(--sa-color);color:#fff;align-self:flex-end;border-bottom-right-radius:4px}' +
    '.msg.system{align-self:center;background:none;color:#666;font-size:12px;text-align:center}' +
    '.msg.human{background:#fff;border:1px solid var(--sa-color);align-self:flex-start;border-bottom-left-radius:4px}' +
    '.msg .who{display:block;font-size:11px;font-weight:600;color:var(--sa-color);margin-bottom:3px}' +
    '.typing{align-self:flex-start;color:#888;font-size:13px;padding:4px 2px}' +
    'form{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fff}' +
    'textarea{flex:1;resize:none;border:1px solid #ddd;border-radius:10px;padding:9px 10px;font-size:14px;max-height:110px;outline:none;color:#111;background:#fff}' +
    'textarea:focus{border-color:var(--sa-color)}' +
    'form button{border:0;border-radius:10px;padding:0 14px;background:var(--sa-color);color:#fff;cursor:pointer;font-size:14px}' +
    'form button:disabled{opacity:.5;cursor:default}' +
    '</style>' +
    '<button class="launcher" type="button" aria-label="Abrir chat de soporte">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></button>' +
    '<section class="panel" role="dialog" aria-label="Chat de soporte">' +
    '<div class="header"><strong class="title">Soporte</strong><button type="button" class="close" aria-label="Cerrar">×</button></div>' +
    '<div class="messages" aria-live="polite"></div>' +
    '<form><textarea rows="1" placeholder="Escribe tu mensaje..." aria-label="Mensaje"></textarea><button type="submit">Enviar</button></form>' +
    '</section>';

  var launcher = root.querySelector('.launcher');
  var panel = root.querySelector('.panel');
  var title = root.querySelector('.title');
  var list = root.querySelector('.messages');
  var form = root.querySelector('form');
  var input = root.querySelector('textarea');
  var sendButton = root.querySelector('form button');

  host.style.setProperty('--sa-color', '#2563eb');

  function addMessage(role, text, author) {
    var el = document.createElement('div');
    el.className = 'msg ' + role;
    if (role === 'human') {
      var who = document.createElement('span');
      who.className = 'who';
      who.textContent = author ? author + ', equipo de soporte' : 'Equipo de soporte';
      el.appendChild(who);
      el.appendChild(document.createTextNode(text)); // nunca innerHTML con contenido externo
    } else {
      el.textContent = text; // nunca innerHTML con contenido del modelo
    }
    list.appendChild(el);
    list.scrollTop = list.scrollHeight;
    return el;
  }

  function setBusy(busy) {
    state.busy = busy;
    sendButton.disabled = busy;
    var typing = root.querySelector('.typing');
    if (busy && !typing) {
      typing = document.createElement('div');
      typing.className = 'typing';
      typing.textContent = 'Escribiendo…';
      list.appendChild(typing);
      list.scrollTop = list.scrollHeight;
    } else if (!busy && typing) {
      typing.remove();
    }
  }

  // ---------- Flujo ----------

  async function loadConfig() {
    if (state.config) return state.config;
    state.config = await api('/v1/widget/config');
    title.textContent = state.config.title;
    if (state.config.primaryColor) host.style.setProperty('--sa-color', state.config.primaryColor);
    return state.config;
  }

  async function startConversation() {
    var created = await api('/v1/conversations', 'POST', { externalUserId: externalUserId, channel: 'web' });
    state.conversationId = created.conversationId;
    storageSet(created.conversationId);
    list.textContent = '';
    addMessage('assistant', created.welcomeMessage);
  }

  async function restoreConversation(id) {
    try {
      var messages = await api('/v1/conversations/' + id + '/messages');
      state.conversationId = id;
      list.textContent = '';
      if (messages.length === 0) addMessage('assistant', state.config.welcomeMessage);
      messages.forEach(function (m) { addMessage(m.role, m.content, m.authorName); });
      state.humanSeen = messages.filter(function (m) { return m.role === 'human'; }).length;
      if (state.humanSeen > 0) watchForHumanReplies();
    } catch (e) {
      if (e.status === 404) return startConversation();
      throw e;
    }
  }

  async function ensureConversation() {
    if (state.conversationId) return;
    await loadConfig();
    var saved = storageGet();
    if (saved) await restoreConversation(saved);
    else await startConversation();
  }

  async function send(text, retried) {
    try {
      var result = await api('/v1/conversations/' + state.conversationId + '/messages', 'POST', { message: text });
      addMessage('assistant', result.reply);
      if (result.escalated && !state.watching) {
        addMessage('system', 'Tu conversación fue derivada a una persona del equipo. Sus respuestas aparecerán aquí.');
        watchForHumanReplies();
      }
    } catch (e) {
      if (e.status === 404 && !retried) {
        await startConversation();
        return send(text, true);
      }
      addMessage('system', e.status === 429
        ? 'Estás enviando mensajes muy rápido. Espera un momento.'
        : 'No pudimos enviar tu mensaje. Inténtalo de nuevo.');
    }
  }

  // Cuando la conversación está con una persona, revisa cada pocos segundos si respondió
  // (solo mientras el chat está abierto, para no gastar peticiones).
  function watchForHumanReplies() {
    state.watching = true;
    schedulePoll();
  }

  function schedulePoll() {
    clearTimeout(state.timer);
    if (state.watching && state.open) state.timer = setTimeout(pollHumanReplies, POLL_MS);
  }

  async function pollHumanReplies() {
    try {
      var messages = await api('/v1/conversations/' + state.conversationId + '/messages');
      var human = messages.filter(function (m) { return m.role === 'human'; });
      human.slice(state.humanSeen).forEach(function (m) { addMessage('human', m.content, m.authorName); });
      state.humanSeen = human.length;
    } catch (e) { /* reintenta en el siguiente ciclo */ }
    schedulePoll();
  }

  async function open() {
    state.open = true;
    panel.classList.add('open');
    input.focus();
    try {
      await ensureConversation();
      if (state.watching) pollHumanReplies();
    } catch (e) {
      console.error('[lobolune]', e);
      addMessage('system', 'El chat no está disponible en este momento.');
    }
  }

  function close() {
    state.open = false;
    clearTimeout(state.timer);
    panel.classList.remove('open');
  }

  launcher.addEventListener('click', function () { state.open ? close() : open(); });
  root.querySelector('.close').addEventListener('click', close);

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    var text = input.value.trim();
    if (!text || state.busy) return;
    input.value = '';
    addMessage('user', text);
    setBusy(true);
    try {
      await ensureConversation();
      await send(text, false);
    } finally {
      setBusy(false);
      input.focus();
    }
  });

  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  window.Lobolune = {
    open: open,
    close: close,
    setUserToken: function (token) { userToken = token || null; },
    reset: function () {
      storageSet(null);
      clearTimeout(state.timer);
      state.conversationId = null;
      state.watching = false;
      state.humanSeen = 0;
      list.textContent = '';
    },
  };

  if (document.body) document.body.appendChild(host);
  else document.addEventListener('DOMContentLoaded', function () { document.body.appendChild(host); });
})();
