# Contributing

1. Fork the repo, make a branch, and change the code in `app/`.
2. Run `npm test` in `app/` and add a test for what you changed.
3. Open a pull request against `main`.

## AI tools

You can use Claude or any other AI tool. Please do not credit it as a co-author (`Co-Authored-By: Claude ...`): GitHub then
lists it as a contributor. A check on each pull request looks for that line and replies with the commands that remove it.

Claude Code started inside this repo adds no such line, because `.claude/settings.json` switches it off. To switch it off in all
your projects, put this in `~/.claude/settings.json`:

```json
{ "attribution": { "commit": "", "pr": "" } }
```
