'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const EMOJIS = ['🤖','🚀','🧠','🐱','🦊','👾','🪐','🌙','💎','⚡','🎮','🦄','🐼','🦉','🔥','🌈','🧙','🛰️'];
const DEFAULT_START = 'Привет! Рад тебя видеть 👋 Выбери действие в меню ниже.';
const LS = { DRAFT: 'botforge_draft_v2', FAVS: 'botforge_favs_v1', BG: 'botforge_chat_bg_', THEME: 'botforge_chat_theme_', POLLS: 'botforge_polls_v1' };
const ACTION_TYPES = ['trigger','url','dice','fact','menu','quote','rps','guess','poll','copy','share','contact','random','theme'];
const ACTION_META = {
  trigger: { icon:'⚡', name:'Отправить триггер', placeholder:'/help — триггер или ключевое слово', hint:'Бот запустит эту команду из списка сценариев.' },
  url: { icon:'🌐', name:'Открыть ссылку', placeholder:'https://example.com', hint:'Ссылка откроется в новой вкладке.' },
  dice: { icon:'🎲', name:'Кубик 1–6', placeholder:'Необязательно: число граней, например 20', hint:'Случайное число. По умолчанию кубик 1–6.' },
  fact: { icon:'💡', name:'Случайный факт', placeholder:'Факт 1 | Факт 2 | Факт 3', hint:'Варианты через |. Бот выберет случайный.' },
  menu: { icon:'🏠', name:'Показать главное меню', placeholder:'Необязательно: заголовок меню', hint:'Покажет кнопки команд, отмеченных «в главном меню».' },
  quote: { icon:'❝', name:'Случайная цитата', placeholder:'Цитата 1 | Цитата 2', hint:'Свои цитаты через |. Если пусто — бот возьмёт из коллекции.' },
  rps: { icon:'✊', name:'Мини-игра: камень-ножницы-бумага', placeholder:'Необязательно: текст приглашения', hint:'Запустит игру с кнопками Камень / Ножницы / Бумага.' },
  guess: { icon:'🔢', name:'Мини-игра: угадай число', placeholder:'Необязательно: диапазон, например 1-50', hint:'Бот загадает число, игрок пишет попытки в чат.' },
  poll: { icon:'📊', name:'Опрос / голосование', placeholder:'Какой вариант лучше? | Вариант 1 | Вариант 2', hint:'Вопрос и варианты через |. Голоса считаются на этом устройстве.' },
  copy: { icon:'📋', name:'Скопировать текст / промокод', placeholder:'Промокод BOTFORGE2026', hint:'Текст попадёт в буфер обмена.' },
  share: { icon:'📤', name:'Поделиться', placeholder:'Необязательно: текст приглашения', hint:'Откроет меню «Поделиться», а без него скопирует ссылку на бота.' },
  contact: { icon:'📇', name:'Показать контакт', placeholder:'Имя | +7 900 000-00-00 | mail@site.ru | https://site.ru', hint:'Имя, телефон, почта и ссылка через |. Контактные поля необязательны.' },
  random: { icon:'🎯', name:'Случайный выбор из вариантов', placeholder:'Пицца | Суши | Бургер', hint:'Варианты через |. Бот выберет один случайно.' },
  theme: { icon:'🌗', name:'Переключить тему бота', placeholder:'Необязательно: light или dark', hint:'Переключает светлую и тёмную тему чата. Можно указать конкретную.' }
};
const QUOTES = [
  'Дорогу осилит идущий. — Латинская пословица',
  'Идея без действия — просто мечта. — BotForge',
  'Маленькие шаги каждый день приводят к большим переменам.',
  'Лучшее время начать — сейчас.',
  'Твори так, будто всё зависит от тебя.',
  'Простое решение часто самое сильное.'
];
let supabase = null, bots = [], selectedEmoji = '🤖', commands = [], editingBot = null, activeBot = null, userName = 'Гость', chatAutoFollow = true;
let favoritesOnly = false, favorites = new Set(readFavorites()), homeState = { tab: 'catalog', scroll: 0 }, activeTab = 'catalog';
let draftTimer = null, suppressBuilderEvents = false;
let guessState = null;
let pvInteracted = false, pvGuess = null, pvLight = false, pvToken = 0, pvVotes = {}, pvCounter = 0;
const pollRegistry = new Map();
const configured = /^https:\/\//.test(SUPABASE_URL) && !!SUPABASE_ANON_KEY && !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE');
let supabaseLoadPromise = null;

function readFavorites(){ try { const v = JSON.parse(localStorage.getItem(LS.FAVS) || '[]'); return Array.isArray(v) ? v : []; } catch(e){ return []; } }
function saveFavorites(){ try { localStorage.setItem(LS.FAVS, JSON.stringify([...favorites])); } catch(e){} }
function readBotCache(){ try { const value = JSON.parse(localStorage.getItem('xb_demo_bots') || '[]'); return Array.isArray(value) ? value : []; } catch(e){ return []; } }
function writeBotCache(list){ try { localStorage.setItem('xb_demo_bots', JSON.stringify(list || [])); } catch(e){ console.warn('Bot cache unavailable', e); } }
function withTimeout(promise, ms = 10000, label = 'Операция'){
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label + ': превышено время ожидания')), ms); })]).finally(() => clearTimeout(timer));
}
async function ensureSupabase(){
  if(!configured) throw new Error('Не заданы настройки Supabase');
  if(supabase) return supabase;
  if(supabaseLoadPromise) return supabaseLoadPromise;
  supabaseLoadPromise = (async () => {
    if(!window.supabase){
      await withTimeout(new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
        script.async = true; script.onload = resolve;
        script.onerror = () => reject(new Error('Не удалось загрузить библиотеку Supabase'));
        document.head.appendChild(script);
      }), 8000, 'Загрузка Supabase');
    }
    if(!window.supabase?.createClient) throw new Error('Библиотека Supabase недоступна');
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (url, options = {}) => fetch(url, { ...options, signal: options.signal || (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined) }) }
    });
    return supabase;
  })().finally(() => { supabaseLoadPromise = null; });
  return supabaseLoadPromise;
}
function escapeHtml(s = ''){ return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
function safeColor(c){ return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7867ff'; }
function normalizeUsername(s){ return String(s ?? '').trim().replace(/^@/, '').toLowerCase(); }
function asText(value, fallback = ''){ return value == null ? fallback : (typeof value === 'string' ? value : String(value)); }
function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }
function pickRandom(arr){ return arr[Math.floor(Math.random() * arr.length)]; }
function splitVariants(value, sep = '|'){ return String(value || '').split(sep).map(x => x.trim()).filter(Boolean); }
function shorten(s, n = 44){ s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function fmtTime(){ return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }
function toast(msg, kind = 'info'){
  const el = $('#toast');
  el.textContent = msg;
  el.dataset.kind = kind;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2900);
}
async function copyText(text){
  text = String(text ?? '');
  try { if(navigator.clipboard && window.isSecureContext){ await navigator.clipboard.writeText(text); return true; } } catch(e){}
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch(e){ return false; }
}
async function shareContent({ title = 'BotForge', text = '', url = '' } = {}){
  if(navigator.share){
    try { await navigator.share({ title, text: text || title, url: url || undefined }); return true; }
    catch(e){ if(e && e.name === 'AbortError') return false; }
  }
  const fallback = [text, url].filter(Boolean).join('\n') || title;
  const ok = await copyText(fallback);
  toast(ok ? 'Текст скопирован — отправь его друзьям' : 'Не удалось открыть «Поделиться»', ok ? 'success' : 'error');
  return ok;
}
function botPublicUrl(username){
  const url = new URL(location.href);
  url.searchParams.set('bot', normalizeUsername(username || activeBot?.username || ''));
  url.hash = '';
  return url.toString();
}
function ensureEmoji(e){ e = String(e || '').trim() || '🤖'; if(!EMOJIS.includes(e)) EMOJIS.push(e); return e; }
function normalizeAction(b){
  if(typeof b === 'string') return { label: b, type: 'trigger', value: '' };
  b = b && typeof b === 'object' ? b : {};
  const raw = String(b.type || b.action || 'trigger').toLowerCase();
  const type = ACTION_TYPES.includes(raw) ? raw : 'trigger';
  return { ...b, label: asText(b.label || b.text || b.title, 'Открыть'), type, value: asText(b.value ?? b.url ?? b.command ?? '') };
}
function normalizeCommand(c){
  c = c && typeof c === 'object' ? c : {};
  const showMenu = c.show_menu !== undefined ? !!c.show_menu : (c.show_in_menu !== undefined ? !!c.show_in_menu : (c.showInMenu !== undefined ? !!c.showInMenu : false));
  const btns = Array.isArray(c.buttons) ? c.buttons : (Array.isArray(c.inline_buttons) ? c.inline_buttons : []);
  return { trigger: asText(c.trigger ?? c.command ?? '').trim(), keywords: asText(c.keywords ?? ''), response: asText(c.response ?? c.reply ?? c.text ?? ''), image: asText(c.image ?? c.image_url ?? ''), show_menu: showMenu, buttons: btns.map(normalizeAction) };
}
function normalizeCommands(list){ return (Array.isArray(list) ? list : []).map(normalizeCommand).filter(c => c.trigger || c.response || c.buttons.length); }
function getCommands(){ return activeBot ? normalizeCommands(activeBot.commands_json) : []; }
function findCommandIn(list, text){
  const t = String(text || '').trim().toLowerCase();
  if(!t) return null;
  list = list || [];
  return list.find(c => String(c.trigger || '').trim().toLowerCase() === t)
    || list.find(c => String(c.keywords || '').split(',').some(k => k.trim() && t.includes(k.trim().toLowerCase())))
    || list.find(c => { const v = String(c.trigger || '').trim().toLowerCase(); return v.length > 2 && !v.startsWith('/') && t.includes(v); });
}

$('#dbStatus').textContent = configured ? 'Подключаем Supabase…' : 'Локальный режим';
if(!configured) $('#dbStatus').style.color = 'var(--warn)';
function updateStats(){
  $('#totalBots').textContent = bots.length;
  $('#totalRuns').textContent = bots.reduce((n, b) => n + (Number(b.runs_count) || 0), 0).toLocaleString('ru-RU');
}
function renderSkeletons(){
  $('#botGrid').innerHTML = Array.from({ length: 3 }).map(() => '<div class="glass skeleton"><div class="sk sk-avatar"></div><div class="sk sk-line" style="width:70%"></div><div class="sk sk-line" style="width:45%"></div><div class="sk sk-line" style="width:92%;margin-top:18px"></div><div class="sk sk-line" style="width:80%"></div></div>').join('');
}
function showTab(tab){
  if(tab !== 'catalog' && tab !== 'builder') tab = 'catalog';
  activeTab = tab;
  $('#catalogTab').classList.toggle('hidden', tab !== 'catalog');
  $('#builderTab').classList.toggle('hidden', tab !== 'builder');
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const panel = tab === 'catalog' ? $('#catalogTab') : $('#builderTab');
  panel.classList.remove('tab-panel'); void panel.offsetWidth; panel.classList.add('tab-panel');
  if(tab === 'builder'){ syncPreviewChrome(); if(!$('#pvMessages').childElementCount) resetPreview(); }
}
function goHome(tab = 'catalog', opts = {}){
  closeChatSearch();
  document.body.classList.remove('chat-open');
  $('#directView').classList.add('hidden');
  $('#homeView').classList.remove('hidden');
  document.title = '𝕏ℂ𝕆ℝ𝕋𝔼𝕏 BotForge — Vinget';
  showTab(tab);
  if(!opts.fromPop){
    const url = new URL(location.href);
    url.searchParams.delete('bot'); url.hash = '';
    history.replaceState({}, '', url.pathname + url.search + url.hash);
  }
  const targetScroll = opts.restoreScroll ? (Number(opts.scroll) || 0) : 0;
  requestAnimationFrame(() => { $('#homeView').scrollTop = targetScroll; });
}
async function loadBots(){
  const cache = readBotCache();
  if(!configured){
    bots = cache; $('#dbStatus').textContent = 'Локальный режим'; $('#dbStatus').style.color = 'var(--warn)';
    renderBots(); updateStats(); return;
  }
  if(cache.length){ bots = cache; renderBots(); updateStats(); } else { renderSkeletons(); }
  try {
    await ensureSupabase();
    const result = await withTimeout(supabase.from('xb_bots').select('*').order('runs_count', { ascending: false }), 12000, 'Загрузка каталога');
    if(result.error) throw result.error;
    bots = Array.isArray(result.data) ? result.data : [];
    writeBotCache(bots);
    $('#dbStatus').textContent = 'Supabase подключён'; $('#dbStatus').style.color = 'var(--good)';
  } catch(error){
    console.error('Supabase load failed:', error);
    bots = cache;
    $('#dbStatus').textContent = cache.length ? 'Офлайн · локальный кэш' : 'Supabase недоступен'; $('#dbStatus').style.color = 'var(--warn)';
    if(!cache.length) toast('Не удалось подключиться к Supabase. Каталог пока пуст. ' + (error.message || ''), 'error');
  }
  renderBots(); updateStats();
}
function renderBots(){
  const q = $('#searchBots').value.trim().toLowerCase(), sort = $('#sortBots').value;
  let list = bots.filter(b => (asText(b.name) + ' ' + asText(b.username) + ' ' + asText(b.description)).toLowerCase().includes(q));
  if(favoritesOnly) list = list.filter(b => favorites.has(normalizeUsername(b.username)));
  list.sort(sort === 'new' ? (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0) : (a, b) => (Number(b.runs_count) || 0) - (Number(a.runs_count) || 0));
  const topRuns = [...bots].sort((a, b) => (Number(b.runs_count) || 0) - (Number(a.runs_count) || 0)).slice(0, 3).filter(b => (Number(b.runs_count) || 0) > 0).map(b => normalizeUsername(b.username));
  const now = Date.now();
  $('#favCount').textContent = favorites.size;
  $('#favFilterBtn').setAttribute('aria-pressed', String(favoritesOnly));
  if(!list.length){
    const favEmpty = favoritesOnly;
    const icon = favEmpty ? '⭐' : (q ? '🔎' : '🤖');
    const title = favEmpty ? 'В избранном пока пусто' : (q ? 'Ничего не найдено' : 'Пока здесь пусто');
    const text = favEmpty ? 'Нажми на звёздочку у бота в каталоге — он появится здесь и будет под рукой.' : (q ? 'Попробуй другое название или @username.' : 'Создай первого бота — команды, кнопки, мини-игры и опросы настраиваются за пару минут.');
    const btn = favEmpty ? '<button class="primary" data-empty-action="all" type="button">Показать всех ботов</button>' : (q ? '<button class="primary" data-empty-action="clear-search" type="button">Сбросить поиск</button>' : '<button class="primary" data-empty-action="create" type="button">＋ Создать первого бота</button>');
    $('#botGrid').innerHTML = `<div class="glass empty-state"><div class="empty-ico">${icon}</div><b>${title}</b><p>${escapeHtml(text)}</p>${btn}</div>`;
    bindGridEvents();
    return;
  }
  $('#botGrid').innerHTML = list.map((b, idx) => {
    const uname = normalizeUsername(b.username);
    const color = safeColor(b.theme_color), avatar = escapeHtml(b.avatar || '🤖'), runs = Number(b.runs_count) || 0;
    const fav = favorites.has(uname);
    const badges = [];
    if(topRuns.includes(uname)) badges.push('<span class="badge hot">🔥 Топ</span>');
    if(b.ai_enabled) badges.push('<span class="badge ai">✦ AI</span>'); else badges.push('<span class="badge">Classic</span>');
    if(b.created_at && (now - new Date(b.created_at).getTime()) < 14 * 86400000 && (now - new Date(b.created_at).getTime()) > 0) badges.push('<span class="badge new">Новый</span>');
    return `<article class="glass bot-card" style="--bot-color:${color};--i:${idx}">
      <div class="card-top"><div class="bot-avatar">${avatar}</div><button class="fav-btn ${fav ? 'active' : ''}" type="button" data-fav="${escapeHtml(uname)}" aria-pressed="${fav}" aria-label="${fav ? 'Убрать из избранного' : 'Добавить в избранное'}" title="${fav ? 'Убрать из избранного' : 'В избранное'}">${fav ? '★' : '☆'}</button></div>
      <h3>${escapeHtml(b.name || 'Без названия')}</h3>
      <div class="handle">@${escapeHtml(b.username || '')}</div>
      <p class="desc">${escapeHtml(b.description || 'Авторский интерактивный бот')}</p>
      <div class="card-meta"><span>▶ ${runs.toLocaleString('ru-RU')} запусков</span><div class="badges">${badges.join('')}</div></div>
      <div class="card-actions"><button class="primary" type="button" data-open="${escapeHtml(uname)}">Открыть бота</button><button class="icon-btn" type="button" data-copy-link="${escapeHtml(uname)}" title="Скопировать ссылку на бота" aria-label="Скопировать ссылку на бота">🔗</button></div>
    </article>`;
  }).join('');
  bindGridEvents();
}
function bindGridEvents(){
  $$('#botGrid [data-open]').forEach(btn => btn.addEventListener('click', () => openBot(btn.dataset.open)));
  $$('#botGrid [data-copy-link]').forEach(btn => btn.addEventListener('click', async () => {
    const ok = await copyText(botPublicUrl(btn.dataset.copyLink));
    toast(ok ? 'Ссылка на бота скопирована!' : 'Не удалось скопировать ссылку', ok ? 'success' : 'error');
  }));
  $$('#botGrid [data-fav]').forEach(btn => btn.addEventListener('click', () => {
    const u = normalizeUsername(btn.dataset.fav);
    if(favorites.has(u)) { favorites.delete(u); toast('Убрано из избранного'); } else { favorites.add(u); toast('Добавлено в избранное ⭐', 'success'); }
    saveFavorites(); renderBots();
  }));
  $$('#botGrid [data-empty-action]').forEach(btn => btn.addEventListener('click', () => {
    const act = btn.dataset.emptyAction;
    if(act === 'all'){ favoritesOnly = false; renderBots(); }
    else if(act === 'clear-search'){ $('#searchBots').value = ''; renderBots(); $('#searchBots').focus(); }
    else if(act === 'create'){ $('#createBtn').click(); }
  }));
}

function blankCommand(){ return { trigger:'', keywords:'', response:'', image:'', show_menu:false, buttons:[] }; }
function actionOptions(selected){
  return ACTION_TYPES.map(t => `<option value="${t}" ${t === selected ? 'selected' : ''}>${ACTION_META[t].icon} ${escapeHtml(ACTION_META[t].name)}</option>`).join('');
}
function renderEmoji(){
  $('#emojiChoices').innerHTML = EMOJIS.map(e => `<button type="button" class="emoji-choice ${e === selectedEmoji ? 'selected' : ''}" data-emoji="${escapeHtml(e)}" aria-label="Эмодзи ${escapeHtml(e)}">${e}</button>`).join('');
  $$('[data-emoji]').forEach(b => b.onclick = () => {
    selectedEmoji = b.dataset.emoji; renderEmoji();
    if(!suppressBuilderEvents) onBuilderChanged({ draft:true });
  });
}
function updateActionRowMeta(row, type){
  const meta = ACTION_META[type] || ACTION_META.trigger;
  const valueInput = row.querySelector('[data-bfield="value"]');
  const hint = row.querySelector('.action-hint');
  if(valueInput) valueInput.placeholder = meta.placeholder;
  if(hint) hint.textContent = meta.hint;
}
function renderCommands(){
  const editor = $('#commandsEditor');
  if(!commands.length){
    editor.innerHTML = '<div class="glass empty-state" style="padding:26px 16px"><div class="empty-ico">🧩</div><b>Сценариев пока нет</b><p>Добавь команду или кнопку — бот будет отвечать на неё в чате.</p><button type="button" class="primary" id="emptyAddCommand">＋ Добавить сценарий</button></div>';
    const emptyBtn = $('#emptyAddCommand');
    if(emptyBtn) emptyBtn.onclick = () => addCommand();
    return;
  }
  editor.innerHTML = commands.map((c, i) => {
    const btns = (c.buttons || []).map((b, j) => {
      const type = ACTION_META[b.type] ? b.type : 'trigger';
      const meta = ACTION_META[type];
      return `<div class="action-row" data-action="${j}">
        <div class="action-top">
          <input data-bfield="label" value="${escapeHtml(b.label || '')}" placeholder="Название кнопки" aria-label="Название кнопки">
          <select data-bfield="type" aria-label="Тип действия">${actionOptions(type)}</select>
          <button type="button" class="danger small" data-remove-button="${i},${j}" title="Удалить кнопку" aria-label="Удалить кнопку">✕</button>
        </div>
        <input class="action-value" data-bfield="value" value="${escapeHtml(b.value || '')}" placeholder="${escapeHtml(meta.placeholder)}" aria-label="Значение кнопки">
        <div class="action-hint hint">${escapeHtml(meta.hint)}</div>
      </div>`;
    }).join('') || '<div class="hint">Кнопок пока нет. Нажми «＋ Кнопка», чтобы добавить действие под ответом.</div>';
    return `<div class="command-card" data-command="${i}">
      <div class="command-head"><b>Сценарий #${i + 1}</b><button type="button" class="danger small" data-remove-command="${i}">Удалить</button></div>
      <div class="form-grid">
        <div class="field"><label>Триггер / команда</label><input data-cfield="trigger" value="${escapeHtml(c.trigger || '')}" placeholder="/help или Привет"></div>
        <div class="field"><label>Ключевые слова</label><input data-cfield="keywords" value="${escapeHtml(c.keywords || '')}" placeholder="привет, здравствуй"></div>
        <div class="field span2"><label>Ответ (варианты через |)</label><textarea data-cfield="response" placeholder="Текст ответа…">${escapeHtml(c.response || '')}</textarea></div>
        <div class="field span2"><label>Картинка / баннер URL</label><input data-cfield="image" value="${escapeHtml(c.image || '')}" placeholder="https://example.com/image.jpg"></div>
      </div>
      <label class="switchrow"><span>Показывать в главном меню быстрых кнопок</span><input class="switch" type="checkbox" data-cfield="show_menu" ${c.show_menu ? 'checked' : ''}></label>
      <div class="inline-editor">
        <div class="command-head"><b>Inline-кнопки под ответом</b><button type="button" class="small" data-add-button="${i}">＋ Кнопка</button></div>
        ${btns}
      </div>
    </div>`;
  }).join('');
  $$('#commandsEditor [data-command]').forEach(card => {
    const i = +card.dataset.command;
    card.querySelectorAll('[data-cfield]').forEach(el => {
      const ev = el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(ev, () => { commands[i][el.dataset.cfield] = el.type === 'checkbox' ? el.checked : el.value; });
    });
    card.querySelectorAll('[data-bfield]').forEach(el => el.addEventListener('input', () => {
      const j = +el.closest('[data-action]').dataset.action;
      commands[i].buttons[j][el.dataset.bfield] = el.value;
    }));
    card.querySelectorAll('[data-bfield="type"]').forEach(el => el.addEventListener('change', () => {
      const row = el.closest('[data-action]');
      const j = +row.dataset.action;
      commands[i].buttons[j].type = el.value;
      updateActionRowMeta(row, el.value);
    }));
  });
  $$('[data-remove-command]').forEach(b => b.onclick = () => {
    commands.splice(+b.dataset.removeCommand, 1); renderCommands();
    if(!suppressBuilderEvents) onBuilderChanged({ structural:true });
  });
  $$('[data-add-button]').forEach(b => b.onclick = () => {
    commands[+b.dataset.addButton].buttons.push({ label:'Новая кнопка', type:'trigger', value:'' });
    renderCommands();
    if(!suppressBuilderEvents) onBuilderChanged({ structural:true });
  });
  $$('[data-remove-button]').forEach(b => b.onclick = () => {
    const [i, j] = b.dataset.removeButton.split(',').map(Number);
    commands[i].buttons.splice(j, 1); renderCommands();
    if(!suppressBuilderEvents) onBuilderChanged({ structural:true });
  });
}
function addCommand(data = blankCommand(), opts = {}){
  commands.push({ ...blankCommand(), ...data, buttons:(data.buttons || []).map(b => normalizeAction(b)) });
  renderCommands();
  if(!opts.silent && !suppressBuilderEvents) onBuilderChanged({ structural:true });
}
function onBuilderChanged(opts = {}){
  if(suppressBuilderEvents) return;
  if(opts.structural){ resetPreview(); } else { syncPreviewLive(); }
  if(opts.draft !== false) scheduleDraftSave();
}
function collectDraft(){
  return {
    savedAt: Date.now(), name:$('#botName').value, username:$('#botUsername').value, description:$('#botDescription').value,
    color:$('#botColor').value, startMessage:$('#startMessage').value, fallbackReply:$('#fallbackReply').value,
    mainBanner:$('#mainBanner').value, chatBgColor:$('#chatBgColor')?.value || '#10182b', chatBgImage:$('#chatBgImage')?.value || '',
    aiEnabled:$('#aiEnabled').checked, aiPrompt:$('#aiPrompt').value, emoji:selectedEmoji,
    commands: commands.map(c => ({ ...c, buttons:(c.buttons || []).map(b => ({ ...b })) }))
  };
}
function applyDraftToForm(d){
  $('#botName').value = d.name || '';
  $('#botUsername').value = d.username || '';
  $('#botDescription').value = d.description || '';
  $('#botColor').value = safeColor(d.color);
  $('#startMessage').value = d.startMessage || DEFAULT_START;
  $('#fallbackReply').value = d.fallbackReply || '';
  $('#mainBanner').value = d.mainBanner || '';
  if($('#chatBgColor')) $('#chatBgColor').value = /^#[0-9a-f]{6}$/i.test(d.chatBgColor || '') ? d.chatBgColor : '#10182b';
  if($('#chatBgImage')) $('#chatBgImage').value = d.chatBgImage || '';
  $('#aiEnabled').checked = !!d.aiEnabled;
  $('#aiPrompt').value = d.aiPrompt || '';
  $('#aiFields').classList.toggle('hidden', !d.aiEnabled);
  selectedEmoji = ensureEmoji(d.emoji || '🤖');
  commands = Array.isArray(d.commands) ? d.commands.map(normalizeCommand) : [];
  renderEmoji(); renderCommands();
}
function readDraft(){ try { const d = JSON.parse(localStorage.getItem(LS.DRAFT) || 'null'); return d && typeof d === 'object' ? d : null; } catch(e){ return null; } }
function saveDraftNow(){
  if(editingBot) return;
  try {
    localStorage.setItem(LS.DRAFT, JSON.stringify(collectDraft()));
    const st = $('#draftStatus');
    st.textContent = '✓ Черновик сохранён · ' + fmtTime();
    st.classList.add('saved');
  } catch(e){}
}
function scheduleDraftSave(){
  if(editingBot) return;
  clearTimeout(draftTimer);
  const st = $('#draftStatus');
  st.textContent = 'Сохраняем черновик…'; st.classList.remove('saved');
  draftTimer = setTimeout(saveDraftNow, 450);
}
function clearDraft(){
  clearTimeout(draftTimer);
  try { localStorage.removeItem(LS.DRAFT); } catch(e){}
  const st = $('#draftStatus');
  if(st){ st.textContent = ''; st.classList.remove('saved'); }
}
function restoreDraft(){
  const d = readDraft();
  if(!d) return false;
  applyDraftToForm(d);
  const st = $('#draftStatus');
  st.textContent = 'Черновик восстановлен' + (d.savedAt ? ' · ' + new Date(d.savedAt).toLocaleTimeString('ru-RU', { hour:'2-digit', minute:'2-digit' }) : '');
  st.classList.add('saved');
  return true;
}
function resetBuilder(opts = {}){
  suppressBuilderEvents = true;
  editingBot = null;
  $('#botForm').reset();
  $('#botColor').value = '#7867ff';
  $('#startMessage').value = DEFAULT_START;
  $('#fallbackReply').value = '';
  $('#mainBanner').value = '';
  $('#aiPrompt').value = '';
  $('#aiFields').classList.add('hidden');
  $('#ownerPin').value = '';
  if($('#chatBgColor')) $('#chatBgColor').value = '#10182b';
  if($('#chatBgImage')) $('#chatBgImage').value = '';
  $('#builderHeading').textContent = '✨ Конструктор бота';
  $('#saveBotBtn').textContent = '🚀 Опубликовать бота';
  selectedEmoji = '🤖';
  commands = [];
  addCommand({ trigger:'/help', response:'Вот что я умею! Выбери команду в меню 👇', show_menu:true, buttons:[{ label:'Приветствие', type:'trigger', value:'/start' }] }, { silent:true });
  renderEmoji();
  $('#formStatus').textContent = '';
  if(opts.clearDraft !== false) clearDraft(); else { const st = $('#draftStatus'); if(st){ st.textContent = ''; st.classList.remove('saved'); } }
  suppressBuilderEvents = false;
  if(!opts.skipPreview) resetPreview();
}
function fillBuilder(b, pin){
  editingBot = { ...b, owner_pin: pin };
  $('#botName').value = b.name || '';
  $('#botUsername').value = normalizeUsername(b.username);
  $('#botDescription').value = b.description || '';
  $('#botColor').value = safeColor(b.theme_color);
  $('#startMessage').value = b.start_message || DEFAULT_START;
  $('#fallbackReply').value = b.fallback_reply || '';
  $('#mainBanner').value = b.main_banner || '';
  const savedBg = readBotBg(b);
  if($('#chatBgColor')) $('#chatBgColor').value = /^#[0-9a-f]{6}$/i.test(savedBg.color || '') ? savedBg.color : '#10182b';
  if($('#chatBgImage')) $('#chatBgImage').value = savedBg.image || '';
  $('#aiEnabled').checked = !!b.ai_enabled;
  $('#aiPrompt').value = b.ai_prompt || '';
  $('#aiFields').classList.toggle('hidden', !b.ai_enabled);
  $('#ownerPin').value = pin || '';
  selectedEmoji = ensureEmoji(b.avatar || '🤖');
  commands = (Array.isArray(b.commands_json) ? b.commands_json : []).map(normalizeCommand);
  renderEmoji(); renderCommands();
  $('#builderHeading').textContent = '✏️ Редактирование @' + normalizeUsername(b.username);
  $('#saveBotBtn').textContent = '💾 Сохранить изменения';
  const st = $('#draftStatus');
  if(st){ st.textContent = '✏️ Режим редактирования'; st.classList.remove('saved'); }
  resetPreview();
  showTab('builder');
  requestAnimationFrame(() => { $('#homeView').scrollTop = 0; });
}
function getBotBgKey(bot){ return LS.BG + (bot?.id || normalizeUsername(bot?.username) || 'draft'); }
function readBotBg(bot){ try { return JSON.parse(localStorage.getItem(getBotBgKey(bot)) || '{}'); } catch(e){ return {}; } }
function saveBuilderBg(bot){
  if(!bot) return;
  const color = $('#chatBgColor')?.value || '#10182b', image = $('#chatBgImage')?.value.trim() || '';
  try { localStorage.setItem(getBotBgKey(bot), JSON.stringify({ color, image })); } catch(e){}
}
function setChatBackground(){
  if(!activeBot) return;
  const bg = readBotBg(activeBot), dv = $('#directView'), light = dv.classList.contains('theme-light');
  const color = /^#[0-9a-f]{6}$/i.test(bg.color || '') && !(light && bg.color.toLowerCase() === '#10182b') ? bg.color : (light ? '#eef3ff' : '#10182b');
  const overlay = light ? 'rgba(238,243,255,.62)' : 'rgba(7,16,27,.33)';
  const image = bg.image && /^https?:\/\//i.test(bg.image) ? `linear-gradient(${overlay},${overlay}),url("${bg.image.replace(/["\\]/g, '')}")` : 'radial-gradient(circle at 20% 20%,rgba(130,145,255,.05) 0 2px,transparent 3px),radial-gradient(circle at 70% 65%,rgba(143,224,255,.04) 0 2px,transparent 3px)';
  dv.style.setProperty('--chat-bg', color);
  dv.style.setProperty('--chat-bg-image', image);
}
function applyChatBackground(){ setChatBackground(); }
