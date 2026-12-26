// Centralized owner allowlist: the single source of truth for "who is the owner".
// Shared by the client gate, the edge middleware (proxy.ts), and the server-side guard
// so the three layers can never disagree. Pure module (no React, no Supabase), safe to
// import anywhere.
//
// Set with OWNER_EMAILS (comma-separated). Server-only (NOT NEXT_PUBLIC) so the allowlist is never
// inlined into a client bundle. This repository is public, so there is no default: with the value
// missing or empty nobody is the owner and the mirror stays closed. Compared lowercase.

const RAW = process.env.OWNER_EMAILS?.trim() || "";

export const OWNER_EMAILS: string[] = RAW.split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

/** True when `email` belongs to the owner (case-insensitive). */
export function isOwnerEmail(email: string | null | undefined): boolean {
  return !!email && OWNER_EMAILS.includes(email.toLowerCase());
}
