import { randomInt, randomUUID } from "node:crypto";

export type Player = { id: string; name: string; tickets: number };
export type Prize = { id: string; name: string; weight: number; winners: string[] };
export type Settings = {
  name: string;
  maxNumber: number;
  mode: "manual" | "auto";
  interval: number;
  ticketPrice: number;
  currency: string;
};
export type Game = {
  id: string;
  managerToken: string;
  version: number;
  round: number;
  status: "setup" | "live" | "paused" | "finished";
  settings: Settings;
  players: Player[];
  prizes: Prize[];
  draws: number[];
  nextDrawAt: number | null;
  createdAt: number;
};
export type PublicGame = Omit<Game, "managerToken">;
export class GameError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function newGame(): Game {
  return {
    id: randomUUID().slice(0, 8).toUpperCase(),
    managerToken: randomUUID(),
    version: 0,
    round: 1,
    status: "setup",
    settings: { name: "Tambola night", maxNumber: 99, mode: "manual", interval: 5, ticketPrice: 0, currency: "INR" },
    players: [],
    prizes: [
      ["Early five", 10], ["Four corners", 10], ["Top line", 15],
      ["Middle line", 15], ["Bottom line", 15], ["Full house", 35],
    ].map(([name, weight]) => ({ id: randomUUID(), name: String(name), weight: Number(weight), winners: [] })),
    draws: [],
    nextDrawAt: null,
    createdAt: Date.now(),
  };
}

export function publicGame(game: Game): PublicGame {
  const { managerToken: _token, ...state } = game;
  void _token;
  return state;
}

function integer(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)
    throw new GameError(`${label} must be a whole number between ${min} and ${max}.`);
  return value;
}

function text(value: unknown, label: string, max = 60): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new GameError(`${label} is required (maximum ${max} characters).`);
  return value.trim();
}

function draw(game: Game) {
  const drawn = new Set(game.draws);
  const remaining = Array.from({ length: game.settings.maxNumber }, (_, i) => i + 1).filter(n => !drawn.has(n));
  if (remaining.length) game.draws.push(remaining[randomInt(remaining.length)]);
  if (game.draws.length === game.settings.maxNumber) {
    game.status = "finished";
    game.nextDrawAt = null;
  }
}

export function advance(game: Game, now = Date.now()): boolean {
  if (game.status !== "live" || game.settings.mode !== "auto" || game.nextDrawAt === null) return false;
  let changed = false;
  while (game.status === "live" && game.nextDrawAt !== null && now >= game.nextDrawAt) {
    draw(game);
    changed = true;
    if (game.status === "live") game.nextDrawAt! += game.settings.interval * 1000;
  }
  return changed;
}

export function act(game: Game, action: Record<string, unknown>, now = Date.now()): void {
  switch (action.type) {
    case "settings": {
      if (game.status !== "setup") throw new GameError("Settings are locked after the round starts.");
      const s = action.settings as Record<string, unknown> | undefined;
      if (!s || typeof s !== "object") throw new GameError("Missing game settings.");
      if (s.mode !== "manual" && s.mode !== "auto") throw new GameError("Choose manual or automatic calling.");
      if (!["INR", "USD", "GBP", "EUR"].includes(String(s.currency))) throw new GameError("Unsupported currency.");
      game.settings = {
        name: text(s.name, "Game name"),
        maxNumber: integer(s.maxNumber, 1, 999, "Maximum number"),
        mode: s.mode,
        interval: integer(s.interval, 2, 120, "Draw interval"),
        ticketPrice: integer(s.ticketPrice, 0, 10000000, "Ticket price in minor units"),
        currency: String(s.currency),
      };
      break;
    }
    case "start":
      if (game.status !== "setup" && game.status !== "paused") throw new GameError("This round cannot be started.");
      game.status = "live";
      game.nextDrawAt = game.settings.mode === "auto" ? now + game.settings.interval * 1000 : null;
      break;
    case "pause":
      if (game.status !== "live") throw new GameError("The round is not live.");
      game.status = "paused";
      game.nextDrawAt = null;
      break;
    case "draw":
      if (game.status !== "live" || game.settings.mode !== "manual") throw new GameError("Start a manual round to draw a number.");
      draw(game);
      break;
    case "reset":
      game.status = "setup";
      game.round++;
      game.draws = [];
      game.nextDrawAt = null;
      game.prizes.forEach(p => { p.winners = []; });
      break;
    case "player-add":
      if (game.players.length >= 500) throw new GameError("Maximum 500 players per game.");
      game.players.push({ id: randomUUID(), name: text(action.name, "Player name"), tickets: integer(action.tickets, 1, 100, "Tickets") });
      break;
    case "player-remove":
      if (game.prizes.some(p => p.winners.includes(String(action.id)))) throw new GameError("Remove this player's prize awards before removing them.");
      game.players = game.players.filter(p => p.id !== action.id);
      break;
    case "prize-add":
      if (game.status !== "setup") throw new GameError("Prize positions are locked after the round starts.");
      if (game.prizes.length >= 20) throw new GameError("Maximum 20 prize positions.");
      game.prizes.push({ id: randomUUID(), name: text(action.name, "Prize name"), weight: integer(action.weight, 1, 1000, "Prize weight"), winners: [] });
      break;
    case "prize-remove":
      if (game.status !== "setup") throw new GameError("Prize positions are locked after the round starts.");
      game.prizes = game.prizes.filter(p => p.id !== action.id);
      break;
    case "prize-weight": {
      if (game.status !== "setup") throw new GameError("Prize allocations are locked after the round starts.");
      const prize = game.prizes.find(p => p.id === action.id);
      if (!prize) throw new GameError("Prize not found.");
      prize.weight = integer(action.weight, 1, 1000, "Prize weight");
      break;
    }
    case "award": {
      if (!game.draws.length) throw new GameError("Draw a number before recording a winner.");
      const prize = game.prizes.find(p => p.id === action.id);
      if (!prize) throw new GameError("Prize not found.");
      if (!Array.isArray(action.winners) || action.winners.some(id => typeof id !== "string" || !game.players.some(p => p.id === id)))
        throw new GameError("Choose registered players.");
      if (action.verified !== true) throw new GameError("Verify the physical tickets against the draw history first.");
      prize.winners = [...new Set(action.winners as string[])];
      break;
    }
    default: throw new GameError("Unknown game action.");
  }
}

