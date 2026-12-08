import bcrypt from 'bcryptjs';
import { Order } from '../models/order.model.js';
import { User } from '../models/user.model.js';

/** Every demo account uses this password. */
export const DEMO_PASSWORD = 'demo1234';

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

/** Fills an EMPTY database with a demo store. Does nothing if there are already users. */
export async function seed() {
  if (await User.exists({})) return;

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const [priya, rahul] = await User.create([
    { email: 'priya@example.com', name: 'Priya', role: 'customer', passwordHash },
    { email: 'rahul@example.com', name: 'Rahul', role: 'customer', passwordHash },
    { email: 'staff@example.com', name: 'Support Staff', role: 'staff', passwordHash },
  ]);

  await Order.create([
    // Priya: one order she can refund, one on the way, one too old to refund.
    {
      orderNumber: 'A1001', customer: priya, status: 'delivered', totalPaise: 149900, trackingCode: 'TRK1001',
      placedAt: daysAgo(6), deliveredAt: daysAgo(2),
      items: [
        { name: 'Cotton kurta', quantity: 1, pricePaise: 99900 },
        { name: 'Socks (pack of 5)', quantity: 2, pricePaise: 25000 },
      ],
    },
    {
      orderNumber: 'A1002', customer: priya, status: 'shipped', totalPaise: 259900, trackingCode: 'TRK1002',
      placedAt: daysAgo(2),
      items: [{ name: 'Running shoes', quantity: 1, pricePaise: 259900 }],
    },
    {
      orderNumber: 'A1003', customer: priya, status: 'delivered', totalPaise: 179900, trackingCode: 'TRK1003',
      placedAt: daysAgo(35), deliveredAt: daysAgo(30),
      items: [{ name: 'Backpack', quantity: 1, pricePaise: 179900 }],
    },
    // Rahul
    {
      orderNumber: 'A1004', customer: rahul, status: 'delivered', totalPaise: 249900, trackingCode: 'TRK1004',
      placedAt: daysAgo(4), deliveredAt: daysAgo(1),
      items: [{ name: 'Wireless earbuds', quantity: 1, pricePaise: 249900 }],
    },
    {
      orderNumber: 'A1005', customer: rahul, status: 'placed', totalPaise: 49900,
      placedAt: daysAgo(0),
      items: [{ name: 'Phone case', quantity: 1, pricePaise: 49900 }],
    },
  ]);
}
