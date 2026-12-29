import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules/@mizarjp/yaneuraou.k-p/lib");
const to = join(root, "public/engine");
mkdirSync(to, { recursive: true });
for (const file of ["yaneuraou.k-p.wasm", "yaneuraou.k-p.worker.js"]) {
  copyFileSync(join(from, file), join(to, file));
}
