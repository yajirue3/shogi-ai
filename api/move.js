import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const YaneuraOuFactory = require("@mizarjp/yaneuraou.k-p");

let enginePromise = null;
let queue = Promise.resolve();
let waiters = [];
let lastInfo = {};

function handleLine(line) {
  if (line.startsWith("info ")) {
    const info = {};
    const depth = line.match(/\bdepth (\d+)/);
    const cp = line.match(/\bscore cp (-?\d+)/);
    const mate = line.match(/\bscore mate (-?\d+)/);
    const nodes = line.match(/\bnodes (\d+)/);
    const pv = line.match(/\bpv (.+)$/);
    if (depth) info.depth = Number(depth[1]);
    if (cp) info.scoreCp = Number(cp[1]);
    if (mate) info.mate = Number(mate[1]);
    if (nodes) info.nodes = Number(nodes[1]);
    if (pv) info.pv = pv[1];
    if (Object.keys(info).length) lastInfo = { ...lastInfo, ...info };
  }
  const index = waiters.findIndex((w) => line.startsWith(w.prefix));
  if (index >= 0) {
    const [waiter] = waiters.splice(index, 1);
    waiter.resolve(line);
  }
}

function waitFor(prefix, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`engine timeout: ${prefix}`)), timeoutMs);
    waiters.push({
      prefix,
      resolve: (line) => {
        clearTimeout(timer);
        resolve(line);
      },
    });
  });
}

async function getEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const engine = await YaneuraOuFactory();
      engine.addMessageListener(handleLine);
      engine.postMessage("usi");
      await waitFor("usiok", 30000);
      engine.postMessage("setoption name USI_Hash value 128");
      engine.postMessage("setoption name Threads value 1");
      engine.postMessage("setoption name MinimumThinkingTime value 1000");
      engine.postMessage("setoption name USI_OwnBook value false");
      engine.postMessage("isready");
      await waitFor("readyok", 60000);
      return engine;
    })().catch((error) => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

async function computeBestMove(moves, skill, movetime) {
  const engine = await getEngine();
  lastInfo = {};
  engine.postMessage(`setoption name SkillLevel value ${skill}`);
  engine.postMessage(moves.length ? `position startpos moves ${moves.join(" ")}` : "position startpos");
  const result = waitFor("bestmove", movetime + 30000);
  engine.postMessage(`go movetime ${movetime}`);
  const line = await result;
  return { bestmove: line.split(/\s+/)[1] ?? "resign", info: lastInfo };
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      await getEngine();
      return res.status(200).json({ ok: true, engine: "YaneuraOu NNUE KP256" });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
    const { moves = [], skill = 10, movetime = 1000 } = req.body ?? {};
    if (!Array.isArray(moves) || moves.length > 512 || moves.some((m) => typeof m !== "string" || !/^[1-9][a-i][1-9][a-i]\+?$|^[PLNSGBR]\*[1-9][a-i]$/.test(m))) {
      return res.status(400).json({ error: "invalid moves" });
    }
    const clampedSkill = Math.min(20, Math.max(0, Number(skill) || 0));
    const clampedMovetime = Math.min(3000, Math.max(100, Number(movetime) || 1000));
    const task = queue.then(() => computeBestMove(moves, clampedSkill, clampedMovetime));
    queue = task.catch(() => {});
    const result = await task;
    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : "engine error" });
  }
}
