/* JARVIS ↔ QuestFit link.
 * - Tasks starred for today go to QuestFit as today-only quests (via the quest_inbox table).
 *   QuestFit picks them up when it syncs; when you finish one there, it ticks off here.
 *   Unstar or finish a task here first and the quest is removed from QuestFit (no double XP).
 * - Reads your QuestFit save (hero, today's battle, weekly boss) for the stats panels.
 * Runs after every JARVIS sync while logged in.
 */
'use strict';

const Quest = (() => {
  const K = 'jarvis.quest.v1';
  const EFFORT = { quick: 'easy', medium: 'medium', deep: 'hard' };
  const read = () => { try { return JSON.parse(localStorage.getItem(K) || 'null'); } catch { return null; } };
  let snap = read() || { stats: null, rows: [], at: 0, error: '' };
  const subs = [];
  const save = () => { try { localStorage.setItem(K, JSON.stringify(snap)); } catch { /* ignore */ } subs.forEach((f) => f()); };
  const today = () => Commands.isoDate(new Date());

  async function sync(c, user) {
    try {
      await reconcile(c, user);
      snap.stats = await stats(c, user);
      snap.error = '';
    } catch (e) {
      snap.error = e.message || String(e);
    }
    snap.at = Date.now();
    save();
  }

  async function reconcile(c, user) {
    const day = today();
    let { data: rows, error } = await c.from('quest_inbox').select('*');
    if (error) throw new Error('quest link: ' + error.message);
    const by = Object.fromEntries((rows || []).map((r) => [r.task_id, r]));
    const ops = [];
    const setRow = (r, fields) => ops.push(c.from('quest_inbox').update(fields).eq('task_id', r.task_id).eq('state', r.state));

    // 1. What QuestFit reported back.
    for (const r of rows || []) {
      const t = Store.get('tasks', r.task_id);
      if (!t) continue;
      if (r.state === 'done' && !t.done_at && t.quest_state !== 'done') Store.update('tasks', t.id, { done_at: new Date().toISOString(), quest_state: 'done' });
      if (r.state === 'added' && t.done_at && t.quest_state === 'done') Store.update('tasks', t.id, { done_at: null, quest_state: 'sent' });   // undone in QuestFit
    }

    // 2. Tasks that should be quests today: open and starred for today.
    const want = new Set();
    for (const t of Store.list('tasks', (x) => !x.done_at && x.today === day)) {
      want.add(t.id);
      const r = by[t.id], f = { title: t.title.slice(0, 200), effort: EFFORT[t.size] || 'medium', day };
      if (!r) ops.push(c.from('quest_inbox').upsert({ task_id: t.id, user_id: user.id, ...f, state: 'pending' }, { onConflict: 'task_id', ignoreDuplicates: true }));
      else if (r.state === 'cancel' || r.state === 'removed' || r.day !== day || (r.state === 'done' && t.quest_state === 'done')) setRow(r, { ...f, state: 'pending' });
      else if (r.state === 'pending' && (r.title !== f.title || r.effort !== f.effort)) setRow(r, f);
      if (t.quest_state !== 'sent') Store.update('tasks', t.id, { quest_state: 'sent' });
    }

    // 3. Quests that should go away: unstarred, finished here, or deleted.
    for (const r of rows || []) {
      if ((r.state === 'pending' || r.state === 'added') && !want.has(r.task_id)) {
        setRow(r, { state: 'cancel' });
        const t = Store.get('tasks', r.task_id);
        if (t && !t.done_at && t.quest_state) Store.update('tasks', t.id, { quest_state: null });
      }
    }

    const results = await Promise.all(ops);
    const bad = results.find((x) => x && x.error);
    if (bad) throw new Error('quest link: ' + bad.error.message);
    if (ops.length) ({ data: rows } = await c.from('quest_inbox').select('*'));
    snap.rows = (rows || []).filter((r) => r.day === day);
  }

  // Only the parts of the QuestFit save the panels need.
  async function stats(c, user) {
    const { data, error } = await c.from('saves').select('hero:data->hero, day:data->day, boss:data->boss, updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw new Error('QuestFit save: ' + error.message);
    if (!data || !data.hero) return null;
    const h = data.hero, d = data.day || {}, b = data.boss;
    // Level from total XP, same formula as QuestFit.
    const need = (lv) => Math.round(100 * Math.pow(lv, 1.5) + 50);
    let level = 1, into = Math.max(0, h.totalXP || 0);
    while (into >= need(level)) { into -= need(level); level++; }
    let w = 0, t = 0;
    for (const v of Object.values(d.done || {})) { if (v.quick) continue; v.kind === 'workout' ? w++ : t++; }
    const req = d.req || { workouts: 0, tasks: 0 }, needQ = req.workouts + req.tasks;
    const got = Math.min(w, req.workouts) + Math.min(t, req.tasks), pct = needQ ? got / needQ : 1;
    const dow = new Date().getDay(), daysLeft = 7 - ((dow + 6) % 7);
    return {
      name: h.name || 'Hero', level, into, toNext: need(level), gold: Math.round(h.gold || 0), streak: h.streak || 0, best: h.bestStreak || 0,
      dayKey: d.key || null, rest: !!d.rest,
      workouts: { done: w, req: req.workouts }, tasks: { done: t, req: req.tasks }, got, need: needQ, beaten: got >= needQ,
      enemy: d.enemy ? { name: d.enemy.name, maxHp: d.enemy.maxHp, hp: Math.round(d.enemy.maxHp * (1 - pct)), sleeping: !!d.enemy.sleeping } : null,
      boss: b ? { name: b.name, hp: b.hp, maxHp: b.maxHp, defeated: !!b.defeated, week: b.week, daysLeft } : null,
      savedAt: data.updated_at,
    };
  }

  function clear() { snap = { stats: null, rows: [], at: 0, error: '' }; save(); }

  return {
    sync, clear,
    get: () => snap,
    rowFor: (taskId) => snap.rows.find((r) => r.task_id === taskId) || null,
    onChange: (f) => subs.push(f),
  };
})();
