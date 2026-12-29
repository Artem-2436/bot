'use strict';
function votePoll(key, i){
  const info = pollRegistry.get(key);
  if(!info) return;
  const polls = readPolls();
  let d = polls[key];
  if(!d || !Array.isArray(d.counts)) d = { counts:info.options.map(() => 0), vote:null };
  if(d.vote != null){ toast('Ты уже голосовал в этом опросе'); return; }
  while(d.counts.length < info.options.length) d.counts.push(0);
  d.counts[i] = (Number(d.counts[i]) || 0) + 1; d.vote = i;
  polls[key] = d; writePolls(polls);
  $$('.poll-card').forEach(card => { if(card.dataset.pollKey === key) renderPollCard(card); });
  toast('Голос учтён!', 'success');
}
function appendPoll(value, fallbackLabel){
  const parsed = parsePollValue(value, fallbackLabel);
  if(!parsed){ appendBubble('📊 Настрой опрос: вопрос | вариант 1 | вариант 2', 'bot'); return; }
  const key = normalizeUsername(activeBot?.username || 'bot') + '|' + parsed.question + '|' + parsed.options.join('|');
  pollRegistry.set(key, parsed);
  const group = document.createElement('div'); group.className = 'message-group bot';
  const bubble = document.createElement('div'); bubble.className = 'bubble bot';
  bubble.innerHTML = `<div class="bubble-content">📊 <strong>${escapeHtml(parsed.question)}</strong></div><small>${fmtTime()}</small>`;
  const card = document.createElement('div'); card.className = 'poll-card'; card.dataset.pollKey = key;
  group.append(bubble, card);
  $('#chatMessages').append(group);
  renderPollCard(card);
  if(chatAutoFollow) scrollChatToBottom(true);
}
function appendContactCard(label, value){
  const parsed = parseContactParts(label, value);
  if(!parsed.items.length){ appendBubble('📇 Контакт не указан. Добавь телефон, почту или ссылку через |.', 'bot'); return; }
  const group = document.createElement('div'); group.className = 'message-group bot';
  const card = document.createElement('div'); card.className = 'contact-card';
  const title = document.createElement('div'); title.className = 'contact-title'; title.textContent = '📇 ' + parsed.title; card.append(title);
  parsed.items.forEach(it => {
    const el = document.createElement(it.href ? 'a' : 'div');
    el.className = 'contact-row';
    if(it.href){ el.href = it.href; if(/^https?:/i.test(it.href)){ el.target = '_blank'; el.rel = 'noopener noreferrer'; } }
    el.innerHTML = `<span>${it.icon}</span><b>${escapeHtml(it.text)}</b>`;
    card.append(el);
  });
  group.append(card);
  $('#chatMessages').append(group);
  if(chatAutoFollow) scrollChatToBottom(true);
}
let chatSearchMatches = [];
function renderChatSearch(q){
  const list = getCommands();
  const query = String(q || '').trim().toLowerCase();
  chatSearchMatches = list.filter(c => !query || (c.trigger + ' ' + c.keywords + ' ' + c.response).toLowerCase().includes(query)).slice(0, 12);
  const res = $('#chatSearchResults');
  if(!list.length){ res.innerHTML = '<div class="chat-search-empty">У этого бота пока нет команд. Например, он может отвечать через ИИ.</div>'; return; }
  if(!chatSearchMatches.length){ res.innerHTML = '<div class="chat-search-empty">Ничего не найдено. Попробуй /help или другое слово.</div>'; return; }
  res.innerHTML = chatSearchMatches.map((c, i) => `<button type="button" data-search-index="${i}"><b>${escapeHtml(c.trigger || 'команда')}</b><span>${escapeHtml(shorten(c.response || c.keywords || 'Ответ бота', 44))}</span></button>`).join('');
  $$('#chatSearchResults [data-search-index]').forEach(btn => btn.onclick = () => {
    const c = chatSearchMatches[+btn.dataset.searchIndex];
    closeChatSearch();
    if(c) handleUserText(c.trigger || '');
  });
}
function openChatSearch(){
  if(!activeBot) return;
  const p = $('#chatSearchPanel');
  p.classList.remove('hidden');
  $('#chatSearchInput').value = '';
  renderChatSearch('');
  setTimeout(() => $('#chatSearchInput').focus(), 40);
}
function closeChatSearch(){ const p = $('#chatSearchPanel'); if(p) p.classList.add('hidden'); }
function toggleChatSearch(){
  const p = $('#chatSearchPanel');
  if(p.classList.contains('hidden')) openChatSearch(); else closeChatSearch();
}
function clearChat(){
  if(!activeBot) return;
  guessState = null;
  chatAutoFollow = true;
  pollRegistry.clear();
  $('#chatMessages').innerHTML = '';
  sendBotMessage(activeBot.start_message || 'Привет!', true);
  scrollChatToBottom(true);
  closeChatSearch();
  toast('Чат очищен — начинаем сначала', 'success');
}
async function runInlineAction(raw){
  const b = normalizeAction(raw);
  if(!activeBot) return;
  const type = b.type, value = b.value || '';
  if(type === 'trigger'){ handleUserText(value || b.label || ''); return; }
  if(type === 'url'){
    if(/^https?:\/\//i.test(value)) window.open(value, '_blank', 'noopener,noreferrer');
    else toast('Укажи корректную ссылку https://', 'error');
    return;
  }
  if(type === 'copy'){
    const text = value || b.label || '';
    if(!text){ toast('Нечего копировать', 'error'); return; }
    const ok = await copyText(text);
    toast(ok ? 'Скопировано: ' + shorten(text, 38) : 'Не удалось скопировать', ok ? 'success' : 'error');
    return;
  }
  if(type === 'share'){
    await shareContent({ title:activeBot.name || 'BotForge', text: value || ((activeBot.name || 'Бот') + ' — попробуй этого бота в BotForge!'), url: botPublicUrl(activeBot.username) });
    return;
  }
  if(type === 'theme'){ applyThemeAction(value); return; }
  if(type === 'guess'){ await withTyping(async () => startGuessGame(b), 550); return; }
  if(type === 'rps'){ await withTyping(async () => startRPSGame(b), 550); return; }
  if(type === 'poll'){ await withTyping(async () => appendPoll(value, b.label), 550); return; }
  if(type === 'contact'){ await withTyping(async () => appendContactCard(b.label, value), 550); return; }
  if(type === 'menu'){ await withTyping(async () => openMainMenu(value), 500); return; }
  chatAutoFollow = true;
  await withTyping(async () => {
    if(type === 'dice'){
      const sides = Math.max(2, Math.min(1000, parseInt(value, 10) || 6));
      appendBubble('🎲 Выпало: ' + (Math.floor(Math.random() * sides) + 1), 'bot');
    } else if(type === 'fact'){
      const f = splitVariants(value);
      appendBubble(f.length ? interpolate(pickRandom(f)) : 'Добавь факты через |', 'bot');
    } else if(type === 'quote'){
      const q = splitVariants(value);
      appendBubble('❝ ' + interpolate(q.length ? pickRandom(q) : pickRandom(QUOTES)), 'bot');
    } else if(type === 'random'){
      const opts = splitVariants(value);
      appendBubble(opts.length ? '🎯 Мой выбор: ' + interpolate(pickRandom(opts)) : '🎯 Добавь варианты выбора через |', 'bot');
    } else {
      appendBubble(interpolate(activeBot.fallback_reply || 'Готово!'), 'bot');
    }
  }, 650);
}

async function askMyAI(systemPrompt, userMessage){
  const response = await fetch(AI_WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ systemPrompt: systemPrompt || 'Ты дружелюбный помощник.', message: userMessage })
  });
  let data = {};
  try { data = await response.json(); } catch(e){}
  if(!response.ok) throw new Error(data.error || `Ошибка ИИ (${response.status})`);
  if(!data.text) throw new Error('ИИ вернул пустой ответ.');
  return data.text;
}
const MAGIC_BUILDER_PROMPT = `Ты — генератор конфигураций для конструктора веб-ботов BotForge.
Создай полноценного бота по описанию пользователя. Верни ТОЛЬКО один валидный JSON-объект: без Markdown-разметки и без пояснений.
Строго используй эту структуру и именно эти имена полей:
{
  "name": "Название",
  "username": "latin_username_123",
  "avatar": "🤖",
  "theme_color": "#8274FF",
  "description": "Одно короткое предложение",
  "start_message": "Приветствие с {user_name}",
  "ai_enabled": true,
  "ai_prompt": "Подробная инструкция роли и характера бота",
  "commands": [
    {
      "trigger": "/help",
      "reply": "Ответ команды",
      "keywords": "помощь, команды",
      "show_in_menu": true,
      "buttons": [
        {"label": "Начать", "action": "trigger", "value": "/start"}
      ]
    }
  ]
}
Создай ровно 4 полезные тематические команды, включая /help, с осмысленными ответами и 1–2 кнопками в каждой.
Для кнопок action допускается только один из этих типов:
- trigger: value — другой существующий trigger из commands;
- url: value — полный https:// URL;
- dice: value — число граней или пустая строка (кубик 1–6);
- fact: value — факты через |;
- quote: value — цитаты через | или пустая строка (встроенная коллекция);
- random: value — варианты выбора через |;
- menu: value — пустая строка или заголовок главного меню;
- rps: value — пустая строка (игра «Камень-ножницы-бумага»);
- guess: value — диапазон вида "1-100" или пустая строка (игра «Угадай число»);
- poll: value — "Вопрос? | Вариант 1 | Вариант 2" (опрос с голосованием);
- copy: value — текст или промокод для копирования в буфер;
- share: value — текст приглашения или пустая строка (поделиться ботом);
- contact: value — "Имя | телефон | почта | https://ссылка" (контактные поля необязательны);
- theme: value — пустая строка (переключить тему чата) или "light" / "dark".
Обязательно используй разные типы кнопок там, где это уместно: например menu, poll, rps или guess, quote, random, copy, share, contact, theme. Не используй один и тот же тип для всех кнопок.
username: только a-z, 0-9 и _, длина 3–30. theme_color: строго #RRGGBB. Все текстовые поля непустые. Не добавляй полей сверх указанной структуры. JSON должен быть компактным и валидным.`;
function parseMagicBotJSON(raw){
  let cleaned = String(raw || '').trim();
  cleaned = cleaned.replace(/^\uFEFF/, '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const first = cleaned.indexOf('{');
  if(first < 0) throw new Error('В ответе нет JSON-объекта');
  let depth = 0, inString = false, escaped = false, last = -1;
  for(let i = first; i < cleaned.length; i++){
    const ch = cleaned[i];
    if(inString){
      if(escaped){ escaped = false; continue; }
      if(ch === '\\'){ escaped = true; continue; }
      if(ch === '"') inString = false;
      continue;
    }
    if(ch === '"'){ inString = true; continue; }
    if(ch === '{') depth++;
    if(ch === '}'){ depth--; if(depth === 0){ last = i; break; } }
  }
  if(last < 0) throw new Error('JSON-объект обрезан или не закрыт');
  let data;
  try { data = JSON.parse(cleaned.slice(first, last + 1)); } catch(e){ throw new Error('JSON синтаксически некорректен'); }
  if(!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Ожидался JSON-объект');
  const pick = (...values) => values.find(v => typeof v === 'string' && v.trim()) || '';
  const name = pick(data.name, data.bot_name, data.title) || 'Новый бот';
  const usernameRaw = pick(data.username, data.bot_username, data.handle, name.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  let username = usernameRaw.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
  if(username.length < 3) username = ('bot_' + Date.now().toString().slice(-6)).slice(0, 30);
  let color = pick(data.theme_color, data.color, data.color_hex) || '#8274FF';
  if(!/^#[0-9a-f]{6}$/i.test(color)) color = '#8274FF';
  const rawCommands = Array.isArray(data.commands) ? data.commands : (Array.isArray(data.commands_json) ? data.commands_json : []);
  if(!rawCommands.length) throw new Error('В ответе нет команд');
  const normalizedCommands = rawCommands.slice(0, 8).map((c, i) => {
    if(!c || typeof c !== 'object') return null;
    const trigger = pick(c.trigger, c.command, c.command_name) || ('/command' + (i + 1));
    const response = pick(c.reply, c.response, c.text, c.description) || 'Попробуй эту команду ещё раз.';
    const sourceButtons = Array.isArray(c.buttons) ? c.buttons : (Array.isArray(c.inline_buttons) ? c.inline_buttons : []);
    const buttons = sourceButtons.slice(0, 4).map(b => {
      if(typeof b === 'string') return { label: b, type:'trigger', value:'' };
      const action = pick(b.action, b.type).toLowerCase();
      const type = ACTION_TYPES.includes(action) ? action : 'trigger';
      let value = b.value ?? b.url ?? b.command ?? '';
      if(typeof value !== 'string') value = value == null ? '' : String(value);
      if(type === 'poll' && !value && b.question){ const opts = Array.isArray(b.options) ? b.options : []; value = [b.question, ...opts].join(' | '); }
      return { label: pick(b.label, b.text, b.title) || 'Открыть', type, value };
    });
    return normalizeCommand({
      trigger:String(trigger).trim(), keywords:asText(c.keywords || ''), response:String(response).trim(),
      show_menu: c.show_in_menu !== false && c.showInMenu !== false && c.show_in_menu !== 0 && c.show_menu !== false,
      buttons
    });
  }).filter(Boolean);
  if(!normalizedCommands.length) throw new Error('Не удалось создать команды');
  return {
    name:String(name).trim().slice(0, 60), username, avatar:pick(data.avatar, data.emoji) || '🤖', theme_color:color,
    description:(pick(data.description, data.bio) || 'Полезный интерактивный бот.').slice(0, 180),
    start_message:(pick(data.start_message, data.welcome, data.startMessage) || 'Привет, {user_name}! Рад тебя видеть.').slice(0, 3000),
    ai_enabled: data.ai_enabled !== false,
    ai_prompt: pick(data.ai_prompt, data.system_prompt, data.prompt) || 'Ты дружелюбный и полезный помощник. Отвечай по теме бота.',
    commands: normalizedCommands
  };
}
async function generateMagicBot(){
  const description = $('#magicDescription').value.trim();
  if(!description){ toast('Сначала опиши идею своего бота', 'error'); $('#magicDescription').focus(); return; }
  const button = $('#magicGenerateBtn'), status = $('#magicStatus');
  button.disabled = true; button.classList.add('is-loading'); button.textContent = 'Нейросеть собирает структуру бота...';
  status.textContent = 'Это может занять несколько секунд';
  try {
    const raw = await askMyAI(MAGIC_BUILDER_PROMPT, description);
    let bot;
    try { bot = parseMagicBotJSON(raw); }
    catch(parseError){ console.warn('Magic AI Builder returned invalid JSON:', parseError.message, raw); throw new Error('Ответ ИИ получен, но не подошёл конструктору: ' + parseError.message); }
    $('#botName').value = bot.name.slice(0, 60);
    $('#botUsername').value = bot.username;
    $('#botDescription').value = bot.description.slice(0, 180);
    $('#botColor').value = safeColor(bot.theme_color);
    $('#startMessage').value = bot.start_message.slice(0, 3000);
    selectedEmoji = ensureEmoji(String(bot.avatar || '🤖').trim());
    renderEmoji();
    $('#aiEnabled').checked = !!bot.ai_enabled;
    $('#aiFields').classList.toggle('hidden', !bot.ai_enabled);
    $('#aiPrompt').value = bot.ai_prompt;
    commands = normalizeCommands(bot.commands);
    renderCommands();
    resetPreview();
    scheduleDraftSave();
    status.textContent = 'Готово! Проверь поля и при необходимости отредактируй их.';
    toast('✨ Бот создан! Все поля конструктора заполнены.', 'success');
    $('#botName').scrollIntoView({ behavior:'smooth', block:'center' });
  } catch(e){
    console.error('Magic AI Builder error', e);
    const message = 'Не удалось сгенерировать бота: ' + (e.message || 'ошибка соединения');
    status.textContent = message; toast(message, 'error');
  } finally {
    button.disabled = false; button.classList.remove('is-loading'); button.textContent = '✨ Заполнить все поля';
  }
}
function exportBot(){
  const data = {
    name:$('#botName').value, username:$('#botUsername').value, avatar:selectedEmoji, theme_color:$('#botColor').value,
    description:$('#botDescription').value, start_message:$('#startMessage').value,
    commands_json: commands.map(c => ({ ...c, buttons:(c.buttons || []).map(normalizeAction) })),
    fallback_reply:$('#fallbackReply').value, main_banner:$('#mainBanner').value,
    ai_enabled:$('#aiEnabled').checked, ai_prompt:$('#aiPrompt').value
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = (data.username || 'botforge') + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast('Бот экспортирован в JSON', 'success');
}
function importBot(file){
  if(!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const b = JSON.parse(r.result);
      $('#botName').value = b.name || 'Импортированный бот';
      $('#botUsername').value = (b.username || 'imported_bot').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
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
      selectedEmoji = ensureEmoji(b.avatar || '🤖');
      commands = (Array.isArray(b.commands_json) ? b.commands_json : (Array.isArray(b.commands) ? b.commands : [])).map(normalizeCommand);
      renderEmoji(); renderCommands();
      resetPreview(); scheduleDraftSave();
      toast('Бот импортирован', 'success');
    } catch(e){ toast('Некорректный JSON-файл', 'error'); }
  };
  r.readAsText(file);
}
function useTemplate(kind){
  const quest = kind === 'quest';
  if(quest){
    $('#botName').value = 'Мини-квест'; $('#botUsername').value = 'mini_quest';
    $('#botDescription').value = 'Небольшое приключение с выбором веток, мини-играми и наградой.';
    $('#botColor').value = '#d18bff'; selectedEmoji = ensureEmoji('🗝');
    $('#startMessage').value = 'Привет, {user_name}! Перед тобой две двери. Куда пойдёшь?';
    $('#fallbackReply').value = 'Не нашёл такой раздел. Нажми /help или начни заново: /start.';
    commands = normalizeCommands([
      { trigger:'/start', keywords:'начать,старт', response:'Перед тобой две двери. Выбирай!', show_menu:true, buttons:[
        { label:'Левая дверь', type:'trigger', value:'/left' }, { label:'Правая дверь', type:'trigger', value:'/right' }, { label:'Мини-игра', type:'rps', value:'' }
      ]},
      { trigger:'/left', response:'Ты нашёл сундук!', buttons:[ { label:'Открыть сундук', type:'trigger', value:'/treasure' }, { label:'Бросить кубик', type:'dice', value:'6' } ] },
      { trigger:'/right', response:'За дверью светлый сад. Ты прошёл испытание!', buttons:[ { label:'Угадать число', type:'guess', value:'1-50' }, { label:'Сыграть снова', type:'trigger', value:'/start' } ] },
      { trigger:'/treasure', response:'В сундуке серебряный ключ. Квест завершён!', buttons:[ { label:'Случайная награда', type:'random', value:'Зелье силы | Карта сокровищ | Золотая монета' }, { label:'Снова', type:'trigger', value:'/start' } ] }
    ]);
  } else {
    $('#botName').value = 'Инфо-бот канала'; $('#botUsername').value = 'channel_info_bot';
    $('#botDescription').value = 'Рассказывает о канале, правилах и контактах, умеет делиться и проводить опросы.';
    $('#botColor').value = '#4c9bd8'; selectedEmoji = ensureEmoji('📡');
    $('#startMessage').value = 'Привет, {user_name}! Я информационный бот канала. Чем помочь?';
    $('#fallbackReply').value = 'Не нашёл такой раздел. Нажми /help.';
    commands = normalizeCommands([
      { trigger:'/help', keywords:'помощь,команды', response:'Я могу рассказать о канале, правилах и контактах. А ещё можно проголосовать или поделиться ботом 👇', show_menu:true, buttons:[
        { label:'О канале', type:'trigger', value:'/about' }, { label:'Правила', type:'trigger', value:'/rules' }, { label:'Контакты', type:'trigger', value:'/contacts' }, { label:'Оценить бота', type:'poll', value:'Насколько удобен бот? | 🔥 Огонь | 👍 Норм | 🤔 Позже' }
      ]},
      { trigger:'/about', keywords:'канал,о канале', response:'Здесь публикуются новости, полезные материалы и обновления проекта.', show_menu:true, buttons:[
        { label:'Поделиться ботом', type:'share', value:'Попробуй этого бота в BotForge!' }, { label:'Случайная цитата', type:'quote', value:'' }, { label:'Случайный выбор', type:'random', value:'Читать новости | Смотреть гайды | Задать вопрос' }
      ]},
      { trigger:'/rules', keywords:'правила', response:'Будь вежлив, не публикуй спам и уважай участников.', show_menu:true, buttons:[
        { label:'Показать меню', type:'menu', value:'Навигация по боту' }, { label:'Сменить тему чата', type:'theme', value:'' }
      ]},
      { trigger:'/contacts', keywords:'контакты,связь', response:'Связаться с администрацией можно так:', show_menu:true, buttons:[
        { label:'Показать контакт', type:'contact', value:'Администрация канала | +7 900 000-00-00 | help@example.ru | https://t.me/botforge' }, { label:'Скопировать промокод', type:'copy', value:'BOTFORGE2026' }
      ]}
    ]);
  }
  $('#mainBanner').value = '';
  $('#aiEnabled').checked = false;
  $('#aiPrompt').value = '';
  $('#aiFields').classList.add('hidden');
  if($('#chatBgColor')) $('#chatBgColor').value = '#10182b';
  if($('#chatBgImage')) $('#chatBgImage').value = '';
  renderEmoji(); renderCommands(); resetPreview(); scheduleDraftSave();
  toast('Шаблон загружен', 'success');
}
function readDirectParam(){
  const query = new URLSearchParams(location.search).get('bot');
  const hash = location.hash.match(/(?:^#|&)bot=([^&]+)/);
  return query || (hash ? decodeURIComponent(hash[1]) : null);
}
function showPinModal(){
  $('#pinModal').classList.remove('hidden');
  $('#editUsername').value = ''; $('#editPin').value = '';
  setTimeout(() => $('#editUsername').focus(), 50);
}
function hidePinModal(){ $('#pinModal').classList.add('hidden'); }
async function verifyOwner(){
  const username = normalizeUsername($('#editUsername').value), pin = $('#editPin').value;
  if(!username || !pin){ toast('Заполни username и PIN', 'error'); return; }
  let bot = null;
  const btn = $('#verifyPin');
  btn.disabled = true;
  try {
    if(supabase){
      try {
        const result = await withTimeout(supabase.from('xb_bots').select('*').eq('username', username).eq('owner_pin', pin).maybeSingle(), 10000, 'Проверка PIN');
        if(result.error) throw result.error;
        bot = result.data;
      } catch(error){ toast('Не удалось проверить PIN: ' + (error.message || 'ошибка соединения'), 'error'); return; }
    } else {
      bot = bots.find(b => normalizeUsername(b.username) === username && b.owner_pin === pin);
    }
    if(!bot){ toast('Неверный username или PIN-код', 'error'); return; }
    hidePinModal();
    fillBuilder(bot, pin);
    toast('Режим редактирования включён', 'success');
  } finally { btn.disabled = false; }
}
function init(){
  $('#dbStatus').textContent = configured ? 'Подключаем Supabase…' : 'Локальный режим';
  if(!configured) $('#dbStatus').style.color = 'var(--warn)';
  // reveal animations
  $$('#homeView .section-head, #homeView .magic-builder, #homeView .tabs').forEach(el => el.classList.add('reveal'));
  const revealEls = $$('#homeView .reveal');
  if('IntersectionObserver' in window){
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => { if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold:0.06, rootMargin:'0px 0px -6% 0px' });
    revealEls.forEach(el => io.observe(el));
    setTimeout(() => revealEls.forEach(el => el.classList.add('in')), 1200);
  } else revealEls.forEach(el => el.classList.add('in'));
  // initial builder + draft
  renderEmoji();
  resetBuilder({ clearDraft:false });
  const restored = restoreDraft();
  resetPreview();
  if(restored) toast('Черновик бота восстановлен', 'success');
  const chatScrollArea = $('#chatMessages');
  chatScrollArea.addEventListener('scroll', () => {
    const gap = chatScrollArea.scrollHeight - chatScrollArea.scrollTop - chatScrollArea.clientHeight;
    chatAutoFollow = gap < 120;
  }, { passive:true });
  $$('.tab').forEach(b => b.onclick = () => {
    if(activeTab !== b.dataset.tab) showTab(b.dataset.tab);
  });
  $('#createBtn').onclick = () => { if(editingBot) resetBuilder(); showTab('builder'); requestAnimationFrame(() => { $('#homeView').scrollTop = 0; }); };
  $('#builderBackBtn').onclick = () => {
    if(draftTimer){ clearTimeout(draftTimer); saveDraftNow(); }
    goHome('catalog', { restoreScroll:false });
  };
  $('#addCommandBtn').onclick = () => addCommand();
  $('#magicGenerateBtn').onclick = generateMagicBot;
  $('#aiEnabled').onchange = () => { $('#aiFields').classList.toggle('hidden', !$('#aiEnabled').checked); onBuilderChanged(); };
  $('#botForm').addEventListener('submit', saveBot);
  $('#botForm').addEventListener('input', e => { if(e.target.closest('#previewPanel')) return; onBuilderChanged(); });
  $('#botForm').addEventListener('change', e => { if(e.target.closest('#previewPanel')) return; onBuilderChanged(); });
  $('#resetFormBtn').onclick = () => { resetBuilder(); toast('Форма очищена'); };
  $('#editExistingBtn').onclick = showPinModal;
  $('#closePin').onclick = hidePinModal;
  $('#verifyPin').onclick = verifyOwner;
  $('#pinModal').addEventListener('click', e => { if(e.target.id === 'pinModal') hidePinModal(); });
  $('#searchBots').oninput = renderBots;
  $('#sortBots').onchange = renderBots;
  $('#favFilterBtn').onclick = () => { favoritesOnly = !favoritesOnly; renderBots(); };
  $('#homeBtn').onclick = () => goHome('catalog', { restoreScroll:false });
  $('#backToStore').onclick = closeBot;
  $('#exportBotBtn').onclick = exportBot;
  $('#importBotBtn').onclick = () => $('#importBotFile').click();
  $('#importBotFile').onchange = e => { importBot(e.target.files[0]); e.target.value = ''; };
  $('#templateInfoBtn').onclick = () => useTemplate('info');
  $('#templateQuestBtn').onclick = () => useTemplate('quest');
  $('#previewReset').onclick = () => { resetPreview(); toast('Предпросмотр сброшен'); };
  $('#previewToggle').onclick = () => {
    const panel = $('#previewPanel'), collapsed = panel.classList.toggle('collapsed');
    $('#previewToggle').setAttribute('aria-expanded', String(!collapsed));
  };
  $('#pvSend').onclick = () => { const i = $('#pvInput'), v = i.value; i.value = ''; pvSendText(v); i.focus(); };
  $('#pvInput').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); e.stopPropagation(); $('#pvSend').click(); } });
  $('#chatForm').onsubmit = e => { e.preventDefault(); const input = $('#chatInput'); const text = input.value; input.value = ''; handleUserText(text); };
  $('#toggleBotDescription').onclick = () => {
    const panel = $('#botDescriptionPanel'), button = $('#toggleBotDescription');
    const opening = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !opening);
    button.setAttribute('aria-expanded', String(opening));
  };
  $('#copyBotLink').onclick = copyCurrentBotLink;
  $('#clearChatBtn').onclick = clearChat;
  $('#chatSearchBtn').onclick = toggleChatSearch;
  $('#chatSearchClose').onclick = closeChatSearch;
  $('#chatSearchInput').addEventListener('input', e => renderChatSearch(e.target.value));
  $('#chatSearchInput').addEventListener('keydown', e => {
    if(e.key === 'Enter'){ e.preventDefault(); if(chatSearchMatches[0]){ const c = chatSearchMatches[0]; closeChatSearch(); handleUserText(c.trigger || ''); } }
    if(e.key === 'Escape'){ e.preventDefault(); closeChatSearch(); }
  });
  $('#mainMenuBtn').onclick = () => {
    if(!activeBot) return;
    chatAutoFollow = true;
    withTyping(() => openMainMenu(''), 450);
  };
  $('#botUsername').addEventListener('input', e => { e.target.value = e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase(); });
  window.addEventListener('popstate', () => {
    const bot = readDirectParam();
    if(bot) openBot(bot, { fromPop:true });
    else goHome(homeState.tab || 'catalog', { fromPop:true, restoreScroll:true, scroll:homeState.scroll || 0 });
  });
  window.addEventListener('keydown', e => {
    if(e.key === 'Escape'){
      if(!$('#pinModal').classList.contains('hidden')){ hidePinModal(); return; }
      if(!$('#chatSearchPanel').classList.contains('hidden')){ closeChatSearch(); return; }
    }
    const mod = e.ctrlKey || e.metaKey;
    if(mod && e.key.toLowerCase() === 'k'){
      e.preventDefault();
      if(!$('#directView').classList.contains('hidden')) toggleChatSearch();
      else { if(activeTab !== 'catalog') showTab('catalog'); const s = $('#searchBots'); s.focus(); s.select(); $('#homeView').scrollTop = 0; }
    }
    if(e.altKey && !mod && (e.key === '1' || e.key === '2') && $('#directView').classList.contains('hidden')){
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if(tag === 'input' || tag === 'textarea' || tag === 'select') return;
      e.preventDefault();
      showTab(e.key === '1' ? 'catalog' : 'builder');
      requestAnimationFrame(() => { $('#homeView').scrollTop = 0; });
    }
  });
  if('serviceWorker' in navigator){
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch(err => console.warn('SW registration failed:', err));
    });
  }
  loadBots().then(() => {
    const direct = readDirectParam();
    if(direct) openBot(direct, { fromPop:true });
  });
}
init();
