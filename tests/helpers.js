import request from 'supertest';
import { vi } from 'vitest';
import { Order } from '../src/models/order.model.js';
import { User } from '../src/models/user.model.js';
import { DEMO_PASSWORD, seed } from '../src/utils/seed.js';

/** Back to the demo data (see src/utils/seed.js), so every test starts the same way. */
export async function resetData() {
  await Promise.all([User.deleteMany({}), Order.deleteMany({})]);
  await seed();
}

/** Logs in as 'priya', 'rahul' or 'staff'. The returned agent remembers the cookie. */
export async function logIn(app, name) {
  const agent = request.agent(app);
  await agent.post('/api/login').send({ email: `${name}@example.com`, password: DEMO_PASSWORD }).expect(200);
  return agent;
}

/**
 * Runs `action` just before every save (findOneAndUpdate). Tests use it to make requests overlap.
 * Without it, each request can finish before the next one starts, and a test that sends 10 requests
 * "at the same moment" would pass even if the code had no protection at all.
 */
export function beforeEverySave(action) {
  const realSave = Order.findOneAndUpdate.bind(Order);
  vi.spyOn(Order, 'findOneAndUpdate').mockImplementation(async (...args) => {
    await action();
    return realSave(...args);
  });
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
