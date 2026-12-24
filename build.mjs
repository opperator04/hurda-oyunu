// src/ içindeki her şeyi tek, internetsiz çalışan HTML dosyasına toplar.
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ');
// 'gomulu' modülü: varliklar/ klasöründeki her dosya, adıyla birlikte.
const embedded = {
  name: 'gomulu',
  setup(b) {
    b.onResolve({ filter: /^gomulu$/ }, () => ({ path: 'gomulu', namespace: 'gomulu' }));
    b.onLoad({ filter: /.*/, namespace: 'gomulu' }, () => {
      const names = readdirSync(root + 'varliklar').filter((f) => /\.(webp|glb|hdr|json)$/.test(f));
      return {
        resolveDir: root + 'varliklar',
        contents: names.map((f, i) => `import f${i} from './${f}';`).join('\n')
          + `\nexport default { ${names.map((f, i) => `'${f}': f${i}`).join(', ')} };`,
      };
    });
  },
};
// 'isci-kodu' modülü: fizik işçisinin derlenmiş metni (Blob olarak açılır, dosyadan da çalışır)
const worker = {
  name: 'isci',
  setup(b) {
    b.onResolve({ filter: /^isci-kodu$/ }, () => ({ path: 'isci-kodu', namespace: 'isci' }));
    b.onLoad({ filter: /.*/, namespace: 'isci' }, async () => {
      const r = await build({ entryPoints: [root + 'src/fizik/isci.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, charset: 'utf8' });
      return { contents: r.outputFiles[0].text, loader: 'text' };
    });
  },
};
const out = await build({
  plugins: [embedded, worker], loader: { '.webp': 'binary', '.glb': 'binary', '.hdr': 'binary' },
  entryPoints: [root + 'src/main.js'],
  bundle: true, minify: true, format: 'esm', target: 'es2022', write: false,
  legalComments: 'inline', charset: 'utf8',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const face = [500, 600, 700].flatMap((w) => [['latin-ext', 'U+0100-02BA,U+1E00-1E9F,U+20A0-20C0'], ['latin', 'U+0000-00FF,U+0131,U+2000-206F,U+20AC,U+2212']].map(([s, r]) =>
  `@font-face{font-family:Barlow;font-weight:${w};font-display:block;unicode-range:${r};src:url(data:font/woff2;base64,${readFileSync(`${root}node_modules/@fontsource/barlow-condensed/files/barlow-condensed-${s}-${w}-normal.woff2`).toString('base64')})}`)).join('');
const css = face + readFileSync(root + 'src/arayuz.css', 'utf8')
  
  
const html = readFileSync(root + 'src/index.html', 'utf8')
  .replace('/*CSS*/', () => css)
  .replace('/*JS*/', () => js);
writeFileSync(root + 'hurda.html', html);
console.log(`hurda.html ${(html.length / 1048576).toFixed(1)} MB`);
