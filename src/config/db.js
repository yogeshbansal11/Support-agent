import mongoose from 'mongoose';
import { Order } from '../models/order.model.js';
import { User } from '../models/user.model.js';

/**
 * Connects to MongoDB. Returns a function that disconnects.
 * No uri? Then it starts a temporary MongoDB in memory, so there is nothing to set up.
 */
export async function connectDatabase(uri) {
  let memoryServer;
  if (!uri) {
    console.log('Starting a temporary MongoDB (the first time, it downloads MongoDB, so please wait)...');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    try {
      memoryServer = await MongoMemoryServer.create();
    } catch (err) {
      throw new Error('Could not start the temporary MongoDB. Check your internet, or set MONGODB_URI in .env', { cause: err });
    }
    uri = memoryServer.getUri('support_agent');
  }

  await mongoose.connect(uri);
  await Promise.all([User.init(), Order.init()]); // wait until the indexes are ready

  return async function disconnect() {
    await mongoose.disconnect();
    await memoryServer?.stop();
  };
}
