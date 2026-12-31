import assert from "node:assert/strict";
import test from "node:test";
import { act, advance, newGame, publicGame } from "../src/lib/game";
import { prizeAmounts } from "../src/lib/prizes";

test("manual draws exhaust the range exactly once and only reset in a new round", () => {
  const game = newGame();
  game.settings.maxNumber = 99;
  act(game, { type: "start" });
  for (let i = 0; i < 99; i++) act(game, { type: "draw" });
  assert.equal(new Set(game.draws).size, 99);
  assert.deepEqual([...game.draws].sort((a, b) => a - b), Array.from({ length: 99 }, (_, i) => i + 1));
  assert.equal(game.status, "finished");
  assert.throws(() => act(game, { type: "draw" }));
  act(game, { type: "reset" });
  assert.equal(game.draws.length, 0);
  assert.equal(game.status, "setup");
  assert.equal(game.round, 2);
});

test("automatic schedule catches up, pauses, resumes without drawing during the pause", () => {
  const game = newGame();
  game.settings.mode = "auto";
  game.settings.maxNumber = 5;
  act(game, { type: "start" }, 1000);
  assert.equal(advance(game, 5999), false);
  assert.equal(advance(game, 16000), true);
  assert.equal(game.draws.length, 3);
  act(game, { type: "pause" }, 16000);
  advance(game, 100000);
  assert.equal(game.draws.length, 3);
  act(game, { type: "start" }, 100000);
  assert.equal(game.nextDrawAt, 105000);
  advance(game, 120000);
  assert.equal(game.draws.length, 5);
  assert.equal(game.status, "finished");
  assert.equal(game.nextDrawAt, null);
});

test("settings and prize positions lock after starting; maximum one is supported", () => {
  const game = newGame();
  act(game, { type: "settings", settings: { ...game.settings, maxNumber: 1 } });
  act(game, { type: "start" });
  assert.throws(() => act(game, { type: "settings", settings: game.settings }));
  assert.throws(() => act(game, { type: "prize-add", name: "Test", weight: 10 }));
  act(game, { type: "draw" });
  assert.deepEqual(game.draws, [1]);
  assert.equal(game.status, "finished");
});

test("invalid inputs do not change game settings", () => {
  const game = newGame();
  for (const maxNumber of [0, -1, 1000, 5.5, "99", null]) {
    assert.throws(() => act(game, { type: "settings", settings: { ...game.settings, maxNumber } }));
  }
  assert.equal(game.settings.maxNumber, 99);
  assert.throws(() => act(game, { type: "player-add", name: " ", tickets: 1 }));
  assert.throws(() => act(game, { type: "player-add", name: "Test", tickets: -1 }));
});

test("player registration closes on start, stays closed while paused and finished, and reopens for a new round", () => {
  const game = newGame();
  game.settings.maxNumber = 1;
  const addPlayer = { type: "player-add", name: "Priya", tickets: 2 };
  act(game, addPlayer);
  const players = structuredClone(game.players);
  const expectClosed = () => {
    assert.throws(() => act(game, addPlayer), /Player registration is closed/);
    assert.deepEqual(game.players, players);
  };
  act(game, { type: "start" });
  expectClosed();
  act(game, { type: "pause" });
  expectClosed();
  act(game, { type: "start" });
  act(game, { type: "draw" });
  assert.equal(game.status, "finished");
  expectClosed();
  act(game, { type: "reset" });
  act(game, { type: "player-add", name: "Alex", tickets: 1 });
  assert.deepEqual(game.players.map(player => player.name), ["Priya", "Alex"]);
});

test("verified winners must be registered; new rounds preserve roster but clear awards", () => {
  const game = newGame();
  act(game, { type: "player-add", name: "Priya", tickets: 2 });
  act(game, { type: "player-add", name: "Alex", tickets: 1 });
  act(game, { type: "start" });
  act(game, { type: "draw" });
  const id = game.prizes[0].id;
  assert.throws(() => act(game, { type: "award", id, winners: ["missing"], verified: true }));
  assert.throws(() => act(game, { type: "award", id, winners: [game.players[0].id] }));
  act(game, { type: "award", id, winners: game.players.map(p => p.id), verified: true });
  assert.equal(game.prizes[0].winners.length, 2);
  assert.throws(() => act(game, { type: "player-remove", id: game.players[0].id }));
  act(game, { type: "reset" });
  assert.equal(game.prizes[0].winners.length, 0);
  assert.equal(game.players.length, 2);
});

test("prize allocations conserve every minor unit, including small pots", () => {
  const game = newGame();
  game.settings.ticketPrice = 101;
  act(game, { type: "player-add", name: "Priya", tickets: 3 });
  assert.equal(prizeAmounts(game).reduce((a, b) => a + b, 0), 303);
  game.settings.ticketPrice = 1;
  assert.equal(prizeAmounts(game).reduce((a, b) => a + b, 0), 3);
  game.prizes = [];
  assert.deepEqual(prizeAmounts(game), []);
});

test("public state never contains manager credentials", () => {
  const game = newGame();
  const result = publicGame(game);
  assert.equal("managerToken" in result, false);
  assert.equal(JSON.stringify(result).includes(game.managerToken), false);
});
