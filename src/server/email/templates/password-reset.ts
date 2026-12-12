import { INSTITUTION_NAME, PRODUCT_NAME, SUPPORT_EMAIL } from "@/lib/constants";
import type { SendMailInput } from "../mailer";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildPasswordResetEmail(params: {
  to: string;
  recipientName: string;
  resetUrl: string;
}): SendMailInput {
  const subject = `Reset your ${PRODUCT_NAME} password — ${INSTITUTION_NAME}`;

  const text = [
    `Hello ${params.recipientName},`,
    "",
    `We received a request to reset your ${PRODUCT_NAME} password at ${INSTITUTION_NAME}.`,
    "",
    "Reset your password using the link below (valid for 30 minutes):",
    params.resetUrl,
    "",
    "If you did not request this, you can ignore this email.",
    `Need help? Contact ${SUPPORT_EMAIL}.`,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<body style="font-family: Arial, sans-serif; color: #1C2A48; background: #F6F8FB; margin: 0; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #D5E0EE; padding: 24px;">
    <p style="margin: 0 0 12px; font-size: 16px;">Hello ${escapeHtml(params.recipientName)},</p>
    <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.55;">
      We received a request to reset your ${escapeHtml(PRODUCT_NAME)} password at ${escapeHtml(INSTITUTION_NAME)}.
    </p>
    <p style="margin: 0 0 20px;">
      <a href="${escapeHtml(params.resetUrl)}" style="display: inline-block; background: #1C2A48; color: #FFFFFF; text-decoration: none; padding: 10px 16px; border-radius: 4px; font-weight: 600; font-size: 14px;">
        Reset your password
      </a>
    </p>
    <p style="margin: 0 0 8px; font-size: 13px; color: #5E6675;">
      This link expires in 30 minutes and can be used once. If you did not request this, you can ignore this message.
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

