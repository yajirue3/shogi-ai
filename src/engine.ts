export interface EngineInfo {
  depth?: number;
  scoreCp?: number;
  mate?: number;
  nodes?: number;
  pv?: string;
}

/** 中継サーバー（Vercel Function）上のやねうら王と通信するクライアント。 */
export class ShogiEngine {
  private infoHandler: ((info: EngineInfo) => void) | null = null;
  private controller: AbortController | null = null;

  async init(onInfo: (info: EngineInfo) => void): Promise<void> {
    this.infoHandler = onInfo;
    const response = await fetch("/api/move");
    if (!response.ok) throw new Error("AIサーバーに接続できませんでした。再読み込みしてください。");
  }

  async newGame(): Promise<void> {
    // サーバー側は局面を毎回受け取るため、初期化は不要。
  }

  async bestMove(moves: string[], skillLevel: number, movetimeMs: number): Promise<string> {
    this.controller = new AbortController();
    const response = await fetch("/api/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moves, skill: skillLevel, movetime: movetimeMs }),
      signal: this.controller.signal,
    });
    if (!response.ok) throw new Error("AIサーバーでエラーが起きました。もう一度お試しください。");
    const data = (await response.json()) as { bestmove: string; info?: EngineInfo };
    if (data.info && this.infoHandler) this.infoHandler(data.info);
    return data.bestmove;
  }

  stop(): void {
    this.controller?.abort();
  }
}
