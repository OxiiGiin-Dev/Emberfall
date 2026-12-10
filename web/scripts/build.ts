// Builds the static site into dist/: bundles src/main.ts and copies index.html and styles.css.
import { cpSync, mkdirSync, rmSync, watch } from "node:fs";

const watchMode = process.argv.includes("--watch");

async function build(): Promise<boolean> {
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("dist", { recursive: true });
  const result = await Bun.build({
    entrypoints: ["src/main.ts"],
    outdir: "dist",
    target: "browser",
    minify: !watchMode,
    sourcemap: watchMode ? "inline" : "none",
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    return false;
  }
  cpSync("index.html", "dist/index.html");
  cpSync("src/styles.css", "dist/styles.css");
  console.log(`Built dist/ (${result.outputs.map(o => o.path.split("/").pop()).join(", ")})`);
  return true;
}

const ok = await build();
if (watchMode) {
  console.log("Watching src/ for changes...");
  let timer: ReturnType<typeof setTimeout> | null = null;
  watch("src", { recursive: true }, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void build(), 150);
  });
} else if (!ok) {
  process.exit(1);
}
