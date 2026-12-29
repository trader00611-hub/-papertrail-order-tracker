import { loadSampleOrdersFromFile, openDatabase, seedOrders } from './db.ts';

const reset = process.argv.includes('--reset');
const db = openDatabase();
const sampleOrders = loadSampleOrdersFromFile();
const result = seedOrders(db, sampleOrders, { reset });

console.log(
  `Seed complete (${reset ? 'reset' : 'idempotent'}): ${result.inserted} inserted, ${result.skipped} skipped.`,
);
db.close();
