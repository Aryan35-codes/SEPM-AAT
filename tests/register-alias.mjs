import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs";

const projectRoot = process.cwd();
const srcRoot = path.join(projectRoot, "src");

function resolveWithExtension(absPath) {
  const candidates = [
    absPath,
    `${absPath}.ts`,
    `${absPath}.tsx`,
    `${absPath}.js`,
    path.join(absPath, "index.ts"),
    path.join(absPath, "index.tsx"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(srcRoot, specifier.slice(2));
      const resolvedUrl = resolveWithExtension(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      if (
        parentDir.startsWith(srcRoot) ||
        parentDir.startsWith(path.join(projectRoot, "tests"))
      ) {
        const target = path.resolve(parentDir, specifier);
        const resolvedUrl = resolveWithExtension(target);
        if (resolvedUrl) {
          return { url: resolvedUrl, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
