import { key, valid, terrain, noise, canBuild, MIN, MAX } from './world.js';
import { sprite } from './sprites.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
export const project=(x,y)=>[(x-y)*16,(x+y)*8];
export const unproject=(u,v)=>[(u/16+v/8)/2,(v/8-u/16)/2];
const surface=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const sides=[[1,0],[0,1],[-1,0],[0,-1]];
const isPath=k=>k==='road'||k==='bridge';

function rect(c,color,x,y,w,h){
  c.fillStyle=color;
  c.fillRect(x,y,w,h);
}
// Pixel-aligned horizontal scanlines keep neighboring diamonds seamless.
function tile(c,p,q,color,r=8) {
  c.fillStyle=color;
  for(let t=-r;t<r;t++){
    const h=2*r-Math.abs(t*2+1);
    c.fillRect(p-h,q+t,2*h,1);
  }
}
function edge(c,p,q,color,side,depth=1) {
  c.fillStyle=color;
  for(let i=0;i<8;i++) {
    const dx=(side===0||side===3?1:-1)*(2*i+1);
    c.fillRect(p+dx-1,q+(side<2 ? 7-i : i-8),2,depth);
  }
}
function land(c,p,q,t,x,y) {
  const sand=t==='sand', seed=noise(x,y,8);
  const g=Math.sin(x*.75-y*.34)+Math.cos(x*.17+y*.7)+seed*1.2;
  const k=clamp(Math.floor(g*.79+1.65),0,4);
  const colors=sand ? ['#f3cc7e','#f8d88f','#ffdf94','#ffdf94','#ffe39b']
    : ['#7ac956','#82ce59','#89d461','#94d961','#a1de64'];
  tile(c,p,q,colors[k]);
  for(let i=0;i<9;i++) {
    let [u,v]=project(noise(x,y,90+i)*.79-.4,noise(x,y,75+i)*.79-.4);
    u=p+Math.round(u);v=q+Math.round(v);
    const light=i%3===1;
    rect(c,sand?(light?'#ffedaf':'#eabf78'):(light?'#c6eb74':'#529b453e'),u,v,i%2+1,1);
    if(!sand && i===4 && seed>.5){
      rect(c,'#69b550',u-1,v-1,1,2);
      rect(c,'#69b550',u+1,v-2,1,2);
      rect(c,'#d4ed78',u+1,v-2,1,1);
    }
  }
}

function path(c,p,q,joined,x,y) {
  function layer(r,ink,dy) {
    tile(c,p,q+dy,ink,r);
    for(let s=0;s<4;s++){
      if(!joined[s])continue;
      const vx=s===0||s===3?1:-1,vy=s<2?1:-1;
      for(let n=1;n<=4;n++)tile(c,p+n*2*vx,q+n*vy+dy,ink,r);
    }
  }
  layer(5,'#99b45a',2);
  layer(5,'#cc985b',1);
  layer(5,'#edbe76',0);
  layer(4,'#f3cd86',0);
  for(let i=0;i<6;i++){
    const a=Math.round(noise(x,y,220+i)*9)-5,b=Math.round(noise(x,y,210+i)*4)-2;
    rect(c,i%2?'#ffe3a4':'#d6a569',p+a,q+b,2,1);
  }
}
function deck(c,p,q,flip) {
  c.save(); c.translate(p,q); if(flip)c.scale(-1,1);
  for(let i=-5;i<=5;i++){
    for(let j=-5;j<=5;j++) {
      const u=i*2+j*2,v=i-j;
      rect(c,'#654335',u-1,v+1,4,3);
      rect(c,i%2 ? '#c38148' : '#995435',u-1,v,4,2);
      rect(c,i%2 ? '#f7be6b' : '#e5a059',u,v,3,1);
    }
  }
  for(const a of [-1,1])for(const b of [-1,1]) {
    const u=(a+b)*10,v=(a-b)*5;
    rect(c,'#623b2e',u-2,v-5,4,9);
    rect(c,'#ae6d35',u-1,v-4,2,7);
    rect(c,'#ffc677',u-2,v-5,4,2);
  }
  c.restore();
}

export function icon(kind,color) {
  if(kind!=='road'&&kind!=='bridge')return sprite(kind,0,color,0);
  const c=surface(64,64).getContext('2d');
  if(kind==='road'){
    tile(c,32,43,'#6c502f');tile(c,32,40,'#9acd54');
    path(c,32,40,[true,false,true,false],1,1);
  }else deck(c,32,41,false);
  return c.canvas;
}
function water(c,w,h,ox,oy){
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#389ed8');sky.addColorStop(.48,'#28b3dc');sky.addColorStop(1,'#2096d1');
  rect(c,sky,0,0,w,h);
  const ripples=[];
  for(let u=Math.floor(-ox/22)-1;u<=(w-ox)/22;u++)
    for(let v=Math.floor(-oy/10)-1;v<=(h-oy)/10;v++){
      const n=noise(u,v,21),p=ox+22*u+Math.round(18*n),q=oy+10*v+Math.round(9*noise(u,v,24));
      rect(c,'#166cad25',p,q,6+Math.floor(n*10),1);
      rect(c,'#aef7f745',p+3,q+1,Math.round(4+n*7),1);
      if(n<.23)ripples.push({p,q,n});
    }
  return ripples;
}
function skiff(c,p,q,t){
  q+=Math.round(Math.sin(t/600));
  rect(c,'#9ce9ea',p-14,q+2,27,1);
  rect(c,'#237796',p-8,q+3,17,2);
  rect(c,'#684334',p-1,q-21,2,22);
  rect(c,'#ea4335',p+1,q-21,6,3);
  rect(c,'#ff9551',p+1,q-21,5,1);
  for(let j=0;j<15;j++){
    const w=Math.ceil(j*.63);
    rect(c,'#6c828e',p-w-2,q-17+j,w+1,2);
    rect(c,j===10?'#ffc54d':'#fffbe4',p-w-1,q-18+j,w,1);
    if(j>3)rect(c,j>12?'#f46344':'#ffe6aa',p+1,q-18+j,w-2,1);
  }
  for(let n=0;n<5;n++)rect(c,['#66382b','#ffbc64','#af5132','#903b27','#673425'][n],p-12+n,q-2+n,25-n*2,1);
  rect(c,'#f9f6d6',p-12,q-1,3,1);
}
function drawCloud(c,p,q,s) {
  c.save();c.translate(p,q);c.scale(s,s);
  for(const [x,y,w,h] of [[-10,0,80,5],[0,-5,54,9],[9,-10,30,8],[18,-15,14,7],[41,-9,18,12],[53,-5,11,7]]){
    rect(c,'#bdf3ff',x,y+4,w,h);
  }
  for(const [x,y,w,h] of [[-10,0,79,4],[0,-5,54,9],[9,-10,30,8],[18,-15,14,7],[41,-9,18,12],[53,-5,11,7]]){
    rect(c,'#f2fffe',x,y,w,h);
  }
  c.restore();
}

function scene(w,h,cx,cy,tiles,nations,grid,lift=0) {
  const bg=surface(w,h), c=bg.getContext('2d');
  const [u,v]=project(cx,cy), ox=Math.round(w/2-u),oy=Math.round(h/2-v-lift);
  const points=[], cells=new Map(), objects=[];
  const ripples=water(c,w,h,ox,oy);
  for(let row=Math.floor(-oy/8)-3;row<(h-oy)/8+8;row++){
    let x=Math.floor((row-ox/16)/2)-1;
    for(; (2*x-row)*16+ox<w+34;x++){
      const y=row-x;
      if(!valid(x,y))continue;
      const p=ox+(x-y)*16,q=oy+row*8, id=key(x,y);
      const t=terrain(x,y),b=tiles.get(id)||t.fixture||t.decor;
      const pt={p,q,x,y,t,b,wet:t.type==='water'||t.type==='river'};
      cells.set(id,pt);
      points.push(pt);
    }
  }
  const colors=new Map(nations.map(n=>[n.id,n.color]));
  const cell=(x,y)=>valid(x,y)&&cells.get(key(x,y));
  for(const {x,y,t,p,q,wet} of points) {
    if(t.shore||t.type==='river'){
      tile(c,p,q,t.type==='river'?'#30bdd4':'#37c7d8');
      const shift=Math.round(noise(x,y,41)*8);
      rect(c,'#98e9e3',p-6+shift,q-2,5,1);
      rect(c,'#bdf8e8',p-8+shift,q+2,3,1);
    }
    if(!wet){
      tile(c,p,q+2,'#5cdbd1',12);
      tile(c,p,q+1,'#96e9d2',11);
      tile(c,p,q+1,'#daf9df',10);
    }
  }
  for(const {x,y,p,q,t,wet,b} of points) {
    const adj=sides.map(([a,d])=>cell(x+a,y+d));
    if(!wet){
      const sand=t.type==='sand';
      for(let s=0;s<2;s++) if(adj[s]?.wet || !adj[s]) {
        edge(c,p,q,s?'#a97a54':'#85594b',s,5);
        edge(c,p,q,s?'#ecc282':'#cb945e',s,4);
        edge(c,p,q,sand?'#ffe6a6':s?'#68b84a':'#4a9b4b',s,2);
      }
      land(c,p,q-2,t.type,x,y);
      if(grid)for(const s of [0,1])edge(c,p,q-2,'#31522b25',s);
    }else if(grid&&t.type==='river')for(const s of [0,1])edge(c,p,q,'#1269a122',s);
    if(!b)continue;
    const color=colors.get(b.nationId);
    if(b.kind==='road')path(c,p,q-2,adj.map(a=>isPath(a?.b?.kind)),x,y);
    else if(b.kind==='bridge')deck(c,p,q-2,!isPath(adj[0]?.b?.kind)&&!isPath(adj[2]?.b?.kind)
      &&(isPath(adj[1]?.b?.kind)||isPath(adj[3]?.b?.kind)));
    else {
      const variant=b.variant??(b.kind==='house'?Math.floor(noise(x,y)*3):b.kind==='tree'?Math.floor(noise(x,y)*2):b.kind==='wall'&&adj[1]?.b?.kind==='wall'?1:0);
      objects.push({p,q:q-2,kind:b.kind,variant,color});
    }
    if(color)for(let s=0;s<4;s++)
      if(adj[s]?.b?.nationId!==b.nationId) edge(c,p,q-2,color,s);
  }
  const boats=[[-12,5],[12,-5]].filter(([x,y])=>!tiles.has(key(x,y)));
  return {bg,objects,ox,oy,ripples,boats};
}

function paint(c,s,t,hover,selected,tool,flash,ambient,allowed) {
  const {bg,objects,ox,oy,ripples}=s;
  c.drawImage(bg,0,0);
  for(const {p,q,n} of ripples){
    const a=(Math.floor(t/420+49*n)%6);
    if(a>3)continue;
    const [xx,yy]=unproject(p-ox,q-oy);
    const ground=terrain(Math.round(xx),Math.round(yy));
    if(ground.type!=='water')continue;
    rect(c,'#befffb',p+a,q,4,1);
    if(a===2)rect(c,'#ebfffe',p+a+1,q-1,1,3);
  }
  for(const [x,y] of s.boats){
    const [u,v]=project(x,y);
    skiff(c,u+ox,v+oy,t);
  }
  for(const {kind,p,q,variant,color} of objects){
    const frame=kind==='windmill'?Math.floor(t/135)%8:
      kind==='tower'||kind==='flag'?Math.floor(t/220)%4:0;
    c.drawImage(sprite(kind,variant,color,frame),p-32,q-50);
  }
  if(ambient){
    const w=bg.width,h=bg.height;
    for(let i=0;i<3;i++){
      const dx=Math.floor(11*Math.sin(t/9400+i*6.1)+9*Math.cos(t/8500+i*17));
      drawCloud(c,[8,w-43,w-93][i]+dx,Math.round(h*[.19,.72,.18][i]),i===1?2:1);
    }
    for(let i=0;i<5;i++){
      const x=Math.floor((t/90+17*i)%(w+140))-90;
      const y=Math.round(h*.21+7*Math.sin(t/840+3*i)+i*3);
      const k=Math.floor(t/310+i)%2;
      rect(c,'#1d779577',x,y+2,3,1);
      rect(c,'#fffceb',x-2,y-k,3,1);rect(c,'#fffceb',x+1,y+1,2,1);rect(c,'#fffceb',x+3,y-k,3,1);
    }
  }
  for(const point of [hover,selected]){
    if(!point||!valid(point.x,point.y))continue;
    const [a,b]=project(point.x,point.y),p=ox+a,q=oy+b-2;
    const ok=!tool||allowed(point);
    const ink=!ok?'#ff826b':point===selected?'#ffce42':'#fffce5';
    tile(c,p,q,ink+'50');
    for(let d=0;d<4;d++){
      edge(c,p,q+1,'#19384099',d,2);
      edge(c,p,q,ink,d,1);
    }
    if(tool&&point===selected&&ok&&tool!=='erase'){
      c.globalAlpha=.68;
      c.drawImage(icon(tool),p-32,q-52);c.globalAlpha=1;
    }
  }
  if(flash){
    const [a,b]=project(flash.x,flash.y);
    const f=clamp((t-flash.start)/680,0,1);
    for(let i=0;i<10&&f<1;i++){
      const x=ox+a+Math.round(Math.cos(i*2.4)*18*f);
      const y=oy+b-Math.round((i+20)*Math.sin(2.8*f));
      rect(c,i%2?'#fff':'#ffcf3c',x,y,2,2);
    }
  }
}

export class WorldMap {
  constructor(canvas, select, moved) {
    this.canvas=canvas;this.select=select;this.moved=moved;
    this.tiles=new Map();this.nations=[];this.grid=true;
    this.cx=0;this.cy=0;
    this.still=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
    new ResizeObserver(()=>this.resize()).observe(canvas);
    this.bind();
    let time=0;
    const update=t=>{
      requestAnimationFrame(update);
      if(document.hidden||(!this.dirty&&(this.still||t-time<100)))return;
      this.render(t);time=t;
    };
    requestAnimationFrame(update);
  }
  resize(){
    const r=this.canvas.getBoundingClientRect();
    this.w=r.width;this.h=r.height;
    if(!this.scale)this.scale=this.initialScale();
    this.invalidate();
  }
  initialScale(){return clamp(Math.min(this.w/670,(this.h-198)/282),1.22,3.6)}
  get lift(){return this.h<520?12:this.w<460?44:36}
  invalidate(){this.cache=null;this.dirty=true}
  allowed({x,y}){
    const cell=this.tiles.get(key(x,y));
    return this.tool==='erase'?!!cell&&this.playerId===cell.playerId:
      !cell&&canBuild(x,y,this.tool);
  }
  visible({x,y}){
    const [u,v]=project(x-this.cx,y-this.cy);
    return Math.abs(u)<this.w/(this.scale*2)+64&&Math.abs(v)<this.h/(this.scale*2)+64;
  }
  setData(tiles,nations){this.tiles=tiles;this.nations=nations;this.invalidate()}
  render(t){
    const c=this.canvas;
    if(!this.cache) {
      const w=Math.max(1,Math.round(this.w/this.scale)), h=Math.max(1,Math.round(this.h/this.scale));
      if(c.width!==w)c.width=w;
      if(c.height!==h)c.height=h;
      this.cache=scene(c.width,c.height,this.cx,this.cy,this.tiles,this.nations,this.grid,this.lift/this.scale);
    }
    paint(c.getContext('2d'),this.cache,this.still?0:t,this.hover,this.selected,this.tool,this.still?null:this.flash,true,p=>this.allowed(p));
    this.dirty=false;
  }
  capture(x,y,tiles=this.tiles){
    const c=surface(432,216);
    paint(c.getContext('2d'),scene(432,216,x,y,tiles,this.nations,false),0,null,null,null,null,false);
    return c;
  }
  move(x,y){
    this.cx=clamp(x,MIN,MAX);this.cy=clamp(y,MIN,MAX);
    this.invalidate();this.moved();
  }
  zoom(z,px=this.w/2,py=this.h/2-this.lift){
    const old=this.scale;
    this.scale=clamp(z,1,5);
    const [x,y]=unproject(px-this.w/2,py-this.h/2+this.lift);
    this.move(this.cx+x*(1/old-1/this.scale),this.cy+y*(1/old-1/this.scale));
  }
  toTile(px,py) {
    const [x,y]=unproject((px-this.w/2)/this.scale,(py-this.h/2+this.lift+2*this.scale)/this.scale);
    return {x:Math.round(this.cx+x),y:Math.round(this.cy+y)};
  }
  bind(){
    const c=this.canvas, pointers=new Map();
    let start,pinched=false,drag=false;
    const pos=e=>{const r=c.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
    const gap=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])};
    c.addEventListener('pointerdown',e=>{
      if(e.button!==0&&e.button!==1)return;
      c.setPointerCapture(e.pointerId);
      const [px,py]=pos(e);
      pointers.set(e.pointerId,[px,py]);
      this.hover=null;
      if(pointers.size===1){
        start={px,py,cx:this.cx,cy:this.cy};drag=false;pinched=false;
      }else pinched=true;
    });
    c.addEventListener('pointermove',e=>{
      const [px,py]=pos(e);
      if(!pointers.has(e.pointerId)) {
        if(e.pointerType==='mouse') {this.hover=this.toTile(px,py);this.dirty=true;this.moved()}
        return;
      }
      const dist=pointers.size===2?gap():0;
      pointers.set(e.pointerId,[px,py]);
      if(dist>2){
        if(this.selected)this.select(null);
        const [a,b]=[...pointers.values()];
        this.zoom(this.scale*gap()/dist,(a[0]+b[0])/2,(a[1]+b[1])/2);
      }else if(!pinched&&(drag||Math.hypot(start.px-px,start.py-py)>5)){
        if(!drag&&this.selected)this.select(null);
        drag=true;c.classList.add('dragging');
        const [dx,dy]=unproject((start.px-px)/this.scale,(start.py-py)/this.scale);
        this.move(start.cx+dx,start.cy+dy);
      }
    });
    const finish=e=>{
      if(!pointers.delete(e.pointerId))return;
      if(!drag&&!pinched&&e.type==='pointerup'&&e.button===0)this.select(this.toTile(...pos(e)));
      if(!pointers.size)c.classList.remove('dragging');
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(type,finish);
    c.onpointerleave=()=>{this.hover=null;this.dirty=true;this.moved()};
    c.addEventListener('wheel',e=>{
      e.preventDefault();this.hover=null;
      this.zoom(this.scale*Math.exp(-clamp(e.deltaY,-180,180)*.0017),...pos(e));
    },{passive:false});
  }
}
