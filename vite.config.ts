import { defineConfig, type Plugin } from 'vite';

/**
 * Minifies static chunks inside Lit `css\`...\`` tagged template literals
 * without touching `${...}` interpolations or `calc(...)` spacing.
 */
function minifyCssChunk(chunk: string, isFirst: boolean, isLast: boolean): string {
  let out = chunk
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;\}/g, '}');
  if (isFirst) out = out.trimStart();
  if (isLast) out = out.trimEnd();
  return out;
}

function minifyLitCssPlugin(): Plugin {
  return {
    name: 'minify-lit-css',
    apply: 'build',
    transform(code, id) {
      if (!id.endsWith('.ts') || !code.includes('css`')) return null;

      let result = '';
      let i = 0;
      const len = code.length;
      let changed = false;

      while (i < len) {
        const idx = code.indexOf('css`', i);
        if (idx === -1) {
          result += code.slice(i);
          break;
        }
        // Make sure it's a standalone `css` tag (not e.g. `mycss\``)
        const prev = idx > 0 ? code[idx - 1] : '';
        if (/[A-Za-z0-9_$]/.test(prev)) {
          result += code.slice(i, idx + 4);
          i = idx + 4;
          continue;
        }

        result += code.slice(i, idx + 4);
        i = idx + 4;
        changed = true;

        let chunkStart = i;
        let isFirst = true;

        while (i < len) {
          const ch = code[i];
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (ch === '`') {
            result += minifyCssChunk(code.slice(chunkStart, i), isFirst, true);
            result += '`';
            i += 1;
            break;
          }
          if (ch === '$' && code[i + 1] === '{') {
            result += minifyCssChunk(code.slice(chunkStart, i), isFirst, false);
            isFirst = false;
            // Walk balanced braces for the interpolation
            result += '${';
            i += 2;
            let depth = 1;
            while (i < len && depth > 0) {
              const c = code[i];
              if (c === "'" || c === '"' || c === '`') {
                const quote = c;
                result += c;
                i += 1;
                while (i < len && code[i] !== quote) {
                  if (code[i] === '\\') {
                    result += code.slice(i, i + 2);
                    i += 2;
                  } else {
                    result += code[i];
                    i += 1;
                  }
                }
                if (i < len) {
                  result += code[i];
                  i += 1;
                }
                continue;
              }
              if (c === '{') depth += 1;
              else if (c === '}') depth -= 1;
              result += c;
              i += 1;
            }
            chunkStart = i;
            continue;
          }
          i += 1;
        }
      }

      return changed ? { code: result, map: null } : null;
    },
  };
}

export default defineConfig({
  plugins: [minifyLitCssPlugin()],
  build: {
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: () => 'm3e-cards.js',
    },
    rollupOptions: {
      output: {
        entryFileNames: 'm3e-cards.js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name][extname]',
      },
    },
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
  },
});
