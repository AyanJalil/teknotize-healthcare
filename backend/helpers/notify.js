// Outbound messages. There is no SMS gateway or mail server yet: messages are
// written to the server log. Plug a provider in here later; callers do not change.
const { appConfig } = require("../configs/app.config");

async function sendSms(phone, text) {
  if (!appConfig.isProd) console.log(`[sms → ${phone}] ${text}`);
}

async function sendEmail(to, subject, text) {
  if (!appConfig.isProd) console.log(`[email → ${to}] ${subject}\n${text}`);
}

module.exports = { sendSms, sendEmail };
