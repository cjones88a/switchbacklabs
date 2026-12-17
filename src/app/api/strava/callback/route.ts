import { NextResponse } from "next/server";
import { exchangeCodeForToken } from "@/lib/strava";
import { traceHeaders } from "@/lib/trace";
import {
  configIsBlocking,
  successRedirectPath,
  trainingConfigProblems,
} from "@/lib/trainingGate";
import {
  createTrainingSession,
  sealTrainingSession,
  TRAINING_COOKIE_NAME,
  trainingCookieOptions,
} from "@/lib/trainingCookie";
import { fourSohReturnPath, oauthErrorPath, parseOAuthState } from "@/lib/foursoh/oauthState";
import {
  createFourSohStravaSession,
  FOUR_SOH_STRAVA_COOKIE,
  fourSohStravaCookieOptions,
  sealFourSohStravaSession,
} from "@/lib/foursoh/stravaSession";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectToError(req: Request, state: string | null, code: string, missing?: string[]) {
  return NextResponse.redirect(new URL(oauthErrorPath(state, code, missing), req.url));
}

export async function GET(req: Request) {
  const t = traceHeaders("strava-callback");
  console.time(`[${t.name}] ${t.id}`);

  try {
    const url = new URL(req.url);
    const rawState = url.searchParams.get("state");
    const oauthError = url.searchParams.get("error");
    const parsed = parseOAuthState(rawState, process.env.TRAINING_SESSION_SECRET);
    const intent = parsed?.kind === "signed" ? parsed.intent : parsed?.kind === "legacy" ? "training" : null;
    console.log(`[${t.name}] ${t.id} query`, {
      error: oauthError,
      hasCode: url.searchParams.has("code"),
      intent,
    });

    if (oauthError) {
      const normalized = oauthError.trim().toLowerCase();
      const code = normalized === "access_denied" ? "access_denied" : "missing_code";
      return redirectToError(req, rawState, code);
    }

    const problems = trainingConfigProblems(process.env);
    if (configIsBlocking(problems)) {
      return redirectToError(req, rawState, "server_misconfigured", problems.missing);
    }
    if (!parsed) return redirectToError(req, rawState, "missing_code");

    const code = url.searchParams.get("code");
    if (!code) return redirectToError(req, rawState, "missing_code");

    let data: {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      athlete?: { id?: number };
    };
    try {
      data = await exchangeCodeForToken(code);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      console.error(`[${t.name}] ${t.id} token exchange`, message);
      if (message === "missing_strava_env") {
        return redirectToError(req, rawState, "server_misconfigured", ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"]);
      }
      return redirectToError(req, rawState, "token_exchange_failed");
    }

    const expiresAt =
      typeof data.expires_at === "number"
        ? data.expires_at * 1000
        : Date.now() + (Number(data.expires_in) || 21600) * 1000;
    const athleteId = typeof data.athlete?.id === "number" ? data.athlete.id : null;

    if (intent === "4soh_submit" || intent === "4soh_remove") {
      if (!data.access_token || !athleteId || athleteId <= 0) {
        console.error(`[${t.name}] ${t.id} incomplete token response`);
        return redirectToError(req, rawState, "invalid_token_response");
      }
      const session = createFourSohStravaSession({
        purpose: intent === "4soh_remove" ? "remove" : "submit",
        accessToken: data.access_token,
        athleteId,
        expiresAt,
      });
      let sealed: string;
      try {
        sealed = sealFourSohStravaSession(session, process.env.TRAINING_SESSION_SECRET);
      } catch (err) {
        console.error(`[${t.name}] ${t.id} seal`, err instanceof Error ? err.message : err);
        return redirectToError(req, rawState, "server_misconfigured", ["TRAINING_SESSION_SECRET"]);
      }
      const res = NextResponse.redirect(
        new URL(fourSohReturnPath(intent, parsed?.kind === "signed" ? parsed.next : undefined), req.url)
      );
      res.cookies.set(FOUR_SOH_STRAVA_COOKIE, sealed, fourSohStravaCookieOptions());
      res.headers.set("x-trace-id", t.id);
      res.headers.set("x-handler", t.name);
      return res;
    }

    if (!data.access_token || !data.refresh_token) {
      console.error(`[${t.name}] ${t.id} incomplete token response`);
      return redirectToError(req, rawState, "invalid_token_response");
    }

    const session = createTrainingSession({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      athleteId,
    });

    let sealed: string;
    try {
      sealed = sealTrainingSession(session, process.env.TRAINING_SESSION_SECRET);
    } catch (err) {
      console.error(`[${t.name}] ${t.id} seal`, err instanceof Error ? err.message : err);
      return redirectToError(req, rawState, "server_misconfigured", ["TRAINING_SESSION_SECRET"]);
    }

    const res = NextResponse.redirect(new URL(successRedirectPath(parsed?.next), req.url));
    res.cookies.set(TRAINING_COOKIE_NAME, sealed, trainingCookieOptions());
    res.headers.set("x-trace-id", t.id);
    res.headers.set("x-handler", t.name);
    return res;
  } catch (err) {
    console.error(`[${t.name}] ${t.id} unexpected`, err instanceof Error ? err.message : err);
    return redirectToError(req, null, "token_exchange_failed");
  } finally {
    console.timeEnd(`[${t.name}] ${t.id}`);
  }
}
