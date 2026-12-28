import { icon } from './render.js';

const symbols={
  plus:'M5 12h14M12 5v14', minus:'M5 12h14',close:'M6 6l12 12M18 6 6 18',
  center:'M12 2v4m0 12v4M2 12h4m12 0h4M12 4a8 8 0 1 1 0 16 8 8 0 1 1 0-16M12 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2',
  grid:'M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18',
  pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0M12 8a2 2 0 1 1 0 4 2 2 0 1 1 0-4',
  help:'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 1 1 0-19M9.2 9a2.8 2.8 0 1 1 4.4 2.3Q12 12.4 12 14M12 17v.1',
  share:'M8.7 10.5l6.6-4m-6.6 7 6.6 4M6 9a3 3 0 1 1 0 6 3 3 0 1 1 0-6M18 2a3 3 0 1 1 0 6 3 3 0 1 1 0-6M18 16a3 3 0 1 1 0 6 3 3 0 1 1 0-6',
  play:'M6 4l13 8-13 8z',pause:'M8 4v16M16 4v16',
};
export const svg=name=>'<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="'+symbols[name]+'" stroke="currentColor" fill="none" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const palette={k:'#10213a',w:'#fffce3',g:'#ffbc28',y:'#ffeb67',o:'#e37724',r:'#e34743',a:'#8a4140',b:'#2a76a6',c:'#96ecff',s:'#8ca0b3',h:'#704232',t:'#f3a460',p:'#ffdca0',d:'#5c3443'};
const pixel={
  sun:['.......y........','......gyg.......','..g....g....g...','...g.kkkkk.g....','....kyyyyyk.....','...kywwyyygk....','.g.kywyygggk.g..','ygykyyyggggkygy.','.g.kyyggggok.g..','...kyggggook....','....kgooook.....','...g.kkkkk.g....','..g....g....g...','......gyg.......','.......y........'],
  cube:['......kkk.......','....kkyyykk.....','..kkyyyggggkk...','kkyyyggggggggkk.','kyygggggggggkok.','kkkyggggggkkoak.','kggkkyggkkroo ak.'.replace(' ',''),'kggggkkkrooooak.','kgyggggkrooooak.','kggggggkrooooak.','kggggggkroo oakk.'.replace(' ',''),'kkkggggkroakk...','...kkggkakk.....','.....kkk........'],
  cup:['..kkkkkkkkkkk...','..kwyyyyyyygk...','kkkwygggggggkkk.','kykgyggggggokyk.','kgkgygyyyggokgk.','kkgkgggygggkgkk.','.kkkgggygggkkk..','...kkggggokkk...','.....kkgkk......','......kgk.......','.....kyygk......','....kkkkkkk.....','...khggggghk....','..kwwwwwwwwwk...','..kkkkkkkkkkk...'],
  book:['..kkkkkkkkkkkk..','.krwwwwwwwwwwk..','.krrpppppppppk..','.kkkkkkkkkkkkk..','.karr rrrrrrrak..'.replace(' ',''),'.karrkkkkkkak...','.karyyyygyyak...','.karrkkkkkkak...','.karrrrrrrrak...','.karrrrrrrrak...','.karyyyrrrrak...','.karrrrrrrrak...','.kaddddddddak...','..kkkkkkkkkk....'],
  avatar:['.....kkkkkk.....','....kgyyyyok....','...kgyygyygok...','..kgyyygyyygok..','..kgggggggggok..','.kyyyyyyyyyyygk.','.kkkkkkkkkkkkkk.','..khtppppppthk..','.ktptkppppktptk.','.ktttkppppktttk.','..khttpppppthk..','...khttpppthk...','....kkhhhhkk....','...kbcky ykcbk...'.replace(' ',''),'..kbbccyyccbbk..','..kkkkkkkkkkkk..'],
  hand:['.....kk.........','....kwwk.kk.....','....kwwkkwwk....','..kkkwwkkwwkkk..','.kwwkwwkkwwkwwk.','.kwwkwwkkwwkwwk.','.kwwwwwwwwwwwsk.','..kwwwwwwwwwwsk.','kkswwwwwwwwwwsk.','kwwwswwwwwwwssk.','.kwwwwwwwwwwsk..','..kswwwwwwssk...','...ksssssssk....','...kbbbbbbbk....','...kkkkkkkkk....'],
  erase:['........kk......','.......krrk.....','......krrprk....','.....krrpprrk...','....krrpprrrrk..','...kkkkprrrrak..','..kwwwwkkrrak...','.kwwwwssskak....','kwwwwssssk......','kwcwsssskk......','.kccsssk........','..ksssk.........','...kkk..kkkkkkk.']
};
export function drawArt(kind){
  const el=document.createElement('canvas'), c=el.getContext('2d');
  el.setAttribute('aria-hidden','true');
  if(pixel[kind]){
    el.width=el.height=16;
    pixel[kind].forEach((row,y)=>[...row].forEach((ch,x)=>{
      if(palette[ch]){c.fillStyle=palette[ch];c.fillRect(x,y,1,1)}
    }));
  }else{
    const src=icon(kind);
    el.width=el.height=40;
    const top={flower:27,road:21,bridge:22,farm:25,wall:23,house:19,tree:17,flag:16}[kind]??19;
    c.drawImage(src,12,top,40,40,0,0,40,40);
  }
  return el;
}
