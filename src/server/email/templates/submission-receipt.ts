import { INSTITUTION_NAME, PRODUCT_NAME, SUPPORT_EMAIL } from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import { formatBytes } from "@/lib/utils";
import type { SendMailInput } from "../mailer";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildSubmissionReceiptEmail(params: {
  to: string;
  studentName: string;
  courseCode: string;
  courseName: string;
  assignmentTitle: string;
  assignmentUrl: string;
  receiptCode: string;
  submittedAt: Date;
  isLate: boolean;
  version: number;
  files: Array<{ originalName: string; sizeBytes: number }>;
}): SendMailInput {
  const istTime = formatIST(params.submittedAt);
  const timingLabel = params.isLate ? "Submitted late" : "Submitted on time";
  const subject = `Submission receipt (${params.receiptCode}) — ${params.courseCode}`;

  const fileLines = params.files
    .map((f) => `- ${f.originalName} (${formatBytes(f.sizeBytes)})`)
    .join("\n");

  const text = [
    `Hello ${params.studentName},`,
    "",
    `Your submission for "${params.assignmentTitle}" (${params.courseCode} — ${params.courseName}) has been recorded.`,
    "",
    `Receipt code: ${params.receiptCode}`,
    `Submitted at: ${istTime}`,
    `Status: ${timingLabel}`,
    `Version: v${params.version}`,
    "",
    "Files:",
    fileLines,
    "",
    "View assignment:",
    params.assignmentUrl,
    "",
    `${INSTITUTION_NAME} · ${PRODUCT_NAME} · Support: ${SUPPORT_EMAIL}`,
  ].join("\n");

  const fileHtml = params.files
    .map(
      (f) =>
        `<li style="margin: 4px 0;">${escapeHtml(f.originalName)} (${escapeHtml(formatBytes(f.sizeBytes))})</li>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<body style="font-family: Arial, sans-serif; color: #1C2A48; background: #F6F8FB; margin: 0; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #D5E0EE; padding: 24px;">
    <p style="margin: 0 0 12px; font-size: 16px;">Hello ${escapeHtml(params.studentName)},</p>
    <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.55;">
      Your submission for <strong>${escapeHtml(params.assignmentTitle)}</strong> (${escapeHtml(params.courseCode)} — ${escapeHtml(params.courseName)}) has been recorded.
    </p>
    <table style="width: 100%; border-collapse: collapse; margin: 0 0 16px; font-size: 14px;">
      <tr><td style="padding: 4px 0; color: #5E6675;">Receipt code</td><td style="padding: 4px 0; font-weight: 600;">${escapeHtml(params.receiptCode)}</td></tr>
      <tr><td style="padding: 4px 0; color: #5E6675;">Submitted at</td><td style="padding: 4px 0;">${escapeHtml(istTime)}</td></tr>
      <tr><td style="padding: 4px 0; color: #5E6675;">Status</td><td style="padding: 4px 0;">${escapeHtml(timingLabel)}</td></tr>
      <tr><td style="padding: 4px 0; color: #5E6675;">Version</td><td style="padding: 4px 0;">v${params.version}</td></tr>
    </table>
    <p style="margin: 0 0 6px; font-size: 14px; font-weight: 600;">Files</p>
    <ul style="margin: 0 0 20px; padding-left: 18px; font-size: 14px;">${fileHtml}</ul>
    <p style="margin: 0 0 16px;">
      <a href="${escapeHtml(params.assignmentUrl)}" style="display: inline-block; background: #1C2A48; color: #FFFFFF; text-decoration: none; padding: 10px 16px; border-radius: 4px; font-weight: 600; font-size: 14px;">
        View assignment
      </a>
    </p>
    <p style="margin: 0; font-size: 13px; color: #5E6675;">
      ${escapeHtml(INSTITUTION_NAME)} · Support: ${escapeHtml(SUPPORT_EMAIL)}
    </p>
  </div>
</body>
</html>`;

  return { to: params.to, subject, text, html };
}

