import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'wxt';

const MIN_CHROME = '123';

// ONNX Runtime comes with Transformers.js. Its files are found from there, whatever folder npm put them in.
const fromTransformers = createRequire(resolve('node_modules/@huggingface/transformers/package.json'));
const ORT_FILES = ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'];

// The reader of the text in pictures. The worker takes the second core on a processor that has the newer instructions.
const OCR_FILES = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  LICENSE: 'tesseract.js-core/LICENSE',
};

// The libraries name a CDN for files that Bookd takes from its own package. The Chrome Web Store can reject a package for such an address.
const withoutCdn = (code: string) => code.replaceAll('https://cdn.jsdelivr.net/npm/', '/');
const noCdn = () => ({ name: 'bookd:no-cdn', renderChunk: (code: string) => ({ code: withoutCdn(code), map: null }) });

export default defineConfig({
  srcDir: 'src',
  // The browser tests build into a folder of their own, so they never change the folder that a Chrome has loaded.
  outDir: process.env.BOOKD_OUT_DIR || '.output',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Bookd: Search and Organize X Bookmarks',
    short_name: 'Bookd',
    minimum_chrome_version: MIN_CHROME,
    permissions: ['webRequest', 'storage', 'unlimitedStorage', 'offscreen', 'downloads'],
    // api.x.com is only for noticing a new bookmark. The extension sends no request there.
    // pbs.twimg.com has the pictures. Without the permission each request for one would name the extension.
    host_permissions: ['https://x.com/*', 'https://api.x.com/*', 'https://pbs.twimg.com/*'],
    action: { default_title: 'Bookd' },
    // 'require-corp' would block the pictures and videos that the panel loads from X's media hosts.
    cross_origin_embedder_policy: { value: 'credentialless' },
    cross_origin_opener_policy: { value: 'same-origin' },
    content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" },
  },
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      for (const name of ORT_FILES) {
        files.push({ absoluteSrc: fromTransformers.resolve(`onnxruntime-web/${name}`), relativeDest: `ort/${name}` });
      }
      for (const [name, from] of Object.entries(OCR_FILES)) {
        const absoluteSrc = resolve('node_modules', from);
        const relativeDest = `ocr/${name}`;
        files.push(
          name === 'worker.min.js'
            ? { contents: withoutCdn(readFileSync(absoluteSrc, 'utf8')), relativeDest }
            : { absoluteSrc, relativeDest },
        );
      }
    },
  },
  vite: () => ({
    // For an older target the build rewrites light-dark(), and the theme menu has no effect.
    build: { target: `chrome${MIN_CHROME}` },
    plugins: [noCdn()],
    worker: { format: 'es', plugins: () => [noCdn()] },
    resolve: {
      // Without this condition the package holds the WASM file a second time, inside the script.
      conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
      // The build of ONNX Runtime for the CPU only.
      alias: { 'onnxruntime-web/webgpu': 'onnxruntime-web/wasm' },
    },
  }),
});
