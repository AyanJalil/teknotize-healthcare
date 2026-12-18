const mongoose = require("mongoose");

/** Readable, unique string ids (the API's ids are opaque strings). */
const newId = (prefix = "") => `${prefix}${new mongoose.Types.ObjectId().toHexString()}`;

// Server-side fields that must never appear in an API response.
const INTERNAL = ["__v", "phoneDigits", "slotKey", "passwordHash", "resetTokenHash", "resetTokenExpires", "codeHash"];

/** `_id` → `id`, internal fields removed, for documents and for lean() results alike. */
function toApi(doc) {
  if (doc == null) return doc;
  if (Array.isArray(doc)) return doc.map(toApi);
  const o = typeof doc.toJSON === "function" ? doc.toJSON() : { ...doc };
  if (o._id !== undefined) {
    o.id = o._id;
    delete o._id;
  }
  for (const k of INTERNAL) delete o[k];
  return o;
}

/**
 * Every collection uses a string _id (seeded records keep readable ids such as
 * "u-doc1"; new ones get prefix + ObjectId) and serialises with `id`.
 */
function defineModel(name, prefix, fields, { indexes = [], collection, transform } = {}) {
  const schema = new mongoose.Schema(
    { _id: { type: String, default: () => newId(prefix) }, ...fields },
    {
      versionKey: false,
      collection,
      minimize: false,
      toJSON: {
        transform(_doc, ret) {
          ret.id = ret._id;
          delete ret._id;
          return transform ? transform(ret) : ret;
        },
      },
    },
  );
  indexes.forEach(([spec, opts]) => schema.index(spec, opts));
  return mongoose.models[name] || mongoose.model(name, schema);
}

const sub = (fields) => new mongoose.Schema(fields, { _id: false, minimize: false });

module.exports = { defineModel, newId, toApi, sub, Mixed: mongoose.Schema.Types.Mixed };
