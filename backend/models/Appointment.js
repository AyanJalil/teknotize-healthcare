const { defineModel } = require("../helpers/model");

// slotKey ("doctor|date|time") is set while the appointment holds a slot and
// removed when it stops holding one. Its unique index is the last guard
// against two people booking the same slot at the same moment.
module.exports = defineModel(
  "Appointment",
  "a-",
  {
    number: { type: String, required: true, unique: true },
    patientId: { type: String, required: true },
    doctorId: { type: String, required: true },
    departmentId: { type: String, default: "" },
    date: { type: String, required: true },
    time: { type: String, required: true },
    durationMin: { type: Number, default: 15 },
    type: { type: String, enum: ["consultation", "follow_up", "walk_in"], required: true },
    status: {
      type: String,
      enum: ["booked", "checked_in", "in_consultation", "completed", "cancelled", "no_show"],
      default: "booked",
    },
    token: Number,
    reason: { type: String, default: "" },
    encounterId: String,
    source: { type: String, enum: ["desk", "portal"] },
    cancelReason: String,
    createdAt: { type: Date, default: Date.now },
    slotKey: { type: String, unique: true, sparse: true },
  },
  {
    indexes: [[{ date: 1, doctorId: 1 }], [{ patientId: 1, date: 1 }], [{ status: 1 }]],
    transform(ret) {
      delete ret.slotKey;
      return ret;
    },
  },
);
