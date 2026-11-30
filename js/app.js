/* JARVIS app: screen, tabs, sheets and what each command does. */
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => Commands.isoDate(new Date());
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return Commands.isoDate(d); };
  const NAME = 'Sir';
  const QUESTFIT_URL = 'https://justmetobi.github.io/training-app/';
  const SIZE = { quick: 'QUICK', medium: 'MEDIUM', deep: 'DEEP WORK' };
  const DUE_DAYS = 14;   // deadlines this close show in the DEADLINES list
  let tab = 'today', pendingText = '', open = { done: false, parked: false };

  const loggedIn = () => !!Store.info().email;
  const fmtDay = (iso) => new Date(iso + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  function dueLabel(iso) {
    const n = Math.round((new Date(iso + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
    if (n < 0) return { text: 'OVERDUE ' + (-n) + 'D', warn: true };
    if (n === 0) return { text: 'DUE TODAY', warn: true };
    if (n === 1) return { text: 'DUE TOMORROW', warn: false };
    if (n < 7) return { text: 'DUE ' + fmtDay(iso).split(' ')[0].toUpperCase(), warn: false };
    return { text: 'DUE ' + fmtDay(iso).toUpperCase(), warn: false };
  }
  const dueSpoken = (iso) => { const n = Math.round((new Date(iso + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return n < 0 ? 'overdue' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'on ' + new Date(iso + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); };

  /* ---------- speaking ---------- */
  function reply(text, chips) {
    $('reply').textContent = text;
    $('chips').innerHTML = (chips || []).map((c) => `<button type="button" class="chip" data-chip="${esc(c.id)}">${esc(c.label)}</button>`).join('');
    Voice.speak(text);
  }
  Voice.onLevel((speaking) => Orb.set(speaking ? 'speaking' : 'idle'));

  /* ---------- tasks and ideas ---------- */
  const openTasks = () => Store.list('tasks', (t) => !t.done_at);
  const starred = (t) => t.today === today();
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.created_at || '').localeCompare(b.created_at || '');
  const questNote = () => (loggedIn() ? ' It goes to QuestFit as a quest.' : ' Log in to send it to QuestFit as a quest.');

  function addTask(title, size, planToday, due) {
    const t = Store.create('tasks', { title, size: size || 'medium', today: planToday ? today() : null, due: due || null });
    tab = 'today'; render();
    if (planToday) return 'Planned for today: ' + title + '.' + questNote();
    return 'Task added: ' + title + (due ? ', due ' + dueSpoken(due) : '') + '. Tap the star to plan it for today.';
  }
  function addIdea(text, tag) {
    Store.create('ideas', { text, tag: tag || Commands.tagOf(text), status: 'inbox' });
    tab = 'ideas'; render();
    const n = Store.list('ideas', (i) => i.status === 'inbox').length;
    return 'Idea saved. ' + n + (n === 1 ? ' idea' : ' ideas') + ' in the inbox. Projects come in the next update.';
  }
  function finishTask(t) {
    Store.update('tasks', t.id, { done_at: new Date().toISOString() });
    render();
    const left = openTasks().filter(starred).length;
    return 'Done: ' + t.title + '. ' + (left ? left + ' left for today.' : 'Nothing left for today. Well done, ' + NAME + '.');
  }
  function planTask(t, on) {
    Store.update('tasks', t.id, { today: on ? today() : null });
    render();
    return on ? 'Planned for today: ' + t.title + '.' + questNote() : 'Removed from today: ' + t.title + '.' + (loggedIn() ? ' The quest is taken out of QuestFit.' : '');
  }

  function run(input) {
    const c = Commands.parse(input);
    $('heard').textContent = input ? '> ' + input : '';
    const find = (q) => Commands.match(q, openTasks(), 'title');
    const notFound = (q) => reply('I could not find an open task matching "' + q + '". Check the Today tab for its exact name.');
    switch (c.action) {
      case 'none': return;
      case 'help': helpSheet(); return reply('Here is what I understand. Tap an example to try it.');
      case 'add-idea': return reply(addIdea(c.text, c.tag));
      case 'add-task': return reply(addTask(c.title, c.size, c.today, c.due));
      case 'ask': return reply(c.what === 'idea' ? 'What is the idea? Type idea, then the idea.' : 'What is the task? Type task, then what to do.');
      case 'done-task': { const t = find(c.query); return t ? reply(finishTask(t)) : notFound(c.query); }
      case 'delete-task': {
        const t = find(c.query); if (!t) return notFound(c.query);
        Store.remove('tasks', t.id); render();
        return reply('Deleted: ' + t.title + '.');
      }
      case 'plan-task': {
        const t = find(c.query);
        if (t) return reply(planTask(t, true));
        pendingText = Commands.parse('task ' + c.query).title || c.query;
        return reply('There is no task called "' + c.query + '". Add it and plan it for today?', [{ id: 'as-today', label: 'YES, ADD IT' }, { id: 'cancel', label: 'NO' }]);
      }
      case 'set-due': {
        const t = find(c.query); if (!t) return notFound(c.query);
        if (c.today) return reply(planTask(t, true));
        if (!c.due) return reply('I did not catch the date. Try: move ' + t.title.toLowerCase() + ' to friday.');
        Store.update('tasks', t.id, { due: c.due }); render();
        return reply('Deadline for ' + t.title + ' set to ' + dueSpoken(c.due) + '.');
      }
      case 'list-tasks': {
        tab = 'today'; render();
        const list = openTasks().filter(starred).sort(byDue);
        if (!list.length) { const n = openTasks().length; return reply('Nothing planned for today.' + (n ? ' You have ' + n + ' open ' + (n === 1 ? 'task' : 'tasks') + '. Tap the star on one to plan it.' : ' Type task, then what to do.')); }
        return reply('Today you have ' + list.length + ': ' + list.slice(0, 5).map((t) => t.title).join(', ') + '.');
      }
      case 'list-due': {
        tab = 'today'; render();
        const list = openTasks().filter((t) => t.due && t.due <= addDays(DUE_DAYS)).sort(byDue);
        return reply(list.length ? list.slice(0, 4).map((t) => t.title + ', ' + dueSpoken(t.due)).join('. ') + '.' : 'No deadlines in the next two weeks. Add one with: task send invoice by friday.');
      }
      case 'list-ideas': {
        tab = 'ideas'; render();
        const list = Store.list('ideas', (i) => i.status === 'inbox').sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        return reply(list.length ? list.length + (list.length === 1 ? ' idea' : ' ideas') + ' in the inbox. The latest: ' + list[0].text + '.' : 'The idea inbox is empty.');
      }
      case 'quest-stats': { tab = 'quest'; render(); return reply(questSpoken()); }
      case 'time': return reply('It is ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ', ' + NAME + '.');
      case 'date': return reply('Today is ' + new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + '.');
      case 'hello': { const h = new Date().getHours(); return reply('Good ' + (h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening') + ', ' + NAME + '. ' + briefLine()); }
      case 'thanks': return reply('Always a pleasure, ' + NAME + '.');
      case 'sync': Store.sync(); return reply('Syncing with the cloud and QuestFit.');
      default:
        pendingText = c.text;
        return reply('Should I save "' + c.text + '" as a task or an idea?', [{ id: 'as-task', label: 'TASK' }, { id: 'as-today', label: 'TASK FOR TODAY' }, { id: 'as-idea', label: 'IDEA' }, { id: 'cancel', label: '×' }]);
    }
  }

  /* ---------- QuestFit ---------- */
  const qs = () => Quest.get().stats;
  const fresh = (s) => s && s.dayKey === today();
  function questSpoken() {
    const s = qs();
    if (!loggedIn()) return 'Log in with your QuestFit account and I will show your hero, streak and today’s battle here.';
    if (!s) return 'I have no QuestFit data yet. Open QuestFit once so it syncs, then come back.';
    let t = s.name + ' is level ' + s.level + ' with a ' + s.streak + ' day streak and ' + s.gold + ' gold.';
    if (!fresh(s)) return t + ' Open QuestFit to start today’s battle.';
    if (s.rest) return t + ' It is your rest day. One light activity keeps the streak.';
    t += s.beaten ? ' Today’s ' + s.enemy.name + ' is beaten.' : ' Today’s ' + s.enemy.name + ' has ' + s.enemy.hp + ' HP left. ' + (s.need - s.got) + ' more ' + (s.need - s.got === 1 ? 'quest' : 'quests') + ' to beat it.';
    if (s.boss && !s.boss.defeated) t += ' The weekly boss has ' + s.boss.hp + ' HP and ' + s.boss.daysLeft + (s.boss.daysLeft === 1 ? ' day' : ' days') + ' left.';
    return t;
  }
  function briefLine() {
    const n = openTasks().filter(starred).length, s = qs();
    const due = openTasks().filter((t) => t.due && t.due <= today()).length;
    let t = n ? n + (n === 1 ? ' task' : ' tasks') + ' planned for today.' : 'Nothing planned yet. Tap a star to plan a task.';
    if (due) t += ' ' + due + (due === 1 ? ' deadline is' : ' deadlines are') + ' due or overdue.';
    if (fresh(s) && !s.beaten && s.enemy) t += ' The ' + s.enemy.name + ' needs ' + (s.need - s.got) + ' more ' + (s.need - s.got === 1 ? 'quest.' : 'quests.');
    return t;
  }
  const bar = (v, max, cls) => `<div class="bar ${cls || ''}"><i style="width:${max ? Math.max(0, Math.min(100, v / max * 100)) : 0}%"></i></div>`;
  function questStrip() {
    if (!loggedIn()) return `<button type="button" class="qcard link" data-act="login"><b>QUESTFIT</b><span>Log in with your QuestFit account to see your hero here and send today’s tasks as quests. →</span></button>`;
    const s = qs();
    if (!s) return `<div class="qcard"><b>QUESTFIT</b><span>${Quest.get().error ? 'Link error: ' + esc(Quest.get().error) : 'Waiting for QuestFit data. Open QuestFit once so it syncs.'}</span></div>`;
    const top = `<div class="qtop"><b>${esc(s.name.toUpperCase())}</b><span>LV ${s.level}</span><span>STREAK ${s.streak}</span><span>${s.gold} GOLD</span></div>`;
    if (!fresh(s)) return `<button type="button" class="qcard link" data-act="tab-quest">${top}<span>Open QuestFit to start today’s battle. →</span></button>`;
    const e = s.enemy;
    const line = s.rest ? 'Rest day · the enemy sleeps' : s.beaten ? `${esc(e.name)} beaten · ${s.got}/${s.need} quests` : `${esc(e.name)} · ${e.hp}/${e.maxHp} HP · ${s.got}/${s.need} quests`;
    return `<button type="button" class="qcard link" data-act="tab-quest">${top}<div class="qline"><span>${line}</span></div>${bar(s.beaten ? 0 : e.hp, e.maxHp, s.beaten ? 'ok' : 'red')}</button>`;
  }
  function questPanel() {
    let h = `<div class="ph"><b>QUESTFIT</b><span>${loggedIn() ? 'LINKED' : 'NOT LINKED'}</span></div>`;
    if (!loggedIn()) {
      return h + `<div class="card"><p>JARVIS and QuestFit share one account. Log in with your <b>QuestFit email and password</b> and:</p>
        <ul class="bul"><li>your hero, streak and today’s battle show up here</li><li>every task you star for today becomes a quest in QuestFit</li><li>finish the quest in QuestFit for XP, and it ticks off here too</li></ul>
        <button type="button" class="btn" data-act="login">LOG IN</button></div>`;
    }
    const s = qs(), snap = Quest.get();
    if (s) {
      h += `<div class="card"><div class="qtop big"><b>${esc(s.name.toUpperCase())}</b><span>LEVEL ${s.level}</span></div>
        <div class="kv"><span>XP TO LEVEL ${s.level + 1}</span><em>${s.into} / ${s.toNext}</em></div>${bar(s.into, s.toNext)}
        <div class="stats3"><div><small>STREAK</small><b>${s.streak}</b></div><div><small>BEST</small><b>${s.best}</b></div><div><small>GOLD</small><b>${s.gold}</b></div></div></div>`;
      if (fresh(s)) {
        const e = s.enemy;
        h += `<div class="ph"><b>TODAY’S BATTLE</b><span>${s.got}/${s.need} QUESTS</span></div><div class="card">`;
        h += s.rest ? `<p>Rest day. The enemy sleeps; one light activity keeps your streak.</p>`
          : `<div class="kv"><span>${esc(e.name.toUpperCase())}</span><em>${s.beaten ? 'BEATEN' : e.hp + ' / ' + e.maxHp + ' HP'}</em></div>${bar(s.beaten ? 0 : e.hp, e.maxHp, s.beaten ? 'ok' : 'red')}
             <div class="stats3"><div><small>WORKOUTS</small><b>${s.workouts.done}/${s.workouts.req}</b></div><div><small>TASKS</small><b>${s.tasks.done}/${s.tasks.req}</b></div><div><small>STATUS</small><b class="${s.beaten ? 'okc' : ''}">${s.beaten ? 'WON' : 'FIGHTING'}</b></div></div>`;
        h += `</div>`;
      } else h += `<div class="card"><p>QuestFit hasn’t started today yet. Open it to meet today’s enemy.</p></div>`;
      if (s.boss) {
        const b = s.boss;
        h += `<div class="ph"><b>WEEKLY BOSS</b><span>${b.defeated ? 'DEFEATED' : b.daysLeft + (b.daysLeft === 1 ? ' DAY' : ' DAYS') + ' LEFT'}</span></div>
          <div class="card"><div class="kv"><span>${esc(b.name.toUpperCase())}</span><em>${b.defeated ? 'DEFEATED' : b.hp + ' / ' + b.maxHp + ' HP'}</em></div>${bar(b.defeated ? 0 : b.hp, b.maxHp, b.defeated ? 'ok' : 'red')}</div>`;
      }
    } else h += `<div class="card"><p>${snap.error ? 'Link error: ' + esc(snap.error) : 'No QuestFit data yet. Open QuestFit once so it syncs, then come back.'}</p></div>`;

    const sent = openTasks().filter(starred).concat(Store.list('tasks', (t) => t.done_at && t.done_at.slice(0, 10) === today() && t.quest_state));
    h += `<div class="ph"><b>SENT TO QUESTFIT TODAY</b><span>${sent.length}</span></div>`;
    h += sent.length ? `<ul class="list">${sent.map((t) => `<li class="row${t.done_at ? ' done' : ''}"><div class="main"><div class="name">${esc(t.title)}</div><div class="meta">${questTag(t)}</div></div></li>`).join('')}</ul>`
      : `<p class="empty">Nothing yet. Star a task on the Today tab and it becomes a quest.</p>`;
    h += `<div class="card how"><b>HOW THE LINK WORKS</b>
      <p>★ a task for today → it shows up in QuestFit as a quest (quick = easy, medium = medium, deep work = hard). QuestFit picks it up when it syncs, so open it or wait up to 2 minutes.</p>
      <p>Finish it in QuestFit → you get the XP and it ticks off here. Tick it off here first, or remove the star → the quest leaves QuestFit, so XP can’t be earned twice.</p>
      <p class="dim">Last checked ${snap.at ? new Date(snap.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'never'}${s && s.savedAt ? ' · QuestFit last synced ' + new Date(s.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="sync">CHECK NOW</button><a class="btn ghost" href="${QUESTFIT_URL}" target="_blank" rel="noopener">OPEN QUESTFIT</a></div></div>`;
    return h;
  }
  function questTag(t) {
    if (!loggedIn()) return starred(t) ? `<span class="tag">LOG IN FOR QUESTFIT</span>` : '';
    const r = Quest.rowFor(t.id);
    if (t.done_at) return t.quest_state === 'done' ? `<span class="tag okb">DONE IN QUESTFIT</span>` : r && r.state === 'done' ? `<span class="tag okb">DONE IN QUESTFIT</span>` : '';
    if (!starred(t)) return '';
    if (!r || r.state === 'pending' || r.state === 'cancel' || r.state === 'removed') return `<span class="tag q">SENDING TO QUESTFIT</span>`;
    if (r.state === 'added') return `<span class="tag q on">IN QUESTFIT</span>`;
    return '';
  }

  /* ---------- panels ---------- */
  function taskRow(t) {
    const d = t.due ? dueLabel(t.due) : null;
    return `<li class="row${t.done_at ? ' done' : ''}${starred(t) && !t.done_at ? ' star' : ''}">
      <button type="button" class="check" data-act="toggle" data-id="${t.id}" aria-label="${t.done_at ? 'Mark not done' : 'Mark done'}"></button>
      <button type="button" class="main" data-act="edit" data-id="${t.id}"><div class="name">${esc(t.title)}</div>
        <div class="meta"><span class="tag s-${t.size}">${SIZE[t.size] || ''}</span>${d ? `<span class="tag${d.warn ? ' warn' : ''}">${d.text}</span>` : ''}${questTag(t)}</div></button>
      ${t.done_at ? '' : `<button type="button" class="mini${starred(t) ? ' lit' : ''}" data-act="star" data-id="${t.id}" aria-label="${starred(t) ? 'Remove from today' : 'Plan for today'}">★</button>`}
    </li>`;
  }
  function todayPanel() {
    const all = openTasks().sort(byDue), now = all.filter(starred);
    const due = all.filter((t) => !starred(t) && t.due && t.due <= addDays(DUE_DAYS));
    const rest = all.filter((t) => !starred(t) && !(t.due && t.due <= addDays(DUE_DAYS)));
    const doneToday = Store.list('tasks', (t) => t.done_at && t.done_at.slice(0, 10) === today());
    let h = questStrip();
    h += `<div class="ph"><b>TODAY</b><span>${doneToday.length}/${doneToday.length + now.length} DONE</span></div>`;
    h += now.length ? `<ul class="list">${now.map(taskRow).join('')}</ul>`
      : `<p class="empty">Nothing planned for today. Tap ★ on a task below to plan it${loggedIn() ? ' and send it to QuestFit' : ''}, or type <em>task call the gym today</em>.</p>`;
    h += `<div class="ph"><b>DEADLINES</b><span>NEXT ${DUE_DAYS} DAYS</span></div>`;
    h += due.length ? `<ul class="list">${due.map(taskRow).join('')}</ul>` : `<p class="empty">No deadlines coming up. Add one with <em>task send invoice by friday</em>, or tap a task to set a date.</p>`;
    h += `<div class="ph"><b>OTHER TASKS</b><span>${rest.length}</span></div>`;
    h += rest.length ? `<ul class="list">${rest.map(taskRow).join('')}</ul>` : `<p class="empty">No other open tasks.</p>`;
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
    h += `<p class="hint">Catch ideas the moment you have them: type <em>idea:</em> and the idea. Park the ones for later, × the ones you’re done with. Next update: turn an idea into a project.</p>`;
    h += inbox.length ? `<ul class="list">${inbox.map(ideaRow).join('')}</ul>` : `<p class="empty">Empty. Try <em>idea: a training series</em>.</p>`;
    if (parked.length) {
      h += `<button type="button" class="ph fold" data-act="fold" data-id="parked"><b>PARKED</b><span>${parked.length} ${open.parked ? '▴' : '▾'}</span></button>`;
      if (open.parked) h += `<ul class="list">${parked.map(ideaRow).join('')}</ul>`;
    }
    return h;
  }
  const projectsPanel = () => `<div class="ph"><b>PROJECTS</b><span>NEXT UPDATE</span></div><div class="card">
      <p>Projects aren’t built yet. They’re the next update:</p>
      <ul class="bul"><li>turn an idea into a project: JARVIS asks what done looks like, why it matters, the deadline and the first step</li><li>templates for a YouTube video, an app build and a fitness goal</li><li>up to 5 active projects, each always showing its next step</li></ul>
      <p class="dim">Until then, use tasks with deadlines on the Today tab and keep ideas in the Ideas tab.</p></div>`;
  function render() {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    $('panel').innerHTML = tab === 'today' ? todayPanel() : tab === 'ideas' ? ideasPanel() : tab === 'projects' ? projectsPanel() : questPanel();
    renderSync();
  }

  /* ---------- sheets ---------- */
  function sheet(html) { const d = $('sheet'); d.innerHTML = html; if (!d.open) d.showModal(); }
  function closeSheet() { $('sheet').close(); }
  function renderSync() {
    const i = Store.info();
    const label = { local: 'LOCAL', 'signed-out': 'LOG IN', syncing: 'SYNCING', synced: 'SYNCED', offline: 'OFFLINE', error: 'SYNC ERROR' }[i.status] || i.status;
    $('syncLabel').textContent = label;
    $('sync').className = 'sync s-' + i.status;
  }
  function accountSheet(first) {
    const i = Store.info();
    const legend = `<div class="legend"><p><b>SYNCED</b> everything is saved in the cloud and linked to QuestFit.</p><p><b>SYNCING</b> sending or fetching changes.</p><p><b>OFFLINE</b> changes are kept on this device and sent when you’re back online.</p><p><b>LOCAL</b> not logged in: data stays on this device and QuestFit isn’t linked.</p><p><b>SYNC ERROR</b> something failed; the message is shown above.</p></div>`;
    if (i.email) {
      return sheet(`<h2>ACCOUNT</h2><p>Logged in as <b>${esc(i.email)}</b>, the same account as QuestFit.</p>
        <p class="dim">Status: ${esc(i.status)}${i.error ? ' · ' + esc(i.error) : ''}${i.pending ? ' · ' + i.pending + ' changes waiting' : ''}</p>${legend}
        <div class="row-btns"><button type="button" class="btn" data-sheet="sync">SYNC NOW</button><button type="button" class="btn ghost" data-sheet="logout">LOG OUT</button><button type="button" class="btn ghost" data-sheet="close">CLOSE</button></div>`);
    }
    sheet(`<h2>${first ? 'WELCOME, ' + NAME.toUpperCase() : 'LOG IN'}</h2>
      <p>Log in with your <b>QuestFit</b> email and password. That keeps JARVIS in sync between your devices and links it to QuestFit.</p>
      <form id="login" class="login">
        <label>EMAIL<input name="email" type="email" autocomplete="username" required></label>
        <label>PASSWORD<input name="password" type="password" autocomplete="current-password" required></label>
        <p class="err" id="loginErr"></p>
        <button type="submit" class="btn">LOG IN</button>
      </form>
      <button type="button" class="btn ghost wide" data-sheet="local">USE ON THIS DEVICE ONLY</button>${first ? '' : legend}`);
  }
  function editSheet(t) {
    const r = loggedIn() ? Quest.rowFor(t.id) : null;
    sheet(`<h2>TASK</h2>
      <form id="edit" class="login" data-id="${t.id}">
        <label>NAME<input name="title" value="${esc(t.title)}" maxlength="200" required></label>
        <label>SIZE<div class="seg">${['quick', 'medium', 'deep'].map((s) => `<label><input type="radio" name="size" value="${s}"${t.size === s ? ' checked' : ''}><span>${SIZE[s]}</span></label>`).join('')}</div></label>
        <label>DEADLINE<div class="dateRow"><input name="due" type="date" value="${t.due || ''}"><button type="button" class="btn ghost" data-sheet="nodue">CLEAR</button></div></label>
        <label class="tick"><input type="checkbox" name="today"${starred(t) ? ' checked' : ''}><span>★ Plan for today${loggedIn() ? ' (sends it to QuestFit as a quest)' : ''}</span></label>
        ${r && starred(t) ? `<p class="dim">QuestFit: ${{ pending: 'waiting for QuestFit to pick it up', added: 'it’s a quest in QuestFit now', done: 'done in QuestFit', cancel: 'being removed', removed: 'not in QuestFit' }[r.state] || r.state}</p>` : ''}
        <div class="row-btns"><button type="submit" class="btn">SAVE</button><button type="button" class="btn ghost" data-sheet="del" data-id="${t.id}">DELETE</button><button type="button" class="btn ghost" data-sheet="close">CANCEL</button></div>
      </form>`);
  }
  const HELP = [
    ['CATCH AN IDEA', ['idea: a short-form series about my training', 'idea: an app that tracks my supplements']],
    ['ADD A TASK', ['task film the intro today', 'task send the invoice by friday', 'remind me to buy protein tomorrow', 'task deep edit the first video next week']],
    ['PLAN AND FINISH', ['plan edit video', 'done film intro', 'move edit video to monday', 'delete call mum']],
    ['ASK', ["what's on today", 'what is due', 'how is my streak', 'ideas']],
  ];
  function helpSheet() {
    sheet(`<h2>HOW TO USE JARVIS</h2>
      <p>Type in the box under the orb and press send. ${Voice.canListen ? 'Or tap the orb to speak.' : 'On iPhone, tap the box and use the mic on the keyboard to speak.'} Tap an example to put it in the box.</p>
      ${HELP.map(([h, ex]) => `<div class="hsec"><b>${h}</b>${ex.map((e) => `<button type="button" class="ex" data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div>`).join('')}
      <div class="hsec"><b>GOOD TO KNOW</b>
        <p>Words like <em>today</em>, <em>tomorrow</em>, <em>friday</em>, <em>12 dec</em>, <em>in 3 days</em> set the date. <em>quick</em> or <em>deep</em> set the size.</p>
        <p>★ plans a task for today and sends it to QuestFit as a quest. Tap a task to edit its name, size or deadline.</p></div>
      <div class="row-btns"><button type="button" class="btn ghost" data-sheet="guide">SHOW THE GUIDE</button><button type="button" class="btn" data-sheet="close">CLOSE</button></div>`);
  }
  const GUIDE = [
    ['THIS IS JARVIS', 'Your command center for ideas and tasks. Everything you tell it is saved and synced with your QuestFit account.'],
    ['TELL IT THINGS', 'Type in the box under the orb. <em>idea: …</em> saves an idea. <em>task … by friday</em> adds a task with a deadline. <em>done …</em> ticks it off. On iPhone, use the keyboard’s mic to speak.'],
    ['PLAN YOUR DAY', 'Tap ★ on the tasks you’ll do today. They move to the top of the Today tab, next to your deadlines for the next two weeks.'],
    ['EARN XP IN QUESTFIT', 'Every ★ task becomes a quest in QuestFit (quick = easy, deep work = hard). Finish it there for XP and it ticks off here too. Your hero, streak and today’s battle show at the top.'],
  ];
  function guideSheet(i = 0) {
    const [h, p] = GUIDE[i];
    sheet(`<div class="dots">${GUIDE.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div><h2>${h}</h2><p>${p}</p>
      <div class="row-btns">${i ? `<button type="button" class="btn ghost" data-sheet="guide" data-i="${i - 1}">BACK</button>` : `<button type="button" class="btn ghost" data-sheet="guide-done">SKIP</button>`}
      ${i < GUIDE.length - 1 ? `<button type="button" class="btn" data-sheet="guide" data-i="${i + 1}">NEXT</button>` : `<button type="button" class="btn" data-sheet="guide-done">GET STARTED</button>`}</div>`);
  }
  function guideDone() { try { localStorage.setItem('jarvis.guide', '1'); } catch { /* ignore */ } closeSheet(); }
  const guideSeen = () => { try { return !!localStorage.getItem('jarvis.guide'); } catch { return true; } };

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
    if (id === 'as-task' || id === 'as-today') { const s = Commands.parse('task ' + text); reply(addTask(s.title || text, s.size, id === 'as-today' || s.today, s.due)); }
    else if (id === 'as-idea') reply(addIdea(text));
    else reply('Very well.');
  });
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); $('panel').scrollTop = 0; } });
  $('help').addEventListener('click', helpSheet);
  $('panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, t = id && Store.get('tasks', id);
    switch (b.dataset.act) {
      case 'toggle':
        if (t.done_at) { Store.update('tasks', id, { done_at: null }); render(); reply('Reopened: ' + t.title + '.'); }
        else reply(finishTask(t));
        break;
      case 'star': reply(planTask(t, !starred(t))); break;
      case 'edit': editSheet(t); break;
      case 'park': Store.update('ideas', id, { status: 'parked' }); render(); break;
      case 'unpark': Store.update('ideas', id, { status: 'inbox' }); render(); break;
      case 'drop': Store.update('ideas', id, { status: 'dropped' }); render(); break;
      case 'fold': open[id] = !open[id]; render(); break;
      case 'login': accountSheet(false); break;
      case 'tab-quest': tab = 'quest'; render(); $('panel').scrollTop = 0; break;
      case 'sync': Store.sync(); reply('Checking QuestFit now.'); break;
    }
  });
  $('sync').addEventListener('click', () => accountSheet(false));
  $('sheet').addEventListener('click', async (e) => {
    if (e.target === $('sheet')) return closeSheet();
    const ex = e.target.closest('[data-ex]');
    if (ex) { closeSheet(); $('cmdIn').value = ex.dataset.ex; $('cmdIn').focus(); return; }
    const b = e.target.closest('[data-sheet]'); if (!b) return;
    const a = b.dataset.sheet;
    if (a === 'close') closeSheet();
    if (a === 'guide') guideSheet(Number(b.dataset.i || 0));
    if (a === 'guide-done') guideDone();
    if (a === 'nodue') b.closest('form').due.value = '';
    if (a === 'del') { const t = Store.get('tasks', b.dataset.id); Store.remove('tasks', b.dataset.id); closeSheet(); render(); if (t) reply('Deleted: ' + t.title + '.'); }
    if (a === 'local') { Store.useLocal(); closeSheet(); reply('Understood. Everything stays on this device. Tap LOCAL at the top to log in later.'); if (!guideSeen()) setTimeout(() => guideSheet(0), 400); }
    if (a === 'sync') { Store.sync(); closeSheet(); }
    if (a === 'logout') { await Store.signOut(); Quest.clear(); closeSheet(); render(); reply('Logged out. Your data stays on this device until you log in again.'); }
  });
  $('sheet').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (e.target.id === 'edit') {
      const t = Store.get('tasks', e.target.dataset.id); if (!t) return closeSheet();
      const title = String(f.get('title')).trim() || t.title, plan = !!f.get('today');
      Store.update('tasks', t.id, { title, size: f.get('size') || t.size, due: f.get('due') || null, today: plan ? today() : (starred(t) ? null : t.today) });
      closeSheet(); render(); reply('Saved: ' + title + '.');
      return;
    }
    if (e.target.id !== 'login') return;
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'CONNECTING…'; $('loginErr').textContent = '';
    try {
      await Store.signIn(String(f.get('email')).trim(), String(f.get('password')));
      closeSheet(); render();
      reply('Logged in and linked to QuestFit, ' + NAME + '. ' + questSpoken());
      if (!guideSeen()) setTimeout(() => guideSheet(0), 600);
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
  Store.afterSync((c, user) => Quest.sync(c, user));
  Store.onChange(render);
  Quest.onChange(render);
  render();
  Store.init();
  const h = new Date().getHours();
  $('reply').textContent = 'Good ' + (h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening') + ', ' + NAME + '. ' + briefLine() + ' Tap ? for help.';
  if (!Store.info().mode) setTimeout(() => accountSheet(true), 600);
  else if (!guideSeen()) setTimeout(() => guideSheet(0), 600);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
