const { defineModel } = require("../helpers/model");

// One weekly schedule per doctor; _id is the doctor's user id.
module.exports = defineModel(
  "DoctorSchedule",
  "",
  {
    doctorId: { type: String, required: true, unique: true },
    days: { type: [Number], default: [] }, // 0 = Sunday
    start: { type: String, required: true }, // HH:mm
    end: { type: String, required: true },
    slotMin: { type: Number, default: 15 },
    fee: { type: Number, default: 0 },
  },
  {
    transform(ret) {
      delete ret.id;
      return ret;
    },
  },
);
