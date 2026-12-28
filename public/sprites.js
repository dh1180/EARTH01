// Each sprite is drawn once at 1:1. All ground contacts are relative to (32, 50).
const cache = new Map()
const ink = '#25263d', dark = '#40314a', wood = '#754036', oak = '#b56438', pine = '#f4ab53'
const snow = '#fff8d9', ivory = '#ffe6a3', gold = '#ffca37'
const stone = ['#42435f','#6a6680','#9390a1','#b8b4b2','#ded7c0','#fff0ce','#fffbe6']
const roofs = [
  ['#692442','#a32a3e','#d43632','#ee492b','#ff6335','#ff8a42','#ffbc67'],
  ['#833939','#aa4d23','#d76a13','#ed8811','#ffa82a','#ffcb3b','#fff088'],
  ['#29355c','#2e4e92','#2a68b2','#3887d8','#42a6e5','#7cd3f1','#c0f5ff']
]
const leaves = ['#164337','#146046','#1c7b48','#36973b','#62b530','#9dd934','#d4ee55']
const blossom = ['#72385c','#ab456c','#d55b80','#f07a94','#ff9ea9','#ffbfc3','#ffe3d8']
const round = Math.round

// Integer scan conversion avoids antialiased seams between neighbouring roof tiles.
function grid() {
  const a = Array(4096).fill(null)
  function px(x,y,c) {
    x = round(x); y = round(y)
    if (x>=0 && x<64 && y>=0 && y<64) a[x+64*y] = c
  }
  function rect(x,y,w,h,c) {
    for(let j=0;j<h;j++) for(let i=0;i<w;i++) px(x+i,y+j,c)
  }
  function line(x,y,u,v,c) {
    const n = Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))) || 1
    for(let i=0;i<=n;i++) px(x+(u-x)*i/n,y+(v-y)*i/n,c)
  }
  function poly(c,...pts) {
    let min=64,max=0
    for(let i=1;i<pts.length;i+=2) { min=Math.min(pts[i],min); max=Math.max(pts[i],max) }
    for(let y=Math.ceil(min);y<=max;y++) {
      const cuts = []
      for(let i=0,j=pts.length-2;i<pts.length;j=i,i+=2) {
        const y0=pts[i+1], y1=pts[j+1]
        if((y0>y)!==(y1>y)) cuts.push(pts[i]+(pts[j]-pts[i])*(y-y0)/(y1-y0))
      }
      cuts.sort((p,q)=>p-q)
      for(let k=0;k<cuts.length;k+=2) for(let x=Math.ceil(cuts[k]);x<=cuts[k+1];x++) px(x,y,c)
    }
    for(let i=0,j=pts.length-2;i<pts.length;j=i,i+=2) line(pts[i],pts[i+1],pts[j],pts[j+1],c)
  }
  function oval(x,y,w,h,c) {
    for(let j=-h;j<=h;j++){
      const half=round(w*Math.sqrt(1-j*j/((h+.27)*(h+.27))))
      rect(x-half,y+j,2*half+1,1,c)
    }
  }
  function paint(outline,shadow,flip) {
    const el = document.createElement('canvas')
    el.width=el.height=64
    const ctx = el.getContext('2d')
    for(let y=1;y<63;y++) for(let x=1;x<63;x++){
      const i=x+y*64
      let c = a[i]
      if(!c && (a[i-1]||a[i+1]||a[i+64]||a[i-64])) c=outline
      if(!c && shadow) {
        const d=((x-33)/shadow[0])**2 + ((y-50)/shadow[1])**2
        if(d<=1) c=d<.55?'#1a334870':'#1a334844'
      }
      if(c) { ctx.fillStyle=c; ctx.fillRect(flip?64-x:x,y,1,1) }
    }
    return el
  }
  return {px,rect,line,poly,oval,paint}
}

function shrub({oval,px},x,y,bloom=false) {
  oval(x,y,3,2,leaves[0]); oval(x-1,y-1,2,2,leaves[3])
  oval(x+1,y,1,1,leaves[2]); px(x-2,y-2,leaves[6]); px(x,y-3,leaves[5])
  if(bloom) { px(x-1,y-1,'#ff563a'); px(x+1,y-2,ivory) }
}

function cottage(g,roof) {
  const {px,rect,line,poly}=g
  // Foundation, gable and half-timbered frame.
  poly(stone[0],20,48,32,54,44,48,44,50,32,56,20,50)
  line(20,49,32,55,stone[4]); line(32,55,44,49,stone[2])
  poly('#ffefbc',20,36,25,29,32,42,32,53,20,47)
  poly('#dda572',32,42,44,36,44,47,32,53)
  poly('#a36351',32,42,44,36,44,39,32,45)
  for(const [x,y,h] of [[20,36,13],[31,41,13],[43,37,12]]) {
    rect(x,y,2,h,dark); rect(x,y,1,h,wood)
  }
  line(20,47,31,53,wood); line(32,53,44,47,dark)
  line(20,37,31,42,wood); line(20,38,31,43,oak)
  line(21,41,24,39,oak); line(30,46,28,42,oak)
  rect(25,31,1,4,wood)
  rect(23,34,5,4,wood); rect(24,34,3,4,dark)
  rect(24,35,1,2,gold); rect(26,35,1,2,snow); rect(23,38,5,1,pine)
  // Oak door with a glass transom, hinges, step and brass latch.
  rect(23,43,6,8,dark); rect(24,42,4,10,dark)
  rect(24,44,4,6,oak); rect(25,43,2,2,gold)
  rect(24,45,4,1,wood); rect(25,46,1,4,pine); rect(27,46,1,5,wood)
  px(27,48,gold); px(22,44,pine)
  line(22,50,28,53,stone[2]); line(23,50,28,52,stone[5])
  // Side windows and flower boxes.
  for(const x of [34,39]){
    const y=x===34?45:42
    rect(x,y,4,5,dark); rect(x+1,y+1,2,3,'#eb802c')
    rect(x+1,y+1,1,2,ivory); px(x+2,y+1,gold)
    line(x-1,y+5,x+3,y+4,wood)
    px(x+1,y+4,leaves[3]); px(x+2,y+4,'#ff5538')
  }
  // The roofing is eight shingled courses. Shift alternate seams.
  poly(ink,17,35,25,26,33,42,47,35,47,38,33,45,25,30,17,38)
  line(17,36,25,27,wood); line(25,27,33,43,wood); line(33,43,47,36,wood)
  line(18,36,25,28,ivory); line(25,28,32,42,pine)
  for(let row=0;row<8;row++) for(let k=0;k<15;k++){
    const x=25+row+k,y=26+row*2-Math.floor(k/2)
    const seam=(k+row*2)%5===0
    const hue=(5*row+3*Math.floor((k+row*2)/5))%7
    px(x,y,roof[seam?2:hue<2?5:4])
    px(x,y+1,roof[seam?1:hue<2?4:3])
    px(x,y+2,roof[seam?0:2])
  }
  line(32,42,47,35,roof[1]); line(33,41,47,34,roof[4])
  line(17,35,25,26,roof[4]); line(25,26,33,42,roof[5])
  line(17,34,25,25,roof[6]); line(25,25,33,41,roof[4])
  line(25,26,39,19,roof[3]); line(25,25,39,18,roof[6])
  for(let i=0;i<4;i++) px(27+i*4,25-i*2,roof[1])
  // Brick chimney and ceramic cap.
  rect(35,16,6,10,dark); rect(36,17,4,9,'#a95342')
  rect(36,18,2,7,'#f7955a'); rect(36,21,2,1,ivory); rect(38,23,2,1,wood)
  rect(34,15,8,4,dark); rect(35,15,6,3,'#d67552')
  rect(35,15,6,1,ivory); rect(36,16,4,1,wood); rect(35,17,3,1,pine)
  shrub(g,42,49,true); shrub(g,20,48,true)
}

// A small layered crown. The leaf groups have broad planes of colour and
// a few isolated glints so they remain readable at 1x.
function crown(g,p,x,y,r,t) {
  const {oval,px,rect}=g, h=r-1
  oval(x,y,r,h,p[t]); oval(x-1,y-1,r-1,h-1,p[t+1])
  oval(x-2,y-2,r-2,h-2,p[t+2]); oval(x+2,y-2,2,2,p[t+1])
  oval(x-1,y-h+1,2,1,p[t+3])
  rect(x-r+1,y-2,2,1,p[t+3]); px(x-r+2,y-3,p[t+3])
  px(x+1,y-2,p[t+2]); px(x-2,y+1,p[t+1]); px(x+r-1,y,p[t+1])
  if(t===3) { px(x-2,y-h,snow); px(x+3,y-3,p[6]) }
}

function tree(g,v) {
  const {px,rect,line,poly,oval}=g
  const pink=v===2, p=pink?blossom:leaves
  // Roots and forked, tapering trunk.
  poly(dark,30,38,34,38,34,48,36,51,32,50,28,51,30,48)
  rect(31,39,2,11,wood); rect(31,44,1,5,pine)
  line(31,48,29,50,oak); line(33,48,34,50,wood)
  if(v===1) {
    const fir=['#143648','#18514b','#15644f','#168455','#3ca947','#7bcc43','#bde066']
    for(const [y,r,h] of [[44,11,15],[38,10,16],[32,8,15],[25,6,13]]) {
      for(let i=-r;i<=r;i++){
        const d=Math.abs(i), fringe=[0,1,2,0,1,2,0,0,1,2,1,1][d]
        const top=y-h+round((h-3)*Math.pow(d/r,.8))
        const base=Math.max(top+1,y-Math.floor(d/5)-fringe)
        rect(32+i,top,1,base-top+1,fir[0])
        for(let j=top;j<base;j++) {
          const high=i<0&&i<-(base-j)*.15
          const level=(high?4:2)+(j===base-1?-1:0)+(j-top<2&&high?1:0)
          px(32+i,j,fir[level])
        }
      }
      for(const d of [0,3,6]) if(d+2<r) {
        line(31-d,y-5,29-d,y-2-Math.floor(d/4),fir[3])
        line(32+d,y-5,34+d,y-2-Math.floor(d/4),fir[3])
        px(30-d,y-3-Math.floor(d/4),fir[5])
      }
    }
    rect(32,12,1,4,fir[5]); px(32,12,fir[6])
    return
  }
  line(31,47,24,38,dark); line(32,46,39,39,dark)
  line(31,46,25,38,oak); line(33,44,39,38,wood)
  const dy=pink?2:0
  oval(32,33+dy,12,9,p[0])
  for(const [x,y,r,t] of [
    [37,37,6,0],[30,39,5,0],[24,36,6,1],[41,32,5,0],[37,28,7,1],
    [26,28,6,2],[22,32,5,2],[32,32,7,2],[38,33,5,1],[31,24,6,3]
  ]) crown(g,p,x,y+dy,r,t)
  for(const [x,y] of [[22,28],[25,34],[29,30],[35,24],[36,37],[40,31],[32,36],[27,24]]) {
    px(x,y+dy,p[5]); px(x+1,y+dy-1,p[4])
    if(pink) px(x-1,y+dy,snow)
  }
  if(pink) for(const [x,y] of [[26,50],[30,52],[38,49],[35,51],[41,44],[23,41]]) rect(x,y,2,1,p[5])
}

function banner(g,x,y,w,h,color,frame) {
  const {rect,px}=g
  const rgb = /^#[\da-f]{6}$/i.test(color)?parseInt(color.slice(1),16):0xef5444
  const tint = (v,t=0)=>'#'+[16,8,0].map(n=>
    round(((rgb>>n)&255)*v+t).toString(16).padStart(2,'0')).join('')
  const light=tint(.65,89), mid=tint(1), shade=tint(.69), deep=tint(.45)
  const wave = i=>Math.sin((i/w)*6.5-frame*Math.PI/2)
  for(let i=0;i<w;i++){
    const dy=round(wave(i)*i/w*1.6)
    const c = wave(i+3)<-.3?shade:mid
    rect(x+i,y+dy,1,h,c)
    px(x+i,y+dy,wave(i)<-.6?mid:light)
    px(x+i,y+h-1+dy,c===shade?deep:shade)
    if(i===0||i===w-1) rect(x+i,y+dy,1,h,shade)
  }
  const cx=x+Math.floor(w*.37), cy=y+Math.floor(h*.45)+round(wave(w*.37)*.6)
  rect(cx-1,cy,3,1,snow); rect(cx,cy-1,1,3,ivory); px(cx,cy,snow)
}

function flag(g,color,frame) {
  const {rect,poly,line,px}=g
  poly(stone[0],26,49,32,46,38,49,38,51,32,54,26,51)
  poly(stone[4],26,49,32,46,38,49,32,52)
  line(26,49,32,52,snow); line(32,52,38,49,stone[2])
  rect(30,46,5,5,stone[1]); rect(30,46,3,4,stone[4]); rect(30,46,4,1,snow)
  rect(31,18,3,31,wood); rect(31,19,1,29,pine); rect(33,19,1,29,dark)
  rect(31,16,3,3,oak); rect(31,16,2,2,gold); px(31,16,snow)
  banner(g,34,20,15,10,color,frame)
  rect(31,19,3,1,gold); rect(31,30,3,1,pine)
}

// The sides of the keep are built from 2:1 ramps. Draw a course of masonry
// with staggered joints, then cap every other block with a merlon.
function rampart(g,x,y,w,h,slope,battlements=true) {
  const {px,rect}=g, shade=slope<0
  const face=shade?2:4, m=stone
  for(let i=0;i<w;i++){
    const t=y+slope*Math.floor(i/2)
    const raised=i%6<3&&i+2-i%6<w
    const cap=battlements&&raised?4:0
    rect(x+i,t-cap,1,h+cap,m[face])
    for(let j=3;j<h-1;j++){
      if((i+Math.floor(j/3)*3)%7===0 && j%3!==2) px(x+i,t+j,m[face-1])
      if((i+2*j)%13===0 && j%3===1) px(x+i,t+j,m[face+1])
    }
    px(x+i,t+h-1,m[0]); px(x+i,t+h-2,m[face-1])
    if(battlements) {
      px(x+i,t+2,m[face-1]); px(x+i,t+1,m[face+1])
      if(i%6===2) rect(x+i,t-cap,1,cap+1,m[face-2])
      if(raised) px(x+i,t-cap-1,m[0])
      if(!raised) px(x+i,t-1,m[0])
    }
    px(x+i,t-cap,m[shade?4:6])
  }
}

function wall(g) {
  const {poly,line,rect}=g
  poly(stone[1],18,36,24,33,46,44,46,51,40,54,18,43)
  poly(stone[4],18,36,24,33,46,44,40,47)
  rampart(g,23,34,22,3,1)
  line(21,35,42,45,stone[2])
  rampart(g,18,36,22,9,1)
  rampart(g,40,47,7,9,-1)
  line(18,44,39,55,stone[1]); line(40,55,46,52,stone[0])
  line(40,52,40,54,stone[3]); rect(22,40,1,3,dark)
  rect(34,46,1,3,dark)
}

function spire(g,cx,top,r,h) {
  const {px,line,rect,oval}=g, c=roofs[0]
  oval(cx,top+h,r,2,dark)
  for(let i=-r;i<=r;i++){
    const d=Math.abs(i)/r
    const first=round((h-1)*Math.pow(d,.8)), last=h+round(2*(1-d))
    for(let j=first;j<=last;j++){
      const w=Math.max(1,r*(j+1)/h)
      const shade=i<0&&j===first?6:i<-w*.35?5:i<w*.15?4:i<w*.54?2:1
      const seam=(j+round(d*2))%4===0
      px(cx+i,top+j,j===last?c[0]:c[shade-(seam?1:0)])
    }
  }
  line(cx,top,cx,top+2,c[3]); rect(cx,top-2,1,2,gold); px(cx,top-2,snow)
}

function turret(g,cx,ty) {
  const {px,rect,oval}=g
  oval(cx,ty+18,5,2,stone[0])
  rect(cx-5,ty,11,18,stone[1])
  rect(cx-4,ty,8,18,stone[2]); rect(cx-4,ty,6,18,stone[4]); rect(cx-3,ty,3,18,stone[5])
  for(let j=0;j<4;j++){
    rect(cx-4+(j%2)*3,ty+4*j+3,2,1,stone[3])
    rect(cx+2+(j%2),ty+4*j+4,2,1,stone[1])
  }
  for(const y of [ty+1,ty+15]){
    rect(cx-5,y,11,2,stone[3]); rect(cx-5,y,7,1,stone[6])
    rect(cx+3,y+1,3,1,stone[1])
  }
  rect(cx-2,ty+5,2,5,stone[0]); rect(cx-2,ty+6,1,3,gold)
  rect(cx+3,ty+5,1,4,ink); px(cx-1,ty+4,stone[1])
  spire(g,cx,ty-12,6,12)
}

function tower(g,frame) {
  const {px,line,rect,poly}=g
  // Elevated keep, roof walk and standard.
  poly(stone[1],20,17,32,11,44,17,32,23)
  for(let i=0;i<4;i++) {
    const x=20+i*6,y=16-Math.min(i,4-i)*3
    rect(x,y-2,4,4,stone[2]); rect(x,y-2,4,1,snow)
    if(i>0) line(x-2,y+1,x,y,stone[4])
  }
  rect(31,4,2,14,wood); rect(31,4,1,13,pine)
  rect(31,3,2,2,gold); px(31,3,snow)
  banner(g,33,5,12,7,'#ea3735',frame)
  rampart(g,20,18,12,19,1); rampart(g,32,24,13,19,-1)
  for(const [x,y] of [[23,23],[28,26],[36,26],[41,23]]) {
    rect(x,y,2,6,stone[0]); rect(x,y+1,1,4,gold); px(x,y+1,snow)
    rect(x-1,y+6,4,1,stone[5]); px(x,y-1,stone[1])
  }
  // Courtyard, front wall, gatehouse and portcullis.
  poly(stone[0],16,34,32,42,48,34,32,37)
  line(20,32,32,38,stone[2]); line(32,38,44,32,stone[1])
  line(20,31,32,37,stone[6]); line(32,37,44,31,stone[3])
  line(20,30,32,36,stone[3]); line(32,36,44,30,stone[1])
  rampart(g,16,34,16,16,1); rampart(g,32,42,17,16,-1)
  poly(stone[5],21,49,21,42,23,39,27,39,30,42,30,54)
  poly(stone[0],22,51,22,43,24,41,27,41,29,43,29,54)
  poly(wood,23,51,23,44,24,43,27,43,28,44,28,53)
  rect(24,44,1,8,oak); rect(26,44,1,9,oak)
  line(23,46,28,48,ink); line(23,49,28,51,ink)
  px(24,46,pine); px(27,48,pine); px(26,49,gold)
  line(21,51,28,54,stone[5]); line(21,52,28,55,stone[2])
  poly('#a31f3a',35,43,41,40,41,49,38,52,35,51)
  poly('#e72e30',36,43,39,42,39,49,37,50,36,50)
  rect(37,45,3,1,gold); rect(38,44,1,3,ivory)
  turret(g,16,30); turret(g,48,30)
  shrub(g,16,49); shrub(g,48,49,true)
}

function windmill(g,frame) {
  const {px,line,rect,poly,oval}=g
  // Whitewashed tapered mill, stone plinth and oak gallery.
  oval(32,49,11,4,stone[0]); oval(32,48,11,4,stone[3])
  poly(stone[5],26,24,38,24,42,48,37,51,27,51,22,48)
  poly('#cb9881',34,26,38,24,42,48,37,51,34,51)
  poly('#eaca99',33,25,35,25,37,50,33,51)
  for(const [x,y] of [[26,32],[35,33],[24,44],[35,46],[27,42],[30,30],[31,42],[33,48],[36,42],[28,47]]) rect(x,y,2,1,'#bc8d72')
  rect(29,43,5,9,wood); rect(30,42,3,9,dark); rect(30,44,3,7,oak)
  rect(31,44,1,7,wood); px(32,47,gold)
  rect(35,31,3,5,wood); rect(36,32,1,3,gold)
  rect(27,31,3,5,wood); rect(28,32,1,3,ivory)
  line(22,37,31,40,dark); line(31,40,42,37,dark)
  for(let i=-9;i<=9;i++) {
    const y=39-round(Math.abs(i)/3)
    px(32+i,y,wood); px(32+i,y-3,oak)
    if(i%3===0) rect(32+i,y-3,1,4,wood)
  }
  oval(32,25,8,2,wood); spire(g,32,13,9,12)
  shrub(g,24,49,true); shrub(g,40,49)
  // Animation loops over a quarter turn, because the sails are identical.
  for(let i=0;i<4;i++) {
    const a=Math.PI*((frame+3)/16+i/2), c=Math.cos(a), s=Math.sin(a)
    const at=(r,b)=>[round(31+r*c-b*s),round(26+r*s+b*c)]
    poly(dark,...at(3,-1),...at(19,-1),...at(19,5),...at(6,3))
    poly(snow,...at(6,1),...at(18,1),...at(18,4),...at(6,2))
    line(...at(6,2),...at(18,4),ivory)
    for(let k=9;k<19;k+=4) line(...at(k,1),...at(k,round((k+5)/6)),'#dcab78')
    line(...at(0,0),...at(19,0),oak)
    line(...at(1,-1),...at(19,-1),wood)
  }
  oval(31,26,3,3,dark); oval(31,26,2,2,oak)
  rect(30,25,2,2,gold); px(30,25,snow)
}

function rock(g) {
  const {px,poly,line,rect}=g
  const slate=['#354058','#475571','#66758a','#82909f','#a7b4bf','#cad6d8','#e6e9db']
  function chunk(x,y,r,h) {
    const p=(u,v)=>[round(x+r*u),round(y-h*v)]
    poly(slate[0],...p(-1,.2),...p(-.8,.72),...p(-.5,.92),...p(.3,1),...p(.9,.66),...p(1,.15),...p(.4,-.1),...p(-.5,0))
    poly(slate[2],...p(-.25,.11),...p(.15,.88),...p(.8,.64),...p(.95,.2),...p(.45,.03))
    poly(slate[1],...p(.3,.02),...p(.76,.64),...p(.92,.18))
    poly(slate[4],...p(-1,.2),...p(-.8,.72),...p(.2,.78),...p(-.25,.12))
    poly(slate[3],...p(-1,.2),...p(-.28,.38),...p(-.18,.1),...p(-.47,.07))
    poly(slate[5],...p(-.8,.72),...p(-.5,.92),...p(.3,1),...p(.65,.72),...p(.1,.62))
    line(...p(-.8,.72),...p(-.5,.92),slate[6]); px(...p(.15,.91),slate[6])
  }
  chunk(30,50,8,12); chunk(38,51,5,8); chunk(25,52,4,5)
  rect(32,53,3,1,slate[3]); px(32,52,slate[5])
}

function flowers(g) {
  const {line,px,rect,oval}=g
  for(const [x,y,h,v] of [[30,47,5,0],[34,47,4,2],[25,49,4,1],[39,49,5,0],[29,51,4,2],[35,51,6,1],[32,53,3,0]]) {
    oval(x,y-1,2,1,leaves[2])
    line(x,y,x,y-h,leaves[1]); line(x,y-1,x-2,y-3,leaves[4])
    line(x+1,y-1,x+2,y-2,leaves[5])
    const color=[snow,'#ff4d2c',gold][v]
    rect(x-1,y-h,3,1,color); rect(x,y-h-1,1,3,color)
    px(x,y-h,v===0?gold:ivory); px(x-1,y-h-1,snow)
  }
}

function farm(g) {
  const {px,line,rect,poly}=g
  poly(wood,19,50,32,43,45,50,32,57)
  poly(oak,19,49,32,42,45,49,32,56)
  line(19,49,32,56,pine)
  for(const x of [20,26,32,38,44]){
    const y=43+Math.abs(x-32)/2
    if(x!==44) line(x,y-3,x+6,y-3+(x<32?-3:3),wood)
    rect(x-1,y-5,2,6,wood); rect(x-1,y-5,1,5,pine); rect(x-1,y-5,2,1,ivory)
  }
  for(let d=0;d<9;d++) for(let i=0;i<5;i++) {
    const j=d-i
    if(j<0||j>=5) continue
    const x=32+(j-i)*2.5,y=44+d*1.25,h=4+(i+j*2)%3
    rect(x-1,y-h,3,h,'#b9531f'); rect(x,y-h,1,h,'#ff9724')
    line(x,y-1,x-1,y-3,'#da7822'); line(x+1,y-2,x+2,y-4,gold)
    rect(x-1,y-h-1,2,3,gold); px(x,y-h-2,'#fff07a')
    px(x-1,y-h,snow); px(x+1,y-h-1,pine)
  }
}

export function sprite(kind, variant=0, color='#ef5444', frame=0) {
  const v = kind==='house'||kind==='tree' ? variant%3 : kind==='wall' ? variant%2 : 0
  const f = kind==='windmill' ? frame%8 : kind==='tower'||kind==='flag' ? frame%4 : 0
  const key = [kind,v,kind==='flag'?color:'',f].join('/')
  if(cache.has(key)) return cache.get(key)
  const g=grid()
  let edge=ink, shadow=[13,5]
  switch(kind) {
    case 'house': cottage(g,roofs[v]||roofs[0]); break
    case 'tower': tower(g,f); shadow=[21,6]; break
    case 'windmill': windmill(g,f); break
    case 'wall': wall(g); shadow=[9,4]; break
    case 'flag': flag(g,color,f); shadow=[8,3]; break
    case 'tree': tree(g,v); edge=v===2?'#603552':'#143c38'; shadow=[10,4]; break
    case 'rock': rock(g); shadow=[11,4]; break
    case 'flower': flowers(g); edge='#266134'; shadow=[10,4]; break
    case 'farm': farm(g); edge='#623232'; shadow=null; break
    default: shadow=null
  }
  const result = g.paint(edge,shadow,kind==='wall'&&v===1)
  cache.set(key,result)
  return result
}
