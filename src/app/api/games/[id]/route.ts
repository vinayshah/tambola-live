import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { act, advance, GameError, playerAct, publicGame } from "@/lib/game";
import { updateGame } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
function failure(error: unknown) {
  if (!(error instanceof GameError)) console.error("Game request failed:", error);
  return NextResponse.json({ error: error instanceof GameError ? error.message : "Could not update the game. Please try again." }, { status: error instanceof GameError ? error.status : 500 });
}
export async function GET(request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const game = await updateGame(id.toUpperCase(), g => advance(g));
    return NextResponse.json(publicGame(game, request.cookies.get(`tambola-player-${game.id}`)?.value), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    if (Number(request.headers.get("content-length")) > 16000) throw new GameError("Request too large.", 413);
    let action: Record<string, unknown>;
    try { action = await request.json(); } catch { throw new GameError("Invalid request."); }
    if (!action || typeof action !== "object" || Array.isArray(action)) throw new GameError("Invalid action.");
    const cookieName = `tambola-player-${id.toUpperCase()}`;
    const playerToken = request.cookies.get(cookieName)?.value ?? randomUUID();
    const isPlayerAction = action.type === "player-join" || action.type === "prize-claim";
    const game = await updateGame(id.toUpperCase(), g => {
      if (isPlayerAction) {
        advance(g);
        playerAct(g, action, playerToken);
        return true;
      }
      if (request.headers.get("x-manager-token") !== g.managerToken) throw new GameError("Only the game manager can do that.", 403);
      if (action.version !== g.version) throw new GameError("The game changed. Please try your action again.", 409);
      advance(g);
      act(g, action);
      return true;
    });
    const response = NextResponse.json(publicGame(game, playerToken), { headers: { "Cache-Control": "no-store" } });
    if (action.type === "player-join") response.cookies.set(cookieName, playerToken, {
      httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
      path: `/api/games/${game.id}`, maxAge: 60 * 60 * 24 * 365,
    });
    return response;
  } catch (error) { return failure(error); }
}
