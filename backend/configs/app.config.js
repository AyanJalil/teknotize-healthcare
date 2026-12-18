require("dotenv").config();

// All settings come from the environment (see .env.example). Nothing secret is
// hard-coded: JWT_SECRET must be set outside development.
// APP_ENV picks the mode: development, demo (a hosted copy for showing clients,
// synthetic data only) or production. Hosts set NODE_ENV=production on every
// deploy, so it is only the fallback.
const env = process.env.APP_ENV || process.env.NODE_ENV || "development";
const isProd = env === "production";
const isDev = env === "development";

const appConfig = {
  env,
  isProd,
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/teknotize_hms",
  jwtSecret: process.env.JWT_SECRET || (isDev ? "dev-only-change-me" : ""),
  // Staff sessions are short, patient sessions a little longer (SRS section 10).
  staffSessionHours: Number(process.env.STAFF_SESSION_HOURS || 12),
  portalSessionHours: Number(process.env.PORTAL_SESSION_HOURS || 24),
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:5173,http://localhost:5174,http://localhost:5175")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  // Demo mode: allows /api/demo/reset and lists the demo sign-ins. Never in production.
  demoMode: process.env.DEMO_MODE === "true" && !isProd,
  // No SMS gateway yet: when true the verification code is returned in the
  // API response so it can be shown on screen. Never in production.
  showDevOtp: process.env.SHOW_DEV_OTP === "true" && !isProd,
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5175",
  timezone: process.env.TZ,
};

if (!appConfig.jwtSecret) {
  throw new Error("JWT_SECRET must be set outside development.");
}

module.exports = { appConfig };
