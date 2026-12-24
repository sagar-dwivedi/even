# Even

**Split a trip's costs with friends and see who pays whom.** No app to install and no sign-up.

You know the end of a trip: one person paid for the hotel, another for the cabs, someone skipped dinner, and nobody remembers who owes what. Even keeps the count. Share one link in the group chat, everyone adds what they paid, and it works out the payments.

**Try it: [even.sagar-dw20.workers.dev](https://even.sagar-dw20.workers.dev)**

<p>
  <img src="docs/start.png" width="240" alt="Creating a trip: its name and who is coming">
  <img src="docs/trip.png" width="240" alt="A trip showing who pays whom and the list of expenses">
  <img src="docs/add-expense.png" width="240" alt="Adding an expense: amount, payer and who shares it">
</p>

## How it works

1. **Create a trip.** Name it and add who's coming (2 to 30 people).
2. **Share the link.** Anyone with it can open the trip.
3. **Add expenses.** Amount, what it was for, who paid and who shares it.
4. **Settle up.** Even shows who pays whom. Mark each payment as paid.

For example, Asha pays ₹900 for dinner for Asha, Ravi and Meera. Even shows:

- Ravi pays Asha ₹300
- Meera pays Asha ₹300

## What you get

- **Fair splits:** share an expense with only the people who joined in.
- **Late joiners:** add someone to a trip at any time.
- **Clear balances:** see what each person paid, owes or gets back.
- **Your recent trips:** trips you've opened are listed on the start screen of that device.
- **Exact amounts:** totals add up to the last paisa.
- **Easy fixes:** edit any expense, or delete it and undo.
- **Patchy signal is fine:** if a save fails, what you typed stays, and retrying won't add it twice.
- **Any screen:** phones, foldables, tablets and computers, in light or dark.

## Good to know

- Anyone with a trip's link can see and change that trip, so share it only with your group.
- Amounts are in Indian rupees.
- Even keeps track of payments. It doesn't move money: pay each other however you like.
- It needs a connection to save.

## For developers

Built with Svelte, Hono on Cloudflare Workers, D1, TypeScript and [Bun](https://bun.sh).

```sh
bun install
bun run build      # once
bun run db:local   # once
bun run dev:api    # first terminal
bun run dev        # second terminal, then open http://localhost:5173
```

Before opening a pull request, run `bun run check` and `bun run test`.
