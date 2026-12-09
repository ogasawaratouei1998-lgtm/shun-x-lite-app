import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('premium icon is an opaque 180px PNG, valid RGB raster and matches the declared assets',()=>{
 const png=read('icon-180.png'),svg=read('icon.svg').toString(),html=read('index.html').toString(),sw=read('sw.js').toString();
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),180);assert.equal(png.readUInt32BE(20),180);
 assert.equal(png[24],8);assert.equal(png[25],2);
 let chunks=[],pos=8;while(pos<png.length){const len=png.readUInt32BE(pos),tag=png.toString('ascii',pos+4,pos+8);if(tag==='IDAT')chunks.push(png.subarray(pos+8,pos+8+len));pos+=len+12;}
 const raw=inflateSync(Buffer.concat(chunks));assert.equal(raw.length,180*541);
 const pixel=(x,y)=>Array.from(raw.subarray(y*541+1+x*3,y*541+4+x*3));
 const background=pixel(90,15),gold=pixel(124,90);
 assert.ok(background.every(n=>n<60));assert.ok(gold[0]>gold[1]&&gold[1]>gold[2]&&gold[0]>120);
 assert.match(svg,/SHUN-X gold growth mark/);assert.equal((svg.match(/<polygon /g)||[]).length,8);
 assert.match(html,/apple-touch-icon[^>]*icon-180\.png\?v=27/);assert.ok(sw.includes('./icon-180.png?v=27'));
 const manifest=JSON.parse(read('manifest.webmanifest'));assert.equal(manifest.id,'./');assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./');assert.ok(manifest.icons.some(i=>i.src==='./icon-180.png'&&i.sizes==='180x180'));
});
