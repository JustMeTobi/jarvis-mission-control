# JARVIS Mission Control

A J.A.R.V.I.S.-style mission control dashboard (1440×900, interactive), originally built as a Claude Design artifact.

## Structure

- `project/Main.dc.html` – the dashboard (markup, styles and script)
- `project/canvas.json` – canvas/board settings from the Design artifact

## Notes

`Main.dc.html` uses the Claude Design runtime (`support.js`), which is not included here. To view or edit it visually, open it in a Claude Design artifact; the source can be edited directly from any device.

## Claude brain

JARVIS can answer anything and update the dashboard by talking to Claude (`claude-opus-5-5` by default).

1. Get an API key at console.anthropic.com → API keys. API usage is billed to that Console account, separately from a claude.ai plan.
2. Click **BRAIN** in the control bar, paste the key, press Enter. The **CLAUDE LINK** pill lights up.
3. Talk or type normally: "I just closed a 300 dollar deal with Sarah", "remember that Tom wants a quote on Friday", "what should I focus on today?"

How it works:

- Every message includes a snapshot of the live dashboard: revenue, pipeline, launch plan, Claude usage and saved notes.
- Claude changes the board through tools: log a sale, add leads or customers, complete or undo a task, set the business name, set Claude usage, remember or forget a note, reset.
- The conversation lasts for the session. A short recap of the last 8 exchanges and your saved notes are kept between sessions.
- Settings live in `JARVIS_DATA.brain` (model, effort, SDK URL).
- Click **BRAIN ON/OFF** to switch between Claude and the built-in commands. Say "forget my API key" to remove the key.
- If the API can't be reached, JARVIS falls back to the built-in commands.

Security: the key is stored in this browser's localStorage and sent straight from the page to the Anthropic API. Anyone with access to this browser can read it. Use a dedicated key with a spend limit, and don't use this on a shared computer. A server-side proxy (for example a Supabase Edge Function) would keep the key off the page.
