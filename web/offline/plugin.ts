import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const isGpuRuntime = (file: string) => /ort-wasm.*\.asyncify-.*\.wasm$/.test(file);
const isSolver = (file: string) => /\.(onnx|wasm)$/.test(file) && !isGpuRuntime(file);

/** Writes `sw.js`, the service worker, with the list of files of this build. */
export function offline(): Plugin {
  let publicDir: string;
  return {
    name: 'offline',
    // Not in the builds of scripts/, which make no site.
    apply: (config, { command }) => command === 'build' && !config.build?.ssr,
    enforce: 'post',
    configResolved: (config) => void (publicDir = config.publicDir),
    generateBundle: {
      order: 'post',
      async handler(_, bundle) {
        const built = Object.keys(bundle);
        const solver = built.filter(isSolver);
        const gpu = built.filter(isGpuRuntime);
        if (solver.length !== 2 || gpu.length !== 1)
          this.error(`The solver's files have new names: ${[...solver, ...gpu].join(', ')}`);

        const pages = built.filter((file) => ![...solver, ...gpu, 'index.html'].includes(file));
        // The picture of a shared link is for other sites; nobody needs it offline.
        const fixed = (await readdir(publicDir)).filter((file) => file !== 'link.png');
        // "./" is index.html: hosts redirect the longer address, and a redirect cannot be kept.
        const lists = { PAGES: ['./', ...pages, ...fixed], SOLVER: solver, GPU: gpu };

        let source = await readFile(join(import.meta.dirname, 'sw.js'), 'utf8');
        for (const [name, files] of Object.entries(lists))
          source = source.replace(`self.__${name}__`, () => JSON.stringify(files));

        // Files without a hash in their name: a change in them must also change the worker, because
        // that is how the browser notices a new version.
        const hash = createHash('sha256');
        for (const [name, file] of Object.entries(bundle))
          if (name.endsWith('.html') && file.type === 'asset') hash.update(file.source);
        for (const file of fixed) hash.update(await readFile(join(publicDir, file)));
        source += `\n// ${hash.digest('hex').slice(0, 16)}\n`;
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}
