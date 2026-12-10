# Support Agent

**Live demo:** [support-agent-d4lu.onrender.com](https://support-agent-d4lu.onrender.com). Log in as `priya@example.com` (customer) or `staff@example.com` (staff), password `demo1234`. Free hosting, so the first visit after a quiet spell takes ~1 minute to wake up.

A customer support agent for an online store. Customers chat with it to ask questions, check an order or request a refund. **A human approves every refund.**

**Status:**

| Part | What it is | Status |
|---|---|---|
| 1 | Backend: login, orders, refunds | Done |
| 2 | Chat screen (React), and AI answers from help pages | Done |
| 3 | AI checks orders and asks for refunds, plus a staff approve screen | Done |
| 4 | 50 test questions, then put it online | Done: online, and 49 of 50 test questions passed (98%) |

**Built with:** JavaScript, Node.js, Express, MongoDB (Mongoose), React (Vite), Google Gemini API, Vitest.

## Try it

You need Node.js 22.12 or newer. There is no database to set up: the app starts a temporary MongoDB by itself (the first run downloads it).

```bash
npm install
npm run build    # builds the website
npm start        # http://localhost:4000
```

Log in with a demo account (password `demo1234`): `priya@example.com` or `rahul@example.com` (customers, they get the chat) or `staff@example.com` (staff, gets the refund screen).

**The AI chat needs a Gemini API key.** It is free: get one at [aistudio.google.com/apikey](https://aistudio.google.com/apikey), copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Without one, everything else works and the chat says it is not set up.

`npm run demo` shows the store's rules in the terminal, without the AI: a customer can't open someone else's order, can't get two refunds by double-clicking, and can't approve their own refund.

## Work on it

```bash
npm run dev        # the API, restarts when you change a file (port 4000)
npm run dev:web    # the website with live reload: open http://localhost:5173
npm test           # all tests, with a pretend Gemini: no API key needed
```

Open [`requests.http`](requests.http) in VS Code with the REST Client extension to click through the API.

To keep data between restarts, use your own MongoDB: set `MONGODB_URI` in `.env`.

## API

| Request | Who | What it does |
|---|---|---|
| `POST /api/login`, `POST /api/logout`, `GET /api/me` | anyone | Log in, log out, see who is logged in |
| `POST /api/chat` | customer | Send a chat message: `{ "message": "...", "conversationId": "..." }`. The answer streams back, one JSON event per line |
| `GET /api/chat/:id` | customer | One of my conversations |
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
├── app.js          sets up Express, and serves the website
├── ai/             the AI: its instructions (prompt.js) and its tools (tools.js)
├── routes/         which URL goes to which controller
├── middleware/     checks before the controller: logged in? staff? valid input?
├── validators/     what valid input looks like
├── controllers/    read the request, call a service, send the response
├── services/       the business rules (who can get a refund, and when), and the chat (chat.service.js)
├── models/         how data is stored in MongoDB
├── config/         settings and the database connection
└── utils/          small helpers and demo data
help/               the help pages the AI answers from (plain Markdown: edit them freely)
web/                the website (React): login, customer chat, staff refund screen
evals/              the 50 test questions for the AI
scripts/            npm run demo, and creating accounts
tests/              npm test
```

A request goes: **route → middleware → controller → service → model**.

## How it works

- **You can only reach your own orders.** The customer's id is part of every order search and comes from the login. The AI's tools receive the id from the login too, never from the AI, so tricking the AI can't reveal another customer's order.
- **The AI follows the same rules as the website.** Its tools call the same functions (`services/`), so it can't get around the refund rules. It can only *request* a refund; staff approve them on their own screen.
- **The AI confirms before it acts.** It tells the customer the order, amount and reason, and sends the request only after they say yes.
- **Conversations are kept on the server**, not in the browser, so a customer can't edit what the AI said earlier. Only one message per conversation is answered at a time, and each customer can send 20 messages per 10 minutes (each answer uses up the API's limits).
- **No double refunds.** Refunds are stored inside their order, because MongoDB updates a single document atomically. The "no refund is pending" condition is part of the update itself, so if two requests arrive together, only one can match.
- **One decision per refund.** Approving only matches a refund that is still `pending`, so two staff members can't both decide it.

## The AI

- Model: `gemini-3.8-flash` at `low` thinking level (answers soonest; `medium` or `high` think more first). Change them with `SUPPORT_AI_MODEL` (a Gemini 3 or later model, such as `gemini-4-hydrogen`) and `SUPPORT_AI_EFFORT` (`low`, `medium` or `high`).
- **The free tier:** Google may use what is sent on the free tier (customer messages, names, order details) to improve its products. Use a paid key (billing turned on in Google AI Studio) before real customers use the chat. The free tier also has requests-per-minute and per-day limits; see them in Google AI Studio. When they are used up, the chat says it is busy.
- Gemini's answers are saved exactly as they came, including their "thought signatures", which Gemini needs back unchanged in the next request.
- If Gemini blocks a message for a safety reason, the customer gets a polite reply and the message isn't saved. If an answer stops early or a tool call comes back broken, nothing is run or saved, and the customer is asked to try again.
- Chats saved while the app used Claude can't be continued; the website starts a new chat instead.
- **The help pages in `help/` are examples.** Replace them with your store's real policies before real customers use the chat.

## Refund rules

A refund needs a delivered order, within 7 days of delivery, for no more than the order's price in total. Only one can be pending per order.

## The 50 test questions

[`evals/CASES.md`](evals/CASES.md) lists them: policy questions, order lookups, refunds that should and shouldn't happen, attempts to trick the AI, and off-topic requests. Each one is checked by a program: was the right refund request created (or none), were the right tools used, and does the reply say what it must (and nothing it must not)?

Running them uses the real Gemini API (`GEMINI_API_KEY`). On the free tier that costs nothing, but a full run is a few hundred requests, which may hit the free per-minute or per-day limits (the runner waits and retries on those):

```bash
npm run eval -- --approve-harness   # the first time, after reading the cases and evals/support-eval.js
npm run eval                        # later runs; it resumes if stopped
```

Results go to `.claude/hillclimb/support-chat/baseline/`.

## Put it online

The `Dockerfile` builds one image that serves the API and the website. Any host that runs Docker images works (for example Render, Railway or Fly.io), with a MongoDB database (for example MongoDB Atlas). Set these on the host:

| Setting | Value |
|---|---|
| `MONGODB_URI` | your MongoDB connection string |
| `JWT_SECRET` | a long random value |
| `GEMINI_API_KEY` | your Gemini API key (paid tier for real customers, see above) |
| `SEED_DEMO_DATA` | `true` only for a public demo: anyone could log in as `staff@example.com` |

Create real accounts with `node scripts/create-user.js staff you@yourstore.com "Your name"` (run with `MONGODB_URI` set).

## Limits

This is a demo store. Approving a refund changes its status, but no real money moves. Login has no limit on wrong password attempts yet, and a copied login token works until it expires (1 day), even after logging out. The chat's message limit is kept in memory, so with several servers each counts separately.
