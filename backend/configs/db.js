const mongoose = require("mongoose");
const { appConfig } = require("./app.config");

// Transactions need a replica set (Atlas, or the local dev server from
// `npm run db:local`). On a standalone mongod the app still works: critical
// writes also use atomic conditional updates, and multi-document writes fall
// back to compensating rollbacks (see helpers/txn.js).
let supportsTransactions = false;

async function connectDb(uri = appConfig.mongoUri) {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    supportsTransactions = Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch {
    supportsTransactions = false;
  }
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  return mongoose.connection;
}

const hasTransactions = () => supportsTransactions;

module.exports = { connectDb, hasTransactions };
