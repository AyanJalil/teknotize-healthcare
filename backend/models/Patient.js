const { defineModel, sub } = require("../helpers/model");

const Allergy = sub({
  substance: String,
  reaction: String,
  severity: { type: String, enum: ["mild", "moderate", "severe"], default: "mild" },
});

module.exports = defineModel(
  "Patient",
  "p-",
  {
    mrn: { type: String, required: true, unique: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    dob: { type: String, required: true }, // yyyy-MM-dd
    sex: { type: String, enum: ["male", "female", "other"], required: true },
    phone: { type: String, required: true, trim: true },
    phoneDigits: { type: String, index: true }, // digits only, for matching sign-ins
    cnic: { type: String, trim: true },
    email: { type: String, trim: true },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    bloodGroup: String,
    emergencyContact: {
      type: sub({ name: String, phone: String, relation: String }),
      default: () => ({ name: "", phone: "", relation: "" }),
    },
    allergies: { type: [Allergy], default: [] },
    alerts: { type: [String], default: [] },
    medicalHistory: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now },
    createdBy: String,
  },
  {
    indexes: [[{ cnic: 1 }], [{ createdAt: -1 }], [{ firstName: 1, lastName: 1 }]],
    transform(ret) {
      delete ret.phoneDigits;
      return ret;
    },
  },
);
