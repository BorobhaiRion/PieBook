# Working on PieBook

Only the owner can change `test` and `main`. Everyone else sends a pull request from their own copy, and it waits for approval.

| Branch | What it is |
|---|---|
| Your own | Where you work, in your fork |
| `test` | Where approved changes are tried out, on a separate test address |
| `main` | The live site. Only the owner moves changes here from `test` |

## Sending a change

1. Press **Fork** on GitHub, then clone your fork.
2. Start from the test branch: `git switch test`, then `git switch -c short-name`
3. Make one change at a time, and run the checks below.
4. Push to your fork and open a pull request to `test`, not `main`. Say what changes for readers, and add a picture if it can be seen.
5. The owner reads it, asks for changes or merges it into `test`, tries it there, and later moves it to `main`.

## Checks

```sh
cd web && npm ci && npm run lint && npm test
cd worker && python -m unittest discover -s tests
cd tools/local-backend && npm ci && npm test && npm run smoke
```

They need no keys: the tests bring their own database and a stand-in for the AI. The [readme](readme.md) says how to run the site on your computer.

## Rules

- Never commit keys, passwords or `.env` files. You don't need the live ones, so please don't ask for them.
- A database change is a new, numbered file in `supabase/migrations` that is safe to run twice. Never edit an old one. The owner runs it.
- Nothing may be published without a moderator's or admin's approval. A test guards this.
- Stay inside the free plans, and use only data and packages that are free to reuse.
- Update the readme or `docs/` when something works differently.

By sending a change you agree that it is published under this repository's [license](LICENSE).
