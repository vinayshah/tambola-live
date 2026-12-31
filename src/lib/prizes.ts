import type { PublicGame } from "./game";

export function prizeAmounts(game: Pick<PublicGame, "players" | "settings" | "prizes">): number[] {
  const pool = game.players.reduce((sum, p) => sum + p.tickets, 0) * game.settings.ticketPrice;
  const total = game.prizes.reduce((sum, p) => sum + p.weight, 0);
  if (!total) return game.prizes.map(() => 0);
  const raw = game.prizes.map(p => pool * p.weight / total);
  const amounts = raw.map(Math.floor);
  const order = raw.map((n, i) => ({ i, fraction: n - amounts[i] })).sort((a, b) => b.fraction - a.fraction);
  const remainder = pool - amounts.reduce((sum, n) => sum + n, 0);
  for (let i = 0; i < remainder; i++) amounts[order[i].i]++;
  return amounts;
}
