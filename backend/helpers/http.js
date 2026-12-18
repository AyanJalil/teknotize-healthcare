// Errors carry an HTTP status and a message the user can read. The error
// middleware turns them into { message } responses, which is what the
// frontend's apiCall() shows.
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const notFound = (what) => {
  throw new ApiError(404, `${what} not found.`);
};
const invalid = (message) => {
  throw new ApiError(422, message);
};
const conflict = (message) => {
  throw new ApiError(409, message);
};
const forbidden = (message = "You do not have permission to perform this action.") => {
  throw new ApiError(403, message);
};

// Express 4 does not catch rejected promises: wrap every async controller.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Wrap every function of a controller module with asyncHandler. */
const wrapAll = (controller) =>
  Object.fromEntries(Object.entries(controller).map(([k, fn]) => [k, asyncHandler(fn)]));

const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

module.exports = { ApiError, notFound, invalid, conflict, forbidden, asyncHandler, wrapAll, str, num };
