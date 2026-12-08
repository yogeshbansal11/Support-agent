/**
 * npm run demo: shows everything the API can do, step by step, in the terminal.
 * Uses its own temporary database, so it never touches real data.
 */
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';
import { DEMO_PASSWORD, seed } from '../src/utils/seed.js';

const disconnect = await connectDatabase();
await seed();
const server = createApp().listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}/api`;

/** Logs in and returns a function that makes requests as that person. */
async function logIn(email) {
  const login = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
}

let step = 0;
const show = (what, answer) => console.log(`\n${++step}. ${what}\n   -> ${answer}`);
const refusal = ({ status, body }) =>
  body.error ? `Refused (${status}): ${body.error.message}` : `ALLOWED (${status}), which is wrong!`;

const priya = await logIn('priya@example.com');
const staff = await logIn('staff@example.com');

const { body: list } = await priya('GET', '/orders');
show('Priya opens her orders', list.orders.map((o) => `${o.orderNumber} (${o.status}, Rs ${o.totalPaise / 100})`).join(', '));
show("Priya tries to open Rahul's order A1004", refusal(await priya('GET', '/orders/A1004')));

const ask = { amountPaise: 50000, reason: 'Socks are the wrong size' };
const { body: asked } = await priya('POST', '/orders/A1001/refunds', ask);
const id = asked.refund.id;
show('Priya asks for Rs 500 back on A1001', `The refund is ${asked.refund.status}`);
show('She clicks the button again by mistake', refusal(await priya('POST', '/orders/A1001/refunds', ask)));
show('She asks for a refund on A1003, delivered 30 days ago', refusal(await priya('POST', '/orders/A1003/refunds', { reason: 'Changed my mind' })));
show('She tries to approve her own refund', refusal(await priya('POST', `/staff/refunds/${id}/approve`)));

const { body: approved } = await staff('POST', `/staff/refunds/${id}/approve`, { note: 'Wrong size sent' });
show('Staff approve it', `The refund is ${approved.refund.status}`);
show('Staff then try to reject that same refund', refusal(await staff('POST', `/staff/refunds/${id}/reject`)));
show('Priya now asks for Rs 1,499 (the full order) on A1001', refusal(await priya('POST', '/orders/A1001/refunds', { amountPaise: 149900, reason: 'Want everything back' })));

console.log();
server.closeAllConnections();
server.close();
await disconnect();
