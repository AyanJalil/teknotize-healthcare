// npm run seed — wipe the database in MONGODB_URI and load the synthetic demo data.
require("dotenv").config();
process.env.TZ = process.env.APP_TZ || "Asia/Karachi";
const mongoose = require("mongoose");
const { appConfig } = require("../configs/app.config");
const { connectDb } = require("../configs/db");
const { seedDatabase } = require("../data/seed");

(async () => {
  if (appConfig.isProd && process.argv[2] !== "--force") {
    console.error("Refusing to seed demo data in production (pass --force if you really mean it).");
    process.exit(1);
  }
  await connectDb();
  const counts = await seedDatabase();
  console.log("Demo data loaded:", counts);
  console.log("Staff sign-in: owner@demo.health / demo123 (all demo staff use demo123)");
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
