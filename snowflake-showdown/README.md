# ❄ Snowflake Showdown

A Christmas party game where the **rarest right answer wins**. One big screen hosts; everyone plays on their phone.

## How it plays
- Each round asks something like *"Name a Christmas movie."*
- A correct answer nobody else gave is a **Snowflake**: 1,000 points. Answers that match someone else's split the points (2 people → 500 each, 3 → 330…).
- Every question has real, checkable answers. Answers on the built-in list score instantly (typos and alternate spellings are forgiven).
- Anything **not** on the list is checked by AI (Claude) the moment it's submitted (about 3–4 seconds). A wrong answer bounces back with the reason, and the player can try again while time is left. Claude also groups different spellings of the same thing and shows a short reason on the reveal screen.
- **Depth bonus:** Claude rates how common each correct answer is among Americans, from 🎄 Classic (what most people say first) to ❄️ One in a Snowstorm. Deeper cuts earn up to 500 extra points (Classic +0, Popular +100, Clever +200, Deep cut +350, One in a Snowstorm +500), even if nobody else in the room happened to match them. Built-in answers are rated ahead of time in `tiers.json`; anything else is rated by Claude while it checks the answer.
- **Speed bonus:** a correct answer also earns up to 500 extra points, depending on how much time was left when it was submitted (a wrong first try doesn't hurt, but the clock keeps running). Change `SPEED_BONUS` in `server.js` to adjust it, or set it to 0 to turn it off.
- **No repeats:** playing again, or opening a new room from the same browser, skips questions already shown. The lobby says how many new ones are left. Once they run out, the ones played longest ago come back first.
- On the reveal screen, the host can still **click any answer to accept or reject it** and overrule the list or the AI.

## Run it
```bash
cd snowflake-showdown
npm install   # first time only
npm start
```
- Big screen: open `http://localhost:3100/host` and click **Host a game**.
- Phones: scan the QR code, or go to the address shown on the host screen and enter the room code.
  Phones must be on the same Wi-Fi as the host computer (or deploy it, below).

### Turn on AI answer checking
AI checking needs Claude API access (a Claude Console account, separate from claude.ai). Before `npm start`, either sign in with `ant auth login`, or put an API key (from platform.claude.com/settings/keys) in a file named `.env` in this folder:
```
ANTHROPIC_API_KEY=sk-ant-...
```
`.env` is git-ignored, so the key won't be committed. Restart the server after adding it.
The host lobby shows whether AI checking is on. Without it, the game still works: only list answers count automatically, and the host decides the rest.
Each round makes one small request (Claude Opus 5.5, low effort), costing a few cents at most, and only for answers that aren't on the list. Set `SNOWFLAKE_AI=off` to disable it.

## Deploy for remote or hybrid teams
Any Node host works. On Render: New → Web Service → this repo, **Root directory** `snowflake-showdown`,
build `npm install`, start `npm start`, and add an `ANTHROPIC_API_KEY` environment variable. Games live in memory, so a restart ends any game in progress.

## Edit the questions
`questions.js`. Add `{ prompt, answers: ["Label|alias|alias", ...] }`. The list doesn't need to be complete (AI covers the rest), but the more common answers it has, the faster and cheaper each round is.
After editing questions, run `npm run rate` to rate any new answers (it only rates what's missing; this needs AI access), then `npm test`. The tests fail if an answer has no rating.
