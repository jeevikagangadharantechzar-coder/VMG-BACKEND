const nodemailer = require("nodemailer");
const { mail } = require("../config/env");

let transporter = null;
const isMailConfigured = () => Boolean(mail.host);

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: mail.host,
      port: mail.port,
      secure: mail.secure,
      auth: mail.user ? { user: mail.user, pass: mail.pass } : undefined,
    });
  }
  return transporter;
};

/** Sends an email. Returns false (and logs) instead of throwing, so API calls never fail because of SMTP. */
const sendMail = async ({ to, subject, html, text }) => {
  if (!isMailConfigured()) {
    console.warn(`[mail] SMTP not configured. Skipped email "${subject}" to ${to}`);
    return false;
  }
  try {
    await getTransporter().sendMail({ from: mail.from, to, subject, html, text });
    return true;
  } catch (err) {
    console.error(`[mail] Failed to send "${subject}" to ${to}:`, err.message);
    return false;
  }
};

const escapeHtml = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const passwordResetEmail = ({ name, link, minutes, company }) => ({
  subject: `${company} - Reset your password`,
  text: `Hi ${name},\n\nReset your password using this link (valid for ${minutes} minutes):\n${link}\n\nIf you did not request this, ignore this email.`,
  html: `
  <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#222">
    <h2 style="color:#4E1535">${escapeHtml(company)}</h2>
    <p>Hi ${escapeHtml(name)},</p>
    <p>We received a request to reset your password. Click the button below. The link is valid for <b>${minutes} minutes</b>.</p>
    <p><a href="${link}" style="display:inline-block;background:#4E1535;color:#fff;padding:12px 22px;border-radius:6px;text-decoration:none">Reset password</a></p>
    <p style="font-size:12px;color:#666">Or copy this link: ${link}</p>
    <p style="font-size:12px;color:#666">If you did not request this, you can ignore this email.</p>
  </div>`,
});

module.exports = { sendMail, isMailConfigured, passwordResetEmail };
