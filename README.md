# Even

Split a trip's costs with friends. Open a link, add what you paid, see who pays whom. No sign-up.

**Status:** works locally, not deployed yet.

## Features

- Create a trip for 2 to 30 people and share its link
- Add, edit and delete expenses, split between any of those people
- See who pays whom, and mark payments as paid
- A failed save keeps what you typed, and retrying does not add it twice
- Adapts from small phones to desktops, in light and dark

Anyone with a trip's link can view and change that trip, so only share it with the group.

## Stack

Svelte 5 and Vite, Hono on Cloudflare Workers, D1 (SQLite), TypeScript 7, Bun.

## Run it locally

You need [Bun](https://bun.sh). No Cloudflare account is needed for local use.

```sh
bun install
bun run build      # once: the API server expects dist/ to exist
bun run db:local   # once: creates the tables in a local database
```

Then, in two terminals:

```sh
bun run dev:api    # API on http://localhost:8787
bun run dev        # app on http://localhost:5173
```

## Scripts

| Command | What it does |
|---|---|
| `bun run check` | Type-checks everything |
| `bun run test` | Runs the tests |
| `bun run build` | Builds the app into `dist/` |
| `bun run types` | Regenerates Worker types after editing `wrangler.jsonc` |
| `bun run deploy` | Builds and deploys (needs the setup below) |

## Deploying

1. `bunx wrangler login`
2. `bunx wrangler d1 create even`, then put the ID it prints in `wrangler.jsonc`
3. `bunx wrangler d1 execute even --remote --file=schema.sql`
4. `bun run deploy`

There is no limit yet on how often trips can be created, so add one before sharing a public link widely.

## Layout

```
src/App.svelte   picks the start or trip screen
src/lib/         screens, settle-up logic, money parsing, shared types
worker/index.ts  the API
schema.sql       database tables
test/            API tests, run on an in-memory SQLite
```

## API

| Route | Purpose |
|---|---|
| `POST /api/trips` | Create a trip |
| `GET /api/trips/:id` | Trip with people, expenses and payments |
| `PUT`, `DELETE /api/trips/:id/expenses/:expenseId` | Save or remove an expense |
| `PUT`, `DELETE /api/trips/:id/payments/:paymentId` | Save or remove a payment |

`PUT` takes a UUID made by the client, so it both creates and edits. Money is always whole paise.

## Contributing

`main` is protected. Work on a branch and open a pull request. CI must pass, and merges are squashed.
