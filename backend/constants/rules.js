// Patient-portal rules. Same values as frontend/src/services/portal.ts.
module.exports = {
  BOOKING_WINDOW_DAYS: 30,
  MAX_UPCOMING: 3,
  CHANGE_CUTOFF_MIN: 60,
  MIN_PASSWORD: 8,
  OTP_TTL_MIN: 10,
  OTP_MAX_ATTEMPTS: 5,
  LOGIN_MAX_FAILURES: 5,
  LOGIN_LOCK_MS: 60_000,
};
