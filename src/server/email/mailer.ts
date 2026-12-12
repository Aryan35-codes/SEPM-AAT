import "server-only";
import nodemailer from "nodemailer";
import { PRODUCT_NAME, SUPPORT_EMAIL } from "@/lib/constants";

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

type MailTransportOverride = (input: SendMailInput) => Promise<void>;
let transportOverride: MailTransportOverride | null = null;

export function setMailTransportForTest(fn: MailTransportOverride | null): void {
  transportOverride = fn;
}

function createTransporter() {
  const host = process.env.SMTP_HOST?.trim() || "localhost";
  const port = Number(process.env.SMTP_PORT?.trim() || "1025");
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user && pass ? { user, pass } : undefined,
  });
}

export async function sendMail(input: SendMailInput): Promise<void> {
  if (transportOverride) {
    await transportOverride(input);
    return;
  }

  const from =
    process.env.SMTP_FROM?.trim() || `${PRODUCT_NAME} <${SUPPORT_EMAIL}>`;

  const transporter = createTransporter();
  await transporter.sendMail({
    from,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

