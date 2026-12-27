import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const branding=read('daily-loader.js').split('/* TIXBUS daily static data.')[0];
const links=['./favicon-32.png','./icon-192.png','./icon.png'].map(href=>({
 href,getAttribute(){return this.href},setAttribute(_,value){this.href=value}
}));
const logo={style:{}}, wrapper={style:{},querySelector:()=>logo};
const root={dataset:{theme:'light'}};
let sync;
const context=vm.createContext({
 document:{documentElement:root,querySelector:()=>wrapper,querySelectorAll:()=>links},
 MutationObserver:class{constructor(fn){sync=fn}observe(target,options){assert.equal(target,root);assert.equal(options.attributeFilter[0],'data-theme')}}
});
vm.runInContext(branding,context);
assert.equal(logo.src,'./header-logo-dark.png');
assert.equal(logo.style.transform,'none');
assert.equal(wrapper.style.background,'transparent');
assert.equal(links[0].href,'./favicon-32.png');
root.dataset.theme='dark';sync();
assert.deepEqual(links.map(l=>l.href),['./favicon-dark-32.png','./icon-dark-192.png','./icon-dark.png']);
root.dataset.palette='black';sync();
assert.equal(links[1].href,'./icon-dark-192.png');
root.dataset.theme='light';sync();
assert.deepEqual(links.map(l=>l.href),['./favicon-32.png','./icon-192.png','./icon.png']);
for(const file of ['./favicon-dark-32.png','./icon-dark-192.png','./icon-dark.png','./header-logo-light.png','./header-logo-dark.png']){
 const png=fs.readFileSync(new URL('../'+file,import.meta.url));
 assert.equal(png.subarray(1,4).toString(),'PNG');
}
assert.match(html,/\[data-theme="dark"\] \.logo\.logo-light\{display:none\}/);
assert.match(html,/\[data-theme="dark"\] \.logo\.logo-dark\{display:block\}/);
assert.match(html,/class="logo logo-light" src="\.\/header-logo-light\.png"/);
assert.match(html,/class="logo logo-dark"><img src="\.\/header-logo-dark\.png"/);
assert.match(html,/\.logo\{width:168px;height:76px;max-width:100%;object-fit:contain/);
for(const file of ['header-logo-light.png','header-logo-dark.png']) {
 const png=fs.readFileSync(new URL('../'+file,import.meta.url));
 assert.equal(png[25],6,'Header logo has an alpha channel');
 assert(png.readUInt32BE(16)>png.readUInt32BE(20),'Header logo is horizontal');
}
console.log('Theme branding switches and restores correctly.');
