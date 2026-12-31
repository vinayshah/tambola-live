import { NextResponse } from "next/server";
import { newGame, GameError, publicGame } from "@/lib/game";
import { createGame } from "@/lib/store";

export const runtime = "nodejs";
export async function POST() {
  try {
    const game = newGame();
    await createGame(game);
    return NextResponse.json({ game: publicGame(game), managerToken: game.managerToken }, { status: 201 });
  } catch (error) {
    console.error("Create game failed:", error);
    return NextResponse.json({ error: error instanceof GameError ? error.message : "Could not create the game." }, { status: error instanceof GameError ? error.status : 500 });
  }
}
