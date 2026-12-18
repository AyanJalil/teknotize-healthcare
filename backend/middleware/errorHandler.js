const { ApiError } = require("../helpers/http");

// Every error becomes { message }. Unexpected errors are logged and get a
// generic message: no stack traces or internals reach the client.
function errorHandler(err, req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ message: err.message });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "The request body is not valid JSON." });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ message: "The request is too large." });
  }
  if (err?.name === "ValidationError" || err?.name === "CastError") {
    return res.status(422).json({ message: "Some of the submitted values are not valid." });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ message: "This record already exists." });
  }
  console.error(err);
  res.status(500).json({ message: "Something went wrong on the server. Please try again." });
}

function notFoundRoute(req, res) {
  res.status(404).json({ message: "Endpoint not found." });
}

module.exports = { errorHandler, notFoundRoute };
