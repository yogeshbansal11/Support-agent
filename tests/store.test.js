import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';
import { Order } from '../src/models/order.model.js';
import { User } from '../src/models/user.model.js';
import { beforeEverySave, logIn, resetData, wait } from './helpers.js';

const app = createApp();
let disconnect;

beforeAll(async () => {
  disconnect = await connectDatabase(); // always the temporary database, never real data
});
beforeEach(resetData);
afterEach(() => vi.restoreAllMocks());
afterAll(() => disconnect());

const errorCode = (res) => res.body.error?.code;

describe('Login', () => {
  it('rejects a wrong password and an unknown email in the same way', async () => {
    const wrongPassword = await request(app).post('/api/login').send({ email: 'priya@example.com', password: 'nope' });
    const unknownEmail = await request(app).post('/api/login').send({ email: 'nobody@example.com', password: 'nope' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('checks a password even for an unknown email, so both answers take as long', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');
    await request(app).post('/api/login').send({ email: 'nobody@example.com', password: 'nope' }).expect(401);
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it('finds an account whatever the case of its email', async () => {
    const passwordHash = await bcrypt.hash('secret123', 4);
    await User.create({ email: ' Asha@Example.COM ', name: 'Asha', role: 'customer', passwordHash });
    await request(app).post('/api/login').send({ email: 'ASHA@example.com', password: 'secret123' }).expect(200);
  });

  it('never sends the password hash back', async () => {
    const res = await request(app).post('/api/login').send({ email: 'priya@example.com', password: 'demo1234' });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.user).sort()).toEqual(['email', 'id', 'name', 'role']);
  });

  it.each([
    ['in the email', { email: { $gt: '' }, password: 'demo1234' }],
    ['in the password', { email: 'priya@example.com', password: { $gt: '' } }],
  ])('is not fooled by a MongoDB command %s', async (_name, body) => {
    const res = await request(app).post('/api/login').send(body);
    expect(res.status).toBe(400);
  });

  it('blocks people who are not logged in', async () => {
    for (const path of ['/api/me', '/api/orders', '/api/orders/A1001', '/api/refunds', '/api/staff/refunds']) {
      const res = await request(app).get(path);
      expect([path, res.status]).toEqual([path, 401]);
    }
    await request(app).post('/api/orders/A1001/refunds').send({ reason: 'Wrong size' }).expect(401);
  });

  it('does not accept a fake token', async () => {
    const priya = await logIn(app, 'priya');
    const { id } = (await priya.get('/api/me')).body.user;
    const fake = jwt.sign({ userId: id }, 'a guessed secret');
    const unsigned = jwt.sign({ userId: id }, '', { algorithm: 'none' });
    for (const token of [fake, unsigned, 'nonsense']) {
      await request(app).get('/api/me').set('Cookie', `token=${token}`).expect(401);
    }
  });

  it('logging out removes the cookie', async () => {
    const priya = await logIn(app, 'priya');
    await priya.get('/api/me').expect(200);
    await priya.post('/api/logout').expect(204);
    await priya.get('/api/me').expect(401);
  });
});

describe('Orders', () => {
  it('shows customers only their own orders, newest first', async () => {
    const priya = await logIn(app, 'priya');
    const res = await priya.get('/api/orders').expect(200);
    expect(res.body.orders.map((o) => o.orderNumber)).toEqual(['A1002', 'A1001', 'A1003']);
  });

  it('shows one order with its items', async () => {
    const priya = await logIn(app, 'priya');
    const { order } = (await priya.get('/api/orders/A1001').expect(200)).body;
    expect(order).toMatchObject({ status: 'delivered', totalPaise: 149900, trackingCode: 'TRK1001' });
    expect(order.items).toEqual([
      { name: 'Cotton kurta', quantity: 1, pricePaise: 99900 },
      { name: 'Socks (pack of 5)', quantity: 2, pricePaise: 25000 },
    ]);
  });

  it("someone else's order looks exactly like an order that doesn't exist", async () => {
    const priya = await logIn(app, 'priya');
    expect(errorCode(await priya.get('/api/orders/A1004').expect(404))).toBe('order_not_found');
    expect(errorCode(await priya.get('/api/orders/A9999').expect(404))).toBe('order_not_found');
  });
});

describe('Asking for a refund', () => {
  const ask = (agent, orderNumber, body = { reason: 'Wrong size' }) =>
    agent.post(`/api/orders/${orderNumber}/refunds`).send(body);

  it('creates a pending request for the whole order by default', async () => {
    const res = await ask(await logIn(app, 'priya'), 'A1001').expect(201);
    expect(res.body.refund).toMatchObject({ orderNumber: 'A1001', amountPaise: 149900, status: 'pending' });
  });

  it.each([
    ['an order that is still on the way', 'A1002', 'not_delivered', 422],
    ['an order delivered more than 7 days ago', 'A1003', 'return_window_closed', 422],
    ["someone else's order", 'A1004', 'order_not_found', 404],
  ])('refuses %s', async (_name, orderNumber, code, status) => {
    const res = await ask(await logIn(app, 'priya'), orderNumber).expect(status);
    expect(errorCode(res)).toBe(code);
  });

  it('refuses more than the order cost', async () => {
    const res = await ask(await logIn(app, 'priya'), 'A1001', { amountPaise: 149901, reason: 'Wrong size' }).expect(422);
    expect(errorCode(res)).toBe('amount_too_high');
  });

  it.each([
    ['no reason', {}],
    ['a negative amount', { amountPaise: -100, reason: 'Wrong size' }],
    ['a zero amount', { amountPaise: 0, reason: 'Wrong size' }],
    ['half a paisa', { amountPaise: 0.5, reason: 'Wrong size' }],
    ['a text amount', { amountPaise: '500', reason: 'Wrong size' }],
  ])('refuses bad input: %s', async (_name, body) => {
    const res = await ask(await logIn(app, 'priya'), 'A1001', body).expect(400);
    expect(errorCode(res)).toBe('invalid_input');
  });

  it('accepts exactly one of 10 requests sent at the same moment', async () => {
    const priya = await logIn(app, 'priya');
    beforeEverySave(() => wait(200)); // all 10 pass the checks before the first one saves
    const results = await Promise.all(
      Array.from({ length: 10 }, () => ask(priya, 'A1001', { amountPaise: 10000, reason: 'Wrong size' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, ...Array(9).fill(409)]);
    const refused = results.filter((r) => r.status === 409);
    expect(refused.map(errorCode)).toEqual(Array(9).fill('refund_already_pending'));
    const order = await Order.findOne({ orderNumber: 'A1001' });
    expect(order.refunds).toHaveLength(1);
  });

  it('is refused if another refund was approved between the check and the save', async () => {
    const priya = await logIn(app, 'priya');
    beforeEverySave(() => Order.updateOne({ orderNumber: 'A1001' }, { refundedPaise: 149900 }));
    const res = await ask(priya, 'A1001').expect(409);
    expect(errorCode(res)).toBe('order_changed'); // not "already pending": nothing is pending
  });

  it('refuses a delivered order with no delivery date, instead of skipping the 7-day check', async () => {
    await Order.updateOne({ orderNumber: 'A1001' }, { $unset: { deliveredAt: 1 } });
    const res = await ask(await logIn(app, 'priya'), 'A1001').expect(422);
    expect(errorCode(res)).toBe('delivery_date_unknown');
  });

  it('never refunds more than the order cost in total', async () => {
    const priya = await logIn(app, 'priya');
    const staff = await logIn(app, 'staff');
    const first = await ask(priya, 'A1001', { amountPaise: 100000, reason: 'Wrong size' }).expect(201);
    await staff.post(`/api/staff/refunds/${first.body.refund.id}/approve`).expect(200);

    const tooMuch = await ask(priya, 'A1001', { amountPaise: 50000, reason: 'Wrong size' }).expect(422);
    expect(errorCode(tooMuch)).toBe('amount_too_high');

    const rest = await ask(priya, 'A1001').expect(201); // asks for whatever is left
    expect(rest.body.refund.amountPaise).toBe(49900);
    await staff.post(`/api/staff/refunds/${rest.body.refund.id}/approve`).expect(200);

    expect(errorCode(await ask(priya, 'A1001').expect(422))).toBe('already_refunded');
  });

  it('can be asked again after a rejection', async () => {
    const priya = await logIn(app, 'priya');
    const staff = await logIn(app, 'staff');
    const first = await ask(priya, 'A1001').expect(201);
    await staff.post(`/api/staff/refunds/${first.body.refund.id}/reject`).send({ note: 'Please send a photo' }).expect(200);
    await ask(priya, 'A1001', { reason: 'Here is the photo' }).expect(201);

    const mine = await priya.get('/api/refunds').expect(200);
    expect(mine.body.refunds.map((r) => r.status)).toEqual(['pending', 'rejected']);
    const rahul = await logIn(app, 'rahul');
    expect((await rahul.get('/api/refunds')).body.refunds).toEqual([]);
  });
});

describe('Approving a refund', () => {
  async function pendingRefund() {
    const priya = await logIn(app, 'priya');
    const res = await priya.post('/api/orders/A1001/refunds').send({ reason: 'Wrong size' }).expect(201);
    return { priya, id: res.body.refund.id };
  }

  it('customers cannot see the staff list, approve or reject', async () => {
    const { priya, id } = await pendingRefund();
    await priya.get('/api/staff/refunds').expect(403);
    await priya.post(`/api/staff/refunds/${id}/approve`).expect(403);
    await priya.post(`/api/staff/refunds/${id}/reject`).expect(403);
    const order = await Order.findOne({ orderNumber: 'A1001' });
    expect(order.refunds[0].status).toBe('pending');
  });

  it('staff see who is asking, and the decision is saved', async () => {
    const { id } = await pendingRefund();
    const staff = await logIn(app, 'staff');
    const list = await staff.get('/api/staff/refunds').expect(200);
    expect(list.body.refunds).toMatchObject([{ id, customerName: 'Priya', orderNumber: 'A1001' }]);

    await staff.post(`/api/staff/refunds/${id}/approve`).send({ note: 'OK' }).expect(200);
    const order = await Order.findOne({ orderNumber: 'A1001' }).populate('refunds.decidedBy');
    expect(order.refundedPaise).toBe(149900);
    expect(order.refunds[0]).toMatchObject({ status: 'approved', decisionNote: 'OK' });
    expect(order.refunds[0].decidedBy.email).toBe('staff@example.com');
    expect((await staff.get('/api/staff/refunds')).body.refunds).toEqual([]);
  });

  it('still lists a refund whose customer account was deleted', async () => {
    const { id } = await pendingRefund();
    await User.deleteOne({ email: 'priya@example.com' });
    const staff = await logIn(app, 'staff');
    const list = await staff.get('/api/staff/refunds').expect(200);
    expect(list.body.refunds).toMatchObject([{ id, customerName: null }]);
  });

  it('a rejected refund gives no money back', async () => {
    const { id } = await pendingRefund();
    const staff = await logIn(app, 'staff');
    await staff.post(`/api/staff/refunds/${id}/reject`).expect(200);
    expect((await Order.findOne({ orderNumber: 'A1001' })).refundedPaise).toBe(0);
  });

  it('counts the money only once when two staff members approve at the same moment', async () => {
    const { id } = await pendingRefund();
    const staff = await logIn(app, 'staff');
    beforeEverySave(() => wait(200));
    const results = await Promise.all([
      staff.post(`/api/staff/refunds/${id}/approve`),
      staff.post(`/api/staff/refunds/${id}/approve`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await Order.findOne({ orderNumber: 'A1001' })).refundedPaise).toBe(149900);
  });

  it('decides the right refund when the order has an older one', async () => {
    const { priya, id: first } = await pendingRefund();
    const staff = await logIn(app, 'staff');
    await staff.post(`/api/staff/refunds/${first}/reject`).expect(200);
    const second = await priya.post('/api/orders/A1001/refunds').send({ reason: 'Trying again' }).expect(201);
    await staff.post(`/api/staff/refunds/${first}/approve`).expect(409); // the old one stays rejected
    await staff.post(`/api/staff/refunds/${second.body.refund.id}/approve`).expect(200);
    const order = await Order.findOne({ orderNumber: 'A1001' });
    expect(order.refunds.map((r) => r.status)).toEqual(['rejected', 'approved']);
  });

  it('gives a clean error for a refund that does not exist', async () => {
    const staff = await logIn(app, 'staff');
    await staff.post('/api/staff/refunds/aaaaaaaaaaaaaaaaaaaaaaaa/approve').expect(404);
    await staff.post('/api/staff/refunds/abc/approve').expect(400);
  });
});

describe('Errors', () => {
  it('answers JSON for unknown routes and broken JSON', async () => {
    expect(errorCode(await request(app).get('/api/nothing').expect(404))).toBe('route_not_found');
    const broken = await request(app).post('/api/login').set('Content-Type', 'application/json').send('{oops');
    expect(broken.status).toBe(400);
    expect(errorCode(broken)).toBe('bad_request');
  });
});
