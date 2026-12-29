import YaneuraOuFactory from "@mizarjp/yaneuraou.k-p";

export interface EngineInfo {
  depth?: number;
  scoreCp?: number;
  mate?: number;
  nodes?: number;
  pv?: string;
}

type Listener = (line: string) => void;

interface EngineModule {
  addMessageListener(listener: Listener): void;
  removeMessageListener(listener: Listener): void;
  postMessage(command: string): void;
  terminate(): void;
}

export class ShogiEngine {
  private module: EngineModule | null = null;
  private waiters: Array<{ prefix: string; resolve: (line: string) => void }> = [];
  private infoHandler: ((info: EngineInfo) => void) | null = null;
  private searching = false;

  async init(onInfo: (info: EngineInfo) => void): Promise<void> {
    if (!window.crossOriginIsolated || typeof SharedArrayBuffer === "undefined") {
      throw new Error("このブラウザ環境ではSharedArrayBufferが使えません。COOP/COEPヘッダー付きで配信してください。");
    }
    this.infoHandler = onInfo;
    const factory = YaneuraOuFactory as unknown as (options: {
      locateFile: (path: string) => string;
    }) => Promise<EngineModule>;
    this.module = await factory({
      locateFile: (path) => `/engine/${path}`,
    });
    this.module.addMessageListener((line) => this.handleLine(line));
    this.send("usi");
    await this.waitFor("usiok", 30_000);
    this.send("setoption name USI_Hash value 128");
    this.send("setoption name Threads value 1");
    this.send("setoption name MinimumThinkingTime value 1000");
    this.send("setoption name USI_OwnBook value false");
    this.send("isready");
    await this.waitFor("readyok", 60_000);
  }

  private handleLine(line: string): void {
    if (line.startsWith("info ")) this.parseInfo(line);
    const index = this.waiters.findIndex((w) => line.startsWith(w.prefix));
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1);
      waiter.resolve(line);
    }
  }

  private parseInfo(line: string): void {
    if (!this.infoHandler) return;
    const info: EngineInfo = {};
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
    if (Object.keys(info).length) this.infoHandler(info);
  }

  private send(command: string): void {
    if (!this.module) throw new Error("エンジンが初期化されていません");
    this.module.postMessage(command);
  }

  private waitFor(prefix: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.resolve !== wrapped);
        reject(new Error(`エンジン応答待ちがタイムアウトしました: ${prefix}`));
      }, timeoutMs);
      const wrapped = (line: string) => {
        window.clearTimeout(timer);
        resolve(line);
      };
      this.waiters.push({ prefix, resolve: wrapped });
    });
  }

  async newGame(): Promise<void> {
    if (this.searching) this.send("stop");
    this.send("usinewgame");
    this.send("isready");
    await this.waitFor("readyok", 30_000);
  }

  async bestMove(moves: string[], skillLevel: number, movetimeMs: number): Promise<string> {
    this.send(`setoption name SkillLevel value ${skillLevel}`);
    this.send(moves.length ? `position startpos moves ${moves.join(" ")}` : "position startpos");
    this.searching = true;
    try {
      const resultPromise = this.waitFor("bestmove", movetimeMs + 30_000);
      this.send(`go movetime ${movetimeMs}`);
      const line = await resultPromise;
      return line.split(/\s+/)[1] ?? "resign";
    } finally {
      this.searching = false;
    }
  }

  stop(): void {
    if (this.searching) this.send("stop");
  }
}
