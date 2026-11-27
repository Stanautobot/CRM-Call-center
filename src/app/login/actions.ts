"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { prisma } from "@/lib/db";
import { homeFor } from "@/lib/rbac";

export async function loginAction(_prev: { error?: boolean } | undefined, formData: FormData) {
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirect: false,
    });
  } catch (e) {
    if (e instanceof AuthError) return { error: true };
    throw e;
  }
  // Das neue Session-Cookie ist in dieser Anfrage noch nicht lesbar → Rolle direkt laden.
  const user = await prisma.user.findUnique({
    where: { email: String(formData.get("email")).toLowerCase() },
    select: { role: true },
  });
  redirect(user ? homeFor(user.role) : "/login");
}
