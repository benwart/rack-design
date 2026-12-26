import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(__dirname, "..");
const repoRoot = resolve(pkgDir, "../..");

const entrypoints = [
  {
    src: resolve(pkgDir, "src/rack-renderer.ts"),
    out: resolve(repoRoot, "docs/javascripts/rack-renderer.js"),
  },
  {
    src: resolve(pkgDir, "src/annotator.ts"),
    out: resolve(repoRoot, "docs/javascripts/annotator.js"),
  },
];

const forbiddenPatterns = [
  { name: "node: specifier", regex: /\bnode:[a-z0-9_-]+/i },
  { name: "process reference", regex: /\bprocess\.(?:env|argv|cwd|exit|versions)\b/ },
  { name: "Buffer reference", regex: /\bBuffer\.(?:from|alloc|isBuffer)\b/ },
  { name: "innerHTML sink", regex: /\binnerHTML\b/ },
  { name: "outerHTML sink", regex: /\bouterHTML\b/ },
  { name: "insertAdjacentHTML sink", regex: /\binsertAdjacentHTML\b/ },
];

for (const entry of entrypoints) {
  if (!existsSync(entry.src)) {
    throw new Error(`Missing browser entrypoint: ${entry.src}`);
  }
  mkdirSync(dirname(entry.out), { recursive: true });

  await build({
    entryPoints: [entry.src],
    outfile: entry.out,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    sourcemap: true,
    minify: false,
  });

  const bundleText = readFileSync(entry.out, "utf8");
  for (const check of forbiddenPatterns) {
    if (check.regex.test(bundleText)) {
      throw new Error(`Browser bundle ${entry.out} contains forbidden pattern (${check.name})`);
    }
  }
}

console.log(`@rack-design/zensical: built ${entrypoints.length} browser ESM bundles.`);
