import * as fs from 'fs';
import * as path from 'path';

/**
 * 向上查找仓库根目录（含 workspaces 的 package.json）。
 * 避免依赖启动时的工作目录：无论从仓库根、apps/api 还是容器 WORKDIR /app/apps/api 启动，
 * .env、output/、scripts/ 都能定位到同一位置。
 */
export function repoRoot(start: string = __dirname): string {
  let dir = start;
  for (let i = 0; i < 8; i++) {
    const pkg = path.join(dir, 'package.json');
    if (fs.existsSync(pkg)) {
      try {
        const json = JSON.parse(fs.readFileSync(pkg, 'utf8'));
        if (json && json.workspaces) return dir;
      } catch {
        // 忽略无法解析的 package.json，继续向上
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}
