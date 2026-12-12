import { INSTITUTION_NAME, PRODUCT_NAME, SUPPORT_EMAIL } from "@/lib/constants";
import type { SendMailInput } from "../mailer";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildInviteEmail(params: {
  to: string;
  recipientName: string;
  addedByName: string;
  courseName?: string;
  setPasswordUrl: string;
}): SendMailInput {
  const courseLine = params.courseName
    ? ` for the course ${params.courseName}`
    : "";

  const subject = `Set your ${PRODUCT_NAME} password — ${INSTITUTION_NAME}`;

  const text = [
    `Hello ${params.recipientName},`,
    "",
    `${params.addedByName} added your account on ${PRODUCT_NAME} (${INSTITUTION_NAME})${courseLine}.`,
    "",
    "Set your password using the link below (valid for 7 days):",
    params.setPasswordUrl,
    "",
    `If you need help, contact ${SUPPORT_EMAIL}.`,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<body style="font-family: Arial, sans-serif; color: #1C2A48; background: #F6F8FB; margin: 0; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #D5E0EE; padding: 24px;">
    <p style="margin: 0 0 12px; font-size: 16px;">Hello ${escapeHtml(params.recipientName)},</p>
    <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.55;">
      ${escapeHtml(params.addedByName)} added your account on ${escapeHtml(PRODUCT_NAME)} (${escapeHtml(INSTITUTION_NAME)})${escapeHtml(courseLine)}.
    </p>
    <p style="margin: 0 0 20px;">
      <a href="${escapeHtml(params.setPasswordUrl)}" style="display: inline-block; background: #1C2A48; color: #FFFFFF; text-decoration: none; padding: 10px 16px; border-radius: 4px; font-weight: 600; font-size: 14px;">
        Set your password
      </a>
    </p>
    <p style="margin: 0 0 8px; font-size: 13px; color: #5E6675;">
      This link expires in 7 days and can be used once.
    </p>
    <p style="margin: 0; font-size: 13px; color: #5E6675;">
      ${escapeHtml(INSTITUTION_NAME)} · Support: ${escapeHtml(SUPPORT_EMAIL)}
    </p>
  </div>
</body>
</html>`;

  return {
    to: params.to,
    subject,
    text,
    html,
  };
}

