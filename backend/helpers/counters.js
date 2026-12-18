const Counter = require("../models/Counter");

/** Next facility number, e.g. nextNo("invoice", "INV-") → "INV-00042". */
async function nextNo(key, prefix, pad = 5, session) {
  const c = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session },
  );
  return `${prefix}${String(c.seq).padStart(pad, "0")}`;
}

module.exports = { nextNo };
