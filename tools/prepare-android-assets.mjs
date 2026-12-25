import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
const assets = 'android/app/src/main/assets';
fs.mkdirSync(assets + '/model', { recursive: true });
for (const name of ['model_int8.onnx', 'vocab.json']) fs.copyFileSync('public/model/' + name, assets + '/model/' + name);
fs.copyFileSync('src/lib/intent-model.json', assets + '/model/intent-model.json');
const tokenizer = fs.readFileSync('src/lib/big-tokenizer.ts', 'utf8');
const normalizer = tokenizer.match(/const DATA: .*? = (\{.*\});/)[1];
fs.writeFileSync(assets + '/model/normalizer.json', JSON.stringify(JSON.parse(normalizer)));
fs.mkdirSync('android/core/src/test/resources/model', { recursive: true });
for (const name of ['vocab.json', 'normalizer.json', 'intent-model.json']) fs.copyFileSync(assets + '/model/' + name, 'android/core/src/test/resources/model/' + name);
fs.mkdirSync(assets + '/art', { recursive: true });
const script = `
import fs from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MaterialSprite} from './src/components/material/Sprite';
import {PageScene,MunshiDesk,SideStill} from './src/components/material/scenes';
import {Backdrop} from './src/components/Backdrop';
import {Icon,Logo} from './src/components/Icon';
import {EXTRA_ICONS} from './src/components/icon-paths';
import {ICON_GROUPS} from './src/lib/iconmap';
import {EN} from './src/lib/i18n-en';
const out=${JSON.stringify(assets + '/art')};
const render=c=>renderToStaticMarkup(c);
fs.writeFileSync(out+'/i18n-en.json',JSON.stringify(EN));
fs.writeFileSync(out+'/sprite.svg',render(<MaterialSprite/>));
for(const name of ['transactions','dues','wallets','shopping','budget','reports','categories','settings'])fs.writeFileSync(out+'/'+name+'.html',render(<PageScene name={name}/>));
fs.writeFileSync(out+'/munshi.html',render(<MunshiDesk/>));fs.writeFileSync(out+'/sidebar.html',render(<SideStill/>));
for(const name of ['home','transactions','dues','wallets','shopping','budget','reports','categories','settings'])fs.writeFileSync(out+'/backdrop-'+name+'.html',render(<Backdrop scene={name}/>));
fs.writeFileSync(out+'/logo.svg',render(<Logo size={64}/>));
const source=fs.readFileSync('src/components/Icon.tsx','utf8');
const block=source.slice(source.indexOf('const P:'),source.indexOf('export function Icon'));
const names=[...new Set([...Object.keys(EXTRA_ICONS),...ICON_GROUPS.flatMap(g=>g.icons),...Array.from(block.matchAll(/^  (?:"([^\"]+)"|([\\w-]+)):/gm),m=>m[1]||m[2])])];
const paths={};for(const name of names){const svg=render(<Icon name={name}/>);const d=svg.match(/ d="([^\"]+)"/);if(d)paths[name]=d[1];}
fs.writeFileSync(out+'/icons.json',JSON.stringify(paths));fs.writeFileSync(out+'/icon-groups.json',JSON.stringify(ICON_GROUPS));
`;
buildSync({ stdin: { contents: script, loader: 'tsx', resolveDir: process.cwd(), sourcefile: 'export-art.tsx' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'cjs', outfile: '/tmp/hishab-export-art.cjs', alias: { '@': path.resolve('src') }, define: { 'import.meta.env.BASE_URL': '"./"' } });
await import('file:///tmp/hishab-export-art.cjs?at=' + Date.now());
const { JSDOM } = await import('jsdom');
const sprite = new JSDOM(fs.readFileSync(assets + '/art/sprite.svg', 'utf8')).window.document.querySelector('defs').outerHTML;
const variables = { '--c': '#1f6b4f', '--n': '#b6d8b7', '--lid': '#a16c28', '--sky-top': '#84c9ed', '--sky-low': '#fff3d0', '--w1': '#1b7184', '--w2': '#d19a2e', '--w3': '#a65a33', '--w4': '#5a8f4a', '--w5': '#2e4a7d', '--w6': '#c2452f', '--wp': '#fff6de', '--wl': '#3a2c22', '--primary': '#0f5a6b', '--gold': '#bd7f16', '--paper': '#f6f2e9', '--ink': '#1b2a33' };
function clean(s) {
  for (let i = 0; i < 8; i++) s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g, (_, key, fallback) => variables[key] || fallback || '#5B6B3A');
  return s.replaceAll('href="#', 'xlink:href="#').replace(/filter="[^"]*"/g, '').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ');
}
const manifest = {};
for (const name of fs.readdirSync(assets + '/art').filter(n => n.endsWith('.html'))) {
  const doc = new JSDOM(fs.readFileSync(assets + '/art/' + name, 'utf8')).window.document;
  const layers = [...doc.querySelectorAll('svg')].map((svg, index) => {
    const file = name.replace('.html', '') + '-' + index + '.svg';
    svg.insertAdjacentHTML('afterbegin', sprite);
    fs.writeFileSync(assets + '/art/' + file, clean(svg.outerHTML));
    return { file, className: svg.getAttribute('class') || '', origin: svg.getAttribute('style') || '' };
  });
  manifest[name.replace('.html', '')] = layers;
  fs.unlinkSync(assets + '/art/' + name);
}
fs.writeFileSync(assets + '/art/layers.json', JSON.stringify(manifest, null, 2));
fs.writeFileSync(assets + '/art/logo.svg', clean(fs.readFileSync(assets + '/art/logo.svg', 'utf8')));
fs.mkdirSync('android/app/src/main/res/drawable', { recursive: true });
fs.copyFileSync('public/icon-192.png', 'android/app/src/main/res/drawable/app_icon.png');
fs.mkdirSync(assets + '/materials', { recursive: true });
for (const file of fs.readdirSync('public/materials')) fs.copyFileSync('public/materials/' + file, assets + '/materials/' + file);
console.log('Bundled original model, tokenizer, icons and individual original SVG artwork layers.');