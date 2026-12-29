'use strict';
function interpolateWith(text, name){
  const variants = splitVariants(text);
  const v = variants.length ? pickRandom(variants) : String(text || '');
  const r = Math.floor(Math.random() * 100) + 1;
  return v.replaceAll('{user_name}', name || 'Гость').replaceAll('{time}', fmtTime()).replaceAll('{random}', String(r)).replaceAll('{random_1_100}', String(r));
}
function interpolate(text){ return interpolateWith(text, userName); }
function formatMessageHtml(text){
  return escapeHtml(String(text || '')).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
}
function getPreviewBot(){
  const cmds = commands.map(c => normalizeCommand(c));
  return {
    name:$('#botName').value.trim() || 'Твой бот',
    username: normalizeUsername($('#botUsername').value) || 'preview_bot',
    avatar: selectedEmoji, theme_color: safeColor($('#botColor').value),
    description: $('#botDescription').value.trim(),
    start_message: $('#startMessage').value.trim() || DEFAULT_START,
    fallback_reply: $('#fallbackReply').value,
    main_banner: $('#mainBanner').value.trim(),
    ai_enabled: $('#aiEnabled').checked,
    commands_json: cmds
  };
}
function pvName(){ return $('#botName').value.trim() || 'друг'; }
function pvScroll(){ const a = $('#pvMessages'); if(a) a.scrollTop = a.scrollHeight; }
function clearPvTimers(){ pvToken++; }
function pvTyping(){
  const el = document.createElement('div');
  el.className = 'pv-typing';
  el.innerHTML = '<i></i><i></i><i></i>';
  $('#pvMessages').append(el); pvScroll();
  return el;
}
function pvRespond(fn, delay = 320){
  const token = pvToken;
  const typing = pvTyping();
  return new Promise(resolve => {
    setTimeout(() => {
      typing.remove();
      if(token !== pvToken){ resolve(); return; }
      try { fn(); } catch(e){ console.warn('Preview error', e); }
      resolve();
    }, delay);
  });
}
function pvAppend(who, text, buttons = [], imageUrl = ''){
  const area = $('#pvMessages');
  const el = document.createElement('div');
  el.className = 'pv-bubble ' + who;
  if(imageUrl && /^https?:\/\//i.test(imageUrl)){
    const img = document.createElement('img'); img.src = imageUrl; img.alt = 'Баннер'; img.loading = 'lazy'; img.onerror = () => img.remove(); el.append(img);
  }
  const body = document.createElement('div');
  body.innerHTML = formatMessageHtml(text);
  el.append(body);
  const time = document.createElement('small'); time.textContent = fmtTime(); el.append(time);
  area.append(el);
  if(who === 'bot' && buttons.length){
    const actions = document.createElement('div');
    actions.className = 'pv-actions';
    buttons.forEach(raw => {
      const b = normalizeAction(raw);
      const btn = document.createElement('button');
      btn.type = 'button';
      const label = document.createElement('span'); label.textContent = b.label || 'Открыть';
      btn.append(label);
      if(b.type === 'url'){ const mark = document.createElement('span'); mark.className = 'external-mark'; mark.textContent = '↗'; btn.append(mark); }
      btn.onclick = () => {
        if(b._once) actions.querySelectorAll('button').forEach(x => x.disabled = true);
        if(typeof b._onClick === 'function') b._onClick(btn, actions);
        else pvAction(b, btn, actions);
      };
      actions.append(btn);
    });
    area.append(actions);
  }
  pvScroll();
  return el;
}
function syncPreviewChrome(){
  const bot = getPreviewBot();
  $('#pvAvatar').textContent = bot.avatar || '🤖';
  $('#pvName').textContent = bot.name;
  $('#pvHandle').textContent = '@' + bot.username + ' · предпросмотр';
  $('#pvHead').style.setProperty('--pv-color', bot.theme_color);
  const quick = bot.commands_json.filter(c => c.show_menu && c.trigger);
  const quickEl = $('#pvQuick');
  quickEl.innerHTML = quick.map(c => `<button type="button" data-pv-quick="${escapeHtml(c.trigger)}">${escapeHtml(c.trigger)}</button>`).join('');
  $$('#pvQuick [data-pv-quick]').forEach(b => b.onclick = () => pvSendText(b.dataset.pvQuick));
}
function renderPreviewStart(){
  const bot = getPreviewBot();
  const area = $('#pvMessages');
  area.innerHTML = '';
  const startCmd = bot.commands_json.find(c => String(c.trigger || '').trim().toLowerCase() === '/start');
  pvAppend('bot', interpolateWith(bot.start_message, pvName()), startCmd ? startCmd.buttons : [], startCmd?.image || bot.main_banner || '');
}
function resetPreview(){
  clearPvTimers();
  pvInteracted = false; pvGuess = null; pvVotes = {}; pvCounter = 0; pvLight = false;
  $('#phoneFrame').classList.remove('theme-light');
  syncPreviewChrome();
  renderPreviewStart();
}
function syncPreviewLive(){
  syncPreviewChrome();
  if(!pvInteracted) renderPreviewStart();
}
function pvSendText(raw){
  const text = String(raw || '').trim();
  if(!text) return;
  pvInteracted = true;
  if(pvGuess && /^-?\d+$/.test(text)){ pvHandleGuess(Number(text)); return; }
  const bot = getPreviewBot();
  pvAppend('user', text);
  pvRespond(() => {
    const b = getPreviewBot();
    if(text.toLowerCase() === '/start'){
      const c = b.commands_json.find(x => String(x.trigger || '').trim().toLowerCase() === '/start');
      pvAppend('bot', interpolateWith(b.start_message, pvName()), c ? c.buttons : [], c?.image || b.main_banner || '');
      return;
    }
    const cmd = findCommandIn(b.commands_json, text);
    if(cmd){ pvAppend('bot', interpolateWith(cmd.response || 'Готово!', pvName()), cmd.buttons || [], cmd.image || b.main_banner || ''); return; }
    pvAppend('bot', interpolateWith(b.fallback_reply || 'Я пока не знаю такую команду 🤔 Используй кнопки меню или попробуй /help.', pvName()));
  });
}
function pvHandleGuess(n){
  const g = pvGuess;
  if(!g) return;
  pvInteracted = true;
  pvAppend('user', String(n));
  if(!Number.isFinite(n) || n < g.min || n > g.max){
    pvRespond(() => pvAppend('bot', `Число вне диапазона. Я загадал от ${g.min} до ${g.max} — попробуй ещё.`), 280);
    return;
  }
  g.attempts++;
  pvRespond(() => {
    if(n === g.secret){ pvGuess = null; pvAppend('bot', `🎉 Угадал! Это число ${g.secret}. Попыток: ${g.attempts}.`, [{ label:'🔁 Сыграть ещё', type:'guess', value:'' }]); }
    else pvAppend('bot', `${n < g.secret ? '📈 Больше' : '📉 Меньше'}! Попытка #${g.attempts}.`);
  }, 320);
}
function startPvGuess(b){
  const range = /(\d+)\s*[-–—]\s*(\d+)/.exec(String(b.value || ''));
  let min = range ? Math.max(0, parseInt(range[1], 10)) : 1;
  let max = range ? parseInt(range[2], 10) : 100;
  if(!(max > min) || max - min > 100000){ min = 1; max = 100; }
  pvGuess = { min, max, secret: Math.floor(Math.random() * (max - min + 1)) + min, attempts: 0 };
  pvRespond(() => pvAppend('bot', `🔢 Я загадал число от ${min} до ${max}. Напиши попытку в поле ниже!`), 260);
}
function pvPlayRPS(user){
  const names = { rock:'✊ Камень', paper:'✋ Бумага', scissors:'✌️ Ножницы' };
  const bot = pickRandom(['rock','paper','scissors']);
  const win = (user === 'rock' && bot === 'scissors') || (user === 'paper' && bot === 'rock') || (user === 'scissors' && bot === 'paper');
  const res = user === bot ? '🤝 Ничья!' : (win ? '🎉 Ты победил!' : '😅 Бот победил!');
  pvRespond(() => pvAppend('bot', `${names[user]} против ${names[bot]} — ${res}`, [{ label:'🔁 Ещё раз', type:'rps', value:'' }]), 360);
}
function startPvRPS(b){
  pvInteracted = true;
  const intro = String(b.value || '').trim() || '✊ Камень, ножницы, бумага! Выбирай:';
  pvAppend('bot', intro, [
    { label:'✊ Камень', _once:true, _onClick:() => pvPlayRPS('rock') },
    { label:'✌️ Ножницы', _once:true, _onClick:() => pvPlayRPS('scissors') },
    { label:'✋ Бумага', _once:true, _onClick:() => pvPlayRPS('paper') }
  ]);
}
function parsePollValue(value, fallbackLabel){
  let parts = splitVariants(value, '|');
  if(parts.length < 2) parts = String(value || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  if(parts.length < 2) return null;
  if(parts.length === 2) return { question: String(fallbackLabel || 'Голосование'), options: parts };
  return { question: parts[0], options: parts.slice(1).filter(Boolean).slice(0, 8) };
}
function pvPoll(value, label){
  const parsed = parsePollValue(value, label);
  if(!parsed){ pvAppend('bot', '📊 Настрой опрос: вопрос | вариант 1 | вариант 2'); return; }
  pvInteracted = true;
  const key = 'pv_' + (++pvCounter);
  pvVotes[key] = { counts: parsed.options.map(() => 0), vote: null };
  pvAppend('bot', '📊 ' + parsed.question);
  const card = document.createElement('div');
  card.className = 'pv-poll';
  $('#pvMessages').append(card);
  const render = () => {
    const data = pvVotes[key];
    const total = data.counts.reduce((a, b) => a + b, 0);
    card.innerHTML = '';
    parsed.options.forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'pv-poll-opt';
      if(data.vote != null) btn.disabled = true;
      const pct = total ? Math.round(data.counts[i] / total * 100) : 0;
      btn.innerHTML = `<span class="bar" style="width:${pct}%"></span><span>${escapeHtml(opt)}</span><span>${pct}%</span>`;
      btn.onclick = () => {
        if(data.vote != null) return;
        data.vote = i; data.counts[i]++; render(); pvScroll();
      };
      card.append(btn);
    });
    const totalEl = document.createElement('div');
    totalEl.className = 'hint'; totalEl.style.padding = '0 3px';
    totalEl.textContent = 'Голосов: ' + total;
    card.append(totalEl);
  };
  render(); pvScroll();
}
function parseContactParts(label, value){
  const parts = String(value || '').split(/[|\n;]+/).map(s => s.trim()).filter(Boolean);
  const isPhone = s => /^\+?[\d][\d\s().-]{5,}$/.test(s);
  const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  const isUrl = s => /^https?:\/\//i.test(s);
  let title = asText(label, 'Контакт'), rest = parts;
  if(parts.length && !isPhone(parts[0]) && !isEmail(parts[0]) && !isUrl(parts[0])){ title = parts[0]; rest = parts.slice(1); }
  const items = rest.map(p => {
    if(isPhone(p)) return { icon:'📞', text:p, href:'tel:' + p.replace(/[^\d+]/g, '') };
    if(isEmail(p)) return { icon:'✉️', text:p, href:'mailto:' + p };
    if(isUrl(p)) return { icon:'🔗', text:p, href:p };
    if(/^@[a-z0-9_]{3,}$/i.test(p)) return { icon:'💬', text:p, href:'https://t.me/' + p.slice(1) };
    return { icon:'📝', text:p, href:'' };
  });
  return { title, items };
}
function pvContact(label, value){
  const parsed = parseContactParts(label, value);
  if(!parsed.items.length){ pvAppend('bot', '📇 Контакт не указан. Добавь телефон, почту или ссылку через |.'); return; }
  pvInteracted = true;
  const card = document.createElement('div');
  card.className = 'pv-contact';
  const title = document.createElement('b'); title.textContent = '📇 ' + parsed.title; card.append(title);
  parsed.items.forEach(it => {
    const el = document.createElement(it.href ? 'a' : 'span');
    el.textContent = it.icon + '  ' + it.text;
    if(it.href){ el.href = it.href; if(/^https?:/i.test(it.href)){ el.target = '_blank'; el.rel = 'noopener noreferrer'; } }
    card.append(el);
  });
  $('#pvMessages').append(card); pvScroll();
}
async function pvAction(raw, btn, group){
  const b = normalizeAction(raw);
  const bot = getPreviewBot();
  const type = b.type, value = b.value || '';
  pvInteracted = true;
  if(type === 'trigger'){ pvSendText(value || b.label); return; }
  if(type === 'url'){
    if(/^https?:\/\//i.test(value)) window.open(value, '_blank', 'noopener,noreferrer');
    else toast('Укажи корректную ссылку https://', 'error');
    return;
  }
  if(type === 'menu'){
    const list = bot.commands_json.filter(c => c.show_menu && c.trigger);
    const arr = list.length ? list : bot.commands_json.filter(c => c.trigger);
    if(!arr.length){ pvAppend('bot', 'Главное меню пока не настроено.'); return; }
    pvRespond(() => pvAppend('bot', value || '🎛 Главное меню — выбери действие:', arr.slice(0, 8).map(c => ({ label: c.trigger, type:'trigger', value: c.trigger }))), 240);
    return;
  }
  if(type === 'copy'){
    const text = value || b.label;
    const ok = await copyText(text);
    toast(ok ? 'Скопировано: ' + shorten(text, 36) : 'Не удалось скопировать', ok ? 'success' : 'error');
    return;
  }
  if(type === 'share'){
    await shareContent({ title: bot.name, text: value || (bot.name + ' — попробуй этого бота в BotForge!'), url: botPublicUrl(bot.username) });
    return;
  }
  if(type === 'poll'){ pvRespond(() => pvPoll(value, b.label), 260); return; }
  if(type === 'contact'){ pvRespond(() => pvContact(b.label, value), 260); return; }
  if(type === 'rps'){ pvRespond(() => startPvRPS(b), 220); return; }
  if(type === 'guess'){ pvRespond(() => startPvGuess(b), 220); return; }
  if(type === 'theme'){
    const v = value.trim().toLowerCase();
    pvLight = (v.includes('light') || v.includes('свет')) ? true : ((v.includes('dark') || v.includes('тем') || v.includes('тём')) ? false : !pvLight);
    $('#phoneFrame').classList.toggle('theme-light', pvLight);
    toast('Тема предпросмотра: ' + (pvLight ? 'светлая ☀️' : 'тёмная 🌙'), 'success');
    return;
  }
  if(type === 'dice'){
    const sides = Math.max(2, Math.min(1000, parseInt(value, 10) || 6));
    pvRespond(() => pvAppend('bot', '🎲 Выпало: ' + (Math.floor(Math.random() * sides) + 1)), 280); return;
  }
  if(type === 'fact'){
    const f = splitVariants(value);
    pvRespond(() => pvAppend('bot', f.length ? interpolateWith(pickRandom(f), pvName()) : 'Добавь факты через |'), 280); return;
  }
  if(type === 'quote'){
    const q = splitVariants(value);
    pvRespond(() => pvAppend('bot', '❝ ' + interpolateWith(q.length ? pickRandom(q) : pickRandom(QUOTES), pvName())), 280); return;
  }
  if(type === 'random'){
    const opts = splitVariants(value);
    pvRespond(() => pvAppend('bot', opts.length ? '🎯 Мой выбор: ' + interpolateWith(pickRandom(opts), pvName()) : '🎯 Добавь варианты выбора через |'), 280); return;
  }
  pvRespond(() => pvAppend('bot', interpolateWith(bot.fallback_reply || 'Готово!', pvName())), 260);
}

async function saveBot(ev){
  ev.preventDefault();
  const username = normalizeUsername($('#botUsername').value);
  if(!/^[a-z0-9_]{3,30}$/.test(username)){ toast('Username: 3–30 символов, латиница, цифры и _', 'error'); return; }
  const pin = $('#ownerPin').value;
  if(pin.length < 4){ toast('PIN должен содержать минимум 4 символа', 'error'); return; }
  const payload = {
    username, name:$('#botName').value.trim(), avatar:selectedEmoji, theme_color:safeColor($('#botColor').value),
    description:$('#botDescription').value.trim(), start_message:$('#startMessage').value.trim(),
    commands_json: commands.map(c => ({ ...c, buttons:(c.buttons || []).map(normalizeAction) })),
    fallback_reply:$('#fallbackReply').value, main_banner:$('#mainBanner').value.trim(),
    ai_enabled:$('#aiEnabled').checked, ai_prompt:$('#aiPrompt').value.trim(), owner_pin:pin
  };
  if(!payload.name){ toast('Укажи название бота', 'error'); return; }
  $('#saveBotBtn').disabled = true; $('#formStatus').textContent = 'Сохраняем…';
  try {
    if(supabase){
      let result;
      if(editingBot) result = await withTimeout(supabase.from('xb_bots').update(payload).eq('id', editingBot.id).eq('owner_pin', editingBot.owner_pin).select().single(), 12000, 'Сохранение бота');
      else result = await withTimeout(supabase.from('xb_bots').insert(payload).select().single(), 12000, 'Публикация бота');
      if(result.error) throw result.error;
      writeBotCache([...(bots.filter(x => normalizeUsername(x.username) !== username)), result.data]);
    } else {
      if(!editingBot && bots.some(b => normalizeUsername(b.username) === username)) throw new Error('Этот username уже занят');
      const old = editingBot ? bots.find(b => b.id === editingBot.id) : null;
      if(editingBot && !old) throw new Error('Бот не найден в демо-хранилище');
      if(bots.some(b => normalizeUsername(b.username) === username && (!editingBot || b.id !== editingBot.id))) throw new Error('Этот username уже занят');
      const record = { ...payload, id: editingBot?.id || (crypto.randomUUID ? crypto.randomUUID() : 'bot_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)), runs_count: old?.runs_count || 0, created_at: old?.created_at || new Date().toISOString() };
      bots = editingBot ? bots.map(b => b.id === record.id ? record : b) : [record, ...bots];
      writeBotCache(bots);
    }
    const wasEditing = !!editingBot;
    await loadBots();
    const saved = bots.find(b => normalizeUsername(b.username) === username);
    if(saved) saveBuilderBg(saved);
    clearDraft();
    resetBuilder({ clearDraft:true });
    toast(wasEditing ? 'Бот успешно обновлён!' : 'Бот опубликован!', 'success');
    if(saved) await openBot(username); else goHome('catalog');
  } catch(e){
    console.error(e);
    toast('Ошибка сохранения: ' + (e.message || 'неизвестная ошибка'), 'error');
  } finally {
    $('#saveBotBtn').disabled = false; $('#formStatus').textContent = '';
  }
}
async function openBot(username, opts = {}){
  username = normalizeUsername(username);
  if(!username){ toast('Не указан username бота', 'error'); return; }
  if($('#directView').classList.contains('hidden')) homeState = { tab:activeTab, scroll:$('#homeView').scrollTop };
  let bot = null;
  if(supabase){
    try {
      const result = await withTimeout(supabase.from('xb_bots').select('*').eq('username', username).maybeSingle(), 10000, 'Загрузка бота');
      if(result.error) throw result.error;
      bot = result.data;
    } catch(error){
      console.error('Remote bot load failed:', error);
      bot = bots.find(b => normalizeUsername(b.username) === username) || readBotCache().find(b => normalizeUsername(b.username) === username);
      if(!bot){ toast('Supabase не ответил. Проверь подключение и доступ к таблице.', 'error'); return; }
    }
  } else {
    bot = bots.find(b => normalizeUsername(b.username) === username) || readBotCache().find(b => normalizeUsername(b.username) === username);
  }
  if(!bot){ toast('Бот @' + username + ' не найден', 'error'); return; }
  activeBot = { ...bot };
  if(supabase){
    try {
      const result = await withTimeout(supabase.from('xb_bots').update({ runs_count:(Number(activeBot.runs_count) || 0) + 1 }).eq('id', activeBot.id).select().single(), 7000, 'Обновление счётчика');
      if(!result.error && result.data) activeBot = result.data;
    } catch(error){ console.warn('Run counter update skipped:', error); }
  } else {
    activeBot.runs_count = (Number(activeBot.runs_count) || 0) + 1;
  }
  activeBot.commands_json = normalizeCommands(activeBot.commands_json);
  activeBot.avatar = ensureEmoji(activeBot.avatar || '🤖');
  bots = bots.map(b => (b.id && activeBot.id && b.id === activeBot.id) || normalizeUsername(b.username) === username ? activeBot : b);
  writeBotCache(bots);
  guessState = null; chatAutoFollow = true;
  closeChatSearch();
  const dv = $('#directView');
  let savedTheme = 'dark';
  try { savedTheme = localStorage.getItem(LS.THEME + username) || 'dark'; } catch(e){}
  dv.classList.toggle('theme-light', savedTheme === 'light');
  document.body.classList.add('chat-open');
  $('#homeView').classList.add('hidden');
  dv.classList.remove('hidden');
  $('#directAvatar').textContent = activeBot.avatar || '🤖';
  $('#directName').textContent = activeBot.name || activeBot.username;
  $('#directHandle').textContent = '@' + activeBot.username + ' · бот онлайн';
  const desc = String(activeBot.description || '').trim();
  $('#botDescriptionPanel').textContent = desc || 'Описание пока не добавлено.';
  $('#botDescriptionPanel').classList.add('hidden');
  $('#toggleBotDescription').setAttribute('aria-expanded', 'false');
  $('#botInfoBar').classList.toggle('hidden', !desc);
  $('#directHeader').style.setProperty('--chat-color', safeColor(activeBot.theme_color));
  const chatArea = $('#chatMessages');
  chatArea.innerHTML = ''; chatArea.scrollTop = 0;
  setChatBackground();
  renderQuickButtons();
  sendBotMessage(activeBot.start_message || 'Привет!', true);
  updateStats();
  document.title = (activeBot.name || activeBot.username) + ' — BotForge';
  if(!opts.fromPop){
    const url = new URL(location.href);
    url.searchParams.set('bot', activeBot.username); url.hash = '';
    history.pushState({}, '', url);
  }
}
function closeBot(){
  const tab = homeState.tab || 'catalog';
  goHome(tab, { restoreScroll:true, scroll:homeState.scroll || 0 });
}
async function copyCurrentBotLink(){
  if(!activeBot) return;
  const ok = await copyText(botPublicUrl(activeBot.username));
  toast(ok ? 'Ссылка на бота скопирована!' : 'Не удалось скопировать ссылку', ok ? 'success' : 'error');
}
function renderQuickButtons(){
  const quick = getCommands().filter(c => c.show_menu && c.trigger).map(c => c.trigger);
  $('#quickButtons').innerHTML = quick.map(t => `<button type="button" data-quick="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('');
  $('#mainMenuBtn').classList.toggle('hidden', !quick.length);
  $$('#quickButtons [data-quick]').forEach(b => b.onclick = () => handleUserText(b.dataset.quick));
}
function scrollChatToBottom(force = false){
  const area = $('#chatMessages');
  if(!area || !force) return;
  area.scrollTop = area.scrollHeight;
}
function appendBubble(text, who = 'bot', buttons = [], imageUrl = ''){
  const area = $('#chatMessages');
  const stick = chatAutoFollow;
  const group = document.createElement('div');
  group.className = 'message-group ' + who;
  const el = document.createElement('div');
  el.className = 'bubble ' + who;
  if(imageUrl && /^https?:\/\//i.test(imageUrl)){
    const img = document.createElement('img'); img.className = 'bubble-banner'; img.src = imageUrl; img.alt = 'Баннер бота'; img.loading = 'lazy'; img.onerror = () => img.remove(); el.append(img);
  }
  const body = document.createElement('div'); body.className = 'bubble-content'; body.innerHTML = formatMessageHtml(text); el.append(body);
  const time = document.createElement('small'); time.textContent = fmtTime(); el.append(time);
  group.append(el);
  if(who === 'bot' && buttons.length){
    const actions = document.createElement('div'); actions.className = 'reply-actions';
    buttons.forEach(raw => {
      const b = normalizeAction(raw);
      const btn = document.createElement('button'); btn.type = 'button';
      const label = document.createElement('span'); label.textContent = b.label || 'Открыть'; btn.append(label);
      if(b.type === 'url'){ const mark = document.createElement('span'); mark.className = 'external-mark'; mark.textContent = '↗'; btn.append(mark); }
      btn.onclick = () => {
        if(b._once) actions.querySelectorAll('button').forEach(x => x.disabled = true);
        if(typeof b._onClick === 'function') b._onClick(btn, actions);
        else runInlineAction(b);
      };
      actions.append(btn);
    });
    group.append(actions);
  }
  area.append(group);
  if(stick) scrollChatToBottom(true);
  return group;
}
function showTyping(){
  const area = $('#chatMessages'), stick = chatAutoFollow;
  if(activeBot) $('#directHandle').textContent = '✍️ ' + (activeBot.name || 'Бот') + ' печатает…';
  const el = document.createElement('div');
  el.className = 'typing-bubble';
  el.setAttribute('aria-label', 'Бот печатает');
  el.innerHTML = '<span class="typing-dots"><i></i><i></i><i></i></span><span class="muted tiny">печатает…</span>';
  area.append(el);
  if(stick) scrollChatToBottom(true);
  return el;
}
async function withTyping(fn, delay = 750){
  const el = showTyping();
  try { await sleep(delay); el.remove(); await fn(); }
  finally {
    el.remove();
    if(activeBot) $('#directHandle').textContent = '@' + activeBot.username + ' · бот онлайн';
  }
}
function sendBotMessage(text, withButtons = false){
  const c = getCommands().find(x => String(x.trigger || '').trim().toLowerCase() === '/start');
  appendBubble(interpolate(text), 'bot', withButtons && c ? c.buttons : [], c?.image || activeBot?.main_banner || '');
}
async function handleUserText(text){
  const clean = String(text || '').trim();
  if(!activeBot || !clean) return;
  if(guessState && /^\d+$/.test(clean)){ await handleGuessNumber(Number(clean)); return; }
  chatAutoFollow = true;
  appendBubble(clean, 'user');
  const cmds = getCommands();
  const cmd = findCommandIn(cmds, clean);
  if(cmd){
    await withTyping(async () => appendBubble(interpolate(cmd.response || 'Готово!'), 'bot', cmd.buttons || [], cmd.image || activeBot.main_banner || ''), 700);
    return;
  }
  if(clean.toLowerCase() === '/start'){
    await withTyping(async () => sendBotMessage(activeBot.start_message || 'Привет!', true), 600);
    return;
  }
  if(activeBot.ai_enabled){
    await withTyping(async () => {
      try {
        const prompt = (activeBot.ai_prompt || 'Ты дружелюбный помощник.') + '\n\nИмя пользователя: ' + userName + '. Отвечай на русском, если пользователь пишет по-русски.';
        appendBubble(String(await askMyAI(prompt, clean)), 'bot');
      } catch(e){ appendBubble('ИИ временно недоступен: ' + (e.message || 'ошибка соединения') + '. Попробуйте позже.', 'bot'); }
    }, 650);
    return;
  }
  await withTyping(async () => appendBubble(interpolate(activeBot.fallback_reply || 'Я пока не знаю такую команду 🤔 Используй кнопки меню или попробуй /help.'), 'bot'), 650);
}
function startGuessGame(b){
  const range = /(\d+)\s*[-–—]\s*(\d+)/.exec(String(b.value || ''));
  let min = range ? Math.max(0, parseInt(range[1], 10)) : 1;
  let max = range ? parseInt(range[2], 10) : 100;
  if(!(max > min) || max - min > 100000){ min = 1; max = 100; }
  guessState = { min, max, secret: Math.floor(Math.random() * (max - min + 1)) + min, attempts: 0 };
  appendBubble(`🔢 Я загадал число от ${min} до ${max}. Напиши попытку в поле ввода — подскажу «больше» или «меньше»!`, 'bot');
}
async function handleGuessNumber(n){
  const g = guessState;
  if(!g) return;
  chatAutoFollow = true;
  appendBubble(String(n), 'user');
  if(n < g.min || n > g.max){
    await withTyping(async () => appendBubble(`Число вне диапазона. Я загадал от ${g.min} до ${g.max} — попробуй ещё.`, 'bot'), 550);
    return;
  }
  g.attempts++;
  await withTyping(async () => {
    if(n === g.secret){
      guessState = null;
      appendBubble(`🎉 Угадал! Это число ${g.secret}. Попыток: ${g.attempts}.`, 'bot', [{ label:'🔁 Сыграть ещё', type:'guess', value:'' }]);
    } else {
      appendBubble(`${n < g.secret ? '📈 Больше' : '📉 Меньше'}! Попытка #${g.attempts}.`, 'bot');
    }
  }, 600);
}
function applyThemeAction(value){
  const v = String(value || '').trim().toLowerCase(), dv = $('#directView');
  let light = dv.classList.contains('theme-light');
  if(v.includes('light') || v.includes('свет')) light = true;
  else if(v.includes('dark') || v.includes('тем') || v.includes('тём')) light = false;
  else light = !light;
  dv.classList.toggle('theme-light', light);
  if(activeBot){ try { localStorage.setItem(LS.THEME + normalizeUsername(activeBot.username), light ? 'light' : 'dark'); } catch(e){} }
  setChatBackground();
  toast('Тема чата: ' + (light ? 'светлая ☀️' : 'тёмная 🌙'), 'success');
}
function openMainMenu(title){
  const cmds = getCommands();
  const list = cmds.filter(c => c.show_menu && c.trigger);
  const arr = list.length ? list : cmds.filter(c => c.trigger);
  if(!arr.length){ toast('Главное меню не настроено'); return; }
  appendBubble(String(title || '').trim() || '🎛 Главное меню — выбери действие:', 'bot', arr.slice(0, 8).map(c => ({ label:c.trigger, type:'trigger', value:c.trigger })));
}
function startRPSGame(b){
  const intro = String(b.value || '').trim() || '✊ Камень, ножницы, бумага! Выбирай:';
  appendBubble(intro, 'bot', [
    { label:'✊ Камень', _once:true, _onClick:() => playRPS('rock', b.value) },
    { label:'✌️ Ножницы', _once:true, _onClick:() => playRPS('scissors', b.value) },
    { label:'✋ Бумага', _once:true, _onClick:() => playRPS('paper', b.value) }
  ]);
}
async function playRPS(user, value){
  const names = { rock:'✊ Камень', paper:'✋ Бумага', scissors:'✌️ Ножницы' };
  const bot = pickRandom(['rock','paper','scissors']);
  const win = (user === 'rock' && bot === 'scissors') || (user === 'paper' && bot === 'rock') || (user === 'scissors' && bot === 'paper');
  const res = user === bot ? '🤝 Ничья!' : (win ? '🎉 Ты победил!' : '😅 Бот победил!');
  chatAutoFollow = true;
  await withTyping(async () => appendBubble(`${names[user]} против ${names[bot]} — ${res}`, 'bot', [{ label:'🔁 Ещё раз', type:'rps', value:value || '' }]), 650);
}
function readPolls(){ try { const v = JSON.parse(localStorage.getItem(LS.POLLS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch(e){ return {}; } }
function writePolls(p){ try { localStorage.setItem(LS.POLLS, JSON.stringify(p)); } catch(e){} }
function getPollData(key, n){
  const polls = readPolls(); let d = polls[key];
  if(!d || !Array.isArray(d.counts)) d = { counts:Array(n).fill(0), vote:null };
  while(d.counts.length < n) d.counts.push(0);
  if(d.counts.length > n) d.counts = d.counts.slice(0, n);
  return d;
}
function renderPollCard(card){
  const key = card.dataset.pollKey, info = pollRegistry.get(key);
  if(!info) return;
  const data = getPollData(key, info.options.length);
  const total = data.counts.reduce((a, b) => a + (Number(b) || 0), 0);
  card.innerHTML = '';
  info.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'poll-option' + (data.vote === i ? ' voted' : '');
    if(data.vote != null) btn.disabled = true;
    const pct = total ? Math.round((Number(data.counts[i]) || 0) / total * 100) : 0;
    btn.innerHTML = `<span class="poll-bar" style="width:${pct}%"></span><span>${escapeHtml(opt)}</span><span class="poll-pct">${pct}%</span>`;
    btn.onclick = () => votePoll(key, i);
    card.append(btn);
  });
  const totalEl = document.createElement('div'); totalEl.className = 'poll-total';
  totalEl.textContent = 'Голосов: ' + total + (data.vote != null ? ' · твой голос учтён' : '');
  card.append(totalEl);
}
