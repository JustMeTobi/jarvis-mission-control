# J.A.R.V.I.S. Mission Control

A phone-first command center for your ideas, projects and tasks, in a J.A.R.V.I.S. style. It's a web-app you install to your home screen. It works offline and syncs through the same Supabase account as QuestFit.

## Use it

- **Phone:** open the GitHub Pages link in Safari → Share → **Add to Home Screen**.
- **Log in** with your QuestFit email and password, or choose *Use on this device only*.
- **Talk to JARVIS** by typing in the command box. On iPhone, tap the box and use the keyboard's microphone to dictate. On Android or desktop Chrome, tap the orb or the mic to speak.

| Say or type | What happens |
|---|---|
| `idea: a training series` | Saved to the idea inbox, tagged (content, app, fitness, business, personal) |
| `task film the intro today` | Task planned for today. Add `tomorrow`, `quick` or `deep` if you like |
| `remind me to …` / `i need to …` | Adds a task |
| `done film intro` | Ticks off the best-matching open task |
| `delete call mum` | Deletes a task |
| `what's on today` / `ideas` | Reads your lists |
| anything else | JARVIS asks: task or idea? |

The ★ on a task plans it for today. Ideas can be parked or dropped.

## Roadmap

1. ✅ Foundation: phone web-app, login with the QuestFit account, synced tables, ideas and tasks
2. Projects: turn ideas into projects (kickoff questions, templates, up to 5 active, always a next step)
3. QuestFit stats in JARVIS: level, streak, today's enemy, weekly boss
4. Tasks become QuestFit quests: finish there for XP, and they tick off here too
5. Daily loop: morning brief, evening wrap-up, Sunday idea review

## Files

- `index.html`, `css/`, `js/`: the app (`store.js` sync, `commands.js` command reader, `voice.js`, `orb.js`, `app.js`)
- `supabase/schema.sql`: the JARVIS tables. They sit next to QuestFit's `saves` table and never touch it.
- `project/Main.dc.html`: the original desktop dashboard (Claude Design). Retired; kept for reference.

The Supabase anon key in `js/config.js` is meant to be public. Row-level security keeps each account's rows private.
