/* JARVIS command reader: turns everyday phrases into actions, no AI needed.
 * parse(text) returns { action, ...details }. Unknown text returns { action: 'unknown', text }
 * and the app asks whether to save it as a task or an idea.
 */
'use strict';

const Commands = (() => {
  const clean = (s) => s.replace(/^[\s:,\-–]+|[\s.!?]+$/g, '').trim();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // "deep", "quick" etc. anywhere in a task sets its size; the word is removed from the title.
  function sizeOf(text) {
    let size = 'medium', t = text;
    const m = t.match(/\b(quick|small|easy|5 ?min(ute)?s?|deep( work)?|big|long|hard)\b/i);
    if (m) {
      size = /quick|small|easy|min/i.test(m[1]) ? 'quick' : 'deep';
      t = t.replace(m[0], '').replace(/\s{2,}/g, ' ');
    }
    return { size, text: t };
  }
  // Dates in plain English: today, tomorrow, (by|on|due) friday, next week, in 3 days, 12 dec, dec 12, 12/12.
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const PRE = '(?:\\b(?:by|on|before|due|for|until|till|this|deadline)\\s+)*';
  const plus = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
  function dateOf(text) {
    let m;
    const take = (re, fn) => { const x = text.match(re); if (!x) return null; const d = fn(x); return d ? { date: d, text: text.replace(x[0], ' ') } : null; };
    return take(new RegExp(PRE + '\\btomorrow\\b', 'i'), () => plus(1))
      || take(new RegExp(PRE + '\\bin (\\d{1,3}) (day|days|week|weeks)\\b', 'i'), (x) => plus(Number(x[1]) * (/week/i.test(x[2]) ? 7 : 1)))
      || take(new RegExp(PRE + '\\bnext week\\b', 'i'), () => plus(7))
      || take(new RegExp(PRE + '\\b(?:this )?weekend\\b', 'i'), () => plus((6 - new Date().getDay() + 7) % 7 || 7))
      || take(new RegExp(PRE + '\\b(next )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|urday)?\\b', 'i'), (x) => {
        const want = DAYS.findIndex((d) => d.startsWith(x[2].toLowerCase().slice(0, 3)));
        let n = (want - new Date().getDay() + 7) % 7;
        if (x[1] || n === 0) n = n || 7;
        return plus(n);
      })
      || take(new RegExp(PRE + '\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (' + MONTHS.join('|') + ')[a-z]*\\b', 'i'), (x) => onDate(Number(x[1]), MONTHS.indexOf(x[2].toLowerCase().slice(0, 3))))
      || take(new RegExp(PRE + '\\b(' + MONTHS.join('|') + ')[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b', 'i'), (x) => onDate(Number(x[2]), MONTHS.indexOf(x[1].toLowerCase().slice(0, 3))))
      || take(new RegExp(PRE + '\\b(\\d{1,2})[/.](\\d{1,2})\\b', 'i'), (x) => onDate(Number(x[1]), Number(x[2]) - 1));   // day/month
  }
  function onDate(day, month) {
    if (!(month >= 0 && month < 12 && day >= 1 && day <= 31)) return null;
    const now = new Date(), d = new Date(now.getFullYear(), month, day, 12);
    if (d.getDate() !== day) return null;
    if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1);
    return d;
  }
  function whenOf(text) {
    let t = text, today = false, due = null;
    const re = new RegExp(PRE + '\\btoday\\b', 'i');
    if (re.test(t)) { today = true; t = t.replace(re, ' '); }
    const d = dateOf(t);
    if (d) { due = isoDate(d.date); t = d.text; }
    return { today, due, text: t.replace(/\s{2,}/g, ' ') };
  }
  const isoDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  const TAGS = [
    ['content', /\b(video|youtube|short|reel|tiktok|instagram|post|channel|content|podcast|thumbnail|script)\b/i],
    ['app', /\b(app|website|web|site|code|feature|tool|game|bot)\b/i],
    ['fitness', /\b(workout|training|gym|run|running|fitness|diet|protein|muscle|cardio)\b/i],
    ['business', /\b(business|sell|sale|client|customer|money|product|brand|startup|income)\b/i],
    ['personal', /\b(learn|read|book|travel|family|friend|home|habit|course)\b/i],
  ];
  const tagOf = (text) => (TAGS.find(([, re]) => re.test(text)) || ['other'])[0];

  function parse(input) {
    const raw = String(input || '').trim();
    const t = raw.toLowerCase();
    let m;
    if (!raw) return { action: 'none' };

    if (/^(help|commands|what can you do)\b/.test(t)) return { action: 'help' };

    // ideas: "idea: ...", "new idea ...", "i have an idea ...", "what if ..."
    if ((m = raw.match(/^(?:(?:add|save|new|an?|another)\s+)*idea\b[:\s,-]*(.*)$/i)) || (m = raw.match(/^i (?:have|got|had) an idea\b[:\s,-]*(?:about |for |to )?(.*)$/i))) {
      const text = clean(m[1]);
      return text ? { action: 'add-idea', text: cap(text), tag: tagOf(text) } : { action: 'ask', what: 'idea' };
    }

    // finishing: "done X", "finished X", "X is done", "I did X", "complete X"
    if ((m = raw.match(/^(?:done|finished|completed?|did|i did|i finished|i('ve| have) (?:done|finished)|tick off|check off|mark)\s+(?:with\s+)?(.*?)(?:\s+(?:as\s+)?done)?$/i)))
      return { action: 'done-task', query: clean(m[m.length - 1]) };
    if ((m = raw.match(/^(.*?)\s+(?:is|are)\s+(?:done|finished|complete)$/i))) return { action: 'done-task', query: clean(m[1]) };

    // deleting: "delete task X", "remove X"
    if ((m = raw.match(/^(?:delete|remove|cancel|drop)\s+(?:the\s+)?(?:task\s+)?(.*)$/i))) return { action: 'delete-task', query: clean(m[1]) };

    // deadlines: "move edit video to friday", "deadline for edit video is 12 dec"
    if ((m = raw.match(/^(?:move|push|reschedule|postpone|deadline for|set (?:the )?deadline (?:for|of))\s+(.+?)\s+(?:to|for|by|until|is|on)\s+(.+)$/i))) {
      const w = whenOf(m[2]);
      return { action: 'set-due', query: clean(m[1]), due: w.due, today: w.today };
    }
    // planning: "plan edit video today", "star edit video", "send edit video to quest"
    if ((m = raw.match(/^(?:plan|star|focus on|do)\s+(.+?)(?:\s+(?:for\s+)?today)?$/i)) || (m = raw.match(/^send\s+(.+?)\s+to\s+(?:quest|questfit|quest fit)$/i)))
      return { action: 'plan-task', query: clean(m[1]) };
    if (/\b(quest ?fit|my stats|streak|level|xp|gold|enemy|boss|hero)\b/.test(t) && !/^(task|todo|idea|add|remind)\b/.test(t)) return { action: 'quest-stats' };
    if (/\b(deadlines?|what('?s| is) due|due (soon|dates?)|upcoming)\b/.test(t)) return { action: 'list-due' };

    // tasks: "task ...", "todo ...", "add ...", "remind me to ...", "i need to ...", "i have to ..."
    if ((m = raw.match(/^(?:add\s+(?:a\s+)?)?(?:new\s+)?(?:task|todo|to-do|to do)\b[:\s,-]*(.*)$/i))
      || (m = raw.match(/^(?:remind me to|i need to|i have to|i must|i should|don'?t forget to|add)\s+(.*)$/i))) {
      const w = whenOf(m[1]), s = sizeOf(w.text), title = clean(s.text);
      return title ? { action: 'add-task', title: cap(title), size: s.size, today: w.today, due: w.due } : { action: 'ask', what: 'task' };
    }

    // questions about the lists
    if (/\b(what('?s| is)|show|read|list)\b.*\b(today|tasks?|to ?dos?|plan)\b|^(today|tasks|my tasks)$/.test(t)) return { action: 'list-tasks' };
    if (/\b(what('?s| is)|show|read|list|how many)\b.*\bideas?\b|^ideas$/.test(t)) return { action: 'list-ideas' };
    if (/\b(time|what time)\b/.test(t) && t.length < 25) return { action: 'time' };
    if (/\b(date|what day)\b/.test(t) && t.length < 25) return { action: 'date' };
    if (/^(hi|hey|hello|yo|good (morning|afternoon|evening)|jarvis)\b/.test(t)) return { action: 'hello' };
    if (/\b(thanks|thank you|cheers)\b/.test(t)) return { action: 'thanks' };
    if (/^(sync|refresh)\b/.test(t)) return { action: 'sync' };

    return { action: 'unknown', text: cap(clean(raw)) };
  }

  // Finds the open task that best matches what the user said ("done thumbnail" -> "Make thumbnail for video").
  function match(query, rows, field) {
    const words = (s) => s.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
    const q = words(query);
    if (!q.length) return null;
    let best = null, bestScore = 0;
    for (const r of rows) {
      const name = r[field].toLowerCase();
      if (name === query.toLowerCase()) return r;
      const w = words(name);
      const hits = q.filter((x) => w.some((y) => y === x || y.startsWith(x) || x.startsWith(y))).length;
      const score = hits / q.length + (name.includes(query.toLowerCase()) ? 1 : 0);
      if (score > bestScore) { best = r; bestScore = score; }
    }
    return bestScore >= 0.5 ? best : null;
  }
  const STOP = new Set(['the', 'and', 'for', 'with', 'task', 'that', 'this', 'my', 'a', 'an', 'to']);

  return { parse, match, tagOf, isoDate, whenOf };
})();
