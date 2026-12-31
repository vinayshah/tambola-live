import { Redis } from "@upstash/redis";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Game, GameError } from "./game";

const directory = path.join(process.cwd(), ".data");
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;
let queue: Promise<unknown> = Promise.resolve();

function checkStorage() {
  if (process.env.VERCEL && !redis) throw new GameError("Connect an Upstash Redis database and set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.", 503);
}
function key(id: string) {
  if (!/^[A-F0-9]{8}$/.test(id)) throw new GameError("Game not found. Check the room code.", 404);
  return `tambola:${id}`;
}
async function load(id: string): Promise<Game> {
  const storageKey = key(id);
  const value = redis ? await redis.get<Game>(storageKey) : await readFile(path.join(directory, `${id}.json`), "utf8").then(s => JSON.parse(s) as Game).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!value) throw new GameError("Game not found. Check the room code.", 404);
  value.playerTokens ??= {};
  value.claims ??= [];
  return value;
}
async function saveLocal(game: Game) {
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `${game.id}.json`);
  const temp = `${file}.tmp`;
  await writeFile(temp, JSON.stringify(game), { mode: 0o600 });
  await rename(temp, file);
}
function serial<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => {});
  return result;
}

export async function createGame(game: Game): Promise<void> {
  checkStorage();
  if (redis) {
    const result = await redis.set(key(game.id), JSON.stringify(game), { nx: true });
    if (!result) throw new GameError("Room code collision. Please try again.", 409);
  } else {
    await serial(async () => {
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, `${game.id}.json`), JSON.stringify(game), { flag: "wx", mode: 0o600 });
    });
  }
}

export async function updateGame(id: string, update: (game: Game) => boolean): Promise<Game> {
  checkStorage();
  key(id);
  const work = async () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const game = await load(id);
      const version = game.version;
      if (!update(game)) return game;
      game.version++;
      if (!redis) { await saveLocal(game); return game; }
      // Compare-and-swap preserves call order across simultaneous requests.
      const saved = await redis.eval<[number, string], number>(
        "local g=redis.call('GET',KEYS[1]); if not g then return 0 end; if cjson.decode(g).version~=tonumber(ARGV[1]) then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1",
        [key(id)], [version, JSON.stringify(game)],
      );
      if (saved === 1) return game;
    }
    throw new GameError("The game is busy. Please try again.", 409);
  };
  return redis ? work() : serial(work);
}
