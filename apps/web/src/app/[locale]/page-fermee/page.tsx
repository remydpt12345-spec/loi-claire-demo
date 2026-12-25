import { notFound } from "next/navigation";
import { connection } from "next/server";

/** Destination de toute adresse fermée de la démonstration publique (proxy.ts) : « introuvable », dans la langue demandée. */
export default async function ClosedPage() {
  await connection();
  notFound();
}
