// The server keeps the hospital's clock: set the timezone before anything reads the date.
// APP_TZ, not TZ: hosts such as Vercel set TZ=UTC themselves and do not let you change it.
require("dotenv").config();
process.env.TZ = process.env.APP_TZ || "Asia/Karachi";

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const { appConfig } = require("./configs/app.config");
const { connectDb } = require("./configs/db");
require("./models");

const authRoutes = require("./routes/authRoutes");
const patientRoutes = require("./routes/patientRoutes");
const appointmentRoutes = require("./routes/appointmentRoutes");
const encounterRoutes = require("./routes/encounterRoutes");
const admissionRoutes = require("./routes/admissionRoutes");
const labRoutes = require("./routes/labRoutes");
const pharmacyRoutes = require("./routes/pharmacyRoutes");
const billingRoutes = require("./routes/billingRoutes");
const reportRoutes = require("./routes/reportRoutes");
const adminRoutes = require("./routes/adminRoutes");
const portalRoutes = require("./routes/portalRoutes");
const { errorHandler, notFoundRoute } = require("./middleware/errorHandler");

function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || appConfig.corsOrigins.includes(origin)),
      allowedHeaders: ["content-type", "x-auth-token"],
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  if (!appConfig.isProd && process.env.LOG_REQUESTS !== "false") app.use(morgan("dev"));

  // Health checks for the load balancer: no database call.
  app.get("/", (req, res) => res.status(200).send("OK"));
  app.get("/health", (req, res) => res.status(200).json({ status: "ok" }));

  // API responses are personal health data: never cache them.
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/portal", portalRoutes);
  app.use("/api/patients", patientRoutes);
  app.use("/api/encounters", encounterRoutes);
  app.use("/api/lab", labRoutes);
  app.use("/api", appointmentRoutes);
  app.use("/api", admissionRoutes);
  app.use("/api", pharmacyRoutes);
  app.use("/api", billingRoutes);
  app.use("/api", reportRoutes);
  app.use("/api", adminRoutes);

  app.use(notFoundRoute);
  app.use(errorHandler);
  return app;
}

async function start() {
  await connectDb();
  const app = createApp();
  app.listen(appConfig.port, () => console.log(`Teknotize Healthcare API listening on port ${appConfig.port}`));
}

if (require.main === module) {
  start().catch((err) => {
    console.error("Could not start the server:", err.message);
    process.exit(1);
  });
}

module.exports = { createApp };
