import { key, valid, labels } from './world.js';

export function applyTo(tiles,event,back=false){
  const id=key(event.x,event.y);
  const item=back?event.removed:event;
  if(!item||item.kind==='erase')tiles.delete(id);
  else tiles.set(id,item);
}
export function rewind(current,newest,count=newest.length){
  const copy=new Map(current);
  for(const e of newest.slice(0,count))applyTo(copy,e,true);
  return copy;
}
export function describe(e){
  return e.kind==='erase'?labels[e.removed?.kind]+' 철거':labels[e.kind]+' 건설';
}
export function findSpot(params){
  if(!['x','y'].every(k=>/^-?\d+$/.test(params.get(k))))return null;
  const x=Number(params.get('x')),y=Number(params.get('y'));
  return valid(x,y)?{x,y}:null;
}
export function dayOf(start,t){
  return 1+Math.floor((t-start)/86_400_000);
}
