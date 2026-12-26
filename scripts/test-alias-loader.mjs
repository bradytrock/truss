import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function withSourceExtension(path) {
  if (existsSync(`${path}.ts`)) return `${path}.ts`;
  if (existsSync(`${path}.tsx`)) return `${path}.tsx`;
  if (existsSync(`${path}.js`)) return `${path}.js`;
  if (existsSync(`${path}.mjs`)) return `${path}.mjs`;
  if (existsSync(`${path}/index.ts`)) return `${path}/index.ts`;
  return path;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const file = new URL(`../src/${specifier.slice(2)}`, import.meta.url);
    return nextResolve(pathToFileURL(withSourceExtension(fileURLToPath(file))).href, context);
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !/\.(tsx?|jsx?|mjs|cjs|json|css)$/.test(specifier) &&
    context.parentURL
  ) {
    const path = pathResolve(dirname(fileURLToPath(context.parentURL)), specifier);
    const withExt = withSourceExtension(path);
    if (withExt !== path) return nextResolve(pathToFileURL(withExt).href, context);
  }
  // The bundler accepts "next/link"; plain Node needs the file extension.
  if (/^next\/[\w-]+$/.test(specifier)) return nextResolve(`${specifier}.js`, context);
  return nextResolve(specifier, context);
}

const CACHE = fileURLToPath(new URL("../node_modules/.cache/test-loader/", import.meta.url));

/** Compiled source, kept on disk by content so 200+ test processes share the work. */
async function compile(fileName) {
  const source = readFileSync(fileName, "utf8");
  const key = createHash("sha256").update(`v1\0${process.version}\0${fileName}\0${source}`).digest("hex");
  const cached = `${CACHE}${key}.mjs`;
  if (existsSync(cached)) return readFileSync(cached, "utf8");
  const { default: ts } = await import("typescript");
  const { outputText } = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      inlineSourceMap: true,
    },
  });
  mkdirSync(CACHE, { recursive: true });
  const partial = `${cached}.${process.pid}`;
  writeFileSync(partial, outputText);
  renameSync(partial, cached);
  return outputText;
}

/**
 * Node can strip types from .ts, but not JSX, enums, or parameter properties.
 * Compile the repo's own TypeScript so every test runs the same way.
 */
export async function load(url, context, nextLoad) {
  if (!url.startsWith("file:") || url.includes("/node_modules/")) return nextLoad(url, context);
  if (url.endsWith(".json")) {
    return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")};`, shortCircuit: true };
  }
  if (!/\.tsx?$/.test(url)) return nextLoad(url, context);
  return { format: "module", source: await compile(fileURLToPath(url)), shortCircuit: true };
}
