// Vercel entry point: every request is sent here (see vercel.json) and handled
// by the same Express app that `npm start` runs. The database connection is
// opened once per warm instance and reused across requests.
const { createApp } = require("../app");
const { connectDb } = require("../configs/db");

let ready;
const app = createApp();

module.exports = async (req, res) => {
  try {
    ready = ready || connectDb();
    await ready;
  } catch (err) {
    ready = undefined; // try again on the next request
    console.error("Database connection failed:", err.message);
    res.statusCode = 503;
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ message: "The server could not reach the database. Try again shortly." }));
  }
  return app(req, res);
};
