import { NextResponse } from "next/server";
import { getAuthorizeURL } from "@/lib/strava";
import { configIsBlocking, trainingConfigProblems, trainingErrorPath } from "@/lib/trainingGate";
import { isOAuthIntent, scopeForIntent, signOAuthState, type OAuthIntent } from "@/lib/foursoh/oauthState";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function misconfigured(intent: OAuthIntent, missing: string[]) {
  if (intent === "4soh_submit" || intent === "4soh_remove") {
    return "/4soh?error=server_misconfigured";
  }
  return trainingErrorPath("server_misconfigured", missing);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const requested = url.searchParams.get("intent");
  const intent: OAuthIntent = isOAuthIntent(requested) ? requested : "training";
  const next = url.searchParams.get("next")?.trim() || undefined;
  const problems = trainingConfigProblems(process.env);
  if (configIsBlocking(problems)) {
    return NextResponse.redirect(new URL(misconfigured(intent, problems.missing), req.url));
  }
  let state: string;
  try {
    state = signOAuthState({ intent, next }, process.env.TRAINING_SESSION_SECRET);
  } catch {
    return NextResponse.redirect(new URL(misconfigured(intent, ["TRAINING_SESSION_SECRET"]), req.url));
  }
  return NextResponse.redirect(getAuthorizeURL(state, scopeForIntent(intent)));
}
