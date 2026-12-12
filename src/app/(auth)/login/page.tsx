import { NotebookOpening } from "@/components/opening/NotebookOpening";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const params = await searchParams;
  return <NotebookOpening inactiveNotice={params.reason === "inactive"} />;
}
