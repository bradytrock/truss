import { existsSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function withSourceExtension(path) {
  if (existsSync(`${path}.ts`)) return `${path}.ts`;
  if (existsSync(`${path}.tsx`)) return `${path}.tsx`;
  if (existsSync(`${path}.js`)) return `${path}.js`;
  if (existsSync(`${path}.mjs`)) return `${path}.mjs`;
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
  return nextResolve(specifier, context);
}
