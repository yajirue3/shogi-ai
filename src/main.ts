import {
  Color,
  InitialPositionType,
  Move,
  PieceType,
  Position,
  Square,
  handPieceTypes,
  standardPieceName,
} from "tsshogi";
import { ShogiEngine, type EngineInfo } from "./engine";
import { guideFor, movementDiagram, pieceGuides } from "./guide";
import "./style.css";

type Side = Color.BLACK | Color.WHITE;
type Selection = { kind: "square"; square: Square } | { kind: "hand"; piece: PieceType } | null;

const difficulties = [
  { label: "入門", skill: 0, movetime: 300 },
  { label: "初級", skill: 5, movetime: 500 },
  { label: "中級", skill: 10, movetime: 1000 },
  { label: "上級", skill: 15, movetime: 2000 },
  { label: "最強", skill: 20, movetime: 3000 },
] as const;

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <header class="topbar">
    <div class="brand"><span class="brand-mark">将</span><div><h1>将棋AI</h1><p>やねうら王 WASM</p></div></div>
    <div id="status" class="status">エンジンを読み込んでいます…</div>
  </header>
  <section class="hud">
    <div class="hud-item level-box"><span id="level-label">Lv.1</span><div class="xp-bar"><div id="xp-fill"></div></div><span id="xp-label">0 XP</span></div>
    <div class="hud-item">🔥 コンボ <strong id="combo">0</strong></div>
    <div class="hud-item">⚔️ 取った駒 <strong id="captures">0</strong></div>
    <div class="hud-item mission" id="mission">ミッション: 駒を1つ取ろう</div>
  </section>
  <canvas id="particles"></canvas>
  <main class="layout">
    <section class="board-panel">
      <div class="player-row" id="top-player">
        <span class="player-name" id="top-hand-label"></span>
        <div id="top-hand" class="hand"></div>
      </div>
      <div class="board-wrap"><div id="files" class="files"></div><div id="board" class="board" aria-label="将棋盤"></div><div id="ranks" class="ranks"></div></div>
      <div class="player-row" id="bottom-player">
        <span class="player-name" id="bottom-hand-label"></span>
        <div id="bottom-hand" class="hand"></div>
      </div>
      <div class="piece-info" id="piece-info" hidden></div>
      <p class="hint" id="hint">指したい駒をタップしてください</p>
    </section>
    <aside class="side-panel">
      <div class="control-group">
        <span class="control-label">あなたの手番</span>
        <div class="segmented" id="side-segment">
          <button data-side="black" class="active">☗ 先手</button>
          <button data-side="white">☖ 後手</button>
        </div>
      </div>
      <div class="control-group">
        <span class="control-label">AIの強さ</span>
        <div class="segmented wrap" id="difficulty-segment">
          ${difficulties.map((d, i) => `<button data-diff="${i}" class="${i === 2 ? "active" : ""}">${d.label}</button>`).join("")}
        </div>
      </div>
      <div class="buttons">
        <button id="new-game" class="primary">新規対局</button>
        <button id="undo">待った</button>
        <button id="resign">投了</button>
      </div>
      <div class="eval-box">
        <div class="eval-head"><span>形勢</span><strong id="eval">-</strong></div>
        <div class="eval-bar"><div id="eval-fill"></div></div>
        <div class="eval-meta"><span>深さ <b id="depth">-</b></span><span>局面 <b id="nodes">-</b></span></div>
        <p class="pv" id="pv">読み筋はここに表示されます</p>
      </div>
      <h2>棋譜</h2>
      <ol id="moves" class="moves"></ol>
      <button id="copy" class="secondary">USI棋譜をコピー</button>
      <button id="guide-open" class="secondary">駒の動きを見る</button>
    </aside>
  </main>
  <div id="toast" class="toast" hidden></div>
  <div id="banner" class="banner" hidden></div>
  <footer class="footer">このサイトは全てMuse AIが制作しました</footer>
  <div id="guide" class="modal" hidden>
    <div class="guide-card">
      <div class="guide-head"><h2>駒の動き</h2><button id="guide-close">閉じる</button></div>
      <p class="guide-note">●は1マス、→はその方向に何マスでも、◎は跳ぶ動きです。相手の陣地（奥3段）に入ると多くの駒が成れます。取った駒は持ち駒として自分の駒にできます。</p>
      <div class="guide-grid">
        ${pieceGuides.map((g) => `<article class="guide-item">${movementDiagram(g)}<div><h3>${g.name}<span>（${g.reading}）</span></h3><p>${g.description}</p></div></article>`).join("")}
      </div>
    </div>
  </div>
  <div id="promotion" class="modal" hidden>
    <div class="modal-card"><p>成りますか？</p><div><button id="promote-yes">成る</button><button id="promote-no">成らない</button></div></div>
  </div>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $<HTMLDivElement>("board");
const statusEl = $<HTMLDivElement>("status");
let selectedSide: "black" | "white" = "black";
let selectedDifficulty = 2;

let position = new Position();
position.reset(InitialPositionType.STANDARD);
let humanSide: Side = Color.BLACK;
let selection: Selection = null;
let legalTargets = new Map<string, Move[]>();
let history: Move[] = [];
let gameOver = false;
let engineReady = false;
let engineThinking = false;
let generation = 0;
const positionCounts = new Map<string, number>();

const engine = new ShogiEngine();

function opposite(color: Side): Side {
  return color === Color.BLACK ? Color.WHITE : Color.BLACK;
}

function squareKey(square: Square): string {
  return `${square.file},${square.rank}`;
}

function allLegalMoves(): Move[] {
  const moves: Move[] = [];
  const fromSquares = position.board.listSquaresByColor(position.color);
  for (const from of fromSquares) {
    for (const to of Square.all) {
      const move = position.createMove(from, to);
      if (!move) continue;
      for (const candidate of [move, move.withPromote()]) {
        if (position.isValidMove(candidate)) moves.push(candidate);
      }
    }
  }
  for (const piece of handPieceTypes) {
    if (position.hand(position.color).count(piece) === 0) continue;
    for (const to of Square.all) {
      const move = position.createMove(piece, to);
      if (move && position.isValidMove(move)) moves.push(move);
    }
  }
  // createMove/withPromote can yield duplicates for non-promotable pieces.
  return [...new Map(moves.map((m) => [m.usi, m])).values()];
}

function movesFromSelection(): Move[] {
  if (!selection) return [];
  return allLegalMoves().filter((move) => {
    if (selection!.kind === "square") {
      return move.from instanceof Square && move.from.equals(selection!.square);
    }
    return move.from === selection!.piece;
  });
}

function refreshTargets(): void {
  legalTargets = new Map();
  for (const move of movesFromSelection()) {
    const key = squareKey(move.to);
    legalTargets.set(key, [...(legalTargets.get(key) ?? []), move]);
  }
}

function pieceLabel(type: PieceType): string {
  const labels: Partial<Record<PieceType, string>> = {
    [PieceType.PROM_PAWN]: "と",
    [PieceType.PROM_LANCE]: "成香",
    [PieceType.PROM_KNIGHT]: "成桂",
    [PieceType.PROM_SILVER]: "成銀",
    [PieceType.HORSE]: "馬",
    [PieceType.DRAGON]: "龍",
  };
  return labels[type] ?? standardPieceName(type);
}

function renderHand(element: HTMLElement, color: Side, interactive: boolean): void {
  element.innerHTML = "";
  const counts = position.hand(color).counts.filter((c) => c.count > 0);
  if (!counts.length) {
    element.innerHTML = `<span class="empty-hand">なし</span>`;
    return;
  }
  for (const { type, count } of counts) {
    const button = document.createElement("button");
    button.className = "hand-piece";
    if (selection?.kind === "hand" && selection.piece === type) button.classList.add("selected");
    button.textContent = `${pieceLabel(type)}${count > 1 ? ` ×${count}` : ""}`;
    button.disabled = !interactive;
    button.onclick = () => {
      selection = selection?.kind === "hand" && selection.piece === type ? null : { kind: "hand", piece: type };
      refreshTargets();
      render();
    };
    element.append(button);
  }
}

function render(): void {
  const flipped = humanSide === Color.WHITE;
  const files = flipped ? [1,2,3,4,5,6,7,8,9] : [9,8,7,6,5,4,3,2,1];
  const ranks = flipped ? [9,8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8,9];
  const last = history.at(-1);
  const rankLabels = ["一","二","三","四","五","六","七","八","九"];
  $<HTMLDivElement>("files").innerHTML = files.map((f) => `<span>${f}</span>`).join("");
  $<HTMLDivElement>("ranks").innerHTML = ranks.map((r) => `<span>${rankLabels[r - 1]}</span>`).join("");
  boardEl.innerHTML = "";
  for (const rank of ranks) {
    for (const file of files) {
      const square = new Square(file, rank);
      const piece = position.board.at(square);
      const button = document.createElement("button");
      button.className = "square";
      
      if (selection?.kind === "square" && selection.square.equals(square)) button.classList.add("selected");
      const targets = legalTargets.get(squareKey(square));
      if (targets?.length) {
        button.classList.add("target");
        if (targets.some((m) => m.capturedPieceType)) button.classList.add("capture-target");
      }
      if (last && last.to.equals(square)) button.classList.add("last");
      if (piece?.type === PieceType.KING && position.checked && piece.color === position.color) button.classList.add("checked");
      if (piece) {
        const span = document.createElement("span");
        span.className = `piece ${piece.color === humanSide ? "mine" : "theirs"}`;
        if (piece.type.startsWith("prom") || piece.type === PieceType.HORSE || piece.type === PieceType.DRAGON) span.classList.add("promoted");
        span.textContent = pieceLabel(piece.type);
        button.append(span);
      }
      button.onclick = () => onSquare(square);
      boardEl.append(button);
    }
  }
  const top = opposite(humanSide);
  $<HTMLSpanElement>("top-hand-label").textContent = top === Color.BLACK ? "☗ AIの持ち駒" : "☖ AIの持ち駒";
  $<HTMLSpanElement>("bottom-hand-label").textContent = humanSide === Color.BLACK ? "☗ あなたの持ち駒" : "☖ あなたの持ち駒";
  renderHand($("top-hand"), top, false);
  renderHand($("bottom-hand"), humanSide, isHumanTurn());
  const movesEl = $<HTMLOListElement>("moves");
  movesEl.innerHTML = history.map((m) => `<li>${m.usi}</li>`).join("");
  movesEl.scrollTop = movesEl.scrollHeight;
  $<HTMLDivElement>("top-player").classList.toggle("turn", position.color === top && !gameOver);
  $<HTMLDivElement>("bottom-player").classList.toggle("turn", position.color === humanSide && !gameOver);
  const infoEl = $<HTMLDivElement>("piece-info");
  const selectedType = selection?.kind === "hand"
    ? selection.piece
    : selection?.kind === "square"
      ? position.board.at(selection.square)?.type
      : undefined;
  const guide = selectedType ? guideFor(selectedType) : undefined;
  if (guide) {
    infoEl.hidden = false;
    infoEl.innerHTML = `${movementDiagram(guide)}<div><strong>${guide.name}（${guide.reading}）</strong><p>${guide.description}</p></div>`;
  } else {
    infoEl.hidden = true;
    infoEl.innerHTML = "";
  }
  $<HTMLParagraphElement>("hint").textContent = gameOver
    ? "対局終了。新規対局で再開できます"
    : engineThinking
      ? "AIが考えています…"
      : selection
        ? "移動先をタップしてください"
        : "指したい駒をタップしてください";
  $<HTMLButtonElement>("undo").disabled = engineThinking || history.length < 2;
  $<HTMLButtonElement>("resign").disabled = gameOver || !engineReady;
}

function isHumanTurn(): boolean {
  return engineReady && !gameOver && !engineThinking && position.color === humanSide;
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

async function choosePromotion(moves: Move[]): Promise<Move> {
  if (moves.length === 1) return moves[0];
  const modal = $<HTMLDivElement>("promotion");
  modal.hidden = false;
  return new Promise((resolve) => {
    $<HTMLButtonElement>("promote-yes").onclick = () => {
      modal.hidden = true;
      resolve(moves.find((m) => m.promote) ?? moves[0]);
    };
    $<HTMLButtonElement>("promote-no").onclick = () => {
      modal.hidden = true;
      resolve(moves.find((m) => !m.promote) ?? moves[0]);
    };
  });
}

async function onSquare(square: Square): Promise<void> {
  if (!isHumanTurn()) return;
  const targets = legalTargets.get(squareKey(square));
  if (selection && targets?.length) {
    const move = await choosePromotion(targets);
    selection = null;
    legalTargets.clear();
    applyMove(move);
    if (!gameOver) void aiMove();
    return;
  }
  const piece = position.board.at(square);
  if (piece?.color === humanSide) {
    selection = selection?.kind === "square" && selection.square.equals(square)
      ? null
      : { kind: "square", square };
  } else {
    selection = null;
  }
  refreshTargets();
  render();
}

function recordPosition(): number {
  const key = position.sfen.split(" ").slice(0, 3).join(" ");
  const count = (positionCounts.get(key) ?? 0) + 1;
  positionCounts.set(key, count);
  return count;
}

let xp = Number(localStorage.getItem("shogi-xp") ?? 0);
let combo = 0;
let captureCount = 0;
let missionStage = 0;
const missions = [
  { text: "ミッション: 駒を1つ取ろう", xp: 30 },
  { text: "ミッション: 王手をかけよう", xp: 50 },
  { text: "ミッション: 駒を成ろう", xp: 50 },
  { text: "ミッション: 駒を5つ取ろう", xp: 80 },
  { text: "ミッション: AIに勝とう", xp: 300 },
];
function renderHud(): void {
  const level = Math.floor(Math.sqrt(xp / 100)) + 1;
  const currentLevelXp = (level - 1) ** 2 * 100;
  const nextLevelXp = level ** 2 * 100;
  $<HTMLSpanElement>("level-label").textContent = `Lv.${level}`;
  $<HTMLSpanElement>("xp-label").textContent = `${xp} XP`;
  $<HTMLDivElement>("xp-fill").style.width = `${Math.min(100, ((xp - currentLevelXp) / (nextLevelXp - currentLevelXp)) * 100)}%`;
  $<HTMLElement>("combo").textContent = String(combo);
  $<HTMLElement>("captures").textContent = String(captureCount);
  $<HTMLDivElement>("mission").textContent = missions[Math.min(missionStage, missions.length - 1)].text;
}
function gainXp(amount: number, label: string): void {
  const before = Math.floor(Math.sqrt(xp / 100)) + 1;
  xp += amount;
  localStorage.setItem("shogi-xp", String(xp));
  const after = Math.floor(Math.sqrt(xp / 100)) + 1;
  showToast(`${label} +${amount}XP`);
  if (after > before) {
    window.setTimeout(() => { showBanner(`🎉 Lv.${after} になった！`); playSound("win"); burst(90); }, 900);
  }
  renderHud();
}
function completeMission(stage: number): void {
  if (missionStage !== stage) return;
  const mission = missions[stage];
  missionStage++;
  window.setTimeout(() => gainXp(mission.xp, "ミッションクリア！"), 500);
  renderHud();
}
function burst(count = 50): void {
  const canvas = $<HTMLCanvasElement>("particles");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ["#ffd76a", "#ff5c8a", "#5cc8ff", "#7dff8a", "#ff8a5c"];
  const parts = Array.from({ length: count }, () => ({
    x: window.innerWidth / 2 + (Math.random() - 0.5) * 240,
    y: window.innerHeight * 0.42,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 11 - 4,
    size: Math.random() * 9 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI,
  }));
  const start = performance.now();
  const tick = (now: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const part of parts) {
      part.x += part.vx; part.y += part.vy; part.vy += 0.42; part.rot += 0.12;
      ctx.save(); ctx.translate(part.x, part.y); ctx.rotate(part.rot);
      ctx.fillStyle = part.color; ctx.fillRect(-part.size / 2, -part.size / 2, part.size, part.size * 0.62);
      ctx.restore();
    }
    if (now - start < 1500) requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  requestAnimationFrame(tick);
}
function shake(): void {
  const panel = document.querySelector<HTMLElement>(".board-panel");
  if (!panel) return;
  panel.classList.remove("shake"); void panel.offsetWidth; panel.classList.add("shake");
}

let audioCtx: AudioContext | null = null;
function playSound(kind: "move" | "capture" | "check" | "win"): void {
  try {
    audioCtx ??= new AudioContext();
    const notes = { move: [520], capture: [660, 880], check: [880, 880], win: [523, 659, 784, 1046] }[kind];
    notes.forEach((freq, i) => {
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.frequency.value = freq;
      osc.type = "triangle";
      gain.gain.setValueAtTime(0.12, audioCtx!.currentTime + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx!.currentTime + i * 0.09 + 0.16);
      osc.connect(gain).connect(audioCtx!.destination);
      osc.start(audioCtx!.currentTime + i * 0.09);
      osc.stop(audioCtx!.currentTime + i * 0.09 + 0.18);
    });
  } catch { /* 音が出なくても対局は続く */ }
}
function showToast(text: string): void {
  const toast = $<HTMLDivElement>("toast");
  toast.textContent = text;
  toast.hidden = false;
  toast.classList.remove("pop");
  void toast.offsetWidth;
  toast.classList.add("pop");
  window.setTimeout(() => { toast.hidden = true; }, 1400);
}
function showBanner(text: string): void {
  const banner = $<HTMLDivElement>("banner");
  banner.textContent = text;
  banner.hidden = false;
  banner.classList.remove("pop");
  void banner.offsetWidth;
  banner.classList.add("pop");
  window.setTimeout(() => { banner.hidden = true; }, 1800);
}

function applyMove(move: Move): void {
  const captured = move.capturedPieceType;
  const mover = move.color;
  if (!position.doMove(move)) throw new Error(`不正な指し手です: ${move.usi}`);
  history.push(move);
  if (captured && mover === humanSide) {
    combo++;
    captureCount++;
    showToast(combo >= 2 ? `🔥 ${combo}コンボ！ ${pieceLabel(captured)}ゲット！` : `${pieceLabel(captured)}をゲット！`);
    playSound("capture");
    burst(28 + combo * 10);
    shake();
    gainXp(10 + combo * 5, "駒ゲット");
    completeMission(0);
    if (captureCount >= 5) completeMission(3);
  } else if (mover === humanSide) {
    combo = 0;
    playSound("move");
    gainXp(2, "一手");
  } else {
    playSound("move");
  }
  if (move.promote && mover === humanSide) {
    showBanner("✨ 成った！");
    burst(60);
    gainXp(20, "成り");
    completeMission(2);
  }
  renderHud();
  const repetitions = recordPosition();
  const legal = allLegalMoves();
  if (legal.length === 0) {
    gameOver = true;
    setStatus(position.color === humanSide ? "詰みです。AIの勝ちです。" : "詰みです。あなたの勝ちです。");
    showBanner(position.color === humanSide ? "詰み…" : "🎉 詰み！あなたの勝ち！");
    playSound(position.color === humanSide ? "check" : "win");
    if (position.color !== humanSide) { burst(160); gainXp(150, "勝利"); completeMission(4); }
  } else if (repetitions >= 4) {
    gameOver = true;
    setStatus("千日手です。引き分けです。");
  } else if (position.checked) {
    setStatus(position.color === humanSide ? "王手されています。" : "王手をかけました。");
    showBanner(position.color === humanSide ? "⚠️ 王手！" : "🔥 王手！");
    playSound("check");
    if (position.color !== humanSide) { burst(45); gainXp(25, "王手"); completeMission(1); }
  } else {
    setStatus(position.color === humanSide ? "あなたの番です。" : "AIが考えています…");
  }
  render();
}

async function aiMove(): Promise<void> {
  if (gameOver || position.color === humanSide) return;
  const currentGeneration = generation;
  engineThinking = true;
  setStatus("AIが考えています…");
  render();
  try {
    const difficulty = difficulties[selectedDifficulty];
    const usi = await engine.bestMove(history.map((m) => m.usi), difficulty.skill, difficulty.movetime);
    if (currentGeneration !== generation) return;
    if (usi === "resign") {
      gameOver = true;
      setStatus("AIが投了しました。あなたの勝ちです。");
      return;
    }
    if (usi === "win") {
      gameOver = true;
      setStatus("AIの入玉宣言勝ちです。");
      return;
    }
    const move = position.createMoveByUSI(usi);
    if (!move || !position.isValidMove(move)) throw new Error(`AIが不正な手を返しました: ${usi}`);
    applyMove(move);
  } catch (error) {
    if (currentGeneration === generation) {
      setStatus(error instanceof Error ? error.message : "AIの思考中にエラーが起きました。");
    }
  } finally {
    if (currentGeneration === generation) {
      engineThinking = false;
      render();
    }
  }
}

async function newGame(): Promise<void> {
  generation++;
  engine.stop();
  humanSide = selectedSide === "white" ? Color.WHITE : Color.BLACK;
  position = new Position();
  position.reset(InitialPositionType.STANDARD);
  selection = null;
  legalTargets.clear();
  history = [];
  gameOver = false;
  engineThinking = false;
  combo = 0;
  captureCount = 0;
  positionCounts.clear();
  recordPosition();
  $<HTMLElement>("eval").textContent = "-";
  $<HTMLElement>("depth").textContent = "-";
  $<HTMLElement>("nodes").textContent = "-";
  $<HTMLElement>("pv").textContent = "読み筋はここに表示されます";
  if (engineReady) await engine.newGame();
  setStatus(humanSide === Color.BLACK ? "あなたの番です。" : "AIが考えています…");
  render();
  if (humanSide === Color.WHITE) void aiMove();
}

function onEngineInfo(info: EngineInfo): void {
  if (info.mate !== undefined) $<HTMLElement>("eval").textContent = `詰み ${info.mate}`;
  else if (info.scoreCp !== undefined) $<HTMLElement>("eval").textContent = `${info.scoreCp > 0 ? "+" : ""}${info.scoreCp}`;
  if (info.depth !== undefined) $<HTMLElement>("depth").textContent = String(info.depth);
  if (info.nodes !== undefined) $<HTMLElement>("nodes").textContent = info.nodes.toLocaleString("ja-JP");
  if (info.pv) $<HTMLElement>("pv").textContent = info.pv;
  const fill = $<HTMLDivElement>("eval-fill");
  if (info.mate !== undefined) fill.style.width = info.mate > 0 ? "100%" : "0%";
  else if (info.scoreCp !== undefined) {
    const pct = 50 + 50 * (2 / (1 + Math.exp(-info.scoreCp / 600)) - 1);
    fill.style.width = `${Math.min(98, Math.max(2, pct))}%`;
  }
}

$<HTMLButtonElement>("new-game").onclick = () => void newGame();
$<HTMLButtonElement>("resign").onclick = () => {
  if (gameOver) return;
  generation++;
  engine.stop();
  gameOver = true;
  engineThinking = false;
  setStatus("投了しました。AIの勝ちです。");
  render();
};
$<HTMLButtonElement>("undo").onclick = () => {
  if (engineThinking || history.length < 2) return;
  generation++;
  for (let i = 0; i < 2; i++) {
    const move = history.pop()!;
    position.undoMove(move);
  }
  positionCounts.clear();
  // Rebuild repetition counts from the remaining history.
  const replay = new Position();
  replay.reset(InitialPositionType.STANDARD);
  const keyOf = (p: Position) => p.sfen.split(" ").slice(0, 3).join(" ");
  positionCounts.set(keyOf(replay), 1);
  for (const move of history) {
    const m = replay.createMoveByUSI(move.usi)!;
    replay.doMove(m);
    positionCounts.set(keyOf(replay), (positionCounts.get(keyOf(replay)) ?? 0) + 1);
  }
  gameOver = false;
  selection = null;
  legalTargets.clear();
  setStatus("あなたの番です。");
  render();
};
$<HTMLButtonElement>("copy").onclick = async () => {
  await navigator.clipboard.writeText(`position startpos${history.length ? ` moves ${history.map((m) => m.usi).join(" ")}` : ""}`);
  setStatus("USI棋譜をコピーしました。");
};

document.querySelectorAll<HTMLButtonElement>("#side-segment button").forEach((button) => {
  button.onclick = () => {
    selectedSide = button.dataset.side as "black" | "white";
    document.querySelectorAll("#side-segment button").forEach((b) => b.classList.toggle("active", b === button));
  };
});
document.querySelectorAll<HTMLButtonElement>("#difficulty-segment button").forEach((button) => {
  button.onclick = () => {
    selectedDifficulty = Number(button.dataset.diff);
    document.querySelectorAll("#difficulty-segment button").forEach((b) => b.classList.toggle("active", b === button));
  };
});

$<HTMLButtonElement>("guide-open").onclick = () => { $<HTMLDivElement>("guide").hidden = false; };
$<HTMLButtonElement>("guide-close").onclick = () => { $<HTMLDivElement>("guide").hidden = true; };
$<HTMLDivElement>("guide").onclick = (event) => {
  if (event.target === event.currentTarget) $<HTMLDivElement>("guide").hidden = true;
};

renderHud();
render();
engine.init(onEngineInfo)
  .then(async () => {
    engineReady = true;
    await newGame();
  })
  .catch((error) => {
    setStatus(error instanceof Error ? error.message : "エンジンを読み込めませんでした。");
    render();
  });
