# DSA Gym

A local practice app for DSA in C++: a problem panel, an editor, a local judge with Run and Submit,
a coach (an AI agent in a terminal pane), your own notes as a graph, a dashboard of heatmaps, and the
coach's notebook about you. Single user, runs on your laptop only.

```
dsa-gym/
├── app/    the web app (this repo)
└── gym/    your data and the coach's working folder; created on install, never committed
```

## Install

Needs Linux (built and tested on Ubuntu), Node 20+, `g++`, `python3`, `git`, Chrome, Chromium, Brave or
Edge, and a coding agent installed and logged in: [Claude Code](https://claude.com/claude-code) (what the coach is
built and tested with), [Codex](https://github.com/openai/codex) or [Gemini CLI](https://github.com/google-gemini/gemini-cli).

```bash
sudo apt install g++ python3 build-essential   # if missing
git clone https://github.com/justutsav/dsa-gym-starter.git ~/dsa-gym
cd ~/dsa-gym/app
npm install
npm run build
npm run install-launcher   # creates ../gym/, adds "DSA Gym" to the app grid, stores paths to node, g++ and claude
```

Run `npm run install-launcher` again after changing your Node version (nvm): the launcher uses the
absolute paths stored in `gym/config.json`.

## First start

The app asks three things once: your name, your handles on Codeforces, LeetCode, CodeChef, HackerRank and
SmartInterviews (each optional: leave one empty and it is not linked), and which agent runs in the coach pane
(Claude Code, Codex, Gemini CLI, or a command of your own). Change them later in Settings.

## Updates

When a new version is out, the app shows a card. Install moves this folder to the new release (`git` fast-forward,
then a build) and the app restarts on its own. A folder with your own changes is left alone: update it by hand.

The phone app (Android: an alarm before each contest) is the `.apk` on the
[Releases](https://github.com/justutsav/dsa-gym-starter/releases) page. It shows the same card when a new one is out.

## LeetCode problems

`gym add-leetcode <number, slug or link>` (the coach runs it for you) puts a LeetCode problem in Problems with its
statement and the C++ `class Solution` template. Run judges the examples on your laptop and shows your `cout` lines.
Custom input also gets LeetCode's expected answer, and Submit sends the code to LeetCode; both use the login of your
Brave browser on Linux (sign in to leetcode.com in Brave first). Your `cout` lines are switched off when it is sent.
Problems with trees, linked lists or graphs: Submit works, Run on the laptop is not built yet.

## Start the app

Click **DSA Gym** in the app grid, or run `~/dsa-gym/app/launcher/gym-launch`.
The first start builds the three seed problems (under a minute).

The first time, the coach pane shows Claude Code's "trust this folder" question for `gym/`.
Press Down, then Enter. The Hint, Review and New problem buttons work after that.

## The coach

The coach is Claude Code running in `gym/`, following `gym/CLAUDE.md`. On the first session it asks
your name, your level and the language you want explanations in, then starts `gym/learnings.md`,
its notebook about you.

It runs in the pane on the right of the app. To talk to it from a terminal instead, open Claude Code in `gym/`:

```bash
cd ~/dsa-gym/gym && claude
```

## Using it

- **Run** (Ctrl+Enter) compiles and runs the samples, plus the custom input box if it has text.
- **Submit** (Ctrl+Shift+Enter) runs every test. Hidden tests stay hidden; "Show failing test"
  reveals the first one and costs 5 points.
- **Solution** unlocks on Accepted, or with "Give up and view" (the problem then counts as studied).
- **Approach**: nudges that open one at a time (the first one opened before solving costs 5 points, once).
- **Coach**: type to it like any Claude Code session, or use Hint, Review and New problem. It never
  edits your code: a permission rule blocks writes to `workspace/`. Problems you bring from outside
  the app are coached the same way and never touch a score.
- **Notes**: one markdown file per topic in `gym/notes/`, headings are the branches. The coach edits
  them when you ask.
- **Dashboard**: progress map, activity calendar, topic by level, mistakes by week, score sheet.
  `gym stats` prints the same numbers.
- **Learnings**: `gym/learnings.md`, kept by the coach.
- Shortcuts: Ctrl+1 to Ctrl+5 switch views, Ctrl+N new problem, Ctrl+H hint, Ctrl+, settings.

Score = max(30, 100 − 10 × wrong − hint − 5 × reveals), fixed at the first Accepted.
Hint cost is 0, 5, 15 or 30 for the highest hint level used.

## Settings: `gym/config.json`

| Key | Meaning |
|---|---|
| `port` | Local port (default 4517) |
| `coachReviews` | Ask the coach to review each Submit |
| `greetOnLaunch` | Coach greets you on the first launch of the day |
| `rememberChats` | Coach continues its last conversation (`claude --continue`). Restart gives a fresh chat |
| `model` | Model for the coach, passed as `--model`. `null` uses your account's default |
| `coachArgs` | Extra arguments for `claude`. The default keeps your global Claude Code hooks, skills, CLAUDE.md and MCP servers out of the coach |
| `useApiKeyFromEnv` | `false` (default) removes `ANTHROPIC_API_KEY` from the coach so your subscription login is used |
| `scoring` | The constants behind score and mastery |

Close the window and open the app again after editing it.

## Back up and reset

Everything personal is in `~/dsa-gym/gym/`. Each server start makes one local git commit of `gym/` if
anything changed. It never pushes.

- One problem: delete `gym/workspace/<id>/` to get the starter code back.
- Everything: move `gym/` away and run `npm run install-launcher` again for a fresh one.

## Without Claude

The judge never depends on Claude. With no internet or no usage left, every problem on disk still
runs and submits.

## Changing the app

Use a separate Claude Code session started in `~/dsa-gym` (not in `gym/`, which is the coach).

```bash
npm run build   # server + client (an open app picks the new build up by itself)
npm test        # judge, CLI, server, coach (with a stub), launcher; uses a throwaway gym folder
```

The design system is `app/design/DESIGN.md`.
