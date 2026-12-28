import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap, project, unproject } from '../public/render.js';
import { key } from '../public/world.js';
import { sprite } from '../public/sprites.js';
import { makePostcard } from '../public/postcard.js';

// Record canvas commands without a browser or native graphics dependencies.
class Surface {
  constructor(w=1280,h=760){
    this.rect={width:w,height:h,left:0,top:0};
    this.images=[]; this.handlers={}; this.pixels=0;
    this.classList={add(){},remove(){}};
  }
  getBoundingClientRect(){return this.rect}
  getContext(){return this}
  setPointerCapture(){}
  addEventListener(name,fn){this.handlers[name]=fn}
  fillRect(x,y,w,h){
    if(![x,y,w,h].every(Number.isFinite))throw Error('invalid rectangle');
    this.pixels++;
  }
  createLinearGradient(){return {addColorStop(){}}}
  drawImage(src,...args){
    assert.ok(src.width>0 && src.height>0);
    assert.ok(args.every(Number.isFinite));this.images.push(src);
  }
  save(){} restore(){} translate(){} scale(){} fillText(){}
  measureText(s){return {width:s.length*24}}
  toBlob(cb,type){cb(new Blob([],{type}))}
}
function setup(t,w,h){
  const stubs={document:{createElement:()=>new Surface()},matchMedia:()=>({matches:true}),
    ResizeObserver:class{observe(){}},requestAnimationFrame(){}};
  for(const [name,value] of Object.entries(stubs)){
    const original=globalThis[name];
    globalThis[name]=value;
    t.after(()=>{if(original===undefined)delete globalThis[name];else globalThis[name]=original});
  }
  const canvas=new Surface(w,h);
  const map=new WorldMap(canvas,p=>map.selected=p,()=>{});
  map.playerId=1;
  return map;
}

test('projected cell centers survive zoom and viewport changes',t=>{
  for(const p of [[-5000,4999],[3,-4],[0,0]])assert.deepEqual(unproject(...project(...p)),p);
  const m=setup(t);
  for(const [width,height] of [[1440,900],[390,844],[844,390]]){
    Object.assign(m.canvas.rect,{width,height});
    m.resize();m.move(12,-22);
    const px=width/2, py=height/2-m.lift;
    assert.deepEqual(m.toTile(px,py),{x:12,y:-22});
    const target=m.toTile(px+80,py+15);
    m.zoom(m.scale*1.5,px+80,py+15);
    assert.deepEqual(m.toTile(px+80,py+15),target);
    m.render(0);
    assert.ok(m.canvas.images.length);
  }
});

test('preview respects occupied cells and ownership, drag clears selection',t=>{
  const m=setup(t);
  const p={x:0,y:1};
  m.tool='house';
  assert.ok(m.allowed(p));
  assert.ok(!m.allowed({x:0,y:0}));
  m.tiles.set(key(0,1),{...p,playerId:2,kind:'house'});
  assert.ok(!m.allowed(p));
  m.tool='erase';
  assert.ok(!m.allowed(p));
  m.playerId=2;
  assert.ok(m.allowed(p));
  m.selected=p;
  const start={clientX:400,clientY:123,pointerId:1,button:0};
  m.canvas.handlers.pointerdown(start);
  m.canvas.handlers.pointermove({...start,clientX:480});
  m.canvas.handlers.pointerup({...start,clientX:480,type:'pointerup'});
  assert.equal(m.selected,null);
  assert.notEqual(m.cx,0);
});

test('village, objects, animation frames and postcard pass through the render pipeline',async t=>{
  const m=setup(t);
  for(const kind of ['tree','flower','windmill','tower','wall','rock','flag','house','farm']){
    const a=sprite(kind);
    assert.equal(a.width,64);assert.equal(a.height,64);
    assert.ok(a.pixels>0);
    assert.equal(a,sprite(kind));
  }
  assert.notEqual(sprite('windmill'),sprite('windmill',0,undefined,1));
  const before=m.capture(0,0);
  assert.ok(before.images[0].pixels>1000);
  assert.ok(before.images.includes(sprite('tower')));
  m.tiles.set(key(0,1),{x:0,y:1,kind:'flag',playerId:1});
  const after=m.capture(0,0);
  assert.ok(after.images.includes(sprite('flag')));
  for(const prev of [null,before]){
    const blob=await makePostcard({x:0,y:0,day:1,before:prev,after,changes:1});
    assert.equal(blob.type,'image/png');
  }
});
