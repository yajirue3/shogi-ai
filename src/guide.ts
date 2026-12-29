import { PieceType } from "tsshogi";

export interface PieceGuide {
  type: PieceType;
  name: string;
  reading: string;
  description: string;
  steps: Array<[number, number]>;
  slides: Array<[number, number]>;
  jump?: Array<[number, number]>;
}

const goldSteps: Array<[number, number]> = [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[0,1]];

export const pieceGuides: PieceGuide[] = [
  { type: PieceType.PAWN, name: "歩", reading: "ふ", description: "前に1マスだけ進めます。相手の陣地に入ると「と」に成れます。", steps: [[0,-1]], slides: [] },
  { type: PieceType.LANCE, name: "香", reading: "きょう", description: "前に何マスでも進めます。横や後ろには動けません。", steps: [], slides: [[0,-1]] },
  { type: PieceType.KNIGHT, name: "桂", reading: "けい", description: "前に2マス、横に1マス跳びます。途中の駒を飛び越えられます。", steps: [], slides: [], jump: [[-1,-2],[1,-2]] },
  { type: PieceType.SILVER, name: "銀", reading: "ぎん", description: "斜め4方向と前に1マス動けます。", steps: [[-1,-1],[0,-1],[1,-1],[-1,1],[1,1]], slides: [] },
  { type: PieceType.GOLD, name: "金", reading: "きん", description: "斜め後ろ以外の6方向に1マス動けます。守りの要です。", steps: goldSteps, slides: [] },
  { type: PieceType.BISHOP, name: "角", reading: "かく", description: "斜めに何マスでも進めます。成ると「馬」になります。", steps: [], slides: [[-1,-1],[1,-1],[-1,1],[1,1]] },
  { type: PieceType.ROOK, name: "飛", reading: "ひ", description: "縦横に何マスでも進めます。成ると「龍」になります。", steps: [], slides: [[0,-1],[0,1],[-1,0],[1,0]] },
  { type: PieceType.KING, name: "玉", reading: "ぎょく", description: "全方向に1マス動けます。これを詰まされたら負けです。", steps: [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]], slides: [] },
  { type: PieceType.PROM_PAWN, name: "と", reading: "と", description: "成った歩。金と同じ動きをします。", steps: goldSteps, slides: [] },
  { type: PieceType.HORSE, name: "馬", reading: "うま", description: "成った角。斜めに何マスでも＋縦横に1マス動けます。", steps: [[0,-1],[0,1],[-1,0],[1,0]], slides: [[-1,-1],[1,-1],[-1,1],[1,1]] },
  { type: PieceType.DRAGON, name: "龍", reading: "りゅう", description: "成った飛。縦横に何マスでも＋斜めに1マス動けます。", steps: [[-1,-1],[1,-1],[-1,1],[1,1]], slides: [[0,-1],[0,1],[-1,0],[1,0]] },
];

export function guideFor(type: PieceType): PieceGuide | undefined {
  const normalized = [PieceType.PROM_LANCE, PieceType.PROM_KNIGHT, PieceType.PROM_SILVER].includes(type)
    ? PieceType.PROM_PAWN
    : type;
  return pieceGuides.find((g) => g.type === normalized);
}

export function movementDiagram(guide: PieceGuide): string {
  let cells = "";
  for (let y = -2; y <= 2; y++) {
    for (let x = -2; x <= 2; x++) {
      let cls = "cell";
      let text = "";
      if (x === 0 && y === 0) { cls += " center"; text = guide.name; }
      else if (guide.steps.some(([sx, sy]) => sx === x && sy === y)) { cls += " step"; text = "●"; }
      else if (guide.jump?.some(([sx, sy]) => sx === x && sy === y)) { cls += " jump"; text = "◎"; }
      else if (guide.slides.some(([dx, dy]) => {
        if (dx === 0) return x === 0 && Math.sign(y) === dy;
        if (dy === 0) return y === 0 && Math.sign(x) === dx;
        return Math.abs(x) === Math.abs(y) && Math.sign(x) === dx && Math.sign(y) === dy;
      })) { cls += " slide"; text = "→"; }
      cells += `<span class="${cls}">${text}</span>`;
    }
  }
  return `<div class="diagram" aria-hidden="true">${cells}</div>`;
}
