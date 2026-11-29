/* JARVIS app: screen, tabs and what each command does. */
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => Commands.isoDate(new Date());
  const NAME = 'Sir';
  const SIZE = { quick: 'QUICK', medium: 'MEDIUM', deep: 'DEEP' };
  let tab = 'today', pendingText = '', open = { done: false, parked: false };

  /* ---------- speaking ---------- */
  function reply(text, chips) {
    $('reply').textContent = text;
    $('chips').innerHTML = (chips || []).map((c) => `<button type="button" class="chip" data-chip="${esc(c.id)}">${esc(c.label)}</button>`).join('');
    Voice.speak(text);
  }
  Voice.onLevel((speaking) => Orb.set(speaking ? 'speaking' : 'idle'));

  /* ---------- tasks and ideas ---------- */
  const openTasks = () => Store.list('tasks', (t) => !t.done_at);
  const isToday = (t) => t.today === today() || (t.due && t.due <= today());
  function sortTasks(a, b) { return (a.due || '9999').localeCompare(b.due || '9999') || (a.created_at || '').localeCompare(b.created_at || ''); }

  function addTask(title, size, isTodayFlag, due) {
    Store.create('tasks', { title, size: size || 'medium', today: isTodayFlag ? today() : null, due: due || null });
    tab = 'today'; render();
    return 'Task added' + (isTodayFlag ? ' for today' : due ? ' for tomorrow' : '') + ': ' + title + '.';
  }
  function addIdea(text, tag) {
    Store.create('ideas', { text, tag: tag || Commands.tagOf(text), status: 'inbox' });
    tab = 'ideas'; render();
    const n = Store.list('ideas', (i) => i.status === 'inbox').length;
    return 'Noted. ' + n + (n === 1 ? ' idea' : ' ideas') + ' in the inbox.';
  }
  function finishTask(t) {
    Store.update('tasks', t.id, { done_at: new Date().toISOString() });
    render();
    const left = openTasks().filter(isToday).length;
    return 'Done: ' + t.title + '. ' + (left ? left + ' left for today.' : 'Nothing left for today. Well done, ' + NAME + '.');
  }

  function run(input) {
    const c = Commands.parse(input);
    $('heard').textContent = input ? '> ' + input : '';
    switch (c.action) {
      case 'none': return;
      case 'help': return reply('Say idea, then your idea. Task, then what to do, and add today, tomorrow, quick or deep if you like. Done, then the task, when you finish it. Or ask what is on today.');
      case 'add-idea': return reply(addIdea(c.text, c.tag));
      case 'add-task': return reply(addTask(c.title, c.size, c.today, c.due));
      case 'ask': return reply(c.what === 'idea' ? 'What is the idea?' : 'What is the task?');
      case 'done-task': {
        const t = Commands.match(c.query, openTasks(), 'title');
        return reply(t ? finishTask(t) : 'I could not find an open task matching ' + c.query + '.');
      }
      case 'delete-task': {
        const t = Commands.match(c.query, openTasks(), 'title');
        if (!t) return reply('I could not find an open task matching ' + c.query + '.');
        Store.remove('tasks', t.id); render();
        return reply('Deleted: ' + t.title + '.');
      }
      case 'list-tasks': {
        tab = 'today'; render();
        const list = openTasks().filter(isToday).sort(sortTasks);
        if (!list.length) { const n = openTasks().length; return reply('Nothing planned for today.' + (n ? ' You have ' + n + ' open ' + (n === 1 ? 'task' : 'tasks') + ' in the inbox. Tap the star on one to plan it for today.' : '')); }
        return reply('Today you have ' + list.length + ': ' + list.slice(0, 5).map((t) => t.title).join(', ') + '.');
      }
      case 'list-ideas': {
        tab = 'ideas'; render();
        const list = Store.list('ideas', (i) => i.status === 'inbox');
        return reply(list.length ? list.length + (list.length === 1 ? ' idea' : ' ideas') + ' in the inbox. The latest: ' + list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0].text + '.' : 'The idea inbox is empty.');
      }
      case 'time': return reply('It is ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ', ' + NAME + '.');
      case 'date': return reply('Today is ' + new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + '.');
      case 'hello': { const h = new Date().getHours(); return reply('Good ' + (h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening') + ', ' + NAME + '. What is on your mind?'); }
      case 'thanks': return reply('Always a pleasure, ' + NAME + '.');
      case 'sync': Store.sync(); return reply('Syncing.');
      default:
        pendingText = c.text;
        return reply('Should I save that as a task or an idea?', [{ id: 'as-task', label: 'TASK' }, { id: 'as-idea', label: 'IDEA' }, { id: 'cancel', label: 'NEITHER' }]);
    }
  }

  /* ---------- panels ---------- */
  function taskRow(t) {
    const star = t.today === today();
    const due = t.due ? (t.due < today() ? 'OVERDUE' : t.due === today() ? 'DUE TODAY' : 'DUE ' + new Date(t.due + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()) : '';
    return `<li class="row${t.done_at ? ' done' : ''}">
      <button type="button" class="check" data-act="toggle" data-id="${t.id}" aria-label="${t.done_at ? 'Mark not done' : 'Mark done'}"></button>
      <div class="main"><div class="name">${esc(t.title)}</div>
        <div class="meta"><span class="tag s-${t.size}">${SIZE[t.size] || ''}</span>${due ? `<span class="tag${t.due < today() ? ' warn' : ''}">${due}</span>` : ''}</div></div>
      ${t.done_at ? '' : `<button type="button" class="mini${star ? ' lit' : ''}" data-act="star" data-id="${t.id}" aria-label="${star ? 'Remove from today' : 'Plan for today'}">★</button>`}
      <button type="button" class="mini" data-act="del-task" data-id="${t.id}" aria-label="Delete task">×</button>
    </li>`;
  }
  function todayPanel() {
    const open_ = openTasks().sort(sortTasks), now = open_.filter(isToday), later = open_.filter((t) => !isToday(t));
    const doneToday = Store.list('tasks', (t) => t.done_at && t.done_at.slice(0, 10) === today());
    let h = `<div class="ph"><b>TODAY</b><span>${doneToday.length}/${doneToday.length + now.length} DONE</span></div>`;
    h += now.length ? `<ul class="list">${now.map(taskRow).join('')}</ul>`
      : `<p class="empty">Nothing planned for today. Tap ★ on a task below, or type <em>task … today</em>.</p>`;
    h += `<div class="ph"><b>INBOX</b><span>${later.length}</span></div>`;
    h += later.length ? `<ul class="list">${later.map(taskRow).join('')}</ul>` : `<p class="empty">No other open tasks. Type <em>task: call the gym</em> to add one.</p>`;
    if (doneToday.length) {
      h += `<button type="button" class="ph fold" data-act="fold" data-id="done"><b>DONE TODAY</b><span>${doneToday.length} ${open.done ? '▴' : '▾'}</span></button>`;
      if (open.done) h += `<ul class="list">${doneToday.map(taskRow).join('')}</ul>`;
    }
    return h;
  }
  function ideaRow(i) {
    return `<li class="row">
      <div class="main"><div class="name">${esc(i.text)}</div>
        <div class="meta"><span class="tag t-${i.tag}">${esc(i.tag.toUpperCase())}</span><span class="tag">${new Date(i.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()}</span></div></div>
      ${i.status === 'inbox' ? `<button type="button" class="mini txt" data-act="park" data-id="${i.id}">PARK</button>` : `<button type="button" class="mini txt" data-act="unpark" data-id="${i.id}">BACK</button>`}
      <button type="button" class="mini" data-act="drop" data-id="${i.id}" aria-label="Drop idea">×</button>
    </li>`;
  }
  function ideasPanel() {
    const by = (a, b) => (b.created_at || '').localeCompare(a.created_at || '');
    const inbox = Store.list('ideas', (i) => i.status === 'inbox').sort(by), parked = Store.list('ideas', (i) => i.status === 'parked').sort(by);
    let h = `<div class="ph"><b>IDEA INBOX</b><span>${inbox.length}</span></div>`;
    h += inbox.length ? `<ul class="list">${inbox.map(ideaRow).join('')}</ul>` : `<p class="empty">Empty. Type <em>idea: a training series</em> whenever something comes to mind.</p>`;
    if (parked.length) {
      h += `<button type="button" class="ph fold" data-act="fold" data-id="parked"><b>PARKED</b><span>${parked.length} ${open.parked ? '▴' : '▾'}</span></button>`;
      if (open.parked) h += `<ul class="list">${parked.map(ideaRow).join('')}</ul>`;
    }
    return h;
  }
  const soon = (title, lines) => `<div class="ph"><b>${title}</b><span>NEXT UPDATE</span></div><div class="soon">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
  function render() {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    $('panel').innerHTML = tab === 'today' ? todayPanel() : tab === 'ideas' ? ideasPanel()
      : tab === 'projects' ? soon('PROJECTS', ['Turn an idea into a project: JARVIS asks what done looks like, why it matters, the deadline and the first step.', 'Templates for a YouTube video, an app build and a fitness goal.', 'Up to 5 active projects, each always showing its next step.'])
      : soon('QUESTFIT', ['Your hero level, streak, today’s enemy and the weekly boss, right here.', 'Send any task to QuestFit as a quest. Finish it there for XP, and it ticks off here too.']);
    renderSync();
  }

  /* ---------- account and sync ---------- */
  function renderSync() {
    const i = Store.info();
    const label = { local: 'LOCAL', 'signed-out': 'LOG IN', syncing: 'SYNCING', synced: 'SYNCED', offline: 'OFFLINE', error: 'SYNC ERROR' }[i.status] || i.status;
    $('syncLabel').textContent = label + (i.pending && i.status !== 'local' ? ' · ' + i.pending : '');
    $('sync').className = 'sync s-' + i.status;
  }
  function sheet(html) { const d = $('sheet'); d.innerHTML = html; if (!d.open) d.showModal(); }
  function closeSheet() { $('sheet').close(); }
  function accountSheet(first) {
    const i = Store.info();
    if (i.email) {
      return sheet(`<h2>ACCOUNT</h2><p>Logged in as <b>${esc(i.email)}</b>.</p><p class="dim">Status: ${esc(i.status)}${i.error ? ' · ' + esc(i.error) : ''}${i.pending ? ' · ' + i.pending + ' changes waiting' : ''}</p>
        <div class="row-btns"><button type="button" class="btn" data-sheet="sync">SYNC NOW</button><button type="button" class="btn ghost" data-sheet="logout">LOG OUT</button><button type="button" class="btn ghost" data-sheet="close">CLOSE</button></div>`);
    }
    sheet(`<h2>${first ? 'WELCOME, ' + NAME.toUpperCase() : 'LOG IN'}</h2>
      <p>Log in with your <b>QuestFit</b> account to keep JARVIS in sync between your phone and computer.</p>
      <form id="login" class="login">
        <label>EMAIL<input name="email" type="email" autocomplete="username" required></label>
        <label>PASSWORD<input name="password" type="password" autocomplete="current-password" required></label>
        <p class="err" id="loginErr"></p>
        <button type="submit" class="btn">LOG IN</button>
      </form>
      <button type="button" class="btn ghost wide" data-sheet="local">USE ON THIS DEVICE ONLY</button>`);
  }

  /* ---------- events ---------- */
  $('cmd').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('cmdIn').value.trim(); $('cmdIn').value = '';
    if (v) run(v);
  });
  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]'); if (!b) return;
    const id = b.dataset.chip, text = pendingText; pendingText = '';
    $('chips').innerHTML = '';
    if (id === 'as-task') { const s = Commands.parse('task ' + text); reply(addTask(s.title || text, s.size, s.today, s.due)); }
    else if (id === 'as-idea') reply(addIdea(text));
    else reply('Very well.');
  });
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); } });
  $('panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, t = Store.get('tasks', id);
    switch (b.dataset.act) {
      case 'toggle':
        if (t.done_at) { Store.update('tasks', id, { done_at: null }); render(); reply('Reopened: ' + t.title + '.'); }
        else reply(finishTask(t));
        break;
      case 'star': Store.update('tasks', id, { today: t.today === today() ? null : today() }); render(); break;
      case 'del-task': Store.remove('tasks', id); render(); break;
      case 'park': Store.update('ideas', id, { status: 'parked' }); render(); break;
      case 'unpark': Store.update('ideas', id, { status: 'inbox' }); render(); break;
      case 'drop': Store.update('ideas', id, { status: 'dropped' }); render(); break;
      case 'fold': open[id] = !open[id]; render(); break;
    }
  });
  $('sync').addEventListener('click', () => accountSheet(false));
  $('sheet').addEventListener('click', async (e) => {
    if (e.target === $('sheet')) return closeSheet();
    const b = e.target.closest('[data-sheet]'); if (!b) return;
    const a = b.dataset.sheet;
    if (a === 'close') closeSheet();
    if (a === 'local') { Store.useLocal(); closeSheet(); reply('Understood. Everything stays on this device. Tap LOCAL at the top to log in later.'); }
    if (a === 'sync') { Store.sync(); closeSheet(); }
    if (a === 'logout') { await Store.signOut(); closeSheet(); reply('Logged out. Your data stays on this device until you log in again.'); }
  });
  $('sheet').addEventListener('submit', async (e) => {
    if (e.target.id !== 'login') return;
    e.preventDefault();
    const f = new FormData(e.target), btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'CONNECTING…'; $('loginErr').textContent = '';
    try {
      await Store.signIn(String(f.get('email')).trim(), String(f.get('password')));
      closeSheet(); render();
      reply('Logged in. Your data is in sync, ' + NAME + '.');
    } catch (err) {
      $('loginErr').textContent = err.message || String(err);
      btn.disabled = false; btn.textContent = 'LOG IN';
    }
  });

  // Voice input where the browser supports it; on iPhone the keyboard's own mic does the job.
  const setMode = (m, heard) => { Orb.set(m === 'listening' || m === 'hearing' ? 'listening' : 'idle'); if (heard) $('heard').textContent = '> ' + heard; $('app').classList.toggle('listening', m === 'listening' || m === 'hearing'); };
  const talk = () => { if (!Voice.listen((txt) => run(txt), setMode)) { $('cmdIn').focus(); } };
  if (Voice.canListen) $('mic').hidden = false;
  $('mic').addEventListener('click', talk);
  $('orbBtn').addEventListener('click', talk);

  /* ---------- start ---------- */
  function clock() { $('date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).toUpperCase() + ' · ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  clock(); setInterval(clock, 15000);
  Orb.mount($('orb'));
  Store.onChange(render);
  render();
  Store.init();
  const h = new Date().getHours(), n = openTasks().filter(isToday).length;
  $('reply').textContent = 'Good ' + (h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening') + ', ' + NAME + '. ' + (n ? n + (n === 1 ? ' task' : ' tasks') + ' planned for today.' : 'Tell me an idea or a task.');
  if (!Store.info().mode) setTimeout(() => accountSheet(true), 600);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
