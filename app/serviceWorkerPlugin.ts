// Vite plugin: writes sw.js with the list of built files, versioned by their content.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { Plugin } from 'vite';

const TEMPLATE = 'app/src/offline/serviceWorker.js';
/** Settings for the host, such as _headers and .assetsignore, are read by it and never served as such. */
const isServed = (path: string) => !/(^|\/)[._]/.test(path);

function publicFiles(directory: string, prefix = ''): string[] {
  return readdirSync(join(directory, prefix)).flatMap((name) => {
    const path = posix.join(prefix, name);
    return statSync(join(directory, path)).isDirectory() ? publicFiles(directory, path) : [path];
  });
}

export function serviceWorker(publicDirectory: string): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle(_options, bundle) {
      const version = createHash('sha256');
      const files = ['/'];
      for (const [fileName, output] of Object.entries(bundle)) {
        version.update(fileName).update(output.type === 'chunk' ? output.code : output.source);
        if (fileName !== 'index.html' && isServed(fileName)) files.push(`/${fileName}`);
      }
      for (const fileName of publicFiles(publicDirectory).filter(isServed)) {
        version.update(fileName).update(readFileSync(join(publicDirectory, fileName)));
        files.push(`/${fileName}`);
      }
      const template = readFileSync(TEMPLATE, 'utf8');
      const source = [
        `const SHELL_VERSION = '${version.update(template).digest('hex').slice(0, 16)}';`,
        `const SHELL_FILES = ${JSON.stringify(files)};`,
        template,
      ].join('\n');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
