/**
 * Build the site and copy it into the repository root, so GitHub Pages can serve it from
 * Settings → Pages → Deploy from a branch → main → / (root).
 *
 *   npm run pages
 *
 * The source page is site/index.html; the files written here (index.html, assets/, glyphs/,
 * favicon.png, apple-touch-icon.png, .nojekyll) are generated and must not be edited by hand.
 * Vite itself only ever builds into dist/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve('.');
const dist = path.join(root, 'dist');

const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
if (build.status !== 0) process.exit(build.status ?? 1);

// folders: replaced wholesale, so files from older builds do not pile up
for (const name of ['assets', 'glyphs']) {
  const src = path.join(dist, name);
  const dest = path.join(root, name);
  fs.rmSync(dest, { recursive: true, force: true });
  if (fs.existsSync(src)) fs.cpSync(src, dest, { recursive: true });
}

for (const name of ['index.html', 'apple-touch-icon.png', 'favicon.png']) {
  const src = path.join(dist, name);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(root, name));
}

fs.writeFileSync(path.join(root, '.nojekyll'), '');
console.log('Synced dist/ → repository root for GitHub Pages');
