# Support Agent

A customer support agent for an online store. Customers will chat with it to ask questions, check an order or request a refund. **A human approves every refund.**

**Status:** the store's backend works (login, orders, refunds, staff approval). The AI chat is not built yet.

**Built with:** JavaScript, Node.js, Express, MongoDB (Mongoose), Vitest.

## Try it

You need Node.js 22.12 or newer. There is no database to set up: the app starts a temporary MongoDB by itself (the first run downloads it).

```bash
npm install
npm run demo
```

The demo shows each rule in the terminal: a customer can't open someone else's order, can't get two refunds by double-clicking, and can't approve their own refund.

## Run the API

```bash
npm run dev      # http://localhost:4000
npm test
```

Open [`requests.http`](requests.http) in VS Code with the REST Client extension and click through the requests. Demo accounts (password `demo1234`): `priya@example.com`, `rahul@example.com`, `staff@example.com`.

To keep data between restarts, use your own MongoDB: copy `.env.example` to `.env` and set `MONGODB_URI`.

## API

| Request | Who | What it does |
|---|---|---|
| `POST /api/login`, `POST /api/logout`, `GET /api/me` | anyone | Log in, log out, see who is logged in |
| `GET /api/orders` | customer | My orders |
| `GET /api/orders/:orderNumber` | customer | One of my orders |
| `POST /api/orders/:orderNumber/refunds` | customer | Request a refund: `{ "reason": "...", "amountPaise": 50000 }` |
| `GET /api/refunds` | customer | My refunds |
| `GET /api/staff/refunds` | staff | Refunds waiting for a decision |
| `POST /api/staff/refunds/:id/approve` or `/reject` | staff | Decide one: `{ "note": "..." }` |

Money is in paise: `50000` is Rs 500.

## Folder structure

```
src/
├── server.js       starts the app
├── app.js          sets up Express
├── routes/         which URL goes to which controller
├── middleware/     checks before the controller: logged in? staff? valid input?
├── validators/     what valid input looks like
├── controllers/    read the request, call a service, send the response
├── services/       the business rules (who can get a refund, and when)
├── models/         how data is stored in MongoDB
├── config/         settings and the database connection
└── utils/          small helpers and demo data
scripts/demo.js     npm run demo
tests/              npm test
```

A request goes: **route → middleware → controller → service → model**.

## How it works

- **You can only reach your own orders.** The customer's id is part of every order search and comes from the login. The AI will use these same functions, so tricking it can't reveal another customer's order.
- **No double refunds.** Refunds are stored inside their order, because MongoDB updates a single document atomically. The "no refund is pending" condition is part of the update itself, so if two requests arrive together, only one can match.
- **One decision per refund.** Approving only matches a refund that is still `pending`, so two staff members can't both decide it.

## Refund rules

A refund needs a delivered order, within 7 days of delivery, for no more than the order's price in total. Only one can be pending per order.

## Limits

This is a demo store. Approving a refund changes its status, but no real money moves. Login has no limit on wrong password attempts yet, and a copied login token works until it expires (1 day), even after logging out.
