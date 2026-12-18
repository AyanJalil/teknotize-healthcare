const mongoose = require("mongoose");

// Numbering sequences (MRN, invoice, receipt ...). $inc is atomic, so two
// requests can never get the same number.
const schema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
module.exports = mongoose.models.Counter || mongoose.model("Counter", schema);
