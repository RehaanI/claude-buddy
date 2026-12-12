# Claude Buddy

A little critter that lives on your Windows 11 desktop and fronts the full Claude Code agent. Click it, a frosted-glass chat opens, you ask or dictate something, tuck it away, and it gets to work.

| Cooking | Done |
|---|---|
| ![The critter in a chef hat flipping a pancake](docs/img/cooking.png) | ![The critter with a stack of pancakes and a green check](docs/img/done.png) |

Personal, unofficial project. Not affiliated with or endorsed by Anthropic. The critter is original pixel art.

## What it does

- **Peeks, then walks out.** Parked at the bottom of the screen, only its ears and eyes show over the taskbar. Click and it walks out with the chat. Drag it anywhere; the chat follows.
- **Works while hidden.** Chef hat on and flipping a pancake while Claude works. A yellow `?` and a chime when it needs your OK. A pancake stack, green check and ding when it's done.
- **It is Claude Code.** Same engine, login, settings and plugins. It can read and write files, run commands, search the web and build projects in a work folder you choose.
- **Sees your screen.** Each message comes with a screenshot of your main display, so "what is this?" or "check my work" just works. Claude only looks when your message is about the screen.
- **Dictation.** Click the mic, speak, click again. [whisper.cpp](https://github.com/ggml-org/whisper.cpp) turns it into text on your own PC.
- **Chrome.** With the Claude in Chrome extension it can work in your browser. It asks once per chat.
- **Hand off.** One button has Claude write a `HANDOFF.md` in the project, so you can continue in the Claude desktop app or a terminal.

## Requirements

- Windows 11
- [Node.js](https://nodejs.org) 22.12 or newer
- [Git](https://git-scm.com)
- [Claude Code](https://claude.com/claude-code), installed and logged in. Run `claude` once in a terminal and sign in; the buddy uses that login.

Optional:

- A [whisper.cpp](https://github.com/ggml-org/whisper.cpp) build and a model file, for dictation
- The Claude in Chrome extension, for browser control

## Install

```powershell
git clone https://github.com/Rehaan12355/claude-buddy.git
cd claude-buddy
npm install
npm start
```

The critter appears at the bottom-left of your main screen.

**It adds itself to Windows startup the first time it runs.** To stop that, switch it off under Task Manager > Startup apps (it is listed as Electron).

## Using it

| Do this | To |
|---|---|
| Click the critter | Open or hide the chat |
| Drag the critter | Move it (drop it at the bottom edge to make it peek again) |
| Right-click the critter | Quit |
| `Enter` / `Shift+Enter` | Send / new line |
| `Esc` | Hide the chat |
| Mic button | Start and stop dictation |
| Folder name (top left of the chat) | Change the folder Claude works in |
| Hand off | Write `HANDOFF.md` for continuing elsewhere |
| New chat | Forget the conversation and any Chrome permission |

Claude works in `%USERPROFILE%\ClaudeBuddy` by default, and gives each new project its own subfolder.

## Setting up dictation

1. Build or download [whisper.cpp](https://github.com/ggml-org/whisper.cpp) so you have `whisper-cli.exe`, and download a model such as `ggml-base.en.bin`.
2. Run the buddy once, quit it, then create or edit `%APPDATA%\claude-buddy\settings.json` and add the two paths:

```json
{
  "whisper": {
    "cli": "C:\\path\\to\\whisper-cli.exe",
    "model": "C:\\path\\to\\ggml-base.en.bin"
  }
}
```

Recordings are transcribed locally and deleted straight after.

## What runs freely and what asks

The buddy runs unattended, so it decides which actions need you. The rule lives in `permissions.js` and `agent.js`.

| Runs freely | Asks first |
|---|---|
| Reading files, web search and fetch | Deleting anything |
| Creating or editing files inside the work folder | Editing files outside the work folder |
| Commands made only of `npm`, `npx`, `node`, `python`, `pip`, `mkdir`, `ls`, `dir`, `cd`, `echo`, `cat`, `type`, and `git status/add/commit/diff/log/init` | Every other command, and any command using pipes, redirects, brackets or substitution |
| Chrome, after you allow it once in that chat | Chrome, the first time in each chat |

Be aware of the limits:

- **It is a seatbelt, not a sandbox.** The freely-run programs can execute arbitrary scripts (`node x.js`, `npm run x`, `npx some-package`).
- **Chrome control uses your real browser and logins.** Once allowed in a chat, Claude can click and type as you.
- **Screenshots can contain anything on your screen.** They stay on your PC unless Claude reads one, at which point it is sent to Anthropic like the rest of your message.
- Rules you have already allowed in your own Claude Code settings also apply.

## Known gaps

- Windows 11 only. The glass effect and several paths are Windows-specific.
- Screenshots cover the main display only.
- Chats do not appear in the Claude desktop app's sidebar. Use Hand off, or `claude --resume` from the work folder in a terminal.
- If Claude wants to ask you a multiple-choice question, it shows as a plain Allow/Deny card.
- No installer; it runs from source.

## Development

```powershell
npm test
```

The tests cover the permission rule and the mapping from agent messages to chat events. Everything else is plain HTML, CSS and JavaScript with no build step: `main.js` owns the two windows and the agent run, `critter.html` is the animated critter, `panel.html` is the chat.
