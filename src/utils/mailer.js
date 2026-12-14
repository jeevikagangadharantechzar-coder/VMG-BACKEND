import nodemailer from "nodemailer";
import { mail } from "../config/env.js";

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


// Simple branded email: title + paragraphs (plain text is escaped).
const basicEmail = ({ company, subject, name, paragraphs, highlight }) => ({
  subject: `${company} - ${subject}`,
  text: [`Hi ${name},`, ...paragraphs, highlight ? `\n${highlight.label}: ${highlight.value}` : "", `\n${company}`].join("\n\n"),
  html: `
  <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#222">
    <h2 style="color:#0B4DA2">${escapeHtml(company)}</h2>
    <p>Hi ${escapeHtml(name)},</p>
    ${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}
    ${highlight ? `<p style="font-size:18px">${escapeHtml(highlight.label)}: <b>${escapeHtml(highlight.value)}</b></p>` : ""}
  </div>`,
});

const customerRegisteredEmail = ({ company, name }) =>
  basicEmail({
    company,
    name,
    subject: "Registration received",
    paragraphs: [
      "Thank you for registering with us. Our team will verify your company, billing and contact details.",
      "You will receive your Customer ID by email once your account is approved. You can sign in now to check the status.",
    ],
  });

const customerApprovedEmail = ({ company, name, customerCode }) =>
  basicEmail({
    company,
    name,
    subject: "Your account is approved",
    paragraphs: ["Your customer account has been approved. You can now book trips, track deliveries and view invoices in the app."],
    highlight: { label: "Your Customer ID", value: customerCode },
  });

const customerChangesRequestedEmail = ({ company, name, note }) =>
  basicEmail({
    company,
    name,
    subject: "Registration needs changes",
    paragraphs: [
      "We reviewed your registration and need a few corrections before we can approve it.",
      `What to change: ${note}`,
      "Please sign in to the app, update your details and submit again.",
    ],
  });

const customerRejectedEmail = ({ company, name, reason }) =>
  basicEmail({
    company,
    name,
    subject: "Registration not approved",
    paragraphs: [
      "We are unable to approve your registration.",
      `Reason: ${reason}`,
      "Contact us if you have questions.",
    ],
  });

export { sendMail, isMailConfigured, passwordResetEmail, customerRegisteredEmail, customerApprovedEmail, customerChangesRequestedEmail, customerRejectedEmail };
