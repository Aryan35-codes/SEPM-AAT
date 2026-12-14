import { INSTITUTION_NAME, PRODUCT_NAME, SUPPORT_EMAIL } from "@/lib/constants";
import type { SendMailInput } from "../mailer";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildAlertEmail(params: {
  to: string;
  recipientName: string;
  subject: string;
  heading: string;
  bodyLines: string[];
  ctaLabel: string;
  ctaUrl: string;
}): SendMailInput {
  const text = [
    `Hello ${params.recipientName},`,
    "",
    ...params.bodyLines,
    "",
    `${params.ctaLabel}: ${params.ctaUrl}`,
    "",
    `${INSTITUTION_NAME} · ${PRODUCT_NAME} · Support: ${SUPPORT_EMAIL}`,
  ].join("\n");

  const bodyHtml = params.bodyLines
    .map(
      (line) =>
        `<p style="margin: 0 0 10px; font-size: 15px; line-height: 1.55;">${escapeHtml(line)}</p>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<body style="font-family: Arial, sans-serif; color: #1C2A48; background: #F6F8FB; margin: 0; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #D5E0EE; padding: 24px;">
    <p style="margin: 0 0 12px; font-size: 16px;">Hello ${escapeHtml(params.recipientName)},</p>
    <p style="margin: 0 0 12px; font-size: 16px; font-weight: 600;">${escapeHtml(params.heading)}</p>
    ${bodyHtml}
    <p style="margin: 18px 0 16px;">
      <a href="${escapeHtml(params.ctaUrl)}" style="display: inline-block; background: #1C2A48; color: #FFFFFF; text-decoration: none; padding: 10px 16px; border-radius: 4px; font-weight: 600; font-size: 14px;">
        ${escapeHtml(params.ctaLabel)}
      </a>
    </p>
    <p style="margin: 0; font-size: 13px; color: #5E6675;">
      ${escapeHtml(INSTITUTION_NAME)} · Support: ${escapeHtml(SUPPORT_EMAIL)}
    </p>
  </div>
</body>
</html>`;

  return {
    to: params.to,
    subject: `${params.subject} — ${INSTITUTION_NAME}`,
    text,
    html,
  };
}

