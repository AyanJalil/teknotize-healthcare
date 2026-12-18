const { defineModel } = require("../helpers/model");

const CATEGORIES = ["consultation", "lab", "room", "procedure", "pharmacy", "other"];

module.exports = defineModel(
  "ServiceItem",
  "sv-",
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: CATEGORIES, default: "other" },
    price: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { collection: "services" },
);
module.exports.CATEGORIES = CATEGORIES;
