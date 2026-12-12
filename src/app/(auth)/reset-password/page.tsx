import Link from "next/link";
import { verifyPasswordToken } from "@/server/services/password-tokens.service";
import { AuthSheetLayout } from "@/components/auth/AuthSheetLayout";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { SUPPORT_EMAIL } from "@/lib/constants";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const rawToken = params.token?.trim() ?? "";

  const verified = await verifyPasswordToken(rawToken);

  if (!verified.valid) {
    return (
      <AuthSheetLayout
        title="Link expired or invalid"
        subtitle="This password link has expired or has already been used."
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/forgot-password"
              className="inline-flex items-center justify-center h-10 px-4 rounded-[4px] bg-[var(--ink)] text-white text-[14px] font-semibold no-underline hover:opacity-92"
            >
              Request a new reset link
            </Link>
            <Link
              href="/login"
              className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
            >
              Back to sign in
            </Link>
          </div>
          <p className="text-[14px] text-[var(--graphite)] m-0">
            Need help with an invite? Contact {SUPPORT_EMAIL}.
          </p>
        </div>
      </AuthSheetLayout>
    );
  }

  const isInvite = verified.purpose === "INVITE";

  return (
    <AuthSheetLayout
      title={isInvite ? "Set your password" : "Reset your password"}
      subtitle={`Account: ${verified.user.name} (${verified.user.email})`}
    >
      <ResetPasswordForm
        token={rawToken}
        submitLabel={isInvite ? "Set password" : "Reset password"}
      />
    </AuthSheetLayout>
  );
}

