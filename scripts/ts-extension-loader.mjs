// 仅用于 node --import 运行 scripts 下的验证脚本：
// 为无扩展名的相对导入补上 .ts，业务源码仍保持 Vite/TS bundler 风格。
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
    const parentUrl = new URL(context.parentURL);
    for (const candidate of [`${specifier}.ts`, `${specifier}/index.ts`]) {
      const url = new URL(candidate, parentUrl);
      if (existsSync(fileURLToPath(url))) {
        return nextResolve(pathToFileURL(fileURLToPath(url)).href, context);
      }
    }
  }
  return nextResolve(specifier, context);
}
