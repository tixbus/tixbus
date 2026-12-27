import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=html.slice(html.indexOf('const THEME_CHOICES='),html.indexOf('const ls={g:k=>'));
const button={setAttribute(k,v){this[k]=v}};
const root={dataset:{}},meta={content:''},prefs={},media={matches:true};
const context=vm.createContext({document:{documentElement:root,querySelector:()=>meta},matchMedia:()=>media,ls:{s:(k,v)=>prefs[k]=v},$:()=>button,uiIcon:x=>x});
vm.runInContext(js,context);
const call=(choice,persist=false)=>vm.runInContext('applyTheme('+JSON.stringify(choice)+','+persist+')',context);
call('auto');assert.equal(root.dataset.palette,'black');assert.equal(root.dataset.theme,'dark');assert.equal(meta.content,'#000000');
assert.equal(prefs['cb-theme'],undefined);
call('dark',true);assert.equal(root.dataset.palette,undefined);assert.equal(root.dataset.theme,'dark');assert.equal(prefs['cb-theme'],'dark');assert.equal(meta.content,'#0b1220');
call('light',true);assert.equal(root.dataset.theme,'light');assert.equal(meta.content,'#f1f5f9');assert.equal(root.dataset.palette,undefined);
call('black',true);assert.equal(root.dataset.theme,'dark');assert.equal(root.dataset.palette,'black');assert.equal(prefs['cb-theme'],'black');assert.match(button['aria-label'],/Full Black/);
media.matches=false;call('auto',true);assert.equal(root.dataset.theme,'light');assert.equal(root.dataset.palette,undefined);assert.equal(prefs['cb-theme'],'auto');
call('invalid');assert.equal(root.dataset.theme,'light');
const css=html.match(/<style id="fb-full-black">([\s\S]+?)<\/style>/)[1];
assert.match(css,/--bg:#000;/);
assert(!/leaflet-tile-pane|#map\s*\{/.test(css),'Do not change map cartography');
assert.match(html,/theme\(\)\{openThemeDialog\(\)\}/);
assert.match(html,/if\(themeChoice==='auto'\)applyTheme\('auto'\)/);
for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){
 if(/(?:src=|application\/json|type="module")/.test(m[1])||!m[2].trim())continue;
 new vm.Script(m[2]);
}
console.log('Theme, saved preferences, system theme, and inline JS checks passed.');
