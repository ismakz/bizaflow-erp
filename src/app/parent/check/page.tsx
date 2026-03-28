import { redirect } from "next/navigation";

/** Ancienne URL : le flux sécurisé passe par /parent/login + token Firebase. */
export default function ParentCheckRedirectPage() {
    redirect("/parent/login");
}
