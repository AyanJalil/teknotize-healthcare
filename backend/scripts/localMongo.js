// npm run db:local — a MongoDB for development without installing anything.
// Downloads the mongod binary once (mongodb-memory-server), runs it as a
// single-node replica set (so transactions work) and keeps the data in
// backend/.mongo-data between runs. Leave it running; start the API in
// another terminal with MONGODB_URI=mongodb://127.0.0.1:27017/teknotize_hms?replicaSet=rs0
const path = require("path");
const fs = require("fs");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const port = Number(process.env.LOCAL_MONGO_PORT || 27017);
const dbPath = path.join(__dirname, "..", ".mongo-data");
fs.mkdirSync(dbPath, { recursive: true });

(async () => {
  const rs = await MongoMemoryReplSet.create({
    replSet: { name: "rs0", count: 1, storageEngine: "wiredTiger" },
    instanceOpts: [{ port, dbPath, ip: "127.0.0.1" }],
  });
  await rs.waitUntilRunning();
  console.log(`Local MongoDB running on 127.0.0.1:${port} (replica set rs0), data in ${dbPath}`);
  console.log(`MONGODB_URI=mongodb://127.0.0.1:${port}/teknotize_hms?replicaSet=rs0`);
  const stop = async () => {
    await rs.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
})().catch((err) => {
  console.error("Could not start local MongoDB:", err.message);
  process.exit(1);
});
