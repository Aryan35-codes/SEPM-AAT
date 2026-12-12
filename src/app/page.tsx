import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { roleHomePath } from "@/lib/utils";

export default async function HomePage() {
  const actor = await getCurrentActor();
  if (!actor) {
    redirect("/login");
  }
  redirect(roleHomePath(actor.role));
}

