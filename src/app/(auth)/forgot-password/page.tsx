import { AuthSheetLayout } from "@/components/auth/AuthSheetLayout";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  return (
    <AuthSheetLayout
      title="Forgot password"
      subtitle="Enter your college email to receive a reset link."
    >
      <ForgotPasswordForm />
    </AuthSheetLayout>
  );
}

