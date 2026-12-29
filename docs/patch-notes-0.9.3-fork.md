# Patch notes: 0.9.3 (fork)

These notes compare our previous `main` (LearnHarness 0.5.0 plus our own features) with the `integrate/upstream-main` branch. The branch brings in everything upstream shipped from 0.6.0 to 0.9.3, plus the few changes made after 0.9.3, and keeps our features on top.

## Before you update

- **Back up `data/`.** Existing chats open as they are. Each one is saved in the new format the next time it changes, and from then on the 0.5.0 build refuses to open it. To go back to the old build, you need the backup.
- **Stop the running app first**, then run `npm ci` and `npm run plugins:setup`, and rebuild with `npm run build` if you use `npm start`.
- **Core plugins start off.** Turn on the ones you want in **Settings → Core plugins**.

## Our features, and what changed in them

- **Blog reviews** have their own place next to Teach and Practice: a home-page mode, a sidebar button and filter, and a tag in the top bar.
- **Local Whisper** is now one engine in upstream's dictation picker. It's still the default on Windows. Holding Ctrl+Space to talk now works with every engine; a tap shorter than 0.3 seconds is ignored.
- **Why beside the answer** stays always open on answered question cards, inside upstream's new card design.
- **Graph session panel and hover card** are kept. Click a node to read the session it came from beside the graph, with the source passage marked.
- **Chat dock width** is 90% of the chat area, and never below upstream's 46rem while there's room for it.
- **Demos chip** is kept. Demos themselves can now open in the right panel.
- **Local SearXNG search** is kept, and DeepSeek Search is available as another engine.
- **Page reading** is still done locally with our hidden-text scanner. Downloads now also go through upstream's safer fetcher, which refuses private and local addresses.

### Replaced by upstream's version

- **Chat transcript:** our newest-first staged loading is gone. Upstream has its own long-transcript improvements.
- **Start expanded → Why explanations** and the **Toggle all Why** shortcut (Ctrl+Y) no longer affect quiz cards, because their Why is always open. They still control the answers on recall and explain cards.

## New from upstream

### Core plugins

- **Flashcards:** make cards from your knowledge graph, a PDF or a text file, or write them by hand. Reviews are scheduled with FSRS-6.
- **Coding Questions:** answer in a code editor, with tests that run on your computer. The tests aren't sandboxed, so run only code you trust.
- **Drawing Pad:** sketch over a question and send the drawing with your answer. It can be zoomed and pinned to the right panel.
- **Rich Code Blocks:** chemical structures, sheet music and TikZ diagrams.
- **Session Notes:** one Markdown note per session. Open it with Ctrl+Shift+N.

### Community plugins

- Browse, install and update plugins in **Settings → Community plugins**. They stay off until you opt in, and they run as trusted code, not in a sandbox.
- Plugins can add views, tools, shortcuts, floating windows and their own session types.

### Learning and sessions

- **Side conversations:** select text and choose **Ask** for a side question without moving the lesson on, or **Cite** to quote it in your reply.
- **Earlier sessions:** the tutor can search what you answered and worked on before. This is on by default; turn it off in **Settings → Agent → Tools → Session tools**.
- **Session Structure:** a panel that lists the session in order, so you can jump around.
- **Right panel:** holds notes, demos, side questions, the Plan and plugin tabs.
- **Folders** for sessions, which also filter the knowledge graph.
- Click a node in a live Plan to jump to where it was taught.
- Paste images into the chat box, answers and practice work.
- View and edit the agent prompts in Settings.
- Exports include your thinking, answers, confidence and timestamps.

### Appearance

- Eleven themes, light ones included, with custom colors and theme import and export.
- Adjustable transcript width, a compact session list and side-by-side question cards.
- A new built-in diagram renderer replaces Mermaid.

### Dictation

- Parakeet on your own computer (about 670 MB to download), OpenAI, Groq or your own transcription server, as well as Deepgram and our local Whisper.

### Models and providers

- A new opt-in **Antigravity** provider, using Google's `agy` command-line tool.
- Newer models and prices. If a model you used was retired, pick another one.
- Many Claude Code fixes, including finding `claude.exe` in a global npm install and hiding the console window on Windows.

### New shortcuts

| Shortcut | What it does |
|---|---|
| Ctrl+Shift+B | Show or hide the right panel |
| Ctrl+W | Close the current right-panel tab |
| Alt+← / Alt+→ | Move between panels |
| Ctrl+J | Ask for a nudge on the current question |
| Ctrl+Y | Toggle all Why |
| 1–9 | Pick a question option |

Every shortcut can be changed in Settings, and single-key shortcuts are now allowed.

### Security

- Images from the web no longer load inside rendered Markdown. Attachments and generated figures still work.
- When run from source, the app only accepts connections from this computer unless you opt in to more.
- Plugin credential files are hidden from the agent's file tools.

### Fixes worth knowing about

- Knowledge-graph extraction shows errors instead of staying on "Running".
- Independent reasoning chains are kept when they have missing co-premises.
- Scanned PDF pages are no longer blank.
- A corrupt `auth.json` is left intact when you save or delete a key.
- A dictation session that ends slowly no longer loses its transcript.

## Known limits

- Many automated tests fail on Windows. All but ten of the failures in the last full run also happen on unmodified upstream or on our old `main`, and those ten passed when run again (three needed a small fix first).
- Real model replies, Whisper transcription and Antigravity weren't tried on this branch.

Upstream's full release notes: <https://github.com/amosblomqvist/learnharness/releases>
