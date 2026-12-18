const { defineModel } = require("../helpers/model");

// Remembers payment / dispense requests already handled, so a double click or
// a network retry does not charge or dispense twice.
module.exports = defineModel(
  "IdempotencyKey",
  "",
  {
    scope: { type: String, required: true },
    resultId: String,
    createdAt: { type: Date, default: Date.now },
  },
  { collection: "idempotencykeys", indexes: [[{ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 }]] },
);
