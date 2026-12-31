// OIDC relying-party client. battcal is a registered OAuth client on a configurable
// identity provider; this module runs the OAuth 2.1 authorization-code + PKCE flow and
// verifies the returned RS256 id_token against the issuer JWKS. Server-only (node runtime): it uses
// node:crypto for PKCE and holds the client secret, so it must never be imported into the edge
// middleware or any client component.
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from "jose";
import { createHash, randomBytes } from "node:crypto";

function issuerFromEnv(): string {
  return (process.env.OIDC_ISSUER ?? "").replace(/\/+$/, "");
}

function brokerApexes(): string[] {
  return (process.env.OIDC_BROKER_APEXES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function endpoints(issuer: string) {
  return {
    issuer,
    authorizeUrl: issuer ? `${issuer}/oauth/authorize` : "",
    tokenUrl: issuer ? `${issuer}/oauth/token` : "",
    jwksUrl: issuer ? `${issuer}/oauth/jwks` : "",
  };
}

export const OIDC = {
  get issuer() {
    return issuerFromEnv();
  },
  get clientId() {
    return process.env.OIDC_CLIENT_ID ?? "battcal";
  },
  get clientSecret() {
    return process.env.OIDC_CLIENT_SECRET ?? "";
  },
  get redirectUri() {
    return process.env.OIDC_REDIRECT_URI ?? "https://mivehchi.dev/battcal/auth/callback";
  },
  get authorizeUrl() {
    return endpoints(issuerFromEnv()).authorizeUrl;
  },
  get tokenUrl() {
    return endpoints(issuerFromEnv()).tokenUrl;
  },
  get jwksUrl() {
    return endpoints(issuerFromEnv()).jwksUrl;
  },
};

/** Per-flow OIDC endpoints, derived from the host that served /auth/start.
 *
 *  Same-apex RPs (redirect_uri host is listed in OIDC_BROKER_APEXES):
 *  every endpoint and the redirect_uri swing to the REQUESTING apex, so a visitor's
 *  whole round trip stays on the host they asked for. Both apex redirect_uris must be
 *  registered on the client.
 *
 *  External-apex RPs (redirect_uri host is NOT a broker apex): the
 *  env-pinned values are returned unchanged.
 *
 *  The host is allowlist-matched (never reflected): an unrecognized or spoofed Host header falls
 *  back to the env-pinned configuration. */
export function oidcFor(host: string | null | undefined): typeof OIDC {
  const h = (host ?? "").split(":")[0].toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
  const registered = new URL(OIDC.redirectUri);
  const apexes = brokerApexes();
  const sameApexRp = apexes.includes(registered.hostname);
  if (!sameApexRp || !apexes.includes(h)) return OIDC;
  const origin = `https://${h}`;
  return {
    get issuer() {
      return origin;
    },
    get clientId() {
      return OIDC.clientId;
    },
    get clientSecret() {
      return OIDC.clientSecret;
    },
    get redirectUri() {
      return `${origin}${registered.pathname}`;
    },
    get authorizeUrl() {
      return `${origin}/oauth/authorize`;
    },
    get tokenUrl() {
      return `${origin}/oauth/token`;
    },
    // jwksUrl stays env-pinned: listed apexes publish the same keypair and the fetch is
    // server-side.
    get jwksUrl() {
      return OIDC.jwksUrl;
    },
  };
}

// Lazy remote JWKS (fetched + cached on first verify). One set serves every issuer: the broker
// signs with a single keypair regardless of which apex minted the token.
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksFor = "";
function remoteJwks() {
  const url = OIDC.jwksUrl;
  if (!url) throw new Error("OIDC_ISSUER is not set");
  if (!jwks || jwksFor !== url) {
    jwks = createRemoteJWKSet(new URL(url));
    jwksFor = url;
  }
  return jwks;
}

export function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export const randToken = (): string => randomBytes(16).toString("base64url");

// The login transaction (PKCE verifier + state + nonce + the flow's issuer) survives the
// round-trip to the broker inside a signed, short-lived httpOnly cookie. Signed with
// SESSION_SECRET (shared with the session cookie).
function txKey(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return new TextEncoder().encode(s);
}

// `next` is the sanitized post-login destination carried from proxy.ts's auto-start redirect
// through /auth/start (see lib/auth/next.ts sanitizeNext) so /auth/callback can land the owner
// back where they started instead of always falling back to the app root. Absent on a direct
// /login -> "Sign in with SSO" click (no destination beyond the app itself) and on every
// broker-side error return (the tx cookie for those was minted by the ORIGINAL /auth/start call,
// which never received a next= worth carrying in an error scenario the login card handles).
export type OidcTx = { verifier: string; state: string; nonce: string; iss?: string; next?: string };

export async function signTx(tx: OidcTx): Promise<string> {
  return new SignJWT({ ...tx }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("10m").sign(txKey());
}

export async function verifyTx(token: string | undefined): Promise<OidcTx | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, txKey(), { algorithms: ["HS256"] });
    const { verifier, state, nonce, iss, next } = payload as JWTPayload & Partial<OidcTx>;
    if (!verifier || !state || !nonce) return null;
    return { verifier, state, nonce, iss, next: typeof next === "string" ? next : undefined };
  } catch {
    return null;
  }
}

export type IdClaims = {
  sub: string;
  email?: string;
  name?: string;
  amr?: string[];
  /** Whether the owner checked "Remember for 30 days" on the broker's login
   *  page. Custom, non-standard-OIDC claim - drives this RP's own session cookie's Max-Age (see
   *  session.ts + auth/callback/route.ts) instead of every RP hard-coding a fixed duration.
   *  Absent/falsy is always treated as false, never assumed true - see the default below. */
  persist?: boolean;
};

// Verifies the RS256 id_token against the broker's JWKS (signature, issuer, audience) and the
// nonce. `issuer` is the flow's issuer from the transaction cookie; defaults to the env pin.
export async function verifyIdToken(idToken: string, nonce: string, issuer: string = OIDC.issuer): Promise<IdClaims> {
  const { payload } = await jwtVerify(idToken, remoteJwks(), { issuer, audience: OIDC.clientId });
  if (payload.nonce !== nonce) throw new Error("nonce_mismatch");
  return {
    sub: String(payload.sub),
    email: payload.email as string | undefined,
    name: payload.name as string | undefined,
    amr: payload.amr as string[] | undefined,
    persist: payload.persist === true,
  };
}
