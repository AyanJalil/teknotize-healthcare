const { defineModel } = require("../helpers/model");

module.exports = defineModel(
  "Bed",
  "bed-",
  {
    wardId: { type: String, required: true },
    number: { type: String, required: true },
    status: { type: String, enum: ["available", "occupied", "cleaning", "blocked"], default: "available" },
    admissionId: String,
  },
  { indexes: [[{ wardId: 1, number: 1 }, { unique: true }]] },
);
