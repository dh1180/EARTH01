// Both the server and the map derive the same terrain from coordinates.
// This is world seed 1. Never change the generator under a live database.
export const MIN = -5000, MAX = 4999;
export const kinds = ['road','house','tree','flower','wall','bridge','flag','farm','erase'];
export const labels = {
  road:'길', house:'집', tree:'나무', flower:'꽃밭', wall:'성벽', bridge:'다리',
  flag:'깃발', farm:'농장', erase:'철거', tower:'시작의 성', windmill:'풍차',
  rock:'바위', water:'바다', river:'강', sand:'모래밭', grass:'초원'
};
export const key = (x,y) => (x - MIN) * 10000 + y - MIN;
export const valid = (x,y) => Number.isInteger(x) && Number.isInteger(y)
  && x >= MIN && y >= MIN && x <= MAX && y <= MAX;
export function noise(x,y,salt=0) {
  let h = Math.imul(x+16411, 0x68bc21eb) ^ Math.imul(y+401, 0x02e5be93) ^ Math.imul(8179+salt, 0x1b873593);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const settlement = new Map();
function at(x,y,kind,variant=0) {
  settlement.set(key(x,y), {kind,variant});
}
// Two villages along the river, and a path crossing the island.
for (let x=-6;x<=7;x++) at(x,0,'road');
for (let y=-5;y<=6;y++) at(-2,y,'road');
for (let y=-7;y<0;y++) at(5,y,'road');
for (let x=2;x<5;x++) at(x,-5,'road');
for (let x=-4;x<1;x++) at(x,4,'road');
at(-3,-1,'tower');
at(-3,0,'road'); at(-2,-1,'road'); at(-3,-2,'road');
at(-4,5,'house'); at(-1,5,'house',1); at(0,3,'house',2);
at(-6,-1,'house',1); at(-1,-4,'house');
at(3,-6,'house',2); at(6,-2,'windmill'); at(6,-6,'house');
for(let x=7;x<=8;x++) for(let y=-4;y<=-2;y++) at(x,y,'farm');
at(-5,4,'flower'); at(-4,6,'flower'); at(-1,6,'flower');
at(3,-4,'flower'); at(-1,-2,'flower');
at(-5,-3,'tree',2); at(-5,6,'tree',2); at(2,-6,'tree',2);
at(0,0,'road');

export function terrain(x,y) {
  if (!valid(x,y)) return {type:'water'};
  const u=x-y, v=x+y;
  // Separate projected cells keep the central island intact when zooming.
  const i=Math.round(u/39), j=Math.round(v/39), home=!i&&!j;
  const a=u-39*i, b=v-39*j;
  const rx=home ? 15.7 : 7+noise(i,j,1)*9;
  const ry=home ? 14.1 : 7+noise(i,j,2)*9;
  const shape=Math.hypot(a/rx, b/ry)
      +0.067*Math.sin(a*0.62+b*0.31+i)+0.04*Math.cos(b*0.95-a*0.33+j)
      +0.024*Math.sin(a*1.36+b*0.58);
  if(shape>1.045) return {type:'water',shore:shape<1.18};
  const river = home && Math.abs(a - (4.25 + 1.7*Math.sin(b*0.34-0.4))) < 1.28;
  let fixture=home ? settlement.get(key(x,y)) : null;
  if (river) {
    if (y===0) fixture={kind:'bridge',variant:0};
    else fixture=null;
    return {type:'river',fixture};
  }
  const type=shape>0.90 && !fixture ? 'sand' : 'grass';
  if(fixture) return {type,fixture};
  const n = noise(x,y,3);
  let decor;
  if(type==='grass') {
    const grove = Math.sin(0.65*x+0.43*y) + Math.cos(0.54*y-0.49*x);
    const close = home && (Math.abs(a)<6 && Math.abs(b)<6 || Math.abs(a-9)<4 && Math.abs(b)<5);
    if(!close && n < (grove>0.15 ? 0.47 : 0.095))
      decor={kind:'tree',variant:noise(x,y,4)<0.09?2:grove>1.1?1:0};
    else if(n>0.955) decor={kind:'flower',variant:0};
    else if(!close && n>0.906) decor={kind:'rock',variant:0};
  } else if(n>0.89) decor={kind:'rock',variant:0};
  return {type,decor};
}
export function canBuild(x,y,kind) {
  if(!valid(x,y)||!kinds.includes(kind)) return false;
  const t=terrain(x,y);
  if(t.fixture) return false;
  if(kind==='erase') return true;
  return kind==='bridge' ? t.type==='water'||t.type==='river' : t.type==='grass'||t.type==='sand';
}
