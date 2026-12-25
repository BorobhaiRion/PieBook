# Contributing to PieBook

Thank you for helping. Anyone can send a change: code, a fix to the writing, a new data source or a better figure.

**Every change waits for the owner, [@BorobhaiRion](https://github.com/BorobhaiRion).** Nobody else can merge, and nothing reaches the live site without their approval. Sending a pull request doesn't mean it will be accepted.

## How a change goes live

| Step | Where | Who |
|---|---|---|
| 1. You make the change | A branch in your own fork | You |
| 2. You open a pull request to `test` | This repository | You |
| 3. It is read, and merged if it fits | `test` | Owner only |
| 4. It is tried out, then moved to the live site | `main` | Owner only |

Pull requests go to `test`, never to `main`.

## Before you start

- **Something small,** such as a typo or a clear bug: send the pull request.
- **Something bigger,** such as a new feature, page, data source or package: [open an issue](https://github.com/BorobhaiRion/PieBook/issues) first and wait for a yes, so your work isn't wasted.
- **Reporting a bug:** say what you did, what you expected and what happened, with the page address and a picture if you can.
- **A security problem:** don't put the details in a public issue or pull request. Send a message to [@piebooknews](https://www.instagram.com/piebooknews/) on Instagram asking for a private way to report it.

## 1. Get the code

You need Git, [Node](https://nodejs.org) 24 or newer and [Python](https://www.python.org) 3.13 or newer. You don't need any keys.

Press **Fork** at the top of the GitHub page. Then, with your own GitHub name in the first line:

```sh
git clone https://github.com/YOUR-NAME/PieBook.git
cd PieBook
git remote add upstream https://github.com/BorobhaiRion/PieBook.git
git fetch upstream
git switch -c my-change upstream/test
```

Give the branch a short name that says what it does, such as `fix-search-button`.

## 2. Run it on your computer

```sh
npm install --prefix web
npm install --prefix tools/local-backend
npm run dev --prefix tools/local-backend
```

Open http://localhost:3000. The first account you create there becomes the admin of your own copy. It has its own database, so you can't harm the live site.

| Folder | What is in it |
|---|---|
| `web` | The website |
| `worker` | The reporter that collects numbers and writes drafts |
| `supabase/migrations` | The database and its rules |
| `tools/local-backend` | The stand-in database and its tests |
| `mobile` | The phone app |

The [readme](readme.md), [architecture](docs/architecture.md), [design guide](docs/design.md) and [sources](docs/sources.md) explain the rest.

## 3. Make the change

- **One change per pull request.** Leave unrelated code alone.
- **Never commit keys, passwords or `.env` files.** You don't need the live ones, so please don't ask for them.
- **Approval stays.** No story or column may be published without a moderator or an admin. A test guards this.
- **It must stay free to run.** No paid services, and only packages and data whose terms allow this use. A new source also goes in `docs/sources.md`, with its licence.
- **Every figure names its source,** and its words must match its numbers.
- **Database changes** are a new, numbered file in `supabase/migrations` that is safe to run twice. Never edit an old one. The owner runs it on the live database.
- **Looks:** follow the design guide, and check both phone and desktop.
- **Tests and docs:** add a test for new behaviour, and update the readme or `docs/` when something works differently.
- **AI tools are welcome,** but read and understand what you send. You are responsible for it.

## 4. Check it

From the main folder, one line at a time:

```sh
npm run lint --prefix web
npm test --prefix web
npm test --prefix tools/local-backend
npm run smoke --prefix tools/local-backend
```

Then the reporter:

```sh
cd worker
python -m unittest discover -s tests
```

If you changed the phone app, also run `npm install` and `npm run typecheck` in `mobile`.

## 5. Send it

```sh
git add the-files-you-changed
git commit -m "Say what changed, in a few words"
git push -u origin my-change
```

Open your fork on GitHub and press **Compare & pull request**. **Change the base branch from `main` to `test`.** Then write:

- what changes for readers, and why
- how you checked it
- a picture, if the change can be seen
- the issue it answers, if there is one

## What happens next

- GitHub's checks start only after the owner allows them, so "waiting for approval" is normal.
- The owner may ask for changes. Push them to the same branch and the pull request updates itself.
- If `test` has moved on, run `git fetch upstream` and `git merge upstream/test`, then push again.
- An accepted change is tried on `test` first, so it can take a while to reach the live site.
- A change can be turned down even when the code is good, if it doesn't fit PieBook.

Please be kind and stick to the work. The owner may close or remove anything abusive.

## License of your work

PieBook is source-available under the [PolyForm Noncommercial License](LICENSE): free to use, change and share, but not commercially without the owner's permission.

By sending a change, you confirm that you made it or have the right to share it. You keep the copyright. You also give the owner permanent, free permission to use, change, share and relicense it as part of PieBook, including commercially.
