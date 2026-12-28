'use strict';
// Pure helpers shared by search and the personal radio. No network or player state.
const Discovery=(()=>{
 const clean=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/['’ʼ]/g,'').replace(/[^\p{L}\d]+/gu,' ').trim();
 const whole=(s,v)=>v&&(' '+s+' ').includes(' '+v+' ');
 const markers=[
  ['Кавер',/(?:^| )(?:cover(?:s|ed)?|tribute|in the style of|originally performed|originally by|made famous by|кавер(?:ы|а)?|трибьют|перепевка|перепел|перепела)(?: |$)/u],
  ['Ремикс',/(?:^| )(?:re ?mix(?:es)?|rmx|bootleg|edit|rework|flip|mash ?up|ремикс(?:ы)?|ремикш|мешап|мэшап)(?: |$)/u],
  ['Другая скорость',/(?:^| )(?:slowed|reverb|nightcore|sped ?up|speed ?up|slower|ускоренная|ускорен(?:о|ная)?|замедлен(?:о|ная)?|спедап)(?: |$)/u],
  ['Инструментал',/(?:^| )(?:karaoke|караоке|minus|минус(?:овка)?|instrumental|instrumental version|инструментал|backing track|piano version|без слов|без вокала)(?: |$)/u],
  ['Акустика',/(?:^| )(?:acoustic|unplugged|акустика|акустическая)(?: |$)/u],
  ['Концерт',/(?:^| )(?:live at|live from|live in|концерт|концертная|лайв|live version)(?: |$)/u],
  ['Версия',/(?:^| )(?:demo|демо|alternate take|radio mix|extended mix|пародия)(?: |$)/u]
 ];
 function version(t){
   const all=clean([t.title,t.release].join(' '));
   const flagged=markers.find(([,re])=>re.test(all));
   if(flagged)return flagged[0];
   if(t.remix)return 'Ремикс';
   if(/[([\-–—]\s*live\b/i.test(t.title)||/^\(?live[ )]/i.test(t.release||''))return 'Концерт';
   const label=clean(t.album+' '+t.artist);
   if(/(?:^| )(?:tribute to|cover band|cover group|cover songs|karaoke|караоке|кавер группа|трибьют)(?: |$)/u.test(label))return 'Кавер';
   return '';
 }
 const weight=t=>Math.min(1,Math.log10(1+Math.max(0,+t.popularity||0))/6);
 const albumKey=t=>clean(t.artist)+'|'+clean(t.title)+'|'+version(t);
 function rank(items,query){
   const q=clean(query);
   if(!q||/^https?:\/\//i.test(query))return [...new Map(items.map(t=>[t.id,t])).values()];
   const tokens=[...new Set(q.split(' '))],asked=version({title:query})||(/\blive\b/i.test(query)?'Концерт':'');
   const seen=new Set(),lengths=new Map(),res=[];
   const covers=t=>tokens.filter(word=>whole(t,word)).length/tokens.length;
   for(const [i,t] of items.entries()){
     const artist=clean(t.artist),title=clean(t.title),kind=version(t);
     const exact=title===q||artist===q||artist+' '+title===q||title+' '+artist===q;
     const by=artist===q||whole(q,artist)&&artist.length>=2;
     const match=covers(artist+' '+title);
     const hasTitle=whole(q,title)||whole(title,q);
     const catalog=t.source==='deezer'||t.source==='apple';
     const extra=kind&&kind!==asked;
     const score=match*170+(exact?85:0)+(by?69:0)+(hasTitle?20:0)+
        (catalog?27:0)+(t.verified?35:0)+weight(t)*23+16/(1+i/3)
        +(asked&&kind===asked?180:0)-(extra?125:0)-(t.duration&&t.duration<22?34:0);
     res.push({t:{...t,versionTag:kind},score,i});
   }
   res.sort((a,b)=>b.score-a.score||a.i-b.i);
   return res.filter(({t})=>{
     if(seen.has(t.id))return false;
     seen.add(t.id);
     // Keep a full track even when a short excerpt of the same recording also exists.
     const k=albumKey(t)+'|'+t.source;
     const list=lengths.get(k)||[];
     if(list.some(x=>Math.abs(x-(t.duration||0))<15))return false;
     list.push(t.duration||0);lengths.set(k,list);return true;
   }).map(x=>x.t);
 }
 function group(genre){
   const v=clean(genre);
   if(!v)return '';
   if(/^(hip hop|rap|hiphop|рэп|хип хоп|trap|drill)/.test(v))return 'hip hop';
   if(/^(electro|dance|edm|электро|танцев)/.test(v))return 'electronic';
   if(/^(r b|rhythm and blues|soul)/.test(v))return 'r b';
   if(/^(rock|рок|alternative|indie)/.test(v))return 'rock';
   if(/^(pop|поп)/.test(v))return 'pop';
   if(/house$/.test(v))return 'house';
   return v;
 }
 function mix(seeds,items,opts={},random=Math.random){
   const {style='match',avoid=new Set(),recent=[],genre='',clips=true}=opts;
   const by=new Map(),genres=new Map(),tags=new Set(),moods=new Set(),known=new Set(seeds.map(albumKey));
   const bump=(m,k)=>{if(k)m.set(k,1+(m.get(k)||0))};
   const words=t=>String(t.tags||'').split(/[,;#]/).map(clean).filter(v=>v.length>2);
   for(const t of seeds){
     bump(by,clean(t.artist));bump(genres,group(t.genre));
     words(t).forEach(w=>tags.add(w));if(t.mood)moods.add(clean(t.mood));
   }
   const tempos=seeds.map(t=>t.bpm).filter(v=>v>45&&v<230).sort((a,b)=>a-b);
   const target=tempos[Math.floor(tempos.length/2)]||0;
   const norm=(m,k)=>(m.get(k)||0)/Math.max(1,...m.values());
   const heard=new Set(recent),candidates=new Map();
   for(const t of items){
     if(!t||!t.id||avoid.has(t.id)||!['deezer','audius','upload'].includes(t.source)||(!clips&&t.source==='deezer')||t.duration<25||!t.duration)continue;
     const g=group(t.genre),artist=clean(t.artist),key=albumKey(t);
     if(genre&&g!==group(genre))continue;
     if(t.source==='deezer'&&!t.sample&&!known.has(key))continue;
     const name=norm(by,artist),same=norm(genres,g),seed=known.has(key);
     const tag=words(t).some(w=>tags.has(w)),mood=t.mood&&moods.has(clean(t.mood));
     const tempo=t.bpm&&target?Math.max(0,1-Math.abs(t.bpm-target)/34):0;
     const alt=version(t),full=t.source==='audius'||t.source==='upload';
     const slow=(t.bpm>0&&t.bpm<=107)||(!t.bpm&&/ambient|lo fi|chill|acoustic|relax|peaceful|медлен/.test(g+' '+clean(t.mood)));
     const fast=t.bpm>=124||(!t.bpm&&/drum bass|techno|hardstyle|energetic|upbeat/.test(g+' '+clean(t.mood)));
     const moodPick=style==='fast'?fast:style==='slow'?slow:false;
     let score=name*84+same*42+tempo*18+(tag?14:0)+(mood?9:0)+(full?16:0)+weight(t)*8+random()*11;
     if(t.related&&!name)score+=style==='new'?88:58;
     if(alt&&!seed)score-=45;
     if(style==='new')score+=(name?-100:34)+(same||tag?27:0);
     if(style==='fast'||style==='slow')score+=moodPick?102:t.bpm?-38:-14;
     if(seed)score-=style==='new'?180:47;
     if(t.duration>1000&&!seeds.some(s=>s.duration>1000))score-=65;
     if(heard.has(t.id)||heard.has(key))score-=160;
     const why=moodPick?(style==='slow'?'Спокойный ритм':'Бодрый ритм'):seed?'Из подборки':name?'Любимый артист':t.related?'Похожий артист':same||genre?t.genre:tag?'Похожие стили':tempo>.65?'Похожий темп':t.genre||'Из каталога';
     const old=candidates.get(key);
     if(!old||old.score<score)candidates.set(key,{artist,score,track:{...t,why,versionTag:alt}});
   }
   const pool=[...candidates.values()],out=[],used=new Map();
   const value=x=>x.score-(used.get(x.artist)||0)*15-(out.slice(-2).some(t=>clean(t.artist)===x.artist)?60:0);
   while(pool.length && out.length<24){
     let at=0;
     for(let i=1;i<pool.length;i++)if(value(pool[i])>value(pool[at]))at=i;
     const x=pool.splice(at,1)[0];bump(used,x.artist);out.push(x.track);
   }
   return out;
 }
 return {rank,version,mix,albumKey,group};
})();
