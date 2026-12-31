import { randomInt, randomUUID } from "node:crypto";

export type Player = { id: string; name: string; tickets: number };
export type Prize = { id: string; name: string; weight: number; winners: string[] };
export type Claim = {
  id: string;
  prizeId: string;
  playerId: string;
  rank: number;
  calledAt: number;
  drawCount: number;
  number: number;
  status: "pending" | "verified" | "rejected";
};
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
  playerTokens: Record<string, string>;
  claims: Claim[];
  prizes: Prize[];
  draws: number[];
  nextDrawAt: number | null;
  createdAt: number;
};
export type PublicGame = Omit<Game, "managerToken" | "playerTokens"> & {
  claimedPlayerIds: string[];
  currentPlayerId: string | null;
};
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
    playerTokens: {},
    claims: [],
    prizes: [
      ["Early five", 10], ["Four corners", 10], ["Top line", 15],
      ["Middle line", 15], ["Bottom line", 15], ["Full house", 35],
    ].map(([name, weight]) => ({ id: randomUUID(), name: String(name), weight: Number(weight), winners: [] })),
    draws: [],
    nextDrawAt: null,
    createdAt: Date.now(),
  };
}

export function publicGame(game: Game, playerToken?: string): PublicGame {
  const { managerToken: _token, playerTokens, ...state } = game;
  void _token;
  return {
    ...state,
    claimedPlayerIds: Object.keys(playerTokens),
    currentPlayerId: playerToken ? Object.keys(playerTokens).find(id => playerTokens[id] === playerToken) ?? null : null,
  };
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

function addPlayer(game: Game, action: Record<string, unknown>): Player {
  if (game.status !== "setup") throw new GameError("Player registration is closed after the round starts. Start a new round to add players.");
  if (game.players.length >= 500) throw new GameError("Maximum 500 players per game.");
  const name = text(action.name, "Player name");
  if (game.players.some(player => player.name.toLowerCase() === name.toLowerCase()))
    throw new GameError("That name is already registered. Select it from the list or use a different name.", 409);
  const player = { id: randomUUID(), name, tickets: integer(action.tickets, 1, 100, "Tickets") };
  game.players.push(player);
  return player;
}

export function playerAct(game: Game, action: Record<string, unknown>, playerToken: string, now = Date.now()): void {
  const currentPlayerId = Object.keys(game.playerTokens).find(id => game.playerTokens[id] === playerToken);
  if (action.type === "player-join") {
    if (currentPlayerId) {
      if (action.playerId === currentPlayerId || (typeof action.name === "string" && game.players.find(p => p.id === currentPlayerId)?.name.toLowerCase() === action.name.trim().toLowerCase())) return;
      throw new GameError("This browser is already registered as a player.", 409);
    }
    let player: Player;
    if (action.playerId !== undefined) {
      const selected = game.players.find(p => p.id === action.playerId);
      if (!selected) throw new GameError("Select a registered player.");
      if (game.playerTokens[selected.id]) throw new GameError("That name is already in use on another device. Choose a different name.", 409);
      player = selected;
    } else {
      player = addPlayer(game, action);
    }
    game.playerTokens[player.id] = playerToken;
    return;
  }
  if (action.type !== "prize-claim") throw new GameError("Unknown player action.");
  if (!currentPlayerId) throw new GameError("Select your player name before calling an award.", 403);
  if (action.round !== game.round) throw new GameError("The round changed. Refresh before calling an award.", 409);
  if (game.status === "setup" || !game.draws.length) throw new GameError("Wait for the first number before calling an award.");
  const prize = game.prizes.find(p => p.id === action.prizeId);
  if (!prize) throw new GameError("Prize not found.");
  if (game.claims.some(claim => claim.playerId === currentPlayerId && claim.prizeId === prize.id))
    throw new GameError("You have already called this award.", 409);
  game.claims.push({
    id: randomUUID(), prizeId: prize.id, playerId: currentPlayerId,
    rank: game.claims.filter(claim => claim.prizeId === prize.id).length + 1,
    calledAt: now, drawCount: game.draws.length, number: game.draws.at(-1)!,
    status: "pending",
  });
  if (game.status === "live") {
    game.status = "paused";
    game.nextDrawAt = null;
  }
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
      if (game.claims.some(claim => claim.status === "pending")) throw new GameError("Verify or reject pending award calls before resuming.");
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
      game.claims = [];
      game.nextDrawAt = null;
      game.prizes.forEach(p => { p.winners = []; });
      break;
    case "player-add":
      addPlayer(game, action);
      break;
    case "player-remove":
      if (game.claims.some(claim => claim.playerId === action.id)) throw new GameError("Start a new round before removing a player with award calls.");
      if (game.prizes.some(p => p.winners.includes(String(action.id)))) throw new GameError("Remove this player's prize awards before removing them.");
      game.players = game.players.filter(p => p.id !== action.id);
      delete game.playerTokens[String(action.id)];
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
      game.claims.filter(claim => claim.prizeId === prize.id).forEach(claim => {
        if (prize.winners.includes(claim.playerId)) claim.status = "verified";
        else if (claim.status === "verified") claim.status = "pending";
      });
      break;
    }
    case "claim-reject": {
      const claim = game.claims.find(claim => claim.id === action.id);
      if (!claim) throw new GameError("Award call not found.");
      claim.status = "rejected";
      const prize = game.prizes.find(prize => prize.id === claim.prizeId);
      if (prize) prize.winners = prize.winners.filter(id => id !== claim.playerId);
      break;
    }
    default: throw new GameError("Unknown game action.");
  }
}

