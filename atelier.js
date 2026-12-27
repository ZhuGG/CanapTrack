(function(){'use strict';
// Une case = une double croche. Toutes les durées d’échange restent en noires.
const meters={
 '4/4':[4,4,4,4],'3/4':[4,4,4],'2/4':[4,4],'5/4':[4,4,4,4,4],
 '6/8':[6,6],'7/8':[4,4,6],'5/8':[6,4],'9/8':[6,6,6],'12/8':[6,6,6,6]
};
const profiles=Object.fromEntries(Object.entries(meters).map(([id,groups])=>{
 const [num,unit]=id.split('/').map(Number),bar=num*16/unit;
 const cuts=[0];for(const g of groups)cuts.push(cuts.at(-1)+g);
 const half=cuts[Math.ceil(groups.length/2)];
 return [id,{id,num,unit,bar,steps:2*bar,beats:bar/2,groups,cuts,slots:[0,half,bar,bar+half,2*bar]}];
}));
globalThis.metric=s=>profiles[s?.meter]||profiles['4/4'];
// Un tour de batterie mesure deux mesures. La grille et les fragments ont
// chacun leur longueur, avec un retour commun au bout de la piste la plus longue.
globalThis.form=s=>{
 const m=metric(s),h=s.harmony,slots=[0];
 for(let i=0;i<(h?.chords?.length||0);i++){
  const start=slots.at(-1),d=h.durations?.[i]||'half',local=start%m.bar;
  const half=m.slots[1];
  const len=d==='bar'?m.bar:d==='beat'?(m.cuts.find(c=>c>local)-local):
    local===0?half:local===half?m.bar-half:half;
  slots.push(start+len);
 }
 const chordSteps=Math.max(1,Math.ceil(slots.at(-1)/m.steps))*m.steps;
 const clipBars=s.sequence?.reduce((a,p)=>a+p.bars,0)||0;
 const cycles=Math.max(chordSteps/m.steps,Math.ceil(clipBars/2)),steps=cycles*m.steps;
 return {slots,chordSteps,steps,cycles,beats:steps/4,bars:cycles*2,clipBars};
};
function atSlot(s,p){
 if(p<0)return -1;
 const f=form(s),j=p%f.chordSteps;
 return j>=f.slots.at(-1)?-1:f.slots.findIndex(x=>x>j)-1;
}
function partsOf(s){
 const m=metric(s),max=narrow.matches?8:16,parts=[];
 for(let bar=0;bar<2;bar++){
  let first=0;
  while(first<m.groups.length){
   let end=first+1;
   while(end<m.groups.length&&m.cuts[end+1]-m.cuts[first]<=max)end++;
   parts.push({bar,first,end,start:bar*m.bar+m.cuts[first],limit:bar*m.bar+m.cuts[end]});first=end;
  }
 }
 return parts;
}
const isInt=(x,n)=>Number.isInteger(x)&&x>=0&&x<=n;
function validTake(a,m){
 if(!a||!Array.isArray(a.grid)||a.grid.length!==4||!a.grid.every(row=>Array.isArray(row)&&row.length===m.steps&&row.every(v=>isInt(v,3))))return false;
 const seen=new Set();
 return Array.isArray(a.notes)&&a.notes.length<=m.steps*6&&a.notes.every(n=>{
  if(!n||!isInt(n.step,m.steps-1)||!isInt(n.string,5)||!isInt(n.fret,22)||!isInt(n.dur,m.steps-n.step)||!n.dur)return false;
  const key=n.step*6+n.string;if(seen.has(key))return false;
  seen.add(key);return true;
 });
}
function validTrack(s){
 return Object.hasOwn(meters,s.meter)&&isInt(s.drumVol,100)&&s.tab&&typeof s.tab.on==='boolean'&&isInt(s.tab.vol,100)&&
  validTake({grid:s.grid,notes:s.tab.notes},metric(s))&&s.sheets&&typeof s.sheets==='object'&&
  Object.entries(s.sheets).every(([key,v])=>Object.hasOwn(meters,key)&&validTake(v,profiles[key]));
}
function oldState(s){
 if(!s)return;
 if(!s.harmony)s.harmony=blankHarmony();
 Object.assign(s,{meter:'4/4',drumVol:100,tab:{notes:[],vol:75,on:true},sheets:{}});
 s.harmony.tone=s.harmony.feel===2?3:0;
}
function resizeGrid(grid,from,to){
 return grid.map(row=>[0,1].flatMap(b=>Array.from({length:to.bar},(_,j)=>j<from.bar?row[b*from.bar+j]:0)));
}
function changeMeter(id){
 if(!Object.hasOwn(meters,id)||state.meter===id)return;
 if(form({...state,meter:id}).bars>16){
  $('meter').value=state.meter;
  notice('En '+id+', la grille dépasse 16 mesures. Raccourcis-la avant de changer de mesure.');
  return;
 }
 remember();
 const from=metric(state),to=profiles[id];
 state.sheets[from.id]=clone({grid:state.grid,notes:state.tab.notes});
 const prev=state.sheets[id];
 if(prev){state.grid=prev.grid;state.tab.notes=prev.notes;delete state.sheets[id]}
 else {
  state.grid=resizeGrid(state.grid,from,to);
  state.tab.notes=state.tab.notes.filter(n=>n.step%from.bar<to.bar).map(n=>{
   const step=n.step%from.bar+(n.step>=from.bar?to.bar:0);
   return {...n,step,dur:Math.min(n.dur,to.steps-step)};
  });
  for(const n of state.tab.notes){
   const next=state.tab.notes.find(x=>x.string===n.string&&x.step>n.step);
   if(next)n.dur=Math.min(n.dur,next.step-n.step);
  }
 }
 state.meter=id;page=0;update();
 notice(prev?'Grille et tablature retrouvées en '+id+'.':'Mesure '+id+' · '+to.groups.map(x=>x/2).join(' + ')+' croches. Ta version en '+from.id+' est gardée.');
}
function initMeter(){
 $('meter').innerHTML=Object.keys(meters).map(key=>'<option>'+key+'</option>').join('');
 $('meter').onchange=()=>changeMeter($('meter').value);
}

;
// Deux mesures de 4/4. Un groupe par temps, une colonne par double croche.
// Les rangées sont la grosse caisse, la caisse claire, le charleston et les
// percussions. Un 3 au charleston l’ouvre, la dernière rangée alterne
// shaker (1), cercle (2) et tom (3). Le swing porte sur les pas pairs en
// comptant à partir de 1, donc sur les indices impairs de chaque tableau.
(() => {
  const ligne = notes => Array.from(notes.replace(/[ |]/g, ''), Number);
  globalThis.grooves = [
    {
      name: 'Néo-soul', style: 'Néo-soul', bpm: 96, swing: 57, kit: 0,
      tip: 'Garde le pouce sur le 3, même quand la grosse caisse prend de l’avance.',
      grid: [
        ligne('3002 0000 3020 0000 | 3000 0030 0200 0001'),
        ligne('0000 3001 0001 3000 | 0010 3000 0001 3000'),
        ligne('2010 1021 2010 1020 | 2010 1020 2010 1030'),
        ligne('0000 0000 0000 0101 | 0000 0001 0000 0000')
      ]
    },
    {
      name: 'Funk', style: 'Funk', bpm: 112, swing: 52, kit: 1,
      tip: 'Pince un accord juste avant le 2 et coupe-le sur la caisse claire.',
      grid: [
        ligne('3002 0020 0003 0020 | 3002 0020 3002 0000'),
        ligne('0000 3001 0100 3010 | 0100 3000 0100 3001'),
        ligne('2110 1021 2030 1021 | 2110 1030 2110 1020'),
        ligne('0000 0000 0000 0000 | 0000 0000 0000 0020')
      ]
    },
    {
      name: 'Bossa nova', style: 'Bossa nova', bpm: 132, swing: 50, kit: 0,
      tip: 'Alterne deux basses sur le 1 et le 3. Cale tes accords sur les coups de cercle.',
      grid: [
        ligne('2000 0010 2000 0010 | 2000 0010 2000 0010'),
        ligne('0000 0000 0010 0000 | 0000 0000 0000 0000'),
        ligne('1020 1020 1020 1020 | 1020 1020 1020 1020'),
        ligne('2000 0020 0000 2000 | 0000 2000 0020 0000')
      ]
    },
    {
      name: 'Hip-hop', style: 'Hip-hop', bpm: 84, swing: 61, kit: 2,
      tip: 'Laisse durer une basse sur deux temps. Place une réponse aiguë dans le vide.',
      grid: [
        ligne('3020 0000 0302 0000 | 3000 0002 0030 0020'),
        ligne('0000 3000 0000 3000 | 0000 3000 0100 3000'),
        ligne('2010 2011 2010 2000 | 2010 2030 2010 2011'),
        ligne('0000 0000 0000 0020 | 0000 0000 0000 0000')
      ]
    },
    {
      name: 'Shuffle', style: 'Shuffle', bpm: 76, swing: 67, kit: 1,
      tip: 'Reprends le balancement du charleston avec deux doigts, puis marque le 3.',
      grid: [
        ligne('3001 0020 0000 0200 | 3000 0202 0000 0020'),
        ligne('0000 0100 3000 0001 | 0001 0000 3000 0100'),
        ligne('2121 2121 2121 2121 | 2121 2121 2121 2130'),
        ligne('0000 0000 0000 0000 | 0000 0000 0000 0000')
      ]
    },
    {
      name: 'Afrobeat', style: 'Afrobeat', bpm: 104, swing: 51, kit: 1,
      tip: 'Suis les coups de cercle sur les cordes aiguës en gardant une basse régulière.',
      grid: [
        ligne('3000 0020 0002 0020 | 3000 0020 0002 0020'),
        ligne('0000 2000 0100 0001 | 0000 2000 0100 3000'),
        ligne('1020 1021 1020 1030 | 1020 1021 1020 1020'),
        ligne('2002 0020 0020 2000 | 2002 0020 2002 0000')
      ]
    },
    {
      name: 'Reggae', style: 'Reggae', bpm: 72, swing: 54, kit: 0,
      tip: 'Laisse le 1 à découvert. Relâche chaque accord aussitôt après le contretemps.',
      grid: [
        ligne('0000 0000 3000 0000 | 0000 0000 3000 0000'),
        ligne('0000 0000 0000 0000 | 0000 0000 0000 0011'),
        ligne('1020 1021 1020 1030 | 1020 1021 1020 1000'),
        ligne('0000 0000 2000 0000 | 0000 0000 2000 0000')
      ]
    },
    {
      name: 'Rock', style: 'Rock', bpm: 124, swing: 50, kit: 1,
      tip: 'Double la basse sur le 3. Laisse le tom finir la seconde mesure.',
      grid: [
        ligne('3000 0020 3020 0000 | 3000 0020 3020 0000'),
        ligne('0000 3000 0000 3000 | 0000 3000 0000 3000'),
        ligne('2020 2010 2020 2030 | 2020 2010 2030 0000'),
        ligne('0000 0000 0000 0000 | 0000 0000 0000 0033')
      ]
    }
  ];
})();

;
// Détour · batterie de synthèse. Le tampon rendu sert à la fois au jeu et au WAV.
(() => {
  'use strict';
  const rate = 44100, tau = 2 * Math.PI, frames = s => Math.round(rate * s);
  const bank = new Map();
  function noise(key) {
    let a = key * 7919 | 1;
    return () => {
      a ^= a << 13;
      a ^= a >>> 17;
      a ^= a << 5;
      return a / 2147483648;
    };
  }

  // Les temps ci-dessous indiquent une perte d'amplitude de 20 dB en secondes.
  function strike(kit, row, velocity, hand) {
    const key = ((kit * 4 + row) * 4 + velocity) * 2 + hand;
    if (bank.has(key)) return bank.get(key);
    const felt = kit === 0, electric = kit === 2;
    const weak = velocity === 1;
    const rand = noise(key);
    const shell = row === 0 || (row === 3 && velocity === 3);
    const data = new Float32Array(frames(shell ? .7 : row === 2 && velocity < 3 ? .14 : .51));
    const pitch = electric ? 1 : hand ? 1.014 : .989;
    const decay = time => Math.pow(.1, 1 / (time * rate));
    // Partiels de la peau, avec chute de hauteur au moment de la frappe.
    function mode(hz, amp, t20, fall = 0, glide = .012) {
      let phase = 0, trend = fall * tau / rate;
      const base = hz * pitch * tau / rate;
      const slide = decay(glide), damp = decay(t20);
      const end = Math.min(data.length, frames(3 * t20));
      for (let i=0; i<end; i++) {
        data[i] += amp * Math.sin(phase);
        phase += base + trend;
        trend *= slide;
        amp *= damp;
      }
    }
    // Bruit de frappe filtré. L'attaque du balai ou des grains peut être retardée.
    function hiss(lo, hi, amp, t20, start = 0, rise = .0006) {
      let low = 0, high = 0, envelope = 1;
      const a = 1 - Math.exp(-tau*lo/rate), b = 1 - Math.exp(-tau*hi/rate);
      const damp = decay(t20), onset = decay(rise);
      const end = Math.min(data.length, frames(start + 3*t20));
      for (let i=frames(start); i<end; i++) {
        high += b * (rand()-high);
        low += a * (high-low);
        data[i] += (high-low) * amp * (1-envelope);
        envelope *= onset;
        amp *= damp;
      }
    }
    if (row === 0) {
      const f = [62,72,49][kit];
      mode(f, .88, [.133,.113,.226][kit], [97,139,203][kit], electric ? .037 : .027);
      mode(f*2.03, .32, .078, 75, .018);
      mode(f*3.07, .19, .062, 38);
      mode(f*4.7, .125, .032, 100);
      mode(885, felt ? .076 : .15, .005, 1230, .003);
      hiss(140,1450,.56,.034);
      hiss(1480,electric ? 8800 : 5100, felt ? .24 : .54,.012);
    } else if (row === 1) {
      const f = [171,207,181][kit] * (weak ? 1.09 : 1);
      mode(f, felt ? .61 : .52, [.069,.087,.067][kit], 51, .019);
      mode(f*1.63,.24,.046,47);
      mode(f*2.32,.16,.039,72);
      if (!electric) {
        mode(f*3.23,.17,.031,53);
        mode(f*4.16,felt ? .09 : .21,felt ? .018 : .056);
        mode(1183,.13,.017);
      }
      hiss(230,2500,felt ? .8 : 1.05,.047);
      hiss(1130,felt ? 4580 : 10300,weak ? .68 : [.85,.91,1.07][kit],weak ? .06 : [.097,.13,.164][kit],.001,.006);
      hiss(1000,9700,felt ? .19 : .42,.015);
      if (electric) {
        for (const t of [.01,.021,.032]) hiss(860,4100,1.61,.016,t);
      } else {
        hiss(430,3600,felt ? .64 : .36,.076,.008,.01);
      }
    } else if (row === 2) {
      const open = velocity === 3;
      const time = (open ? .175 : weak ? .031 : .043) * [1.12,1,.86][kit];
      const ring = [4178,5372,6157,7363,8238,9717,11611];
      for (const f of ring) mode(f*(felt ? .91 : 1),electric ? .082 : .033,time*(.69+.38*rand()));
      hiss(felt ? 3410 : 4740,16000,1.5,time,.0003,.001);
      hiss(2460,10080,.57,.010);
      if (open) hiss(1920,9380,.41,.126,.002,.013);
    } else if (weak) {
      hiss(1980,11900,.91,.057,.001,.012);
      hiss(4090,14600,.77,.033,.016,.009);
    } else if (velocity === 2) {
      const f = [625,845,1220][kit];
      mode(f,.67,.029,96,.004);
      mode(f*1.55,.37,.036);
      mode(f*2.71,.26,.014);
      mode(414,.31,.033);
      hiss(270,6100,.94,.012);
    } else {
      const f = [104,137,93][kit];
      mode(f,.77,.149,71,.036);
      mode(f*1.57,.36,.109,63,.021);
      mode(f*2.46,.17,.041,76);
      hiss(440,4400,.61,.038);
    }
    // Attaque courte sans marche, déclin jusqu'à zéro même lors d'une résonance longue.
    for (let i=0;i<23;i++) data[i] *= i/23;
    for (let i=0;i<330;i++) data[data.length-1-i] *= i/330;
    bank.set(key,data);
    return data;
  }

  function render(s) {
    const {bpm,kit,grid,mutes=[],swing=50,drumVol=100} = s;
    const {steps,beats,bar}=globalThis.metric(s);
    const n = Math.round(beats * 60 * rate / bpm), step = n / steps;
    const left = new Float32Array(n), right = new Float32Array(n);
    const volume=drumVol/100;
    if (!volume) return {left,right,rate};
    const lead = frames(.145), room = new Float32Array(n+lead);
    const volumes = [[0,.37,.56,.735],[0,.135,.39,.555],[0,.116,.213,.235],[0,.175,.273,.51]];
    const send = [.072,.57,.24,.39];
    for (let row=0;row<4;row++) {
      if (mutes[row]) continue;
      const hits=[];
      for (let p=0;p<steps;p++) {
        const v=grid[row][p];
        if (!v) continue;
        const rand=noise(1+row*steps+p);
        const groove = kit===2 ? .18 : kit===0 ? 1 : .68;
        const late = row === 1 ? 7 : row === 2 ? 1.8 : row===3 ? 3.2 : 0;
        const drift = p===0 && row===0 ? 0 : (late + rand()*(row===0 ? 1.4 : 3.3))*groove;
        const pos=Math.round(step*(p + (p%2 ? (swing-50)/50 : 0)) + frames(.004+drift*.001));
        const hand=((p>>1) ^ p ^ Math.floor(p/bar)) & 1;
        const gain=volumes[row][v]*(1+.065*groove*rand());
        const pan=[0,.07,-.29,v===1 ? .35 : .21][row];
        hits.push({pos,v,hand,gain,pan});
      }
      hits.forEach(({pos,v,hand,gain,pan},k) => {
        const sample=strike(kit,row,v,hand);
        const gap=(hits[k+1]?.pos ?? n+hits[0].pos) - pos;
        const end=Math.min(sample.length, gap+(row===2 ? 0 : row===0 ? 220 : 2315));
        const fade=Math.min(end, row===2 ? 290 : 870);
        const l=Math.sqrt(1-pan)*gain, r=Math.sqrt(1+pan)*gain;
        let j=pos;
        for (let i=0;i<end;i++) {
          const value=sample[i]*(i>=end-fade ? (end-i)/fade : 1);
          left[j]+=l*value;
          right[j]+=r*value;
          room[j]+=gain*value*send[row];
          if (++j===n) j=0;
        }
      });
    }
    // Premières réflexions en stéréo, avec continuité à la fin de la seconde mesure.
    let low=0;
    for (let i=-120;i<n;i++) {
      low+=.35*(room[i<0?n+i:i]-low);
      if (i>=0) room[i]=low;
    }
    room.copyWithin(lead,0,n);
    room.copyWithin(0,n,n+lead);
    const amount=[.84,1.26,.53][kit];
    const [a,b,c,d,e,f,g,h]=[9,15,22,37,46,58,82,111].map(ms => lead-frames(ms/1000));
    // Courbe douce bornée à 0,88 en crête, gain fixe pour conserver les nuances et les solos.
    function shape(x) {
      x*=1.71;
      return .88*x/Math.sqrt(1+x*x);
    }
    for(let i=0;i<n;i++) {
      const l=.12*room[i+a] + .04*room[i+b] - .119*room[i+c] + .067*room[i+d] + .09*room[i+e]
        - .043*room[i+f] - .038*room[i+g] + .027*room[i+h] + .019*room[i];
      const r=-.05*room[i+a] + .15*room[i+b] + .042*room[i+c] - .095*room[i+d] + .028*room[i+e]
        + .071*room[i+f] - .049*room[i+g] - .036*room[i+h] + .017*room[i];
      // Fader après le traitement du kit. Le timbre ne dépend pas du volume.
      left[i]=shape(left[i]+amount*l)*volume;
      right[i]=shape(right[i]+amount*r)*volume;
    }
    return {left,right,rate};
  }
  function wav({left,right,rate}) {
    const n=left.length, data=new Uint8Array(44+4*n), view=new DataView(data.buffer);
    const text=(at,s)=>{for(let i=0;i<s.length;i++) data[at+i]=s.charCodeAt(i)};
    const u16=(at,x)=>view.setUint16(at,x,true);
    const u32=(at,x)=>view.setUint32(at,x,true);
    text(0,'RIFF'); u32(4,data.length-8); text(8,'WAVEfmt '); u32(16,16);
    u16(20,1); u16(22,2); u32(24,rate); u32(28,rate*4);
    u16(32,4); u16(34,16); text(36,'data'); u32(40,4*n);
    for(let i=0;i<n;i++) {
      view.setInt16(44+4*i,Math.round(left[i]*32767),true);
      view.setInt16(46+4*i,Math.round(right[i]*32767),true);
    }
    return data;
  }
  globalThis.Drum={render,wav};
})();

;
// Détour · kit acoustique Virtuosity Drums. Préparation et calage dans kit.py.
(() => {
  'use strict';
  const rate = 44100;
  const kit = globalThis.acousticSamples;
  const original = globalThis.Drum.render;
  const cache = new Map();
  const levels = [
    [0, .107, .184, .255],
    [0, .040, .113, .168],
    [0, .016, .032, .044],
    [0, .021, .055, .174]
  ];

  function sample(name) {
    if (cache.has(name)) return cache.get(name);
    const [anchor, factor, channels, encoded] = kit[name];
    const pcm = atob(encoded);
    const size = pcm.length / (2 * channels);
    const l = new Float32Array(size), r = channels === 1 ? l : new Float32Array(size);
    const gain = factor / 32767;
    for (let i=0, j=0; i<size; i++) {
      l[i] = ((pcm.charCodeAt(j++) | (pcm.charCodeAt(j++) << 8)) << 16 >> 16) * gain;
      if (channels === 2)
        r[i] = ((pcm.charCodeAt(j++) | (pcm.charCodeAt(j++) << 8)) << 16 >> 16) * gain;
    }
    const result = {l, r, anchor};
    cache.set(name, result);
    return result;
  }

  // Les trois prises de chaque nuance alternent, y compris au raccord des
  // deux mesures. La variante reste identique entre jeu, solos et export.
  const turns = [1,3,2,1,2,3,1,2,3,2,1,3];
  function variant(i, count) {
    if (i > 0 && i === count-1 && turns[i % turns.length] === 1)
      return 5 - turns[(i-1) % turns.length];
    return turns[i % turns.length];
  }
  function soft(x) {
    if (x > .49) return .49 + .39 * Math.tanh((x-.49)/.39);
    if (x < -.49) return -.49 + .39 * Math.tanh((x+.49)/.39);
    return x;
  }
  function acoustic(s) {
    const {bpm,grid,mutes=[],swing=50,drumVol=100}=s;
    const {steps,beats,bar,groups}=globalThis.metric(s);
    const n = Math.round(beats * 60 * rate / bpm), step = n / steps;
    const left = new Float32Array(n), right = new Float32Array(n);
    const volume=drumVol/100;
    if (!volume) return {left,right,rate};
    // Les nuances du kit suivent les pulsations de la mesure choisie.
    const inPulse=groups.flatMap(size=>Array.from({length:size},(_,i)=>i));
    for (let row=0; row<4; row++) {
      if (mutes[row]) continue;
      const line = grid[row], hits = [];
      const total = [0,0,0,0], ordinal = [0,0,0,0];
      for (const v of line) total[v]++;
      for (let p=0; p<steps; p++) {
        const v = line[p];
        if (!v) continue;
        const take = variant(ordinal[v]++, total[v]);
        const sound = sample('kshp'[row] + v + take);
        // Même horloge de doubles croches et même retard moyen que le kit
        // feutré. La caisse claire s'assoit légèrement derrière la basse.
        const phase = p + (p%2 ? (swing-50)/50 : 0);
        const delay = [0, 7, 1.8, 3.2][row];
        const sway = Math.sin(2.7*p + row*4) * (row === 0 ? 1.3 : 2.4);
        const pos = Math.round(step * phase + rate * (.004 + (delay+sway)/1000));
        const offset=inPulse[p%bar];
        const emphasis = row === 2 ? ([1.06, .91, 1, .94][offset] ?? 1) : offset === 0 ? 1.02 : .98;
        const gain = levels[row][v] * emphasis * (1 + .044 * Math.sin(4*p + row));
        const pan = [0, .06, -.22, v === 1 ? .33 : .20][row];
        hits.push({pos, sound, l:gain*Math.sqrt(1-pan), r:gain*Math.sqrt(1+pan), v});
      }
      hits.forEach(({pos, sound, l, r, v}, index) => {
        const gap = (hits[index+1]?.pos ?? n+hits[0].pos) - pos;
        // Une nouvelle frappe étouffe la grosse caisse et le charleston
        // ouvert. Le tom peut résonner sous les autres percussions.
        const choke = row === 0 ? 28 : row === 2 && v === 3 ? 17 : 0;
        const end = choke ? Math.min(sound.l.length, gap + sound.anchor + Math.round(.001*rate*choke))
                          : sound.l.length;
        const fade = end < sound.l.length ? Math.round(rate * (row === 0 ? .045 : .022)) : 0;
        let j = (pos - sound.anchor + n) % n;
        for (let i=0; i<end; i++) {
          const env = i < end-fade ? 1 : (end-1-i)/fade;
          left[j] += sound.l[i] * l * env;
          right[j] += sound.r[i] * r * env;
          if (++j === n) j = 0;
        }
      });
    }
    for (let i=0; i<n; i++) {
      left[i] = soft(left[i])*volume;
      right[i] = soft(right[i])*volume;
    }
    return {left, right, rate};
  }
  globalThis.Drum.render = s => s.kit === 3 ? acoustic(s) : original(s);
})();

;
// Une fondamentale relative (en demi-tons), une qualité, deux temps.
globalThis.qualities={
  maj:[0,4,7],m:[0,3,7],'7':[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],
  m9:[0,3,7,10,14],maj9:[0,4,7,11,14],'9':[0,4,7,10,14],
  m7b5:[0,3,6,10],sus4:[0,5,7],'6':[0,4,7,9],'7sus4':[0,5,7,10]
};
globalThis.progressions=[
  {name:'Clair de lune',root:2,chords:[[0,'m9'],[5,'9'],[10,'maj7'],[7,'7']]},
  {name:'Aller simple',root:5,chords:[[0,'maj7'],[4,'m7'],[9,'m7'],[7,'7sus4']]},
  {name:'Un seul accord',root:4,chords:[[0,'m7'],[0,'m7'],[0,'m7'],[0,'m7']]},
  {name:'Aller-retour',root:11,chords:[[0,'maj7'],[9,'m7'],[4,'maj7'],[4,'7']]},
  {name:'Quai de nuit',root:9,chords:[[0,'m7'],[10,'maj7'],[8,'maj7'],[7,'7']]},
  {name:'Grand air',root:7,chords:[[0,'maj'],[7,'maj'],[9,'m'],[5,'maj']]},
  {name:'Détente',root:0,chords:[[2,'m7'],[7,'7'],[0,'maj9'],[0,'6']]},
  {name:'Minuit',root:2,chords:[[0,'m7b5'],[5,'7'],[10,'m9'],[10,'m9']]}
];
globalThis.blankHarmony=()=>({keys:false,bass:false,root:2,chords:progressions[0].chords.map(c=>c.slice()),durations:Array(4).fill('half'),rests:Array(4).fill(false),feel:0,tone:0,keyVol:72,bassVol:72});
globalThis.isHarmony=h=>!!h&&['bass','keys'].every(k=>typeof h[k]==='boolean')&&
  ['root','feel','tone','bassVol','keyVol'].every(k=>Number.isInteger(h[k])&&h[k]>=0)&&
  h.root<12&&h.feel<8&&h.tone<4&&h.bassVol<=100&&h.keyVol<=100&&Array.isArray(h.chords)&&h.chords.length>0&&h.chords.length<=32&&
  Array.isArray(h.durations)&&h.durations.length===h.chords.length&&h.durations.every(d=>['beat','half','bar'].includes(d))&&
  Array.isArray(h.rests)&&h.rests.length===h.chords.length&&h.rests.every(x=>typeof x==='boolean')&&
  h.chords.every(ch=>Array.isArray(ch)&&ch.length===2&&Number.isInteger(ch[0])&&ch[0]>=0&&ch[0]<12&&
    typeof ch[1]==='string'&&Object.hasOwn(qualities,ch[1]));

;
// Détour · quatre voix d'accord et une basse. Même jeu pour le MIDI, l'écran et le WAV.
(() => {
  'use strict';
  const intervals = globalThis.qualities;
  const samples = globalThis.instrumentNotes ??
    (typeof module!=='undefined' && module.exports ? require('../Detour2/notes.json') : undefined);
  const timbres=['piano','stage','organ','guitar'];
  // Gains de la note isolée, calés sur la guitare. Les accords gardent leur niveau.
  const soloGain={piano:1.16,stage:1.36,organ:1.9,guitar:1};
  const mod = x => (x % 12 + 12) % 12;
  const center = [51,57,62,68];
  const shapes = new Map();
  // Renversements possibles. En neuvième on omet la quinte juste, en triade
  // on double la fondamentale. La quinte diminuée reste toujours présente.
  function choices(root, quality) {
    const key = root + '/' + quality;
    if (shapes.has(key)) return shapes.get(key);
    const chord = intervals[quality];
    const pcs = chord.filter(x => chord.length < 5 || x !== 7).map(x => mod(x + root));
    if (pcs.length === 3) pcs.push(root);
    const pool = [];
    function add(notes, rest, price) {
      const i = notes.length;
      if (i===4) {
        pool.push({notes,price});
        return;
      }
      const lowest = i ? notes[i-1]+1 : 47;
      for (let k=0;k<rest.length;k++) {
        if (rest.indexOf(rest[k]) !== k) continue;
        const next = rest.filter((_,j)=>k!==j);
        for(let n=lowest+mod(rest[k]-lowest);n<=center[i]+6;n+=12) {
          const gap = i ? n-notes[i-1] : 0;
          if (gap>12 || n<center[i]-6) continue;
          let cost = .1*(n-center[i])**2;
          if (i && gap<=2) cost += gap===1 ? 14 : 1.4;
          if (i && n<56 && gap<4) cost+=12;
          if (!i && mod(n)!==root) cost+=.95;
          add([...notes,n],next,price+cost);
        }
      }
    }
    add([],pcs,0);
    pool.sort((a,b)=>a.price-b.price);
    shapes.set(key,pool.slice(0,10));
    return shapes.get(key);
  }
  // Plus court chemin entre les renversements, raccord du dernier au premier compris.
  function connect(groups) {
    function travel(a,b) {
      let total=0;
      for(let j=0;j<a.length;j++) {
        const d=Math.abs(a[j]-b[j]);
        total+=.54*d+.12*d*d;
      }
      return total;
    }
    let best=Infinity, result;
    for (const first of groups[0]) {
      let routes=[{end:first.notes,price:first.price,path:[first.notes]}];
      for(let i=1;i<groups.length;i++) {
        routes=groups[i].map(({notes,price})=>{
          let min=Infinity, prev;
          for(const r of routes) {
            const cost=r.price+travel(r.end,notes);
            if (cost<min) {min=cost; prev=r;}
          }
          return {end:notes,price:min+price,path:[...prev.path,notes]};
        });
      }
      for(const r of routes) {
        const cost=r.price+travel(r.end,first.notes);
        if (cost<best) {best=cost; result=r.path;}
      }
    }
    return result;
  }
  // La mélodie ne contient que les cases effectivement jouées ou saisies.
  const tuning=[40,45,50,55,59,64];
  function tabNotes(s,cycles,beats){
    if(!s.tab?.on||!s.tab.vol)return [];
    const beat=i=>(i+(i%2?(s.swing-50)/50:0))/4;
    const first=s.tab.notes.map(n=>({part:'tab',note:tuning[n.string]+n.fret,
      at:beat(n.step),dur:beat(n.step+n.dur)-beat(n.step),vel:90}));
    const notes=first.slice();
    for(let i=1;i<cycles;i++)for(const e of first)notes.push({...e,at:i*beats+e.at});
    return notes;
  }
  function events(s) {
    const m=metric(s),{slots,steps,cycles,chordSteps=steps}=globalThis.form(s);
    const melody=tabNotes(s,cycles,m.beats);
    const h=s.harmony;
    if (!h || !(h.keys || h.bass)) return melody;
    const chords=h.chords.map(([step,q])=>[mod(h.root+step),q]);
    const voices=h.keys && connect(chords.map(([root,q])=>choices(root,q)));
    const roots=h.bass && connect(chords.map(([root])=>{
      const list=[];
      for(let n=28+mod(root-28);n<=45;n+=12) list.push({notes:[n],price:.09*(n-35)**2});
      return list;
    }));
    const notes=[], ms=s.bpm/60000;
    const swing=(s.swing-50)/50;
    // Positions en doubles croches, décalages de jeu en millisecondes.
    const beat=step=>(step+(step%2 ? swing : 0))/4;
    // Le milieu de chaque pulsation est repéré depuis la mesure, même si
    // l'accord débute entre deux pulsations ou chevauche une barre de mesure.
    const offbeats=[];
    if(h.keys&&h.feel===7){
      for(let bar=0;bar<chordSteps;bar+=m.bar){
        let p=bar;
        for(const count of m.groups){offbeats.push(p+count/2);p+=count}
      }
    }
    for(let i=0;i<chords.length;i++) {
      if(h.rests?.[i])continue;
      const origin=slots[i]/4,span=(slots[i+1]-slots[i])/4,accent=i%4;
      function put(part,note,start,stop,vel,lag,short) {
        let startOffset=beat(start)*span/2, endOffset=beat(stop)*span/2;
        // Réarticulation des voix existantes seulement. Les transformations
        // gardent les hauteurs et s'adaptent à l'espace laissé par la mesure.
        if(part==='keys'){
          const rank=voices[i].indexOf(note);
          if(h.feel===3||h.feel===4){
            startOffset=(h.feel===3?rank:3-rank)*span/4;
            lag=0;
          }else if(h.feel===5){
            const second=start>=3;
            startOffset=second?span/2:0;
            endOffset=startOffset+span*(second?.18:.28);
            vel*=second?1.06:.84;
          }else if(h.feel===6){
            endOffset=Math.min(endOffset,startOffset+Math.min(.22,span*.14));
            if(rank<2)vel*=.42;
          }
        }
        const at=origin+startOffset+lag*ms;
        const end=origin+Math.min(span,Math.max(endOffset-short*ms,at-origin+.025));
        if(end>at) notes.push({part,note,at,dur:end-at,vel:Math.max(1,Math.min(127,Math.round(vel)))});
      }
      if (h.keys) {
        const keys=voices[i];
        if (h.feel===2) {
          // Pincé basse-chant, réponse des doigts intérieurs, retour du chant.
          const pattern = i%2
            ? [[0,0,8,79],[0,2,6,73],[2,1,7,64],[3,3,8,82],[6,2,8,67]]
            : [[0,0,8,82],[0,3,6,77],[2,1,8,67],[4,2,8,70],[6,3,8,73]];
          for (const [step,j,stop,vel] of pattern)
            put('keys',keys[j],step,stop,vel+(accent===2?3:0),[6,11,9,13][j],14);
        } else {
          // Le piano lié laisse vivre l'accord, les réponses syncopées restent brèves.
          const blocks=[0,3,4].includes(h.feel) ? [[0,8,[76,69,79,73][accent]]] : [
            [[0,2,83],[3,7,72]],[[1,4,80],[6,8,66]],[[0,3,86],[5,7,72]],[[2,5,80],[6,8,68]]
          ][accent];
          const touch=[0,-7,-4,4];
          if(h.feel===7){
            // Recaler les blocs syncopés sur les « et » sans décalage de jeu.
            let k=0;
            for(const p of offbeats){
              if(p<slots[i])continue;
              if(p>=slots[i+1])break;
              const vel=blocks[k++%blocks.length][2],dur=Math.min(.22,(slots[i+1]-p)/4);
              keys.forEach((note,j)=>notes.push({part:'keys',note,at:p/4,dur,vel:vel+touch[j]}));
            }
          }else for (const [step,stop,vel] of blocks) {
            const lag=h.feel===0
              ? [[6,13,16,21],[12,16,11,8],[6,9,16,19],[8,16,19,10]][accent]
              : step%2 ? [9,13,8,6] : [8,12,10,14];
            keys.forEach((note,j)=>put('keys',note,step,stop,vel+touch[j],
              lag[j]+[0,2,-1,1][accent],h.feel===0 ? 23-j*2 : 32-j));
          }
        }
      }
      if (h.bass) {
        const root=roots[i][0], next=roots[(i+1)%roots.length][0];
        const tones=intervals[chords[i][1]];
        const fifth=tones.includes(6) ? 6 : 7;
        const fifthNote=root+fifth>46 ? root+fifth-12 : root+fifth;
        // Note de liaison appartenant à l'accord, proche de la prochaine fondamentale.
        let link=fifthNote, distance=Infinity;
        for(let n=29;n<=49;n++) {
          if(n===root || n===next || !tones.some(x=>mod(n-root)===mod(x))) continue;
          const d=Math.abs(next-n)+.19*Math.abs(root-n);
          if(d<distance) {distance=d;link=n;}
        }
        const line=s.grid?.[0]||[],kicks=Array.from({length:8},(_,j)=>line[(slots[i]+Math.floor(j*span/2))%m.steps]);
        const pickup = kicks[5] ? 5 : kicks[6] ? 6 : (i%2 ? 6 : 5);
        if(h.feel===1) {
          put('bass',root,0,3,93,5,37);
          const mid=kicks[3] ? 3 : 4;
          put('bass',i%2 ? fifthNote : (root<=38 ? root+12 : root),
            mid,7,76,8,42);
          if (i%2 && s.bpm<150) put('bass',link,7,8,66,4,13);
        } else if (h.feel===2) {
          put('bass',root,0,4,84,6,46);
          put('bass',i%2 ? link : fifthNote,4,8,71,10,62);
        } else {
          const reply=(i%2===1 || kicks[5] || kicks[6]);
          put('bass',root,0,reply ? pickup : 8,i%2 ? 86 : 91,5,reply ? 48 : 74);
          if(reply) put('bass',i%2 ? link : fifthNote,pickup,8,73,9,34);
        }
      }
    }
    // Les fragments peuvent prolonger la forme. Reprendre alors la grille
    // entière avec son éventuel silence final et borner le dernier passage.
    const track=melody.concat(notes);
    for(let start=chordSteps;start<steps;start+=chordSteps){
      for(const e of notes){
        const at=start/4+e.at;
        if(at<steps/4)track.push({...e,at,dur:Math.min(e.dur,steps/4-at)});
      }
    }
    return track.sort((a,b)=>a.at-b.at || a.note-b.note);
  }
  const tau=2*Math.PI;
  // Le piano conserve les deux micros, la contrebasse est centrée. Le décodage
  // d'une prise n'a lieu qu'à sa première utilisation. Le format est PCM16 LE.
  const decoded=new Map();
  function acoustic(buffer,side,e,kind,rate,beats) {
    const stereo=kind==='piano';
    const closest=(samples[kind]||globalThis.extraKeys[kind]).reduce((best,item)=>
      Math.abs(item.midi-e.note)<Math.abs(best.midi-e.note) ? item : best);
    if(!decoded.has(closest)) {
      const raw=atob(closest.pcm), data=new Int16Array(raw.length/2);
      for(let j=0;j<data.length;j++) data[j]=raw.charCodeAt(2*j)|(raw.charCodeAt(2*j+1)<<8);
      decoded.set(closest,data);
    }
    const sample=decoded.get(closest), channels=stereo ? 2 : 1;
    const n=buffer.length, hold=Math.round(n*e.dur/beats);
    const speed=samples.rate/rate*2**((e.note-closest.midi)/12);
    const gate=Math.round(rate*(kind==='guitar'?(e.dur<.4?.034:.115):kind==='organ'?.09:stereo?.22:.103));
    const span=Math.min(hold+gate,Math.floor((sample.length/channels-1)/speed));
    const vel=e.vel/100;
    const volume=closest.gain*vel**1.18*(stereo ? .338 : kind==='bass'?.515:kind==='guitar'?.426:kind==='organ'?.26:.37)/32768;
    const tone=stereo ? .21+.57*vel : kind==='guitar'?.36+.36*vel:.69;
    let mid=0, width=0, pos=Math.round(n*e.at/beats);
    for(let i=0;i<span;i++) {
      const x=i*speed, j=x|0, frac=x-j, idx=j*channels;
      const l=sample[idx]+frac*(sample[idx+channels]-sample[idx]);
      const r=stereo ? sample[idx+1]+frac*(sample[idx+3]-sample[idx+1]) : l;
      mid+=tone*(.5*(l+r)-mid);
      width+=tone*(.5*(l-r)-width);
      const release=Math.min(1,(span-i)/Math.min(gate,span));
      const amp=volume*release*release;
      buffer[pos]+=amp*mid;
      if(stereo) side[pos]+=amp*width;
      if(++pos===n) pos=0;
    }
  }
  function playNote(mid,side,e,kind,rate,beats) {
    acoustic(mid,side,e,kind,rate,beats);
  }
  // Au-delà du coude seulement. Un changement de niveau sur une voix discrète
  // ne compresse pas tout le groupe.
  function peak(x) {
    const over=Math.abs(x)-.694;
    if(over<=0) return x;
    return Math.sign(x)*(.694+over/(1+over/.222));
  }
  function render(s) {
    const drums=globalThis.Drum.render(s), h=s.harmony||{};
    const m=metric(s),{cycles,beats}=globalThis.form(s);
    const rate=drums.rate,block=drums.left.length,n=block*cycles;
    const left=cycles===1?drums.left:new Float32Array(n);
    const right=cycles===1?drums.right:new Float32Array(n);
    const audible=h.chords?.some((_,i)=>!h.rests?.[i]);
    const gainK=audible&&h.keys ? (h.keyVol??72)/72 : 0;
    const gainB=audible&&h.bass ? (h.bassVol??72)/72 : 0;
    const tabTone=timbres[s.tab?.tone]??'guitar';
    const gainT=s.tab?.on&&s.tab.notes.length?s.tab.vol/75*soloGain[tabTone]:0;
    if(!(gainK||gainB||gainT)){
      if(cycles===1)return drums;
      for(let i=0;i<n;i+=block){left.set(drums.left,i);right.set(drums.right,i)}
      return {left,right,rate};
    }
    const tone=timbres[h.tone??0],piano=tone==='piano';
    const keys=gainK?new Float32Array(n):null,bass=gainB?new Float32Array(n):null;
    const side=gainK&&piano?new Float32Array(n):null;
    // Un seul rendu de tablature, queues comprises, repris à l'échantillon près.
    const melody=gainT?new Float32Array(block):null;
    const melodySide=gainT&&tabTone==='piano'?new Float32Array(block):null;
    for(const e of events(s)) {
      if(e.part==='bass' && gainB) acoustic(bass,null,e,'bass',rate,beats);
      if(e.part==='keys'&&gainK)playNote(keys,side,e,tone,rate,beats);
      if(e.part==='tab'&&gainT&&e.at<m.beats)playNote(melody,melodySide,e,tabTone,rate,m.beats);
    }
    // Réflexions et trémolo périodiques, sans remise à zéro au milieu d'une queue.
    const len=Math.round(.23*rate), room=gainK?new Float32Array(n+len):null;
    if(room){
      let lp=0;
      for(let i=-96;i<n;i++) {
        lp+=.31*(keys[i<0?n+i:i]-lp);
        if(i>=0) room[i+len]=lp;
      }
      room.copyWithin(0,n,n+len);
    }
    const [a,b,c,d,e,f,g,j,k]=[13,19,29,43,61,83,114,155,217].map(t=>len-Math.round(t*rate/1000));
    const phaseStep=(kind,size)=>tau*Math.round((kind==='organ'?4.8:3.2)*size/rate)/size;
    const step=phaseStep(tone,n),tabStep=phaseStep(tabTone,block);
    let sin=0, cos=1;
    const ds=Math.sin(step), dc=Math.cos(step);
    const depth=piano?0:tone==='organ'?.20:tone==='stage'?.105:.017;
    const tabDepth=tabTone==='organ'?.20:tabTone==='stage'?.105:0;
    const wet=piano?.53:tone==='guitar'?.32:1;
    for(let i=0;i<n;i++) {
      const pos=i%block;
      const lead=gainT?gainT*melody[pos]*1.22:0;
      const width=melodySide?gainT*melodySide[pos]*1.22:lead&&tabDepth?lead*tabDepth*Math.sin(pos*tabStep):0;
      const mono=(bass?gainB*bass[i]:0)+lead;
      const dryL=drums.left[pos]+mono+width,dryR=drums.right[pos]+mono-width;
      if(!gainK){left[i]=peak(dryL);right[i]=peak(dryR);continue}
      const l=.138*room[i+a]-.113*room[i+c]+.079*room[i+d]+.064*room[i+f]-.045*room[i+g]+.034*room[i+j];
      const r=.142*room[i+b]+.089*room[i+c]-.071*room[i+e]-.062*room[i+f]+.043*room[i+j]+.03*room[i+k];
      const stereo=side?side[i]:0;
      left[i]=peak(dryL+gainK*(keys[i]*(1+sin*depth)+stereo+wet*l));
      right[i]=peak(dryR+gainK*(keys[i]*(1-sin*depth)-stereo+wet*r));
      const rot=cos*dc-sin*ds;
      sin=sin*dc+cos*ds;
      cos=rot;
    }
    return {left,right,rate};
  }
  // Préécoute isolée de la case pointée ou d'un accord, sans dérouler la grille.
  function preview(notes,tone,solo=false){
    const rate=44100,n=rate*1.6;
    const mid=new Float32Array(n),side=new Float32Array(n);
    const kind=timbres[tone]??(solo?'guitar':'piano');
    const gain=solo?soloGain[kind]:1;
    notes.forEach(note=>{
      const e={note,at:0,dur:1.24,vel:80};
      playNote(mid,side,e,kind,rate,1.6);
    });
    const l=new Float32Array(n),r=new Float32Array(n);
    for(let i=0;i<n;i++){l[i]=peak(gain*(mid[i]+side[i]));r[i]=peak(gain*(mid[i]-side[i]))}
    return {left:l,right:r,rate};
  }
  function chord(root,q,tone){return preview(choices(root,q)[0].notes,tone)}
  globalThis.Band={intervals,events,render,chord,fret:(string,fret,tone=3)=>preview([tuning[string]+fret],tone,true)};
})();

;
// Fichier MIDI de type 0, canal 10. Les positions restent sur la grille
// avec le swing choisi. Le timbre et les infimes écarts de jeu sont propres au WAV.
(() => {
  'use strict';
  // 300 ticks à la double croche donnent exactement 6 ticks par point de swing.
  const ppq = 1200, step = ppq / 4;
  // GM1 : grosse caisse, caisse claire, charleston, maracas, cercle, tom grave.
  // Les maracas remplacent le shaker, dont la note 82 relève de GM2.
  const notes = [[0,36,36,36],[0,38,38,38],[0,42,42,46],[0,70,37,45]];
  const velocities = [[0,56,86,112],[0,30,78,109],[0,42,73,80],[0,44,73,98]];
  function delta(ticks) {
    const bytes = [ticks & 127];
    while ((ticks >>>= 7)) bytes.unshift(128 | (ticks & 127));
    return bytes;
  }
  globalThis.exportMidi = s => {
    const {grid,bpm,swing=50,mutes=[],drumVol=100}=s;
    const {steps:block,num,unit,groups}=globalThis.metric(s);
    const {steps,beats}=globalThis.form(s);
    const end=beats*ppq;
    // 24 horloges par noire. Une mesure asymétrique ne peut avoir qu'une
    // indication de clic en MIDI standard, d'où le choix de la subdivision.
    const clocks=groups.every(size=>size===groups[0]) ? groups[0]*6 : 96/unit;
    const us = Math.round(60000000 / bpm);
    const track = [
      0,0xff,0x03,6,68,101,116,111,117,114, // Detour
      0,0xff,0x51,3,us >>> 16,(us >>> 8) & 255,us & 255,
      0,0xff,0x58,4,num,Math.log2(unit),clocks,8
    ];
    if (drumVol!==100) track.push(0,0xb9,7,Math.round(drumVol*127/100));
    let tick = 0;
    for (let p = 0; p < steps && drumVol>0; p++) {
      const on = p * step + (p % 2 ? 6 * (swing - 50) : 0);
      const off = on + 100; // Même à 75 % de swing, le prochain pas est à 150 ticks.
      const active = [];
      for (let row = 0; row < 4; row++) {
        const v = grid[row][p%block];
        if (!v || mutes[row]) continue;
        const note = notes[row][v];
        track.push(...delta(on - tick), 0x99, note, velocities[row][v]);
        tick = on;
        active.push(note);
      }
      for (const note of active) {
        track.push(...delta(off - tick), 0x89, note, 0);
        tick = off;
      }
    }
    track.push(...delta(end - tick), 0xff, 0x2f, 0);
    const file = new Uint8Array(22 + track.length);
    file.set([77,84,104,100,0,0,0,6,0,0,0,1,ppq >>> 8,ppq & 255,77,84,114,107]);
    new DataView(file.buffer).setUint32(18, track.length);
    file.set(track, 22);
    return file;
  };
})();

;
// MIDI 1. Chaque piste couvre toute la forme, y compris les silences finaux.
(() => {
  'use strict';
  function delta(ticks) {
    const bytes = [ticks & 127];
    while ((ticks >>>= 7)) bytes.unshift(128 | (ticks & 127));
    return bytes;
  }
  const title = text => [0, 0xff, 3, text.length, ...Array.from(text, c => c.charCodeAt(0))];
  const stop = ticks => [...delta(ticks), 0xff, 0x2f, 0];

  function file(ppq, tracks) {
    const bytes = new Uint8Array(14 + tracks.reduce((n, t) => n + 8 + t.length, 0));
    const view = new DataView(bytes.buffer);
    bytes.set([77,84,104,100, 0,0,0,6, 0,tracks.length > 1 ? 1 : 0, 0,tracks.length]);
    view.setUint16(12, ppq);
    let pos = 14;
    for (const data of tracks) {
      bytes.set([77,84,114,107], pos);
      view.setUint32(pos + 4, data.length);
      bytes.set(data, pos + 8);
      pos += 8 + data.length;
    }
    return bytes;
  }

  // midi.js place le titre, le tempo et la mesure au tick zéro, avant les notes.
  // On déplace les deux dernières métadonnées sans recalculer la moindre frappe.
  function readDrums(bytes) {
    const ppq = (bytes[12] << 8) | bytes[13];
    const timing = [];
    let pos = 22; // MThd (14 octets) puis en-tête MTrk (8 octets).
    while (bytes[pos] === 0 && bytes[pos+1] === 0xff && [3,0x51,0x58].includes(bytes[pos+2])) {
      const next = pos + 4 + bytes[pos+3];
      if (bytes[pos+2] !== 3) timing.push(...bytes.subarray(pos, next));
      pos = next;
    }
    return {ppq, timing, drums:bytes.subarray(pos)};
  }

  function render(s, split) {
    const midi = globalThis.exportMidi(s);
    const h = s.harmony || {};
    const tab = s.tab?.on && s.tab.notes.length>0;
    const active = h.keys || h.bass || tab;
    if (!active && !split) return midi;
    const {ppq, timing, drums} = readDrums(midi);
    const end = globalThis.form(s).beats * ppq;
    const events = active ? globalThis.Band.events(s) : [];
    function voice(part, name, ch, program, volume) {
      const track = title(name);
      if (split) track.push(...timing);
      if (!(part==='tab' ? tab : h[part])) return [...track, ...stop(end)];
      track.push(0,0xc0 | ch,program, 0,0xb0 | ch,7,Math.round(volume * 127 / 100));
      const notes = events.filter(e => e.part === part).sort((a,b) => a.at - b.at || b.vel - a.vel);
      const edges = [], previous = new Map();
      for (const {at, dur, note, vel} of notes) {
        const on = Math.min(end - 1, Math.max(0, Math.round(at * ppq)));
        const off = Math.min(end, Math.max(on + 1, Math.round((at + dur) * ppq)));
        // Une nouvelle attaque de même hauteur coupe sa devancière sur ce canal.
        const last = previous.get(note);
        if (last?.on === on) continue;
        if (last && last.release[0] > on) last.release[0] = on;
        const release = [off, 0x80 | ch, note, 0];
        edges.push([on, 0x90 | ch, note, vel], release);
        previous.set(note, {on, release});
      }
      // À position égale, les extinctions précèdent les attaques.
      edges.sort((a,b) => a[0] - b[0] || a[1] - b[1]);
      let pos = 0;
      for (const [tick, status, note, velocity] of edges) {
        track.push(...delta(tick - pos), status, note, velocity);
        pos = tick;
      }
      track.push(...stop(end - pos));
      return track;
    }
    // GM à partir de zéro. L'instrument est indépendant du jeu, sauf à la
    // lecture d'un ancien état de Détour qui ne possède pas encore de timbre.
    const programs = [0,4,16,24];
    const program = programs[h.tone] ?? (h.feel===2 ? 24 : 0);
    const keys = voice('keys', 'Harmonie', 0, program, h.keyVol);
    const bass = voice('bass', 'Basse', 1, 32, h.bassVol);
    const instruments = [keys,bass];
    if (tab) instruments.push(voice('tab','Tablature',2,programs[s.tab.tone]??24,s.tab.vol));
    if (split) return [midi, ...instruments.map(track=>file(ppq,[track]))];
    return file(ppq, [
      [...title('Tempo'), ...timing, ...stop(end)],
      [...title('Batterie'), ...drums], ...instruments
    ]);
  }
  globalThis.bandMidi = s => render(s, false);
  globalThis.bandSplit = s => render(s, true);
})();

;
// Assemblage SMF 1. Les attaques, extinctions et réglages MIDI viennent
// intégralement des pistes individuelles de l'éditeur (bandSplit).
globalThis.suiteMidi = function suiteMidi(rows) {
  'use strict';
  if (!Array.isArray(rows) || !rows.length || rows.length > 16)
    throw Error('Choisis de une à seize sections à exporter.');
  const encoder = new TextEncoder();
  function delta(out, n) {
    if (n >= 0x200000) out.push(128 | (n >>> 21));
    if (n >= 0x4000) out.push(128 | ((n >>> 14) & 127));
    if (n >= 128) out.push(128 | ((n >>> 7) & 127));
    out.push(n & 127);
  }
  function meta(track, tick, code, payload) {
    delta(track.bytes, tick - track.last);
    track.last = tick;
    track.bytes.push(255, code);
    delta(track.bytes, payload.length);
    for (const byte of payload) track.bytes.push(byte);
  }
  const tracks = ['Sections', 'Batterie', 'Harmonie', 'Basse', 'Tablature'].map(name => {
    const t = {bytes:[], last:0};
    meta(t, 0, 3, encoder.encode(name));
    return t;
  });
  const conductor = tracks[0];
  let origin = 0, ppq = 0;
  // Le lecteur traite uniquement les événements écrits par midi.js et
  // orchestra.js. Il conserve les silences de début et de fin de piste.
  function read(file, length, drums) {
    if ((file[12] << 8 | file[13]) !== ppq) throw Error('Résolution MIDI incohérente.');
    let pos = 22, tick = 0;
    function number() {
      let n = 0;
      while (pos < file.length) {
        const b = file[pos++];
        n = n * 128 + (b & 127);
        if (b < 128) return n;
      }
      throw Error('Piste MIDI incomplète.');
    }
    const events = [];
    while (pos < file.length) {
      tick += number();
      const start = pos, status = file[pos++];
      if (status === 255) {
        const code = file[pos++], size = number();
        if (code === 47 && tick === length) return events;
        if (drums && (code === 81 || code === 88))
          meta(conductor, origin, code, file.subarray(pos, pos + size));
        pos += size;
      } else {
        pos += status >> 4 === 12 ? 1 : 2;
        events.push({tick, start, end:pos});
      }
    }
    throw Error('Durée MIDI incohérente.');
  }
  rows.forEach(({label, s, repeats}, i) => {
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 8)
      throw Error('Choisis de une à huit répétitions par section.');
    const files = globalThis.bandSplit(s);
    if (!ppq) ppq = files[0][12] << 8 | files[0][13];
    const length = globalThis.form(s).beats * ppq;
    const title = String(label ?? '').trim() || 'Section ' + (i + 1);
    meta(conductor, origin, 6, encoder.encode(title));
    files.forEach((file, j) => {
      const events = read(file, length, j === 0);
      const track = tracks[j+1], out = track.bytes;
      // L'export batterie n'écrit pas de CC7 à 100 %. Rétablir ce volume
      // lorsqu'une section précédente avait atténué ou coupé le canal 10.
      if (j === 0 && (s.drumVol ?? 100) === 100) {
        delta(out, origin - track.last);
        out.push(0xb9, 7, 127);
        track.last = origin;
      }
      for (let turn = 0; turn < repeats; turn++) {
        const offset = origin + turn * length;
        for (const e of events) {
          const at = offset + e.tick;
          delta(out, at - track.last);
          track.last = at;
          for (let p = e.start; p < e.end; p++) out.push(file[p]);
        }
      }
    });
    origin += length * repeats;
  });
  for (const t of tracks) meta(t, origin, 47, []);
  const result = new Uint8Array(14 + tracks.reduce((n,t) => n + 8 + t.bytes.length, 0));
  const view = new DataView(result.buffer);
  result.set([77,84,104,100, 0,0,0,6, 0,1, 0,tracks.length]);
  view.setUint16(12, ppq);
  let offset = 14;
  for (const {bytes} of tracks) {
    result.set([77,84,114,107], offset);
    view.setUint32(offset + 4, bytes.length);
    result.set(bytes, offset + 8);
    offset += 8 + bytes.length;
  }
  return result;
};

;
// Lecture et WAV partagent ces mêmes échantillons. Le volume de sortie et
// le relais de pratique, propres au lecteur, n'altèrent pas le fichier.
const suiteAudio=(()=>{
 const rate=44100;
 const seconds=s=>form(s).beats*60/s.bpm;
 const duration=rows=>rows.reduce((t,row)=>t+seconds(row.s)*row.repeats,0);
 const yieldFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
 function check(signal){
  if(signal?.aborted)throw new DOMException('Rendu interrompu.','AbortError');
 }
 function plan(rows){
  if(!Array.isArray(rows)||!rows.length)throw Error('Ajoute une section à jouer.');
  if(rows.length>16)throw Error('Garde au maximum 16 sections.');
  const spans=[];
  let time=0,frames=0;
  for(const [index,{s,repeats}] of rows.entries()){
   if(!s||!Number.isInteger(s.bpm)||s.bpm<50||s.bpm>170||form(s).bars>16||
      !Number.isInteger(repeats)||repeats<1||repeats>8)throw Error('Vérifie la section '+(index+1)+'.');
   const length=seconds(s);
   if(!Number.isFinite(length)||length<=0)throw Error('Durée de section incorrecte.');
   for(let turn=0;turn<repeats;turn++){
    // Arrondir les positions absolues pour ne jamais accumuler une
    // fraction d'échantillon de retard à chaque paire de mesures.
    const start=frames/rate;
    time+=length;frames=Math.round(time*rate);
    if(frames>180*rate)throw Error('La durée dépasse 3 minutes. Réduis le nombre de répétitions ou de sections.');
    spans.push({start,end:frames/rate,index,turn});
   }
  }
  return {spans,frames};
 }

 async function mixSection({s,label},index,signal){
  const required=new Map();
  for(const b of s.sequence||[])if(!b.silent){
   for(const p of b.clips)if(p.on&&p.vol)required.set(p.id,p.name);
  }
  let pcm=Band.render(s);
  if(pcm.rate!==rate)throw Error('Fréquence audio incompatible avec cet arrangement.');
  // Ne retenir qu'une prise décodée à la fois. Chaque appel mélange toutes
  // ses apparitions. Le limiteur intervient une fois, après la dernière.
  let count=0;
  for(const [id,name] of required){
   check(signal);
   let clip;
   try{clip=await fragments.getClip(id)}catch{}
   check(signal);
   if(!clip?.left?.length||clip.left.length!==clip.right?.length||!(clip.rate>0)){
    throw Error('Section '+(index+1)+(label?' « '+label+' »':'')+' · fragment « '+name+' » introuvable. Réimporte-le ou coupe cette prise.');
   }
   pcm=fragments.mixFor(pcm,s,new Map([[id,clip]]),++count===required.size);
  }
  return pcm;
 }
 // Une rampe en cosinus rejoint le zéro à chaque extrémité. La montée
 // tient en une milliseconde pour laisser passer l'attaque du temps fort.
 function ramp(ms){
  const n=Math.round(rate*ms/1000);
  return Float32Array.from({length:n},(_,i)=>.5-.5*Math.cos(Math.PI*i/n));
 }
 const attack=ramp(1),release=ramp(4);
 function copy(src,dst,start,end){
  const n=end-start;
  // Band arrondit une seule paire de mesures avant de la répéter. Un
  // éventuel écart (au plus 4 échantillons) reste dans la fin du fondu.
  if(Math.abs(n-src.length)>4)throw Error('Durée audio incompatible avec la section.');
  dst.set(src.subarray(0,n),start);
  for(let i=0;i<attack.length;i++)dst[start+i]*=attack[i];
  for(let i=0;i<release.length;i++)dst[end-1-i]*=release[i];
 }
 async function render(rows,progressFn,signal){
  check(signal);
  const {spans,frames}=plan(rows);
  // Les modifications faites pendant le rendu ne changent pas le résultat.
  const sections=JSON.parse(JSON.stringify(rows));
  progressFn?.(0);
  try{
   const left=new Float32Array(frames),right=new Float32Array(frames);
   let i=0,from=0;
   for(const [index,row] of sections.entries()){
    await yieldFrame();
    check(signal);
    const pcm=await mixSection(row,index,signal);
    for(let turn=0;turn<row.repeats;turn++){
     check(signal);
     const to=Math.round(spans[i++].end*rate);
     copy(pcm.left,left,from,to);
     copy(pcm.right,right,from,to);
     from=to;
     progressFn?.(to/frames);
    }
   }
   check(signal);
   return {left,right,rate,spans};
  }catch(error){
   if(error instanceof RangeError)throw Error('Mémoire insuffisante. Essaie une version plus courte.');
   throw error;
  }
 }
 return {duration,render};
})();

;
// Le fichier et ses repères restent en mémoire le temps de la page.
(() => {
  'use strict';
  const dialog = document.createElement('dialog');
  dialog.id = 'reference';
  dialog.setAttribute('aria-labelledby', 'ref-title');
  const icon = path => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const startIcon = icon('<path d="M7 4 20 12 7 20Z" fill="currentColor"/>');
  const pauseIcon = icon('<path d="M8 5v14m8-14v14" stroke-width="4"/>');
  dialog.innerHTML = `
    <div class="ref-head">
      <h2 id="ref-title">Écouter un morceau</h2>
      <button id="ref-close" type="button" aria-label="Fermer">${icon('<path d="m6 6 12 12M6 18 18 6"/>')}</button>
    </div>
    <input id="ref-file" type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aac,.opus" hidden>
    <button id="ref-choose" type="button" autofocus>
      ${icon('<path d="M9 17V6l11-3v11M9 9l11-3"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="17" cy="14" rx="3" ry="2.5"/>')}
      <span>Choisir un fichier audio</span>
      ${icon('<path d="m10 6 6 6-6 6"/>')}
    </button>
    <p id="ref-info" role="status">Le fichier reste sur ton appareil.</p>
    <p id="ref-error" role="alert" hidden></p>
    <audio preload="metadata" hidden></audio>
    <div id="ref-player" hidden>
      <input id="ref-seek" type="range" min="0" max="1" step="0.01" value="0" aria-label="Position">
      <div class="ref-times" aria-hidden="true"><span id="ref-current"></span><span id="ref-total"></span></div>
      <div class="ref-transport">
        <button id="ref-play" type="button">${startIcon} Lire</button>
        <label for="ref-speed">Vitesse</label>
        <select id="ref-speed">
          <option value="0.5">50 %</option><option value="0.65">65 %</option>
          <option value="0.75">75 %</option><option value="0.85">85 %</option>
          <option value="0.9">90 %</option><option value="1" selected>100 %</option>
          <option value="1.1">110 %</option><option value="1.25">125 %</option>
        </select>
      </div>
      <div class="ref-loop">
        <div class="ref-head">
          <strong id="ref-state" role="status">Boucler un passage</strong>
          <button type="button" id="ref-clear" disabled>Effacer</button>
        </div>
        <div class="ref-marks">
          <button type="button" id="ref-a">Début <span>—</span></button>
          <button type="button" id="ref-b" disabled>Fin <span>—</span></button>
        </div>
      </div>
    </div>
    <button id="ref-cut" type="button" hidden>Découper ce passage</button>
    <button id="ref-back" type="button">${icon('<path d="M20 12H4m7-7-7 7 7 7"/>')} Retour au groove</button>`;
  document.body.append(dialog);
  const find = id => dialog.querySelector('#ref-' + id);
  const audio = dialog.querySelector('audio');
  const file = find('file'), choose = find('choose'), player = find('player');
  const play = find('play'), seek = find('seek'), speed = find('speed');
  const current = find('current'), info = find('info'), error = find('error');
  const a = find('a'), b = find('b'), clear = find('clear');
  const stamp = t => {
    const n = Math.floor(t * 10);
    return Math.floor(n / 600) + '∶' + String(Math.floor(n / 10) % 60).padStart(2, '0') + ',' + n % 10;
  };
  let session, url, track, first = null, last = null, frame;
  find('cut').onclick=async()=>{
    if(last==null||!track)return;
    if(last-first>60)return warn('Sélectionne un fragment de 60 secondes maximum.');
    audio.pause();
    const active=session,button=find('cut');
    button.disabled=choose.disabled=true;button.textContent='Découpe en cours…';
    try{
      const piece=await fragments.decode(track,first,last,track.name);
      if(!dialog.open||session!==active)return;
      const resume=active.playing;
      active.playing=false;leave();
      fragments.edit(piece,resume);
    }catch{warn('Découpe impossible. Essaie une copie plus courte en WAV ou MP3.')}
    finally{button.disabled=choose.disabled=false;button.textContent='Découper ce passage'}
  };
  function warn(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }
  function display() {
    if (player.hidden) return;
    const t = audio.currentTime;
    seek.value = t;
    const time = stamp(t);
    if (current.textContent !== time) {
      current.textContent = time;
      seek.setAttribute('aria-valuetext', time);
    }
  }
  function marks() {
    a.querySelector('span').textContent = first == null ? '—' : stamp(first);
    b.querySelector('span').textContent = last == null ? '—' : stamp(last);
    clear.disabled = b.disabled = first == null;
    find('cut').hidden=last==null;
    find('state').textContent = first == null ? 'Boucler un passage' :
      last == null ? 'Place la fin du passage' : 'Boucle active';
    const pct = t => (100 * t / audio.duration) + '%';
    seek.style.setProperty('--from', last == null ? '0%' : pct(first));
    seek.style.setProperty('--to', last == null ? '0%' : pct(last));
    warn();
  }
  a.onclick = () => {
    if (audio.duration - audio.currentTime < .15) return warn('Place le début un peu plus tôt.');
    first = audio.currentTime;
    if (last != null && last - first < .15) last = null;
    marks();
  };
  b.onclick = () => {
    if (audio.currentTime - first < .15) return warn('Choisis une fin au moins 0,15 s après le début.');
    last = audio.currentTime;
    audio.currentTime = first;
    marks();
    display();
  };
  clear.onclick = () => { first = last = null; marks(); };
  speed.onchange = () => { audio.playbackRate = Number(speed.value); };
  seek.oninput = () => { audio.currentTime = Number(seek.value); display(); };
  async function listen() {
    warn();
    if (last != null && (audio.currentTime < first || audio.currentTime >= last)) audio.currentTime = first;
    else if (audio.ended) audio.currentTime = 0;
    try { await audio.play(); }
    catch (e) {
      if (e.name !== 'AbortError' && dialog.open && !player.hidden)
        warn('Lecture impossible. Réessaie ou choisis un autre fichier audio.');
    }
  }
  play.onclick = () => audio.paused ? listen() : audio.pause();
  function follow() {
    if (last != null && !audio.paused && audio.currentTime >= last) audio.currentTime = first;
    display();
  }
  function tick() {
    if (!dialog.open || audio.paused) return;
    follow();
    frame = requestAnimationFrame(tick);
  }
  function transport() {
    cancelAnimationFrame(frame);
    play.innerHTML = audio.paused ? startIcon + ' Lire' : pauseIcon + ' Pause';
    if (!audio.paused) tick();
  }
  audio.onplay = audio.onpause = transport;
  audio.ontimeupdate = follow;
  audio.onended = () => {
    if (dialog.open && last != null) { audio.currentTime = first; listen(); }
  };
  choose.onclick = () => file.click();
  file.onchange = () => {
    if(!file.files[0])return;
    track=file.files[0];
    audio.pause();
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(track);
    file.value = '';
    choose.querySelector('span').textContent = track.name;
    choose.title = 'Changer de fichier audio';
    info.textContent = 'Ouverture du fichier…';
    player.hidden = true;
    first = last = null;
    find('cut').hidden=true;
    warn();
    audio.src = url;
    audio.load();
  };
  function failed() {
    player.hidden = true;
    info.textContent = '';
    warn('Ce fichier ne peut pas être lu ici. Essaie un MP3 ou un WAV.');
  }
  audio.onerror = failed;
  audio.onloadedmetadata = () => {
    if (!(Number.isFinite(audio.duration) && audio.duration > 0)) return failed();
    seek.max = audio.duration;
    find('total').textContent = stamp(audio.duration);
    info.textContent = 'Touche le titre pour changer de fichier.';
    player.hidden = false;
    audio.preservesPitch = true;
    audio.playbackRate = Number(speed.value);
    marks();
    display();
    transport();
  };
  function leave(restart = false) {
    const previous = session;
    if(!find('cut').disabled)fragments.resetTarget();
    session = null;
    audio.pause();
    cancelAnimationFrame(frame);
    dialog.close();
    if (previous && (restart || previous.playing)) previous.play();
  }
  find('close').onclick = () => leave();
  find('back').onclick = () => leave(true);
  dialog.oncancel = e => { e.preventDefault(); leave(); };
  dialog.onkeydown = e => e.stopPropagation();
  globalThis.openReference = ({stop, play, playing}) => {
    if (dialog.open) return;
    session = {play, playing};
    if (playing) stop();
    dialog.showModal();
    if (!player.hidden) { display(); find('play').focus(); }
  };
})();

;
const icons={
 branch:'M6 17V7m0 8q12 0 12-6M4 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M16 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 pulse:'M2 12h4l3-9 5 18 3-9h5',blocks:'M3 5H12V10H3ZM15 5H21V10H15ZM3 14H8V19H3ZM11 14H21V19H11Z',
 mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 1 0 14 0v-1M12 18v4M9 22h6',
 expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
 shrink:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
 focus:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
 mix:'M4 7h3m5 0h8M4 17h8m5 0h3M7 7a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M12 17a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',close:'M5 5l14 14M19 5L5 19',
 plus:'M4 12h16M12 4v16',minus:'M4 12h16',
 play:'M6 4Q6 1.8 8 3l13 8q1.6 1 0 2L8 21Q6 22 6 20Z',stop:'M5 5h14v14H5Z',
 mark:'M5 4Q5 3 6 3H18Q19 3 19 4V21L12 16L5 21Z',
 download:'M4 15v4q0 1 1 1h14q1 0 1-1v-4M7 10l5 5 5-5M12 15V3',
 return:'M9 4l-6 6 6 6M3 10h11a6 6 0 0 1 6 6v3',
 undo:'M9 4l-6 6 6 6M3 10h12a6 6 0 0 1 0 12h-2',
 reset:'M4 4v6h6M4 10a8.6 8.6 0 1 1-.2 5',
 help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9 9a3 3 0 1 1 4.5 2.6q-1.5.7-1.5 2.1M12 17v.2',
 tap:'M8.5 11V6a1.6 1.6 0 0 1 3.2 0v5l5 1q3 .7 3 4l-1 5H9l-5-7q-.8-2.7 2-1.9l2.5 2ZM5 8a5.2 5.2 0 1 1 10.1-.1',
 sound:'M3 9H7L12 5V19L7 15H3ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9.4 9.4 0 0 1 0 13',
 mute:'M3 9H7L12 5V19L7 15H3ZM16 10l5 5M21 10l-5 5',
 phones:'M3 15v-3a9 9 0 1 1 18 0v3M3 14q0-2 2-2h2v8H5q-2 0-2-2ZM21 14q0-2-2-2h-2v8h2q2 0 2-2Z',
 list:'M4 5h5v5H4zM4 15h5v5H4zM13 6h8m-8 3h5m-5 7h8m-8 3h5',
 guitar:'M12 7q-2-1-3 1l-1 2q-7 1-5 7a6 6 0 0 0 7 4q3-1 4-5l2-1q2-1 1-3ZM12 12L21 3m-3 1 2-2 2 2-2 2M7 15l2 2',
 trash:'M3 6h18M10 3h4M5 6l1 14h12l1-14M10 10v6m4-6v6',
 check:'M4 12l5 5L20 6',
 dots:'M5 12v.1M12 12v.1M19 12v.1'
};
function icon(id) {
 return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(['play','stop'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(id==='dots'?3.4:1.9)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>';
}
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
function cover(i){
 const navy='#152641', peach='#ff7966', lemon='#ffd363', lilac='#bab2ff', mint='#6ee0c8',cream='#fff0ce';
 const paints=[
  [peach,repeat(6,j=>`<ellipse cx="${14+6*j}" cy="32" rx="11" ry="29" transform="rotate(32 ${14+6*j} 32)" fill="none" stroke="${navy}" stroke-width="2.2"/>`)],
  [lemon,`<g transform="translate(32 32)">${repeat(14,j=>`<path d="M-5 0L-3 -32L6 -11Z" fill="${j%2?navy:'#f44d33'}" transform="rotate(${j*360/14})"/>`)}</g>`],
  ['#547ded',repeat(6,j=>`<path d="M-4 ${8+11*j}q9 -10 18 -1t18 0t18 0t18 0" fill="none" stroke="${j%2?mint:cream}" stroke-width="5"/>`)],
  [lilac,repeat(16,j=>`<path d="M0 0h16a16 16 0 0 1-16 16Z" transform="translate(${j%4*16+8} ${Math.floor(j/4)*16+8}) rotate(${(j%3)*90}) translate(-8 -8)" fill="${j%4===0?'#7145cb':navy}"/>`)],
  [navy,`<circle cx="32" cy="32" r="13" fill="${lemon}"/>`+repeat(13,j=>`<ellipse cx="32" cy="8" rx="3" ry="8" fill="${j%2?peach:lemon}" transform="rotate(${j*360/13} 32 32)"/>`)],
  [mint,repeat(8,j=>`<path d="M32 32Q18 17 32 0Q49 15 32 32" fill="${j%2?'#128478':navy}" transform="rotate(${j*45} 32 32)"/>`)+`<circle cx="32" cy="32" r="6" fill="${lemon}"/>`],
  ['#ffcc7b',`<circle cx="32" cy="30" r="23" fill="${peach}"/>`+repeat(5,j=>`<path d="M0 ${32+7*j}h64" stroke="${j%2?'#4c6de3':navy}" stroke-width="4"/>`)],
  ['#3753bf',repeat(5,j=>`<path fill="${j%2?cream:peach}" d="M${j*16-14} -4 l16 0 -12 32 12 0 -28 40 6-34 -8 0Z"/>`)]
 ];
 return `<svg class="cover" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${paints[i][0]}"/>${paints[i][1]}</svg>`;
}
const inks=['#ff8069','#f8ca64','#72e1ce','#b4a1ff'];
const rad=a=>a*Math.PI/180;
const polar=(a,r)=>[r*Math.sin(rad(a)),-r*Math.cos(rad(a))];
function dial(s){
 const {steps,bar,groups}=metric(s),unit=360/steps;
 const arc=(a,b,r)=>'M'+polar(a,r)+' A'+r+' '+r+' 0 0 1 '+polar(b,r);
 // Les numéros suivent les groupes réels, y compris les groupes inégaux du 7/8.
 let offset=0;
 const starts=groups.map(len=>{const at=offset;offset+=len;return at});
 const ticks=repeat(steps*4,i=>{
  const accent=starts.includes(i/4%bar),barline=i%(4*bar)===0;
  return `<path d="M0 -148v${accent?8:i%4===0?5:2}" stroke="${barline?'#ffd172':'#c7dcff'}" opacity="${accent?1:i%4===0?.55:.22}" stroke-width="${barline?3.5:accent?2.3:1.3}" transform="rotate(${i*unit/4})"/>`;
 });
 const nums=repeat(2,b=>starts.map((start,i)=>{
  const [x,y]=polar((b*bar+start)*unit,161);
  return `<text x="${x}" y="${y+4}" class="${i?'beatMark':'barMark'}">${i+1}</text>`;
 }).join(''));
 const lanes=s.grid.map((lane,k)=>`<g stroke-linecap="round" fill="none" opacity="${(s.mutes[k]||s.drumVol===0) ? .19 : 1}">${lane.map((v,j)=>{
   const a=j*unit,b=a+unit,r=128-k*18.6;
   const fraction=Math.min(1,r*rad(unit)*.55/12);
   const inset=(6*fraction+.8)/r*180/Math.PI;
   const d=arc(a+inset,b-inset,r);
   const dark=`<path d="${d}" stroke="#334564" stroke-width="${(k>1?6:8)*fraction}"/>`;
   return dark+(v?`<path d="${d}" stroke="${inks[k]}" stroke-width="${[0,6,9,12][v]*fraction}" opacity="${[0,.75,.93,1][v]}"/>`:'');
 }).join('')}</g>`).join('');
 return ticks+nums+lanes+'<g id="arm" visibility="hidden"><path d="M0 -55 V-146" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><circle cy="-146" r="3" fill="#fff"/></g>';
}

;
// Huit sérigraphies miniatures, dans l’ordre des grooves. Aucun masque ni ID partagé.
function sleeve(i) {
  const ink='#142640', paper='#FFF0CA', sun='#FFCD4A', red='#F04D32',
    pink='#FF9A91', blue='#3255B1', sea='#46BFBE', jade='#0C7666', violet='#ACA1DF';
  const path=(fill,d)=>`<path fill="${fill}" d="${d}"/>`;
  const line=(stroke,width,d)=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
  const disc=(fill,x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  const spark=(x,y,r,color=paper)=>`<g transform="translate(${x} ${y}) scale(${r/10})">${path(color,'M0 -11Q1 -1 9 0Q1 1 0 11Q-1 1 -9 0Q-1 -1 0 -11Z')}</g>`;
  const many=(n,draw)=>Array.from({length:n},(_,k)=>draw(k)).join('');
  const blossom=(x,y,r,fill,center)=>`<g transform="translate(${x} ${y}) rotate(13) scale(${r/16})">${many(7,k=>`<ellipse cx="0" cy="-9" rx="5" ry="8" fill="${fill}" transform="rotate(${k*360/7})"/>`)}${disc(center,0,0,5)}</g>`;
  const bg=[red,sun,'#82DAD2',violet,'#202D62','#5DD2B6','#F49A74',red];
  const scenes=[
    // Velours · la lumière accroche les sillons, deux rubans passent sous le disque.
    ()=>path(pink,'M-2 12Q18 19 34 -2H54Q29 36 -2 31ZM41 98Q64 56 98 62V74Q73 69 57 98Z')
      +line(sun,5,'M-5 80Q24 87 42 60T106 13M-4 93Q29 100 52 65T102 28')
      +`<g transform="translate(46 48) rotate(-29) scale(1 .79)">
         ${disc(ink,0,0,48)}
         ${many(5,j=>`<circle r="${21+5*j}" fill="none" stroke="#607393" stroke-width="1.25"/>`)}
         ${path('#607393','M0 0L-13 -45Q-5 -48 3 -47ZM0 0L10 46Q18 45 26 39Z')}
         ${disc(sun,0,0,17)}${disc(red,0,0,11)}${disc(paper,0,0,3.8)}
       </g>`+spark(73,24,14)+spark(84,13,5)+spark(16,71,7),
    // Étincelle · deux rangées de pétales et une étincelle en réserve.
    ()=>path('#FFA12D','M0 33L42 49L0 41ZM0 74L45 54L0 91ZM97 4L58 42L97 22ZM97 54L61 49L97 68Z')
      +blossom(13,15,20,red,ink)+blossom(81,81,23,red,ink)
      +blossom(80,35,11,paper,ink)+blossom(14,58,11,paper,ink)
      +path(red,'M55 8H78L55 41H73L22 96L37 60H20Z')
      +path(ink,'M47 4H71L48 37H66L16 92L31 54H13Z')
      +path(paper,'M51 12H56L32 44H26Z')+spark(87,13,8,ink)+spark(47,79,6,ink),
    // Embruns · voiles découpées sur la mer.
    ()=>disc(sun,70,25,18)+path(paper,'M-4 28Q0 21 5 23Q12 11 19 22Q27 21 31 28Z')
      +path(blue,'M-2 55Q16 50 32 57T67 56T99 55V97H-2Z')
      +line(ink,2.4,'M47 8V62')
      +path(red,'M46 9L29 14L46 18ZM44 20L14 54L44 51Z')
      +path(paper,'M51 13Q75 32 80 54L51 51Z')
      +path(ink,'M9 58L87 55L71 73H30Z')
      +line(sun,3,'M21 62L77 60')
      +many(3,k=>line([sea,paper,sea][k],k===1?4:6,`M-8 ${72+k*10}q9 -8 19 0t19 0t19 0t19 0t19 0t19 0`)),
    // Bitume · perspective d’une avenue à l’heure où le soleil rase les toits.
    ()=>path(pink,'M0 29H96V75H0Z')+disc(sun,48,42,21)
      +path('#986695','M0 45H23V32H31V51H37V43H43V59H55V47H64V40H73V53H96V96H0Z')
      +path(ink,'M0 6L18 17V65L23 63V39L34 44V61H62V32L73 27V55H77V12L96 1V96H0Z')
      +path(blue,'M3 63L3 15L14 21V61ZM81 55V16L92 9V53ZM28 59L28 45L32 47V59Z')
      +many(4,k=>line(paper,3,`M5 ${22+9*k}l7 3M85 ${18+9*k}l5 -2`))
      +path(red,'M39 61H44L10 97H-3ZM53 61H57L99 97H86Z')
      +path(sun,'M47 65H49L50 72H46ZM46 79H50L52 98H44Z')+spark(62,11,6),
    // Luciole · croissant de lune, herbes et petits points de lumière.
    ()=>disc('#364883',32,30,27)+disc(sun,32,29,21)+disc('#364883',42,20,19)
      +path(blue,'M0 62Q29 45 48 61Q72 74 97 51V96H0Z')
      +path(ink,'M0 66Q32 61 47 74Q68 59 96 65V96H0Z')
      +path(sea,'M12 96Q15 75 4 57Q21 71 19 96ZM24 96Q22 75 43 66Q29 80 30 96ZM68 96Q70 64 91 56Q74 76 74 96ZM58 96Q63 82 48 61Q65 71 64 96Z')
      +spark(70,34,13,sun)+spark(55,54,8,paper)+spark(30,61,6,sun)+spark(77,13,5,sea)
      +disc(sun,86,44,2.7)+disc(sun,40,81,3.5)+disc(paper,13,55,2),
    // Mangrove · un toucan à l’abri des grandes feuilles.
    ()=>disc(sun,39,42,30)
      +path(jade,'M-1 0Q30 -2 31 27Q4 20 -1 4M96 1Q58 -4 57 22Q79 23 96 1M-1 32Q28 40 23 75Q3 64 -1 32M96 45Q68 52 65 91Q91 82 96 45')
      +line(ink,2,'M2 3L31 27M94 3L57 23M1 38L22 74M94 49L65 86')
      +path(ink,'M19 97Q17 79 25 65L26 42C25 21 44 14 56 25L67 45L57 48Q65 75 47 85L45 97Z')
      +path(paper,'M34 38Q38 22 54 28L57 47Q64 60 51 71Q44 57 34 49Z')
      +path(red,'M50 24Q89 15 92 50Q82 42 52 48Z')
      +path(sun,'M51 24Q80 17 89 39L52 36Z')
      +disc(ink,44,35,4)+disc(paper,45,34,1.3)
      +path(ink,'M-3 89Q27 76 99 79V85Q36 82 -3 97Z')+line(sun,3,'M39 75L37 83M47 75L45 82'),
    // Lagune · les reflets du couchant s’interrompent au passage des îles.
    ()=>disc(sun,61,38,26)+path(sea,'M0 51H96V96H0Z')
      +path(jade,'M54 57Q84 47 96 35V57ZM0 85Q16 67 43 72Q64 73 96 84V96H0Z')
      +line(paper,3,'M45 54H75M52 61H84M39 68H68')
      +path(ink,'M-2 86Q29 61 66 86L99 90V99H-2ZM11 87Q30 66 31 27Q36 55 22 84Z')
      +path(ink,'M31 31Q6 35 6 52Q1 32 19 27Q5 24 -4 30Q5 13 27 21Q18 15 18 2Q32 8 33 21Q44 2 62 12Q46 13 38 25Q58 20 64 39Q47 27 37 31Q48 37 43 54Q40 40 31 31Z')
      +path(blue,'M47 91L97 83V96H25Z')+line(sun,3,'M62 88L78 87'),
    // Silex · reliefs anguleux et coulées de lave.
    ()=>disc(sun,54,40,32)
      +path('#A52D43','M0 69L18 45L39 61L72 33L97 60V97H0Z')
      +path(ink,'M-2 91L37 34L56 35L93 78L98 72V98H-2Z')
      +path(red,'M37 34L56 35L69 51L50 41L60 65L43 52L23 86L31 56L21 60Z')
      +path(paper,'M37 34L56 35L51 42L42 38L32 46ZM27 61L40 46L34 60L19 77Z')
      +path(blue,'M0 68L29 88L57 73L81 85L96 58V96H0Z')
      +path(ink,'M0 80L40 94L66 82L95 94V97H0ZM43 29L33 8L45 18ZM50 28L62 3L62 18ZM56 29L79 18L68 29Z')
      +disc(paper,21,24,3)+disc(ink,18,14,2)+disc(paper,75,10,2.5)
  ];
  const n=Number.isInteger(i)&&i>=0&&i<scenes.length?i:0;
  return `<svg class="cover" viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" fill="${bg[n]}"/>${scenes[n]()}</svg>`;
}

;
// Une forme par tampon. La grille avance sur toute la forme, la batterie
// et les repères visuels conservent leur période locale de deux mesures.
function transport(onChange,onTick,onError){
 let ctx, gain, active, requested=false, version=0, frame, timeout, volume=.78, last=0, comparison=null;
 function retire(prev,when){
  if(!prev)return;
  clearTimeout(prev.timer);
  const g=prev.fader.gain;
  g.cancelScheduledValues(when);
  g.setValueAtTime(Math.min(1,Math.max(0,(when-prev.start)/prev.fade)),when);
  g.linearRampToValueAtTime(0,when+.012);
  for(const src of prev.sources)src.stop(when+.015);
 }
 // Produire les deux versions l'une après l'autre. Le PCM de travail
 // redevient libérable dès le transfert de chaque version à Web Audio.
 function sourceFor(pcm){
  const buffer=ctx.createBuffer(2,pcm.left.length,pcm.rate);
  buffer.copyToChannel(pcm.left,0);buffer.copyToChannel(pcm.right,1);
  const src=ctx.createBufferSource();
  src.buffer=buffer;src.loop=true;
  src.onended=()=>src.disconnect();
  return src;
 }
 // Les deux sources bouclent en phase. Les gains complémentaires passent
 // le relais sur les 23 dernières ms. L'horloge audio continue si l'écran
 // se met en veille. Programmer plusieurs minutes à l'avance évite aussi
 // de dupliquer les tampons quand chaque groupe répète deux fois la forme.
 function scheduleRelay(take){
  clearTimeout(take.timer);
  const {origin,duration,relay,gates}=take,span=duration*relay;
  const now=Math.max(take.start,ctx.currentTime),fade=.023;
  if(!take.next||origin+take.next*span<=now){
   take.next=Math.floor((now-origin)/span)+1;
   const remaining=origin+take.next*span-now;
   for(let j=0;j<2;j++){
    const level=Math.min(1,Math.max(0,remaining/fade));
    gates[j].setValueAtTime(take.next%2===j?1-level:level,now);
   }
  }
  const ahead=now+Math.max(240,span);
  while(origin+take.next*span<=ahead){
   const end=origin+take.next*span;
   for(let j=0;j<2;j++){
    const target=take.next%2===j?1:0;
    if(end-fade>now)gates[j].setValueAtTime(1-target,end-fade);
    gates[j].linearRampToValueAtTime(target,end);
   }
   take.next++;
  }
  take.timer=setTimeout(()=>{if(active===take&&requested)scheduleRelay(take)},60000);
 }
 function install(fromBar){
  clearTimeout(timeout);
  if(!requested||!ctx||ctx.state!=='running')return;
  const {cycles}=form(state),steps=metric(state).steps;
  const relay=!comparison&&state.harmony.keys?state.relay:0;
  const sources=[sourceFor(comparison||fragments.mix(Band.render(state)))];
  if(relay)sources.push(sourceFor(fragments.mix(Band.render({...state,harmony:{...state.harmony,keys:false}}))));
  const fader=ctx.createGain(),gates=[];
  fader.connect(gain);
  for(const src of sources){
   if(!relay){src.connect(fader);continue}
   const gate=ctx.createGain();
   gates.push(gate.gain);src.connect(gate);gate.connect(fader);
  }
  // La comparaison A/B fournit uniquement deux mesures de batterie.
  const duration=sources[0].buffer.duration*(comparison?cycles:1);
  const start=ctx.currentTime+.012;
  const seek=Number.isInteger(fromBar);
  const oldForm=!seek&&active?Math.max(0,(start-active.origin)/active.duration):0;
  const previousBarPair=seek?fromBar/2:active?(oldForm%1)*active.cycles:0;
  const repeats=relay&&active?.relay===relay?Math.floor(oldForm)%(2*relay):0;
  const offset=(previousBarPair%cycles)*duration/cycles;
  const fade=active?.012:.002;
  const next={sources,fader,gates,relay,start,fade,origin:start-offset-repeats*duration,
   duration,cycles,steps,swing:state.swing};
  if(relay)scheduleRelay(next);
  fader.gain.setValueAtTime(0,start);
  fader.gain.linearRampToValueAtTime(1,start+fade);
  for(const src of sources)src.start(start,offset%src.buffer.duration);
  retire(active,start);
  active=next;
  last=performance.now();
 }
 function tick(){
  if(!requested)return;
  frame=requestAnimationFrame(tick);
  if(!active)return;
  const now=ctx.getOutputTimestamp?.().contextTime||ctx.currentTime;
  const {start,origin,duration,cycles,steps,relay,swing}=active;
  const turns=(Math.max(start,now)-origin)/duration;
  const cycle=turns%1*cycles,phase=cycle%1,pair=phase*steps/2;
  const pos=2*Math.floor(pair)+(pair%1>=swing/100?1:0);
  const rest=!!relay&&Math.floor(turns/relay)%2===1;
  const songStep=Math.floor(cycle)*steps+pos;
  onTick(phase,pos%metric(state).steps,rest,songStep);
 }
 function stop(){
  version++;requested=false;clearTimeout(timeout);cancelAnimationFrame(frame);
  if(active)retire(active,ctx.currentTime+.001);
  active=null;onChange(false);
 }
 async function start(fromBar){
  if(requested){
   if(active&&Number.isInteger(fromBar))install(fromBar);
   return;
  }
  const id=++version;
  requested=true;onChange(true);
  try{
   if(!ctx||ctx.state==='closed'){
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    gain=ctx.createGain();gain.connect(ctx.destination);gain.gain.value=volume;
    ctx.onstatechange=()=>{if(active&&ctx.state!=='running')stop()};
   }
   await ctx.resume();
   if(version!==id)return;
   if(ctx.state!=='running')throw Error('lecture suspendue');
   install(fromBar);tick();
  }catch(e){if(version===id){stop();onError('Lecture indisponible. Réessaie dans un navigateur avec le son activé.')}}
 }
 return {start,stop,get playing(){return requested},setVolume(v){volume=v;if(gain)gain.gain.setTargetAtTime(v,ctx.currentTime,.015)},
  audition(pcm){comparison=pcm;if(active)install()},
  update(){
   if(!active)return;
   clearTimeout(timeout);
   timeout=setTimeout(()=>{try{install()}catch{stop();onError('La batterie a été interrompue. Relance la lecture.')}},Math.max(0,65-performance.now()+last));
  }};
}

;
const $=id=>document.getElementById(id);
const all=s=>Array.from(document.querySelectorAll(s));
const clone=obj=>JSON.parse(JSON.stringify(obj));
const storeKey='canaptrack.session.1';
const narrow=matchMedia('(max-width:680px)'),drawer=matchMedia('(max-width:940px)');
const labels=['Grosse caisse','Caisse claire','Charleston','Percussions'];
const short=['Grosse c.','C. claire','Charley','Percus'];
const levels=[['Douce','Moyenne','Forte'],['Fantôme','Moyenne','Forte'],['Fermé doux','Fermé fort','Ouvert'],['Shaker','Cercle','Tom']];
const fresh=index=>({...clone(grooves[index]),kit:3,meter:'4/4',drumVol:100,tab:{on:true,vol:75,tone:3,notes:[]},sequence:[],sheets:{},relay:0,index,mutes:[false,false,false,false],note:'',harmony:blankHarmony()});
const press=(el,on)=>el.setAttribute('aria-pressed',String(on));
const paintRange=el=>el.style.setProperty('--pc',((el.value-el.min)*100/(el.max-el.min))+'%');
const iconize=()=>all('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
const valid=s=>s&&grooves[s.index]&&Number.isInteger(s.index)&&typeof s.name==='string'&&typeof s.note==='string'&&
 [s.bpm,s.swing,s.kit].every(Number.isInteger)&&s.bpm>=50&&s.bpm<=170&&s.swing>=50&&s.swing<=75&&s.kit>=0&&s.kit<=3&&isHarmony(s.harmony)&&
 Array.isArray(s.mutes)&&s.mutes.length===4&&s.mutes.every(m=>typeof m==='boolean')&&
 validTrack(s)&&isInt(s.relay,2)&&isInt(s.tab.tone,3)&&validSequence(s.sequence)&&form(s).bars<=16&&
 (!s.beforeLagune||isInt(s.beforeLagune.feel,7)&&isInt(s.beforeLagune.tone,3)&&typeof s.beforeLagune.keys==='boolean');
let state=fresh(0),saved=[],home=null,base=clone(state),page=0,brush=2,tab=0,historySteps=[],disk=true,noticeTimer;
try{
 const d=JSON.parse(localStorage.getItem(storeKey)||'{}');
 if(valid(d.state))state=d.state;
 base=valid(d.base)?d.base:clone(state);
 if(valid(d.home))home=d.home;
 if(Array.isArray(d.saved))saved=d.saved.filter(valid);
 $('lock').checked=d.lock!==false;
 if(Number.isFinite(d.gain))$('gain').value=d.gain;
}catch{disk=false}
function persist(){
 if(atlas.previewing())return;
 atlas.sync();
 try{
  localStorage.setItem(storeKey,JSON.stringify({state,home,base,saved,lock:$('lock').checked,gain:Number($('gain').value)}));
  disk=true;
 }catch{disk=false}
}
function notice(msg){
 clearTimeout(noticeTimer);$('toast').hidden=false;$('toast').textContent=msg;
 noticeTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
function changed(a,b){return JSON.stringify(a)!==JSON.stringify(b)}
function remember(){
 if(!historySteps.length||changed(state,historySteps.at(-1)))historySteps.push(clone(state));
 if(historySteps.length>60)historySteps.shift();
}
let lastStep=-2,lastSong=-2,arm;
function paintPosition(phase,pos,rest=false,songStep=pos){
 atlas.follow(phase,pos,songStep,rest);
 relayLight(rest);
 illustrate(phase,pos,false,songStep);
 fragments.follow(phase,pos,false,songStep);
 if(arm){
  arm.setAttribute('visibility',pos<0?'hidden':'visible');
  arm.setAttribute('transform','rotate('+(phase*360+180/metric(state).steps)+')');
 }
 if(lastStep===pos&&lastSong===songStep)return;
 lastStep=pos;lastSong=songStep;
 followChords(songStep);tabView.follow(pos);
 all('.current').forEach(el=>el.classList.remove('current'));
 all('[data-col="'+pos+'"]').forEach(el=>el.classList.add('current'));
 all('.pages button').forEach(el=>el.classList.toggle('live',pos>=+el.dataset.first&&pos<+el.dataset.limit));
}
function running(on){
 stageButton(on);miniButton(on);
 document.body.classList.toggle('running',on);
 $('play').innerHTML=icon(on?'stop':'play');
 $('play').setAttribute('aria-label',on?'Arrêter':'Jouer');
 $('play').title=(on?'Arrêter':'Jouer')+' (Espace)';
 if(!on)paintPosition(0,-1);
}
const player=transport(running,paintPosition,notice);
function play(fromBar){if(!home){home=clone(state);persist()}return player.start(fromBar)}
function toggle(){if(player.playing)player.stop();else play()}
function redrawDial(){
 $('wheel').innerHTML=dial(state);arm=$('arm');lastStep=-2;
 if(!player.playing)paintPosition(0,-1);
}
function showHome(){
 $('home').hidden=!home||!changed(state,home);
 $('homeTxt').textContent='Retour à '+(home?.name||'');
 $('home').title=home?'Retrouver '+home.name+' à '+home.bpm+' BPM':'Retour au départ';
 $('home').setAttribute('aria-label',$('home').title);
 $('undo').disabled=!historySteps.length;
 $('reset').disabled=!changed(state,base);
}
function load(s){
 state=clone(s);base=clone(s);historySteps=[];page=0;update();closeShelf();
}
function variation(index){
 const next=fresh((index+grooves.length)%grooves.length);
 if($('lock').checked)next.bpm=state.bpm;
 next.harmony=clone(state.harmony);
 next.kit=state.kit;next.drumVol=state.drumVol;next.meter=state.meter;next.relay=state.relay;
 next.tab=clone(state.tab);next.sequence=clone(state.sequence);
 const h=next.harmony;
 if(state.beforeLagune&&h.feel===7){
  const prev=state.beforeLagune;
  h.feel=prev.feel;
  if(!prev.keys&&h.tone===3){h.tone=prev.tone;h.keys=false}
 }
 if(next.index===6){
  next.beforeLagune={keys:h.keys,feel:h.feel,tone:h.tone};
  if(!h.keys)h.tone=3;
  h.keys=true;h.feel=7;if(!h.keyVol)h.keyVol=72;
 }
 for(const [id,sheet] of Object.entries(state.sheets)){
  next.sheets[id]={grid:resizeGrid(next.grid,profiles['4/4'],profiles[id]),notes:clone(sheet.notes)};
 }
 next.grid=resizeGrid(next.grid,profiles['4/4'],metric(state));
 return next;
}
function pick(index){
 load(variation(index));
}
function library(){
 $('count').textContent=saved.length;
 press($('browse'),tab===0);press($('ideas'),tab===1);
 const items=tab?saved:grooves,box=$('list');
 box.replaceChildren();
 if(!items.length)box.innerHTML='<p class="empty">Un rythme à retrouver plus tard ? Utilise <strong>Garder</strong> pour enregistrer son tempo, ses frappes et une note.</p>';
 items.forEach((g,i)=>{
  const btn=document.createElement('button');
  btn.className='groove';
  const current=tab?state.id===g.id:!state.id&&state.index===i;
  btn.setAttribute('aria-current',String(current));
  btn.innerHTML='<canvas class="stamp" aria-hidden="true"></canvas>'+'<span><strong></strong><small></small></span>'+(current?'<i class="bars"><b></b><b></b><b></b></i>':'')+'<em>'+g.bpm+'</em>';
  atlas.stamp(btn.firstChild,tab?g:variation(i));
  btn.querySelector('strong').textContent=g.name;
  btn.querySelector('small').textContent=tab?grooves[g.index].style:'';
  if(current&&!tab)btn.querySelector('em').textContent=state.bpm;
  btn.title=g.name+' · '+g.bpm+' BPM'+(!tab&&$('lock').checked?' au départ. Tempo actuel conservé.':'');
  if(!tab){atlas.hold(btn,()=>variation(i),()=>pick(i));box.append(btn);return}
  btn.onclick=()=>load(g);
  const grp=document.createElement('div'),menu=document.createElement('button');
  menu.className='icon';menu.innerHTML=icon('dots');menu.setAttribute('aria-label','Gérer '+g.name);
  menu.onclick=()=>manage(g);grp.className='group';grp.append(btn,menu);box.append(grp);
 });
}
function openShelf(){
 $('shelf').classList.add('shown');$('shade').hidden=false;
 document.querySelector('.work').inert=true;document.querySelector('header').inert=true;
 $('closeShelf').focus();
}
function closeShelf(){
 if(!$('shelf').classList.contains('shown'))return;
 $('shelf').classList.remove('shown');$('shade').hidden=true;
 document.querySelector('.work').inert=false;document.querySelector('header').inert=false;
 if(drawer.matches)$('play').focus({preventScroll:true});
}
function controls(){
 const activeTempo=document.querySelector('#list>.groove[aria-current="true"] em');
 if(activeTempo&&!tab)activeTempo.textContent=state.bpm;
 $('bpm').value=state.bpm;$('bpm').style.width=String(state.bpm).length+.22+'ch';
 $('less').disabled=state.bpm===50;$('more').disabled=state.bpm===170;
 $('speed').value=state.bpm;$('swing').value=state.swing;
 $('meter').value=state.meter;$('miniTime').textContent=state.meter+' · '+state.bpm+' BPM';
 syncDrums();
 fragments.sync();
 $('kit').selectedIndex=state.kit;$('swingValue').textContent=state.swing+' %';
 [$('speed'),$('swing'),$('gain')].forEach(paintRange);
 showHome();
}
function update(){
 $('name').textContent=state.name;$('name').title=state.name;
 $('style').textContent=grooves[state.index].style;
 $('tip').textContent=grooves[state.index].tip;
 $('memo').hidden=!state.note;$('memo').textContent=state.note;
 controls();library();score();drawGrid();tabView.draw();redrawDial();player.update();persist();
}
function renderEdit(){
 showHome();score();drawGrid();redrawDial();player.update();persist();
 const silent=isSilent();
 if(silent)notice('Toutes les pistes sont silencieuses.');
}
function drawGrid(){
 const grid=$('grid'),m=metric(state),parts=partsOf(state);
 page=Math.max(0,Math.min(page,parts.length-1));
 const part=parts[page],shown=m.groups.slice(part.first,part.end);
 grid.style.setProperty('--segments',shown.map(x=>x+'fr').join(' '));
 const focus=document.activeElement?.dataset;
 const step=focus?.step,track=focus?.row,voice=focus?.voice;
 function quads(render){
  return shown.map((count,g)=>'<div class="quad" style="grid-template-columns:repeat('+count+',minmax(0,1fr))">'+repeat(count,j=>render(part.bar*m.bar+m.cuts[part.first+g]+j))+'</div>').join('');
 }
 const numbers='<div class="line"><span></span>'+quads(j=>'<small data-col="'+j+'">'+(m.cuts.includes(j%m.bar)?m.cuts.indexOf(j%m.bar)+1:j%2?'·':'&amp;')+'</small>')+'</div>';
 grid.innerHTML=numbers+state.grid.map((lane,k)=>{
  const muted=state.mutes[k];
  const cells=quads(j=>{
   const v=lane[j];
   const name=labels[k]+', mesure '+(1+part.bar)+', pas '+(j%m.bar+1)+' · '+(v?levels[k][v-1]:'Silence');
   return `<button data-row="${k}" data-step="${j}" data-col="${j}" data-v="${v}" style="--width:${v*6}px" aria-label="${name}" title="${name}" aria-pressed="${v>0}"></button>`;
  });
  return `<div class="line ${muted?'muted':''}" style="--color:${inks[k]}"><button class="voice" data-voice="${k}" aria-label="${muted?'Rétablir':'Couper'} · ${labels[k]}" aria-pressed="${muted}">${icon(muted?'mute':'sound')}<span class="full">${labels[k]}</span><span class="abbr">${short[k]}</span></button>${cells}</div>`;
 }).join('');
 const pages=document.querySelector('.pages');
 pages.innerHTML='<span>Mesure</span>';
 parts.forEach(({bar,start,limit,first,end},i)=>{
  const el=document.createElement('button');el.id='m'+i;
  el.dataset.first=start;el.dataset.limit=limit;
  el.textContent=String(bar+1)+(parts.length===2?'':String.fromCharCode(97+i%(parts.length/2)));
  el.setAttribute('aria-label','Mesure '+(bar+1)+', groupe '+(first+1)+(end>first+1?' à '+end:''));
  press(el,page===i);el.onclick=()=>{page=i;drawGrid();$('m'+i).focus({preventScroll:true})};
  pages.append(el);
 });
 if(step!==undefined)grid.querySelector('[data-row="'+track+'"][data-step="'+step+'"]')?.focus({preventScroll:true});
 if(voice!==undefined)grid.querySelector('[data-voice="'+voice+'"]')?.focus({preventScroll:true});
 $('hint').textContent=narrow.matches?'Touche une case pour jouer ou effacer.':'Clique sur une case pour ajouter ou retirer une frappe.';
 lastStep=-2;
 if(!player.playing)paintPosition(0,-1);
}
function setBrush(v){
 brush=v;all('.brush button').forEach((el,i)=>press(el,i+1===v));
}
function tweak(key,value,record=true){
 if(!Number.isFinite(value)||value===state[key])return;
 if(record)remember();
 state[key]=value;controls();refreshNotes();persist();player.update();
}
function tempo(v,record=true){tweak('bpm',Math.max(50,Math.min(170,Math.round(v))),record)}
let taps=[],flash;
function tap(){
 const now=performance.now();
 if(taps.length&&now-taps.at(-1)>1600)taps=[];
 taps.push(now);taps=taps.slice(-6);
 if(taps.length>=3)tempo(60000*(taps.length-1)/(now-taps[0]));
 $('tap').classList.add('active');clearTimeout(flash);flash=setTimeout(()=>$('tap').classList.remove('active'),145);
}
function volume(){
 let value=Number($('gain').value);
 player.setVolume(value/100);paintRange($('gain'));
 $('speaker').innerHTML=icon(value?'sound':'mute');
 $('speaker').setAttribute('aria-label',value?'Couper le son':'Rétablir le son');
}
function listen(){
 closeShelf();openReference({stop:player.stop,play,playing:player.playing});
}
function bind(){
 iconize();
 initScene();initChords();initMeter();tabView.init();initStudio();fragments.init();
 $('play').onclick=toggle;
 $('next').onclick=()=>pick(state.index+1);$('prev').onclick=()=>pick(state.index-1);
 $('library').onclick=$('quick').onclick=openShelf;
 $('shade').onclick=$('closeShelf').onclick=closeShelf;
 $('browse').onclick=()=>{tab=0;library()};$('ideas').onclick=()=>{tab=1;library()};
 $('home').onclick=()=>{if(home){tab=home.id?1:0;load(home);notice('Point de départ retrouvé.')}};
 $('lock').onchange=()=>{
  library();persist();notice($('lock').checked?'Les grooves gardent le tempo actuel.':'Chaque groove retrouve son tempo.');
 };
 $('listen').onclick=$('track').onclick=listen;
 $('tap').onclick=tap;
 $('more').onclick=()=>tempo(state.bpm+1);$('less').onclick=()=>tempo(state.bpm-1);
 $('bpm').onfocus=()=>$('bpm').select();
 $('bpm').onchange=()=>{if($('bpm').value)tempo(Number($('bpm').value));controls()};
 $('bpm').onblur=controls;
 $('bpm').onkeydown=e=>{if(e.key==='Enter')$('bpm').blur()};
 $('kit').onchange=()=>tweak('kit',$('kit').selectedIndex);
 $('compare').onclick=compareKits;
 for(const id of ['swing','speed','drumVol']){
  let drag=false;const el=$(id);
  el.oninput=()=>{tweak(id==='speed'?'bpm':id,Number(el.value),!drag);drag=true};
  el.onchange=el.onblur=()=>drag=false;
 }
 let lastVolume=78;
 $('gain').oninput=()=>{volume();persist()};
 $('speaker').onclick=()=>{
  if(Number($('gain').value)){lastVolume=$('gain').value;$('gain').value=0}else $('gain').value=lastVolume;
  volume();persist();
 };
 $('undo').onclick=()=>{if(historySteps.length){state=historySteps.pop();update()}};
 $('reset').onclick=()=>{remember();state=clone(base);update()};
 all('.brush button').forEach((btn,i)=>btn.onclick=()=>setBrush(i+1));
 $('grid').onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  const {voice,row,step}=btn.dataset;
  remember();
  if(voice!==undefined)state.mutes[voice]=!state.mutes[voice];
  else {const lane=state.grid[row];lane[step]=lane[step]?0:brush}
  renderEdit();
 };
 $('grid').oncontextmenu=e=>{
  const cell=e.target.closest('[data-step]');if(!cell)return;
  e.preventDefault();remember();const {row,step}=cell.dataset;
  state.grid[row][step]=(state.grid[row][step]+1)%4;renderEdit();
 };
 narrow.onchange=()=>{page=0;drawGrid();tabView.draw()};
 drawer.onchange=closeShelf;
 $('save').onclick=saveIdea;$('closePanel').onclick=()=>$('panel').close();
 $('help').onclick=help;$('export').onclick=exportsPanel;
 window.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||atlas.previewing())return;
  if(e.key==='Escape'){if($('shelf').classList.contains('shown'))closeShelf();else if(!e.defaultPrevented)atlas.escape();return}
  if($('shelf').classList.contains('shown')||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,textarea,select'))return;
  if(e.code==='Space'&&(!e.target.matches('button')||e.target===$('play'))){e.preventDefault();if(!e.repeat)toggle()}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();pick(state.index+(e.key==='ArrowRight'?1:-1))}
 });
 atlas.init();setBrush(brush);volume();update();
 if(!disk)notice('Le navigateur ne permet pas de garder les idées après fermeture.');
}

;
// Positions proposées en accordage standard, de la corde grave à l’aiguë.
// Chaque forme mobile décrit les écarts de cases par rapport à la basse.
(() => {
  const x = null;
  const mi = {
    maj: [0,2,2,1,0,x], m: [0,2,2,0,0,x], sus4: [0,x,2,2,0,x],
    maj7: [0,x,1,1,0,x], m7: [0,x,0,0,0,x], '7': [0,x,0,1,0,x],
    '7sus4': [0,x,0,2,0,x], '6': [0,x,-1,1,0,x], m7b5: [0,x,0,0,-1,x],
    // Le pouce prend la basse. Les trois autres doigts pincent ré, sol et mi.
    // On omet la quinte pour faire ressortir la neuvième à l’aigu.
    m9: [0,x,0,0,x,2], maj9: [0,x,1,1,x,2], '9': [0,x,0,1,x,2]
  };
  const la = {
    maj: [x,0,2,2,2,x], m: [x,0,2,2,1,x], sus4: [x,0,2,2,3,x],
    maj7: [x,0,2,1,2,x], m7: [x,0,2,0,1,x], '7': [x,0,2,0,2,x],
    '7sus4': [x,0,2,0,3,x], '6': [x,0,2,2,2,2], m7b5: [x,0,1,0,1,x],
    m9: [x,0,-2,0,0,x], maj9: [x,0,-1,1,0,x], '9': [x,0,-1,0,0,x]
  };
  // Quelques positions ouvertes. Les formes de neuvième qui passeraient
  // derrière le sillet sur la corde de la sont reprises sur le mi grave.
  const ouvertes = {
    0: {maj: 'x32010', maj7: 'x32000', '6': 'x322x3', sus4: 'x3301x'},
    2: {maj: 'xx0232', m: 'xx0231', sus4: 'xx0233', '6': 'xx0202',
        maj7: 'xx0222', m7: 'xx0211', '7': 'xx0212', '7sus4': 'xx0213', m7b5: 'xx0111'},
    4: {'6': '02212x', m7b5: '0100xx'},
    7: {maj: '3x0003', maj7: '3x0002', '7': '3x0001', '6': '3x0000',
        sus4: '3x0013', '7sus4': '3x0011'}
  };
  function fingering(root, quality) {
    if (!Number.isInteger(root) || root < 0 || root > 11 || !Object.hasOwn(mi, quality))
      throw new RangeError('Accord inconnu');
    const shape = ouvertes[root]?.[quality];
    if (shape) return Array.from(shape, s => s === 'x' ? -1 : Number(s));
    const a = (root + 3) % 12;
    const useA = a <= 6 && la[quality].every(n => n === x || a + n >= 0);
    const fret = useA ? a : (root + 8) % 12;
    return (useA ? la : mi)[quality].map(n => n === x ? -1 : fret + n);
  }

  function diagram(root, quality) {
    const frets = fingering(root, quality);
    const first = Math.max(...frets) <= 4 ? 1 : Math.min(...frets.filter(f => f > 0));
    const label = frets.map(f => f < 0 ? 'muette' : f === 0 ? 'à vide' : 'case ' + f).join(', ');
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 156 156" role="img" aria-label="Du grave à l’aigu, ${label}" fill="none" stroke="currentColor" stroke-linecap="round">`];
    // Quatre cases. Le sillet épais et le numéro de départ s’excluent.
    if (first > 1)
      out.push(`<text x="13" y="52" text-anchor="middle" font-size="17" font-weight="600" stroke="none" fill="currentColor">${first}</text>`);
    for (let i = 0; i <= 4; i++) {
      const nut = !i && first === 1;
      out.push(`<path d="M31 ${32+28*i}h110" stroke-width="${nut ? 5 : 1.6}" opacity="${nut ? 1 : .6}"/>`);
    }
    frets.forEach((f, i) => {
      const cx = 31 + 22*i;
      out.push(`<path d="M${cx} 32v112" stroke-width="${2.5 - .25*i}" opacity=".72"/>`);
      if (f < 0)
        out.push(`<path d="M${cx-5} 10l10 10m0 -10l-10 10" stroke-width="2.6"/>`);
      else if (f === 0)
        out.push(`<circle cx="${cx}" cy="15" r="5.6" stroke-width="2.4"/>`);
      else
        out.push(`<circle cx="${cx}" cy="${46+28*(f-first)}" r="8.6" stroke="none" fill="#ea6546"/>`);
    });
    return out.join('') + '</svg>';
  }
  globalThis.fingering = fingering;
  globalThis.diagram = diagram;
})();

;
// Encre et papier. Le mouvement est assis sur l’horloge de la boucle, même au changement de tempo.
const turn=Math.PI*2;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let motion=!reduced.matches,theme=0,stamp=0,previousPhase=0,rounds=0,layout=null;
const posters=['Nacre','Soleil','Marée','Spirale','Relief'];
const palettes=[
 ['#ff724b','#ffca62','#e997bc','#7dcbb7','#fff2c4'],
 ['#fac43d','#ff6640','#ffc5cd','#77cbca','#fdf4dd'],
 ['#65c9c1','#ffe9b8','#438fca','#fd8052','#ffe29e'],
 ['#b2a1e5','#f38051','#e8859e','#7997d5','#ffffe0'],
 ['#ffc452','#ff9163','#b7a1ee','#e26863','#fff6c1'],
 ['#70c8ac','#ffd074','#ef6143','#7ab7c8','#f4e3b2'],
 ['#fea078','#81c9e6','#ffc558','#eb658b','#feefdf'],
 ['#fc7945','#878ee3','#ebc35c','#ffabb3','#f7f1cf']
];
function paper(){
 const tile=document.createElement('canvas'),n=192;
 tile.width=tile.height=n;
 const ctx=tile.getContext('2d'),img=ctx.createImageData(n,n);
 let seed=76201;
 const r=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(let i=0;i<n*n;i++){
  const p=4*i,v=r()<.5?0:255;
  img.data[p]=img.data[p+1]=img.data[p+2]=v;
  img.data[p+3]=r()<.008?218:(r()+r())*64;
 }
 ctx.putImageData(img,0,0);
 document.documentElement.style.setProperty('--grain','url('+tile.toDataURL()+')');
}
function sizeCanvas(){
 const full=$('stage').open;
 const can=$(full?'poster':'ink');
 const box=can.getBoundingClientRect();
 const maxRes=full&&theme===0?1620:1920;
 const scale=Math.min(2,devicePixelRatio||1,maxRes/Math.max(1,box.width,box.height));
 if(!box.width||!box.height){layout=null;return}
 can.width=Math.round(box.width*scale);can.height=Math.round(box.height*scale);
 layout={can,full,ctx:can.getContext('2d'),w:can.width,h:can.height};
 illustrate(previousPhase,player.playing?lastStep:-1,true);
}
// Nacre. Les voiles tournent autour d'un espace sombre réservé à l'accord.
// Les nervures suivent les mêmes sections mobiles, projetées suivant leur
// profondeur. On ne calcule la torsion qu'une fois par section.
function prepareNacre(w,h){
 const s=Math.min(w,h),small=s<820,sections=small?31:38;
 const cx=w*.5,cy=h*.465,rx=w*.5,ry=h*.5;
 const irisX=Math.max(w*.158,s*.279),irisY=Math.max(h*.116,s*.169);
 let seed=903;
 function random(){seed=Math.imul(seed,1664525)+1013904223>>>0;return seed/4294967296}
 function sheet(width,height){
  const c=document.createElement('canvas');c.width=width;c.height=height;
  return c.getContext('2d');
 }
 function bloom(ctx,x,y,r,color){
  const shade=ctx.createRadialGradient(x,y,0,x,y,r);
  shade.addColorStop(0,color);shade.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=shade;ctx.fillRect(x-r,y-r,2*r,2*r);
 }
 const sea=sheet(w,h);
 sea.fillStyle='#050924';sea.fillRect(0,0,w,h);
 bloom(sea,.12*w,.22*h,s*.75,'#134a7e9c');
 bloom(sea,.87*w,.36*h,s*.66,'#6119538b');
 bloom(sea,.66*w,.93*h,s*.56,'#01626ba5');
 bloom(sea,.16*w,.78*h,s*.64,'#53215f86');
 bloom(sea,cx,cy,s*.51,'#020619fa');
 // Une poussière en profondeur. Les halos mobiles sont des vignettes
 // prépeintes, sans filtre de flou sur le canevas à chaque image.
 const colors=['#ffc082','#8bfff6','#d294ff','#6b9fff'];
 const glints=colors.map(color=>{
  const dot=sheet(64,64);
  bloom(dot,32,32,32,color+'48');bloom(dot,32,32,15,color+'8d');
  bloom(dot,32,32,6,'#fffadaec');
  return dot.canvas;
 });
 for(let i=0;i<720;i++){
  const x=w*random(),y=h*random(),r=s*(.00032+.00187*random()**3);
  sea.globalAlpha=.16+.55*random();sea.fillStyle=colors[i%4];
  sea.beginPath();sea.arc(x,y,r,0,turn);sea.fill();
 }
 const pollen=Array.from({length:small?48:85},(_,i)=>({
  x:w*random(),y:h*random(),phase:turn*random(),depth:random(),ink:glints[i%4]
 }));
 const hues=[
  ['#9562ff','#42ffd1','#14c4ff','#6240f3'],
  ['#db4bcc','#f692ff','#9158ff','#126ad5'],
  ['#1ddcbf','#89faff','#387eff','#7446db'],
  ['#e44d7e','#ff9848','#f52e3e','#6622ba'],
  ['#404df9','#54ffd4','#00a4c0','#005b92']
 ];
 const veils=hues.map((ink,i)=>{
  const count=(small?32:44)+[4,-5,2,7,-4][i];
  const strands=[];
  for(let j=0;j<=count;j++){
   const q=j/count;
   // La courbure de la membrane rapproche ses fils le long des arêtes.
   const edge=j===0||j===count,angle=(q-.5)*Math.PI;
   const a=Math.sin(angle),b=Math.cos(angle);
   strands.push({a,b,k:a*b,weight:.35+random()**2,edge,phase:random()});
  }
  return {ink,strands};
 });
 return {cx,cy,rx,ry,s,irisX,irisY,glints,pollen,veils,sections,
  bed:sea.canvas,levels:new Float32Array(7),slices:new Float32Array(8*(sections+1)),
  x:new Float32Array(sections+1),y:new Float32Array(sections+1),
  time:0,last:0,idle:0};
}
function nacre(frame,ms,pulse,phase,live,bendX,bendY){
 const {ctx:g,w,h}=frame;
 const bed=frame.nacre??(frame.nacre=prepareNacre(w,h));
 const {cx,cy,rx,ry,s,irisX,irisY,glints,pollen,veils,levels,sections:n,slices,x,y}=bed;
 const {sin,cos}=Math;
 const dt=bed.last?Math.min(.1,(ms-bed.last)/1000):0;
 bed.last=ms;
 if(motion)bed.time+=dt*(live?state.bpm*turn/480:.39);
 const t=bed.time;
 for(let i=0;i<levels.length;i++){
  const amount=Math.min(1,pulse[i]);
  // L'attaque allume la matière, l'extinction en prolonge le geste.
  levels[i]+=(amount-levels[i])*(amount>levels[i]?.76:1-Math.exp(-dt*9));
 }
 const [kick,snare,hat,perc,bass,chord,melody]=levels;
 const breath=.019*sin(t*.71)+.029*kick+.045*bass;
 const drift=.15*sin(t*.19)+t*.048;
 g.save();g.drawImage(bed.bed,0,0);
 g.globalCompositeOperation='lighter';
 function pearl(xx,yy,r,ink,alpha){
  g.globalAlpha=Math.min(1,alpha);
  g.drawImage(ink,xx-r,yy-r,2*r,2*r);
 }
 for(const p of pollen){
  const r=s*(.004+.028*p.depth**3);
  const xx=p.x+s*(.043*sin(t*.29+p.phase)+.023*sin(p.y*.008+t*.5));
  const yy=(p.y+h-(t*s*(.011+.025*p.depth))%h)%h;
  pearl(xx,yy,r,p.ink,.22+.14*sin(t*.75+p.phase)+.18*hat);
 }
 g.translate(cx,cy);g.lineCap='round';g.lineJoin='round';
 function trace(head){
  const base=Math.floor(head),mix=head-base;
  g.beginPath();g.moveTo(x[base]*(1-mix)+x[base+1]*mix,y[base]*(1-mix)+y[base+1]*mix);
  for(let j=base+1;j<n;j++)g.quadraticCurveTo(x[j],y[j],(x[j]+x[j+1])*.5,(y[j]+y[j+1])*.5);
  g.lineTo(x[n],y[n]);
 }
 for(let i=0;i<veils.length;i++){
  const {ink,strands}=veils[i];
  const angle=[-.64,.79,2.1,3.18,4.46][i]+drift+.12*sin(t*.44+i*4.28);
  const energy=levels[[4,5,0,6,1][i]];
  const sweep=2.28+.31*cos(i*2.35+t*.32)+.12*chord;
  const curl=.41+.30*cos(i+t*.27);
  const sway=t*.57+i*1.93,spin=t*.48+i*2.71;
  for(let j=0;j<=n;j++){
   const u=j/n*(.62+.38*j/n),d=j*8,fold=sin(Math.PI*u);
   const a=angle+sweep*u-curl*Math.exp(-u*12)+fold*(.34*sin(6.6*u+sway)+.14*cos(11*u-spin)+.082*snare);
   const c=cos(a),v=sin(a);
   const reach=.046+u*(.25+u*.91)+breath+.055*cos(8*u-spin)*fold;
   const roll=spin+8.35*u+.81*cos(sway-5*u)+.36*energy;
   const span=(.018+.61*fold)*(.94+.19*sin(7*u+sway)+.11*chord);
   const depth=Math.min(reach*.74,span*.59),torsion=cos(roll),slope=sin(roll);
   const bias=.26*fold*cos(spin+11*u);
   slices[d]=(irisX+rx*reach)*c+s*.033*bendX*fold;
   slices[d+1]=(irisY+ry*reach)*v+s*.035*bendY*fold;
   slices[d+2]=rx*(depth*c*torsion-span*v*slope);
   slices[d+3]=ry*(depth*v*torsion+span*c*slope);
   slices[d+4]=rx*(depth*c*slope+span*v*torsion)*.71;
   slices[d+5]=ry*(depth*v*slope-span*c*torsion)*.71;
   slices[d+6]=-rx*v*bias;
   slices[d+7]=ry*c*bias;
  }
  const dye=g.createLinearGradient(slices[0],slices[1],slices[8*n],slices[8*n+1]);
  dye.addColorStop(0,ink[0]);dye.addColorStop(.24,ink[1]);dye.addColorStop(.56,ink[2]);dye.addColorStop(1,ink[3]);
  for(let index=0;index<strands.length;index++){
   const {a,b,k,weight,edge,phase:seed}=strands[index];
   for(let j=0;j<=n;j++){
    const d=j*8;
    x[j]=slices[d]+a*slices[d+2]+b*slices[d+4]+k*slices[d+6];
    y[j]=slices[d+1]+a*slices[d+3]+b*slices[d+5]+k*slices[d+7];
   }
   trace(n*(.125*a*a+.036*seed));
   g.strokeStyle=dye;
   if(index%5===1){
    g.globalAlpha=.074+.024*energy;g.lineWidth=.046*s;g.stroke();
   }
   g.globalAlpha=Math.min(.92,(edge?.74:.18+.38*weight)+.1*energy);
   g.lineWidth=Math.max(.56,s*(edge?.0021:.00097+.0022*weight));g.stroke();
   if(index%3===0||edge){
    const u=(seed+t*(.078+.029*weight))%1;
    const j=Math.floor(n*u),q=n*u-j;
    const xx=x[j]*(1-q)+x[j+1]*q,yy=y[j]*(1-q)+y[j+1]*q;
    const flare=sin(Math.PI*u)*(.61+weight*.28+.64*hat+.47*melody);
    pearl(xx,yy,s*(.006+.012*weight+.007*perc),glints[(index+i)%4],flare);
   }
  }
 }
 // Une perle chaude suit le tour de la boucle, sans contour imposé au texte.
 if(live){
  for(let i=0;i<19;i++){
   const a=turn*(phase-.25)-i*.026;
   const offset=.03*sin(a*3+drift)*s;
   const xx=(irisX+offset)*cos(a),yy=(irisY+offset)*sin(a);
   pearl(xx,yy,s*(i===0?.025+.012*kick:.012-i*.00042),glints[0],.97-i*.046);
  }
 }
 g.restore();
 // À l'arrêt, seule la scène ouverte respire. En lecture, l'horloge du
 // transport reprend la main. Aucun réveil si le mouvement a été réduit.
 if(!live&&motion&&!bed.idle&&!player.playing){
  bed.idle=requestAnimationFrame(function float(now){
   bed.idle=0;
   if(layout!==frame||player.playing||!motion||!$('stage').open)return;
   if(now-bed.last<48){bed.idle=requestAnimationFrame(float);return}
   illustrate(0,-1,true);
  });
 }
}
// Une case par noire, reconstruite seulement quand la partition change.
// Les notes peuvent être légèrement anticipées par rapport à la grille.
let sceneIndex=null,sceneStep=0;
function indexForScene(notes){
 if(sceneIndex?.source===notes)return sceneIndex;
 const {beats}=form(state);
 const bins=Array.from({length:beats},()=>[]);
 for(const note of notes){
  const bucket=(Math.floor(note.at)%beats+beats)%beats;
  bins[bucket].push(note);
 }
 return sceneIndex={source:notes,beats,bins};
}
function illustrate(phase,slot,force=false,songStep=sceneStep){
 sceneStep=slot<0?0:songStep;
 if(!layout)return;
 if(slot<0){rounds=0;previousPhase=0}
 else if(previousPhase-phase>.65)rounds++;
 previousPhase=phase;
 const ms=performance.now();
 if(!force&&slot>=0&&(!motion||ms-stamp<22))return;
 stamp=ms;
 const {ctx:g,w,h,full}=layout;
 const live=motion&&slot>=0;
 const {steps,beats}=metric(state);
 const t=live?(rounds+phase)*turn*beats/8:0,tm=phase*beats,bpm=state.bpm;
 const cols=palettes[state.index];
 const pulse=[0,0,0,0,0,0,0];
 let driftX=0,driftY=0;
 if(live){
  pulse[6]=fragments.energy(phase,songStep);
  for(let k=0;k<4;k++){
   if(state.mutes[k])continue;
   for(let j=0;j<steps;j++){
    const v=state.grid[k][j];if(!v)continue;
    const age=((tm-(j+(j%2?(state.swing-50)/50:0))/4+beats)%beats)*60/bpm;
    pulse[k]=Math.max(pulse[k],(state.drumVol??100)/100*(v/3)*Math.exp(-age*[6.5,9,16,11][k]));
   }
  }
  const {beats:length,bins}=indexForScene(liveNotes);
  const at=(Math.floor(songStep/steps)*beats+tm)%length;
  // Après 2,5 s l'enveloppe visuelle est sous 0,05 %. Ne parcourir que
  // les attaques récentes, en tenant compte du raccord de fin de forme.
  const recent=Math.min(length,1+Math.ceil(2.5*bpm/60));
  for(let i=0;i<recent;i++){
   for(const note of bins[(Math.floor(at)-i+length)%length]){
    if(resting&&note.part==='keys')continue;
    const age=((at-note.at+length)%length)*60/bpm;
    if(age>2.5)continue;
    const key=note.part==='bass'?4:note.part==='tab'?6:5;
    const level=key===4?state.harmony.bassVol:key===5?state.harmony.keyVol:state.tab.vol;
    const energy=level/90*note.vel/85*Math.exp(-age*3.1)*(1-Math.exp(-age*55));
    pulse[key]=Math.max(pulse[key],energy);
    if(key===6){
     const a=turn*(note.note%12)/12;
     driftX+=energy*Math.cos(a);
     driftY+=energy*Math.sin(a);
    }
   }
  }
 }
 const [kick,snare,hat,perc,bass,chord,melody]=pulse;
 if(full&&theme===0){nacre(layout,ms,pulse,phase,live,Math.tanh(driftX),Math.tanh(driftY));return}
 const cx=w/2,cy=h*(full?.465:.5),size=Math.min(w,h);
 const outer=Math.hypot(w*.53,h*.55);
 const radius=full?Math.min(size*.31,w*.29):size*.39;
 function ring(r,color,width){
  g.beginPath();g.arc(0,0,r,0,turn);
  if(width){g.lineWidth=width;g.strokeStyle=color;g.stroke()}else{g.fillStyle=color;g.fill()}
 }
 g.clearRect(0,0,w,h);g.save();g.translate(cx,cy);
 g.fillStyle='#182637';g.fillRect(-cx,-cy,w,h);
 if(!full||theme===1){
  // Fleurs de formes découpées. Les corolles respirent séparément.
  const draws=full?4:2;
  for(let layer=0;layer<draws;layer++){
   g.save();
   const n=[24,17,20,13][layer];
   const dist=full?[outer*1.23,outer*.84,radius*1.82,radius*1.32][layer]:[outer*1.16,radius*1.51][layer];
   g.rotate((layer%2?1:-1)*t*(layer+1)*.025+.26+layer*.22+state.index*.07);
   for(let j=0;j<n;j++){
    const v=t+j*1.78+layer*2.7;
    const k=layer%2?snare:kick;
    const length=dist*(.92+.094*Math.sin(v)+.08*k+.08*chord*Math.sin(j));
    const dx=length/n*(2.5+.55*Math.cos(j+t)+.38*bass);
    const bend=.8*Math.sin(v*.78+j)+.75*k+.6*melody*Math.sin(j);
    g.beginPath();g.moveTo(-dx*.32,radius*.45);
    g.bezierCurveTo(-dx*1.32, length*.6,(-1+bend)*dx,length,dx*bend,length);
    g.bezierCurveTo((1.13+bend)*dx,length,1.35*dx,length*.69,dx*.32,radius*.45);
    g.closePath();g.fillStyle=cols[(j%5===0?3:(j+layer)%3)];g.fill();
    g.beginPath();g.moveTo(0,radius*.55);g.quadraticCurveTo(dx*.4,length*.7,dx*bend,length*.96);
    g.strokeStyle='#192439';g.lineWidth=Math.max(2,size*.007);g.stroke();
    if(layer>0){
     g.beginPath();g.arc(dx*bend,length*.895,size*(.005+.004*hat),0,turn);g.fillStyle=cols[4];g.fill();
    }
    g.rotate(turn/n);
   }
   g.restore();
  }
  if(full)ring(radius*1.045,cols[4]);
 }else if(theme===2){
  // Bandes sérigraphiées, l’amplitude suit les graves, le trait les aigus.
  for(let j=-13;j<=13;j++){
   const off=j+h*.0002;
   g.beginPath();
   for(let i=0;i<=120;i++){
    const x=(i/120-.5)*w;
    const y=off*h/22+Math.sin(x/w*8+off*.18+t*.53)*h*(.09+.035*bass)+
     Math.sin(x/w*14+t*1.1+off*.22)*h*(.026+.036*chord)+
     Math.sin(x/w*26-t*1.8)*h*.014*(.8+kick+melody);
    if(i)g.lineTo(x,y);else g.moveTo(x,y);
   }
   g.strokeStyle=cols[Math.abs(j+15)%5];g.lineWidth=h/22*(j%3===0?.8:.26+hat*.12);
   g.stroke();
  }
 }else if(theme===3){
  // Disques en spirale, chaque anneau a sa propre période.
  for(let i=22;i>=0;i--){
   const r=radius*.82+(outer-radius*.85)*i/22;
   g.save();g.rotate(i*.275+t*.46);g.translate(Math.sin(t+i*.4)*r*.13,0);
   const count=21+3*i;
   for(let j=0;j<count;j++){
    const f=.64+.3*Math.sin(j*.52+i-t*2)+pulse[i%7]*.42;
    g.fillStyle=cols[(i+Math.floor(j/6))%5];
    g.beginPath();g.ellipse(0,-r,Math.min(r*2.55/count,size*.017)*f,size*.023*f*(1+perc*.33),.4,0,turn);g.fill();
    g.rotate(turn/count);
   }
   g.restore();
  }
 }else{
  // Relief. Les touches de la tablature déplacent l’axe des courbes selon
  // leur classe de hauteur. Les graves étendent la nappe et les cymbales
  // ouvrent de fines lignes claires entre les passages d’encre épais.
  const spread=size*.066, dotX=Math.tanh(driftX),dotY=Math.tanh(driftY);
  const n=24,points=new Float32Array(n*2);
  const bands=[cols[3],cols[0],cols[1],cols[2],cols[4],cols[0],cols[3]];
  const ca=Math.cos(t*.32),sa=Math.sin(t*.32);
  g.lineJoin='round';
  for(let j=41;j>=0;j--){
   const u=j/41,swell=u*(1-.38*u),d=t*.36+u*5.7;
   const rw=radius*.90+u*(w*.88-radius*.63);
   const rh=radius*.91+u*(h*.87-radius*.64);
   const centerX=spread*(1.9*Math.sin(d)+dotX)*swell;
   const centerY=spread*(1.7*Math.cos(d*.78)+dotY)*swell;
   const tension=swell*(.25+.06*bass),sweep=t*.073+u*1.56;
   for(let i=0;i<n;i++){
    const a=i*turn/n+sweep, x=Math.cos(a),y=Math.sin(a);
    const lift=swell*(.38+.22*chord)*Math.sin(2*a-u*5.4+t*.15);
    const r=1+lift+tension*Math.cos(a*4+u*3.1-t*.27)+
     .082*Math.sin(a*7+d)+.042*kick+.057*melody*(dotX*x+dotY*y);
    points[i*2]=centerX+rw*x*r+spread*(sa*y+snare*.155)*u;
    points[i*2+1]=centerY+rh*y*r+spread*(ca*x+perc*.18)*u;
   }
   g.beginPath();
   g.moveTo((points[0]+points[2*n-2])*.5,(points[1]+points[2*n-1])*.5);
   for(let i=0;i<n;i++){
    const k=2*i,next=2*((i+1)%n);
    g.quadraticCurveTo(points[k],points[k+1],(points[k]+points[next])*.5,(points[k+1]+points[next+1])*.5);
   }
   g.closePath();
   const stripe=j%7,color=bands[Math.floor(j/7)];
   g.fillStyle=stripe===0?color:'#142336';
   g.fill();
   g.strokeStyle=stripe===1?cols[4]:color;
   g.lineWidth=Math.max(1.3,size*(stripe===0?.014+kick*.002:stripe===4?.006:.002+.0013*hat));
   g.stroke();
   if(stripe===3){
    const k=(j*2%n)*2;
    g.beginPath();
    g.arc(points[k],points[k+1],size*(.009+.004*perc+.006*melody),0,turn);
    g.fillStyle=cols[4];g.fill();
   }
  }
 }
 if(full){
  ring(radius*(1+.04*kick+.033*bass),'#142034');
  for(let k=0;k<8;k++)ring(radius*(.79+k*.024),'#f8eaca37',Math.max(1,size*.0011));
  if(live){
   g.beginPath();g.arc(0,0,radius*.936,-Math.PI/2,phase*turn-Math.PI/2);
   g.strokeStyle=cols[1];g.lineWidth=size*.007;g.stroke();
  }
 }
 g.restore();
}
function stageButton(on){
 $('stagePlay').innerHTML=icon(on?'stop':'play');
 $('stagePlay').setAttribute('aria-label',on?'Arrêter':'Jouer');
 $('stage').classList.remove('hushed');
}
// Le document porte le plein écran. Les boîtes de dialogue restent accessibles
// au-dessus et le même transport continue à fonctionner dans les deux vues.
function bindFullscreen(){
 const page=document.documentElement,stage=$('stage'),controls=[$('full'),$('stageFull')];
 const native=()=>document.fullscreenElement||document.webkitFullscreenElement;
 const active=()=>Boolean(native()||page.classList.contains('windowOnly'));
 const status=document.createElement('p');
 status.id='screenNote';status.setAttribute('role','status');
 stage.append(status);
 let fromStage=false,wait=false,sleepTimer,statusTimer;
 function wake(){
  clearTimeout(sleepTimer);
  stage.classList.remove('hushed');
  if(active()&&stage.open&&player.playing){
   sleepTimer=setTimeout(()=>{
    if(active()&&stage.open&&player.playing)stage.classList.add('hushed');
   },3400);
  }
 }
 function updateScreen(){
  const isFull=active();
  if(!isFull)fromStage=false;
  for(const btn of controls){
   const label=page.classList.contains('windowOnly')?'Quitter la vue agrandie':isFull?'Quitter le plein écran':'Plein écran';
   btn.setAttribute('aria-pressed',String(isFull));
   btn.setAttribute('aria-label',label);
   btn.title=label;
   btn.innerHTML=icon(isFull?'shrink':'expand');
  }
  if(!isFull)status.textContent='';
  wake();
  requestAnimationFrame(sizeCanvas);
 }
 function fallback(){
  page.classList.add('windowOnly');
  const msg='Plein écran indisponible ici. La vue occupe la fenêtre.';
  if(stage.open){
   status.textContent=msg;
   clearTimeout(statusTimer);
   statusTimer=setTimeout(()=>status.textContent='',3600);
  }else notice(msg);
 }
 async function leave(){
  page.classList.remove('windowOnly');
  if(native()){
   try{await (document.exitFullscreen||document.webkitExitFullscreen).call(document)}
   catch{if(native())notice('Appuie sur Échap pour quitter le plein écran.')}
  }
  updateScreen();
 }
 async function switchScreen(){
  if(wait)return;
  wait=true;
  try{
   if(active()){await leave();return}
   fromStage=stage.open;
   try{
    if(page.requestFullscreen)await page.requestFullscreen({navigationUI:'hide'});
    else if(page.webkitRequestFullscreen)await page.webkitRequestFullscreen();
    else fallback();
   }catch{fallback()}
   if(fromStage&&!stage.open)await leave();
   else updateScreen();
  }finally{wait=false}
 }
 for(const btn of controls)btn.onclick=switchScreen;
 for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,updateScreen);
 for(const event of ['pointermove','pointerdown','keydown','focusin'])stage.addEventListener(event,wake,{passive:true});
 stage.addEventListener('click',()=>requestAnimationFrame(wake));
 stage.addEventListener('cancel',e=>{
  if(active()){e.preventDefault();leave()}
 });
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&page.classList.contains('windowOnly')&&!document.querySelector('dialog[open]:not(#stage)')){
   e.preventDefault();leave();
  }
 },true);
 stage.addEventListener('close',()=>{
  wake();status.textContent='';
  if(fromStage&&active())leave();
 });
 updateScreen();
}
function initScene(){
 paper();stageButton(false);bindFullscreen();
 function nameTheme(){
  $('theme').textContent=posters[theme];
  $('stage').dataset.motif=posters[theme];
 }
 nameTheme();
 $('theatre').onclick=()=>{$('stage').showModal();sizeCanvas();$('stagePlay').focus()};
 $('leave').onclick=()=>$('stage').close();
 $('stage').onclose=sizeCanvas;
 $('stagePlay').onclick=toggle;
 $('stageNext').onclick=()=>pick(state.index+1);
 $('stagePrev').onclick=()=>pick(state.index-1);
 $('theme').onclick=()=>{theme=(theme+1)%posters.length;nameTheme();sizeCanvas()};
 $('stage').onkeydown=e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();pick(state.index+(e.key==='ArrowRight'?1:-1))}
 };
 reduced.onchange=()=>{motion=!reduced.matches;sizeCanvas()};
 new ResizeObserver(sizeCanvas).observe($('ink'));
 window.addEventListener('resize',sizeCanvas);
 sizeCanvas();
}

;
const symbols=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const notesFR=['do','ré♭','ré','mi♭','mi','fa','sol♭','sol','la♭','la','si♭','si'];
const suffix={maj:'',m:'m',maj7:'maj7',m7:'m7',7:'7',6:'6',m9:'m9',maj9:'maj9',9:'9',m7b5:'m7♭5',sus4:'sus4','7sus4':'7sus4'};
const qNames={maj:'Majeur',m:'Mineur',maj7:'Septième majeure',m7:'Mineur 7',7:'Septième',6:'Sixte',m9:'Mineur 9',maj9:'Neuvième majeure',9:'Neuvième',m7b5:'Demi-diminué',sus4:'Quarte suspendue','7sus4':'Septième suspendue'};
const pitch=(n)=>((n%12)+12)%12;
function names(){
 const {root,chords}=state.harmony;
 return chords.map(([d,q])=>symbols[pitch(root+d)]+suffix[q]);
}
function isSilent(){
 if(fragments.audible())return false;
 const h=state.harmony;
 return !(!h.rests.every(Boolean)&&(h.bass&&h.bassVol||h.keys&&h.keyVol)||state.tab.on&&state.tab.vol&&state.tab.notes.length)&&
 (!state.drumVol||state.grid.every((row,i)=>state.mutes[i]||!row.some(Boolean)));
}
const timbres=['Piano','Stage FM','Orgue','Guitare'];
let fingers=true,activeSlot=-1,liveNotes=[];
function refreshNotes(){
 liveNotes=Band.events(state);
 $('playingTitle').textContent=state.name+'  /  '+state.bpm+' BPM · '+state.meter;
}
function showCard(i){
 const el=$('score').children[i],box=$('score');if(!el||!box.clientWidth)return;
 const left=el.offsetLeft,right=left+el.offsetWidth;
 if(left<box.scrollLeft||right>box.scrollLeft+box.clientWidth)box.scrollLeft=Math.max(0,left-(i%4)*(el.offsetWidth+parseFloat(getComputedStyle(box).columnGap))-4);
}
function followChords(pos){
 const slot=atSlot(state,pos),m=metric(state),h=state.harmony;
 const visible=h.keys||h.bass;
 if(slot!==activeSlot){
  activeSlot=slot;
  all('#score .card').forEach((el,i)=>el.classList.toggle('now',i===slot));
  all('#score .slot').forEach((el,i)=>el.classList.toggle('playing',i===slot));
  all('#chartMap button').forEach((el,i)=>el.classList.toggle('now',i===slot));
  if(slot>=0&&!$('panel').open)showCard(slot);
  const n=names().map((name,i)=>h.rests[i]?'—':name),j=Math.max(0,slot);
  const start=Math.floor(j/4)*4;
  $('stageNames').innerHTML=visible?n.slice(start,start+4).map((x,i)=>'<span class="'+(start+i===slot?'now':'')+'">'+x+'</span>').join(''):'';
  $('stageText').textContent=visible?(pos>=0&&slot<0?'—':n[j]):state.name;
  $('miniName').textContent=$('stageText').textContent;
 }
 const beat=m.cuts.findIndex(x=>x>pos%m.bar)-1;
 all('#stagePulse b').forEach((el,i)=>el.classList.toggle('on',pos>=0&&i===beat));
 if(h.feel===7)all('#skank b').forEach(el=>el.classList.toggle('hit',pos>=0&&pos%m.bar===+el.dataset.pos));
 const bars=form(state).bars;
 $('chartCount').textContent=h.chords.length+(h.chords.length===1?' accord':' accords')+' · '+(pos>=0?'M. '+(1+Math.floor(pos/m.bar))+' / '+bars:bars+' mesures');
}
function commitChords(h,index){
 if(!isHarmony(h)||form({...state,harmony:h}).bars>16)return false;
 revise(t=>Object.assign(t,h));
 showCard(index);
 return true;
}
function score(){
 const h=state.harmony;
 refreshNotes();
 const n=names();
 press($('keys'),h.keys);press($('bass'),h.bass);press($('fingers'),fingers);
 const m=metric(state);
 $('stagePulse').innerHTML=repeat(m.groups.length,()=>'<b></b>');
 $('tone').selectedIndex=h.tone;$('relay').value=state.relay;relayLight(resting,true);
 $('feel').selectedIndex=h.feel;
 const f=form(state);
 $('copyGrid').disabled=h.chords.length>16||f.slots.at(-1)>m.bar*8;
 $('addChord').disabled=h.chords.length>=32||f.slots.at(-1)>=m.bar*16;
 const preset=h.durations.every(d=>d==='half')&&!h.rests.some(Boolean)?progressions.findIndex(p=>!changed(h.chords,p.chords)):-1;
 $('skank').hidden=h.feel!==7;
 if(h.feel===7)$('skank').innerHTML=m.groups.map((g,i)=>'<b data-pos="'+m.cuts[i]+'">'+(i+1)+'</b><b data-pos="'+(m.cuts[i]+g/2)+'">et</b>').join('');
 $('chartMap').hidden=h.chords.length<=4&&f.cycles===1;
 $('chartMap').innerHTML=h.chords.map((_,i)=>'<button data-cue="'+i+'" style="flex:'+ (f.slots[i+1]-f.slots[i])+'" title="Voir '+n[i]+'" aria-label="Aller à l’accord '+(i+1)+'">'+(h.rests[i]?'—':n[i])+'</button>').join('');
 if(f.chordSteps>f.slots.at(-1))$('chartMap').innerHTML+='<i style="flex:'+(f.chordSteps-f.slots.at(-1))+'" title="Fin libre">…</i>';
 $('prog').value=String(preset);
 $('score').innerHTML=h.chords.map(([d,q],i)=>{
  const root=pitch(h.root+d);
  const frets=fingering(root,q).map(f=>f<0?'x':f).join(' ');
  const first=f.slots[i],bar=Math.floor(first/m.bar)+1;
  const cue='M'+bar+' · '+({half:'½',bar:'1',beat:'♩'})[h.durations[i]];
  return '<div class="slot'+(h.rests[i]?' silent':'')+'"><button class="card" data-slot="'+i+'" title="Écouter '+n[i]+'" aria-label="Écouter '+n[i]+'"><span class="'+(n[i].length>5?'long':'')+'">'+(h.rests[i]?'—':n[i])+'</span>'+(fingers?diagram(root,q)+'<small>'+frets+'</small>':'')+'</button>'+
   '<button class="pencil" data-edit="'+i+'" title="Modifier '+n[i]+'" aria-label="Modifier '+n[i]+'"><em>'+cue+'</em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4"/></svg></button></div>';
 }).join('');
 $('guide').textContent=h.keys&&state.relay?'Les accords te laissent la place après '+state.relay+(state.relay===1?' tour.':' tours.'):h.feel===7?'Les accords tombent sur les « et ». Relâche les cordes avant le temps suivant.':'Touche un accord pour l’écouter, le crayon pour le modifier.';
 if(!h.keys)$('guide').textContent='Active '+timbres[h.tone]+' pour jouer la grille. Touche un accord pour l’écouter seul.';
 if(f.slots.at(-1)<f.chordSteps)$('guide').textContent+=' Fin libre jusqu’au retour de la grille.';
 if(isSilent())$('guide').textContent='Toutes les pistes sont silencieuses.';
 activeSlot=-2;followChords(player.playing?lastSong:-1);
}
function revise(fn,record=true){
 if(record)remember();
 fn(state.harmony);
 score();syncDrums();fragments.sync();tabView.draw();showHome();persist();player.update();
 if(!player.playing)illustrate(0,-1,true);
}
function displayMix(){
 dialog('Mixage',`
 <p>Touche le nom d’un instrument pour le couper ou le réactiver.</p>
 <div class="mixSliders"></div>
 <button type="button" class="outline" id="resetMix">Rééquilibrer</button>
 <button class="primary" type="submit">Terminé</button>`,()=>$('panel').close());
 const h=state.harmony;
 const host=document.querySelector('.mixSliders');
 const levels=[['keys','keyVol',timbres[h.tone],h],['bass','bassVol','Contrebasse',h],['drums','drumVol','Batterie',state],['on','vol','Tablature',state.tab],['all','gain','Volume général',null]];
 if(fragments.selected())levels.splice(4,0,['on','vol','Fragment',fragments.selected()]);
 for(const [key,vol,name,obj] of levels){
  const row=document.createElement('div');row.className='level';
  row.innerHTML='<button type="button"></button><input type="range" min="0" max="100" aria-label="'+name+'"><output></output>';
  const [toggle,range,out]=row.children;
  function show(){
   toggle.textContent=name;press(toggle,key==='all'||!!(key==='drums'?obj[vol]:obj[key]));
   if(key==='all')toggle.disabled=true;
   range.value=key==='all'?$('gain').value:obj[vol];
   out.textContent=range.value+' %';paintRange(range);
  }
  show();let drag=false;
  let last=obj?.[vol]||80;
  toggle.onclick=()=>{revise(()=>{
   if(key==='drums'){if(obj[vol])last=obj[vol];obj[vol]=obj[vol]?0:last}
   else{obj[key]=!obj[key];if(obj[key]&&!obj[vol])obj[vol]=last}
  });show()};
  range.oninput=()=>{
   if(key==='all'){$('gain').value=range.value;volume();persist()}
   else {revise(x=>{obj[vol]=Number(range.value);if(key!=='drums')obj[key]=obj[vol]>0},!drag);drag=true}
   show();
  };
  range.onchange=()=>drag=false;host.append(row);
 }
 $('resetMix').onclick=()=>{revise(x=>{x.keyVol=x.bassVol=72;state.drumVol=100;state.tab.vol=75;if(fragments.selected())fragments.selected().vol=68});displayMix()};
}
let audition,preview;
function endPreview(){
 if(!preview)return;
 const t=audition.currentTime;
 preview.gain.gain.setTargetAtTime(0,t,.008);preview.source.stop(t+.045);preview=null;
}
function hear(p){
 if(!audition)audition=new(window.AudioContext||window.webkitAudioContext)();
 endPreview();
 audition.resume().catch(()=>notice('Active le son pour écouter.'));
 const buf=audition.createBuffer(2,p.left.length,p.rate);
 buf.copyToChannel(p.left,0);buf.copyToChannel(p.right,1);
 const source=audition.createBufferSource(),gain=audition.createGain();
 gain.gain.value=Number($('gain').value)/100;
 source.buffer=buf;source.connect(gain);gain.connect(audition.destination);
 source.start();preview={source,gain};
 source.onended=()=>{source.disconnect();gain.disconnect();if(preview?.source===source)preview=null};
}
function previewChord(r,q){hear(Band.chord(r,q,state.harmony.tone))}
function previewFret(string,fret){hear(Band.fret(string,fret,state.tab.tone))}
function initChords(){
 $('addChord').onclick=()=>editChord(state.harmony.chords.length,true);
 $('chartMap').onclick=e=>{const b=e.target.closest('button');if(b)showCard(+b.dataset.cue)};
 $('copyGrid').onclick=()=>{
  const h=clone(state.harmony),i=h.chords.length;
  for(const key of ['chords','durations','rests'])h[key]=h[key].concat(clone(h[key]));
  if(!commitChords(h,i))notice('La grille dépasserait 16 mesures.');
 };
 $('prog').innerHTML=progressions.map(({name},i)=>'<option value="'+i+'">'+name+'</option>').join('')+'<option value="-1" disabled>Libre</option>';
 $('prog').onchange=()=>{
  const p=progressions[Number($('prog').value)];
  if(p)revise(h=>{h.root=p.root;h.chords=clone(p.chords);h.rests=Array(4).fill(false);h.durations=Array(4).fill('half');$('score').scrollLeft=0});
 };
 $('tone').onchange=()=>revise(h=>{h.tone=$('tone').selectedIndex;h.keys=true;if(!h.keyVol)h.keyVol=72});
 $('relay').onchange=()=>revise(h=>{state.relay=+$('relay').value;if(state.relay){h.keys=true;if(!h.keyVol)h.keyVol=72}});
 $('feel').onchange=()=>revise(h=>{h.feel=$('feel').selectedIndex;if(h.feel===7){h.keys=true;if(!h.keyVol)h.keyVol=72}});
 $('flat').onclick=()=>revise(h=>h.root=pitch(h.root-1));
 $('sharp').onclick=()=>revise(h=>h.root=pitch(h.root+1));
 $('keys').onclick=()=>revise(h=>{h.keys=!h.keys;if(!h.keyVol)h.keyVol=72});
 $('bass').onclick=()=>revise(h=>{h.bass=!h.bass;if(!h.bassVol)h.bassVol=72});
 function strike(target){
  if(!target)return;
  const h=state.harmony,[d,q]=h.chords[+target.dataset.slot];
  previewChord(pitch(h.root+d),q);
  if(motion)target.animate([{filter:'brightness(1.3)',transform:'scale(.96)'},{filter:'brightness(1)',transform:'scale(1)'}],{duration:280});
 }
 $('score').onpointerdown=e=>{if(e.button===0&&e.isPrimary)strike(e.target.closest('.card'))};
 $('score').onclick=e=>{
  const target=e.target.closest('button');
  if(!target)return;
  if(target.classList.contains('pencil'))editChord(+target.dataset.edit);
  else if(!e.detail)strike(target);
 };
 $('fingers').onclick=()=>{fingers=!fingers;score()};
 $('mix').onclick=displayMix;
}

;
// Édition locale. Seule la validation (ou une action de grille) modifie la séance.
function editChord(i,insert=false){
 const src=state.harmony,total=src.chords.length;
 const source=src.chords[insert?Math.max(0,i-1):i]||src.chords[0];
 if(!source)return;
 let duration=insert?'half':src.durations?.[i]||'half';
 let rest=!insert&&!!src.rests?.[i];
 let deleting=false;
 const families={
  major:['maj','6','maj7','maj9'],seven:['7','9'],
  minor:['m','m7','m9','m7b5'],sus:['sus4','7sus4']
 };
 const colors=Object.entries(families).flatMap(([family,list])=>list.map(q=>[q,family]));
 const familyOf=q=>colors.find(([type])=>type===q)[1];
 const tuning=[4,9,2,7,11,4]; // Accordage standard, du mi grave au mi aigu.
 const whites=[0,2,4,5,7,9,11];
 const label=q=>suffix[q]||'M';
 const copyIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M5 16a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h8a2 2 0 0 1 2 2"/></svg>';
 const keyboard=symbols.map((name,j)=>{
  const black=!whites.includes(j),place=black?whites.indexOf(j+1):whites.indexOf(j)+1;
  return '<button type="button" class="'+(black?'ce-black':'ce-white')+'" data-root="'+j+'" style="--key:'+place+'" aria-label="'+name+' · '+notesFR[j]+'">'+name+'</button>';
 }).join('');
 const palette=colors.map(([q,family])=>
   '<button type="button" data-quality="'+q+'" data-family="'+family+'" title="'+qNames[q]+'" aria-label="'+qNames[q]+'">'+label(q)+'</button>').join('');

 dialog(insert?'Ajouter un accord':'Accord '+(i+1)+' sur '+total,`
  <div id="composer">
   <div id="voicing">
    <div class="ce-face">
     <strong id="chordSymbol" aria-live="polite"></strong>
     <p id="chordTones" title="Notes du diagramme, du grave à l’aigu"></p>
     <button id="audition" type="button">${icon('sound')}<span>Écouter</span><em>${timbres[src.tone]}</em></button>
    </div>
    <div class="ce-shape">
     <div id="chordDiagram"></div><small id="chordFrets"></small>
    </div>
   </div>
   <div class="chordEdit">
    <select id="chooseNote" aria-label="Fondamentale">${symbols.map((x,j)=>'<option value="'+j+'">'+x+' · '+notesFR[j]+'</option>').join('')}</select>
    <select id="chooseQuality" aria-label="Couleur">${colors.map(([q])=>'<option value="'+q+'">'+label(q)+' · '+qNames[q]+'</option>').join('')}</select>
   </div>
   <div class="ce-keys" role="group" aria-label="Choisir et écouter la fondamentale">${keyboard}</div>
   <div class="ce-colors" role="group" aria-label="Choisir et écouter la couleur">${palette}</div>
   <div class="ce-time">
    <div class="ce-length" role="group" aria-label="Durée">
     <button type="button" data-duration="beat">1 pulsation</button>
     <button type="button" data-duration="half">½ mesure</button>
     <button type="button" data-duration="bar">1 mesure</button>
    </div>
    <button type="button" id="chordRest" aria-label="Silence des accords et de la basse" title="Couper les accords et la basse sur cette durée">${icon('mute')}Silence</button>
   </div>
   ${insert?'':`<div class="ce-actions">
    <button type="button" id="chordLeft" aria-label="Déplacer à gauche" title="Déplacer à gauche" ${i===0?'disabled':''}>${icon('prev')}</button>
    <button type="button" id="chordRight" aria-label="Déplacer à droite" title="Déplacer à droite" ${i===total-1?'disabled':''}>${icon('next')}</button>
    <button type="button" id="chordCopy" title="Insérer une copie juste après">${copyIcon}Dupliquer</button>
    <button type="button" id="chordDelete" ${total===1?'disabled title="Garde au moins un accord"':''}>${icon('trash')}<span>Supprimer</span></button>
   </div>`}
   <div class="ce-footer">
    <p id="chordStatus" role="status" hidden></p>
    <div><button id="cancelChord" type="button">Annuler</button>
     <button id="applyChord" class="primary" type="submit">${icon('check')}${insert?'Ajouter':'Appliquer'}</button>
    </div>
   </div>
  </div>`,()=>save('apply'));

 const box=$('composer'),panel=$('panel'),note=$('chooseNote'),quality=$('chooseQuality');
 const status=$('chordStatus');
 const roots=[...box.querySelectorAll('[data-root]')],types=[...box.querySelectorAll('[data-quality]')];
 const lengths=[...box.querySelectorAll('[data-duration]')];
 note.value=pitch(src.root+source[0]);quality.value=source[1];
 function message(text='',warning=false){
  status.hidden=!text;status.textContent=text;
  status.classList.toggle('ce-warning',warning);
 }
 function settings(){
  deleting=false;
  if(!insert){
   $('chordDelete').classList.remove('ce-confirm');
   $('chordDelete').querySelector('span').textContent='Supprimer';
  }
  for(const btn of lengths)press(btn,btn.dataset.duration===duration);
  press($('chordRest'),rest);
  message(rest?'Accords et basse en silence. Tu peux toujours préécouter l’accord.':'');
 }
 function listen(){
  previewChord(Number(note.value),quality.value);
  if(motion)$('audition').animate([{transform:'scale(.96)'},{transform:'scale(1)'}],{duration:180});
 }
 function show(play=false){
  const r=Number(note.value),q=quality.value;
  const shape=fingering(r,q),name=symbols[r]+suffix[q];
  const tones=shape.flatMap((f,j)=>f<0?[]:[notesFR[pitch(tuning[j]+f)]]);
  box.dataset.family=familyOf(q);
  $('chordSymbol').textContent=name;
  $('chordSymbol').classList.toggle('ce-long',name.length>5);
  $('chordTones').innerHTML=icon('guitar')+'<span>'+tones.join(' · ')+'</span>';
  $('chordTones').setAttribute('aria-label','Notes de la position, du grave à l’aigu, '+tones.join(', '));
  $('chordDiagram').innerHTML=diagram(r,q);
  $('chordFrets').textContent=shape.map(f=>f<0?'x':f).join(' ');
  $('audition').setAttribute('aria-label','Écouter '+name+' · '+timbres[src.tone]);
  for(const btn of [...roots,...types]){
   const active=btn.dataset.root!==undefined?+btn.dataset.root===r:btn.dataset.quality===q;
   press(btn,active);btn.tabIndex=active?0:-1;
  }
  settings();
  if(play&&!rest)listen();
 }
 // Une seule entrée Tab par palette. Les flèches permettent d’essayer les voisines.
 function paletteEvents(buttons,field,prop,columns){
  buttons.forEach((b,j)=>{
   b.onclick=()=>{field.value=b.dataset[prop];show(true)};
   b.onkeydown=e=>{
    const directions={ArrowLeft:j-1,ArrowRight:j+1,ArrowDown:j+columns,ArrowUp:j-columns,Home:0,End:buttons.length-1};
    if(!Object.hasOwn(directions,e.key))return;
    e.preventDefault();
    const next=buttons[Math.max(0,Math.min(buttons.length-1,directions[e.key]))];
    if(b!==next){next.focus({preventScroll:true});next.click()}
   };
  });
 }
 paletteEvents(roots,note,'root',1);
 paletteEvents(types,quality,'quality',6);
 note.onchange=quality.onchange=()=>show(true);
 $('audition').onclick=listen;
 lengths.forEach(btn=>btn.onclick=()=>{duration=btn.dataset.duration;settings()});
 $('chordRest').onclick=()=>{rest=!rest;if(rest)endPreview();settings()};
 $('cancelChord').onclick=()=>panel.close();
 if(!insert){
  $('chordLeft').onclick=()=>save('left');
  $('chordRight').onclick=()=>save('right');
  $('chordCopy').onclick=()=>save('copy');
  $('chordDelete').onclick=()=>{
   if(deleting){save('delete');return}
   deleting=true;
   $('chordDelete').classList.add('ce-confirm');
   $('chordDelete').querySelector('span').textContent='Confirmer';
   message('Retirer cet accord de la grille ? Appuie sur Confirmer.',true);
  };
 }
 box.onkeydown=e=>{
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save('apply')}
 };
 panel.addEventListener('close',endPreview,{once:true});
 show();panel.scrollTop=0;

 function save(action){
  const next=clone(src);
  const chord=[pitch(Number(note.value)-next.root),quality.value];
  next.durations??=Array(total).fill('half');
  next.rests??=Array(total).fill(false);
  const rows=[[next.chords,chord],[next.durations,duration],[next.rests,rest]];
  let index=i;
  if(insert||action==='copy'){
   if(!insert)index++;
   for(const [list,value] of rows)list.splice(index,0,value);
  }else if(action==='delete'){
   if(total<=1)return;
   for(const [list] of rows)list.splice(i,1);
   index=Math.min(i,total-2);
  }else{
   index=i+(action==='right'?1:action==='left'?-1:0);
   if(index<0||index>=total)return;
   for(const [list,value] of rows){list.splice(i,1);list.splice(index,0,value)}
  }
  if(commitChords(next,index)){panel.close();return}
  settings();
  message('Limite de la grille atteinte. Garde au maximum 32 accords et 16 mesures.',true);
  status.scrollIntoView({block:'nearest'});
 }
}

;
// Les lignes sont affichées de l’aigu au grave, les données partent du mi grave.
const tabView = (() => {
  const strings = ['Mi', 'La', 'Ré', 'Sol', 'Si', 'Mi'];
  const spoken = ['mi grave', 'la', 'ré', 'sol', 'si', 'mi aigu'];
  const durations = {1:'Double croche', 2:'Croche', 3:'Croche pointée', 4:'Noire', 6:'Noire pointée', 8:'Blanche', 12:'Blanche pointée', 16:'Ronde'};
  const at = id => document.getElementById(id);
  const selected = (button,on) => button.setAttribute('aria-pressed',String(on));
  let host, staff, fret=0, duration=2, erase=false, tracking=false;
  let bar=0, from=0, to=0, pos=-1, capacity=16, lastMeter='';
  let cursor={string:5,step:0};
  let pieces=[], octave=0, clearTimer;
  let moving=false, pick=null, drag=null, ignoreClick=false, cancelPointer;
  const sortNotes=()=>state.tab.notes.sort((a,b)=>a.step-b.step||a.string-b.string);
  const noteAt=(s,j)=>state.tab.notes.find(n=>n.string===s&&n.step<=j&&n.step+n.dur>j);
  const coords=el=>({string:+el.dataset.tabString,step:+el.dataset.tabStep});

  function init(){
    host=at('tabEditor');
    host.innerHTML=`
      <div class="tb-head">
        <button type="button" id="tabOn" title="Activer ou couper la mélodie"><i></i>Mélodie</button>
        <label class="tb-sound"><span>Son</span><select id="tabTone" aria-label="Son de la tablature">
          <option value="0">Piano</option><option value="1">Stage FM</option><option value="2">Orgue</option><option value="3">Guitare</option>
        </select></label>
        <div class="tb-measures" role="group" aria-label="Mesure à éditer">
          <span>Mesure</span>
          <button type="button" data-tab-bar="0" aria-label="Mesure 1">1</button>
          <button type="button" data-tab-bar="1" aria-label="Mesure 2">2</button>
        </div>
        <button type="button" id="tabFollow" title="Suivre la mesure jouée">Suivre</button>
      </div>
      <div id="tabParts" role="group" aria-label="Temps à afficher"></div>
      <div id="tabStaff" role="group" aria-label="Tablature, mi aigu en haut" aria-describedby="tabGuide"></div>
      <div class="tb-tools">
        <label><span>Durée</span><select id="tabDur" aria-label="Durée de la prochaine note"></select></label>
        <button type="button" id="tabMove" aria-pressed="false" aria-describedby="tabGuide">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4"/></svg>
          <span>Déplacer</span>
        </button>
        <button type="button" id="tabErase" title="Gomme" aria-label="Gomme" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17a2.1 2.1 0 010-3l10-10a2.1 2.1 0 013 0l4 4a2.1 2.1 0 010 3L11 21H8zM9 10l7 7M10 21h11"/></svg>
          <span>Gomme</span>
        </button>
        <button type="button" id="tabOctave"></button>
      </div>
      <div id="tabFrets" role="group" aria-label="Case sur le manche"></div>
      <div class="tb-tail">
        <p id="tabGuide" role="status"></p>
        <button type="button" id="tabClear">Vider</button>
      </div>`;
    staff=at('tabStaff');
    cancelPointer=bindMoves();
    host.addEventListener('keydown',e=>{
      if(e.key.startsWith('Arrow')) e.stopPropagation();
      const el=e.target.closest('[data-tab-string]');
      if(!el||e.ctrlKey||e.metaKey||e.altKey) return;
      const {steps}=metric(state);
      const s=+el.dataset.tabString, j=+el.dataset.tabStep;
      if(e.key==='Delete'||e.key==='Backspace'){
        e.preventDefault();
        if(moving)cancelMove();else if(!drag)write(s,j,true);
        return;
      }
      if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();
      const next=Math.max(0,Math.min(steps-1,j+(e.key==='ArrowRight')-(e.key==='ArrowLeft')));
      const string=Math.max(0,Math.min(5,s+(e.key==='ArrowUp')-(e.key==='ArrowDown')));
      cursor={step:next,string};
      showStep(next);
      staff.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
      if(pick)aim(staff.querySelector('[tabindex="0"]'),pick.note);
    });
    host.addEventListener('click',e=>{
      if(drag||ignoreClick&&e.detail>0&&staff.contains(e.target))return;
      const btn=e.target.closest('button');
      if(!btn)return;
      const d=btn.dataset;
      if(btn.id!=='tabClear')disarmClear();
      if(d.tabString!==undefined){
        const {string,step}=coords(btn);
        if(pick)place(pick.note,btn);
        else if(moving)chooseNote(string,step);
        else write(string,step,erase);
        return;
      }
      if(d.tabFret!==undefined){
        fret=+d.tabFret;erase=false;
        paintTools();
        return;
      }
      if(d.tabBar!==undefined){showStep(+d.tabBar*metric(state).bar);return}
      if(d.tabPart!==undefined){showStep(+d.tabPart);return}
      if(btn.id==='tabMove'){
        if(moving)cancelMove();
        else{tracking=false;erase=false;moving=true;paintTools()}
      }else if(btn.id==='tabFollow'){
        tracking=!tracking;selected(btn,tracking);
        if(tracking&&pos>=0) locate(pos);
      }else if(btn.id==='tabOn'){
        remember();
        state.tab.on=!state.tab.on;
        if(state.tab.on&&!state.tab.vol)state.tab.vol=75;
        update();
      }else if(btn.id==='tabErase'){
        if(moving)cancelMove();
        erase=!erase;paintTools();
      }else if(btn.id==='tabOctave'){
        octave=octave?0:12;
        if(!pick)fret=Math.min(22,octave+fret%12);
        erase=false;
        buildFrets();
      }else if(btn.id==='tabClear'){
        if(!clearTimer){
          btn.textContent='Confirmer';
          clearTimer=setTimeout(disarmClear,3200);
          return;
        }
        disarmClear();
        remember();state.tab.notes=[];update();
      }
    });
    at('tabDur').onchange=e=>{duration=+e.target.value;erase=false;paintTools()};
    at('tabTone').onchange=e=>{
      const tone=+e.target.value;
      if(tone===state.tab.tone)return;
      remember();state.tab.tone=tone;update();
    };
    buildFrets();
    const resize=()=>{
      if(!staff.clientWidth)return;
      const n=Math.max(6,Math.floor((staff.clientWidth-30)/30));
      if(n===capacity)return;
      capacity=n;draw();
    };
    new ResizeObserver(resize).observe(staff);
    resize();
  }

  function disarmClear(){
    clearTimeout(clearTimer);clearTimer=null;
    at('tabClear').textContent='Vider';
  }
  function buildFrets(){
    const buttons=[];
    for(let i=octave;i<=Math.min(22,octave+11);i++){
      const label=i===0?'Corde à vide':'Case '+i;
      buttons.push('<button type="button" title="'+label+'" aria-label="'+label+'" data-tab-fret="'+i+'">'+i+'</button>');
    }
    at('tabFrets').innerHTML=buttons.join('');
    at('tabOctave').textContent=octave?'0 – 11':'12 – 22';
    at('tabOctave').setAttribute('aria-label',octave?'Afficher les cases 0 à 11':'Afficher les cases 12 à 22');
    paintTools();
  }
  function paintTools(){
    const waiting=moving&&!pick;
    selected(at('tabFollow'),tracking);
    at('tabFollow').disabled=moving;
    at('tabClear').disabled=moving||!state.tab.notes.length;
    at('tabMove').disabled=!state.tab.notes.length;
    selected(at('tabMove'),moving);
    at('tabMove').querySelector('span').textContent=moving?'Annuler':'Déplacer';
    at('tabDur').disabled=at('tabOctave').disabled=waiting;
    at('tabDur').value=duration;
    at('tabDur').setAttribute('aria-label',pick?'Durée de la note sélectionnée':'Durée de la prochaine note');
    selected(at('tabErase'),erase);
    host.classList.toggle('tb-erase',erase);
    host.classList.toggle('tb-moving',moving);
    host.querySelectorAll('[data-tab-fret]').forEach(el=>{
      el.disabled=waiting;
      selected(el,!waiting&&!erase&&+el.dataset.tabFret===fret);
    });
    const guide=pick?'Case '+fret+' · Ajuste la case ou la durée, puis touche la destination, même sur une autre mesure.':
      waiting?'Touche la note à déplacer. Tu pourras ensuite changer de mesure ou de corde.':
      erase?'Touche une note ou sa tenue pour la retirer.':
      'Choisis une case, puis touche une corde. Fais glisser une note pour la déplacer.';
    if(at('tabGuide').textContent!==guide)at('tabGuide').textContent=guide;
    markSource(pick?.note);
  }

  // Le choix de la note et les réglages restent provisoires jusqu’au dépôt.
  function chooseNote(string,step){
    const note=noteAt(string,step);
    if(!note){at('tabGuide').textContent='Touche d’abord une note ou sa tenue.';return}
    cursor={string,step};
    pick={note,fret,duration,octave};
    fret=note.fret;duration=note.dur;octave=fret>=12?12:0;
    buildFrets();
  }
  function cancelMove(){
    if(pick)({fret,duration,octave}=pick);
    pick=null;moving=false;
    clearAim();buildFrets();
  }
  function markSource(note){
    staff.querySelectorAll('.tb-source').forEach(el=>el.classList.remove('tb-source'));
    if(!note)return;
    staff.querySelectorAll('[data-tab-string="'+note.string+'"]').forEach(el=>{
      const step=+el.dataset.tabStep;
      if(note.step<=step&&step<note.step+note.dur)el.classList.add('tb-source');
    });
  }
  function destination(note,el){
    const {string,step}=coords(el);
    const dur=pick?duration:note.dur;
    const error=step+dur>metric(state).steps?'Trop long':
      state.tab.notes.some(n=>n!==note&&n.string===string&&n.step<step+dur&&n.step+n.dur>step)?'Occupé':'';
    return {string,step,dur,fret:pick?fret:note.fret,error};
  }
  function place(note,el){
    const target=destination(note,el);
    const {string,step,dur,error}=target;
    if(error){
      const message=error==='Occupé'?'Cette corde est déjà occupée à cet endroit.':'La note dépasserait la fin de la boucle.';
      at('tabGuide').textContent=message+(pick?' Choisis une autre position.':' Déplacement annulé.');
      if(typeof notice==='function')notice(message);
      return;
    }
    if(note.string===string&&note.step===step&&note.fret===target.fret&&note.dur===dur){
      if(moving)cancelMove();
      return;
    }
    cursor={string,step};
    remember();
    Object.assign(note,{string,step,dur,fret:target.fret});
    sortNotes();
    if(moving)cancelMove();
    update();
    previewFret(string,note.fret);
  }

  // L’ombre indique la place réellement requise par la tenue sur cette corde.
  function clearAim(){
    staff.querySelectorAll('.tb-aim').forEach(el=>{
      el.classList.remove('tb-aim','tb-blocked');
      delete el.dataset.tabTip;
      delete el.dataset.tabEdge;
    });
  }
  function aim(el,note){
    clearAim();
    if(!el)return;
    const target=destination(note,el);
    const {string,step,dur,error}=target;
    staff.querySelectorAll('[data-tab-string="'+string+'"]').forEach(cell=>{
      const j=+cell.dataset.tabStep;
      if(j<step||j>=step+dur)return;
      cell.classList.add('tb-aim');
      if(error)cell.classList.add('tb-blocked');
    });
    const j=step%metric(state).bar;
    el.dataset.tabTip=error||strings[string]+' · '+target.fret;
    el.dataset.tabEdge=j===to-1?'end':j===from?'start':'';
  }
  function bindMoves(){
    const hit=e=>{
      const el=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-tab-string]');
      return el&&staff.contains(el)?el:null;
    };
    const endDrag=()=>{
      if(!drag)return;
      const {el,id}=drag;
      drag=null;
      if(el.hasPointerCapture(id))el.releasePointerCapture(id);
      staff.classList.remove('tb-drag');
      clearAim();markSource(pick?.note);
    };
    const abort=()=>{
      if(!drag)return;
      ignoreClick=true;endDrag();
    };
    window.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||host.hidden||(!moving&&!drag)||document.querySelector('dialog[open]'))return;
      e.preventDefault();abort();cancelMove();
    });
    window.addEventListener('blur',abort);
    staff.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||drag)return;
      ignoreClick=false;
      if(erase||pick)return;
      const el=e.target.closest('.tb-headnote');
      if(!el)return;
      const {string,step}=coords(el);
      const note=noteAt(string,step);
      if(!note)return;
      tracking=false;selected(at('tabFollow'),false);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,note,el,active:false};
      el.setPointerCapture(e.pointerId);
    });
    staff.addEventListener('contextmenu',e=>{if(e.target.closest('.tb-headnote'))e.preventDefault()});
    staff.addEventListener('pointermove',e=>{
      if(!drag){
        if(pick&&e.pointerType==='mouse')aim(hit(e),pick.note);
        return;
      }
      if(drag.id!==e.pointerId)return;
      if(!drag.active){
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
        drag.active=true;ignoreClick=true;
        disarmClear();
        staff.classList.add('tb-drag');
        markSource(drag.note);
      }
      const cell=hit(e);
      if(cell!==drag.target){drag.target=cell;aim(cell,drag.note)}
    });
    staff.addEventListener('pointerleave',()=>{if(!drag)clearAim()});
    staff.addEventListener('pointerup',e=>{
      if(drag?.id!==e.pointerId)return;
      const {active,note}=drag;
      const target=active?hit(e):null;
      endDrag();
      if(target&&state.tab.notes.includes(note))place(note,target);
    });
    for(const type of ['pointercancel','lostpointercapture']){
      staff.addEventListener(type,e=>{if(drag?.id===e.pointerId)abort()});
    }
    // Un redessin remplace les boutons, y compris celui qui tenait le pointeur.
    return abort;
  }

  // Ne jamais superposer deux sons sur une même corde. La note suivante reste
  // en place, une attaque dans une tenue coupe seulement la fin de celle-ci.
  function write(string,step,remove){
    const t=state.tab;
    const here=t.notes.find(n=>n.string===string&&n.step===step);
    const held=t.notes.find(n=>n.string===string&&n.step<step&&n.step+n.dur>step);
    const next=t.notes.find(n=>n.string===string&&n.step>step);
    const dur=Math.min(duration,(next?.step??metric(state).steps)-step);
    cursor={string,step};
    tracking=false;
    if(remove||(here&&here.fret===fret&&here.dur===dur)){
      const target=here||held;
      if(!target){selected(at('tabFollow'),false);return}
      remember();
      t.notes=t.notes.filter(n=>n!==target);
      update();
      return;
    }
    remember();
    if(held)held.dur=step-held.step;
    if(here)Object.assign(here,{dur,fret});
    else t.notes.push({string,step,dur,fret});
    sortNotes();
    if(!t.on&&t.notes.length===1){t.on=true;if(!t.vol)t.vol=75}
    update();
    previewFret(string,fret);
  }

  // Les découpes sur téléphone tombent entre deux groupes de pulsation.
  function split(groups){
    const result=[];
    let start=0;
    groups.forEach((length,i)=>{
      const prev=result.at(-1);
      if(!prev||start+length-prev.start>capacity)
        result.push({start,end:start+length,first:i+1,last:i+1});
      else {prev.end+=length;prev.last=i+1}
      start+=length;
    });
    return result;
  }
  function showStep(j){
    tracking=false;
    locate(j);
  }
  function locate(j){
    const m=metric(state);
    bar=Math.floor(j/m.bar);
    from=j%m.bar;
    draw();
  }
  function draw(){
    if(!host)return;
    const m=metric(state),groupKey=m.groups.join('-');
    if(drag)cancelPointer();
    if(moving&&(!state.tab.notes.length||groupKey!==lastMeter||pick&&!state.tab.notes.includes(pick.note)))cancelMove();
    const focusGrid=staff.contains(document.activeElement);
    const focusedPiece=document.activeElement?.dataset.tabPart;
    if(groupKey!==lastMeter){
      lastMeter=groupKey;bar=0;from=0;
      duration=Math.min(m.steps,duration);
      const items=Array.from({length:m.steps},(_,i)=>
        '<option value="'+(i+1)+'">'+(durations[i+1]||((i+1)+' pas'))+'</option>');
      at('tabDur').innerHTML=items.join('');
      at('tabDur').value=duration;
    }
    pieces=split(m.groups);
    const piece=pieces.find(p=>p.start<=from&&p.end>from)||pieces[0];
    from=piece.start;to=piece.end;
    const offset=bar*m.bar;
    if(cursor.step<offset+from||cursor.step>=offset+to)cursor.step=offset+from;
    const t=state.tab;
    at('tabTone').value=t.tone??3;
    selected(at('tabOn'),t.on&&t.vol>0);
    selected(at('tabFollow'),tracking);
    host.querySelectorAll('[data-tab-bar]').forEach(btn=>selected(btn,+btn.dataset.tabBar===bar));
    const parts=at('tabParts');
    parts.hidden=pieces.length===1;
    parts.innerHTML='<span>Temps</span>'+pieces.map(p=>
      '<button type="button" data-tab-part="'+(p.start+offset)+'" aria-pressed="'+(piece===p)+'">'+
      p.first+(p.last>p.first?' – '+p.last:'')+'</button>').join('');
    if(focusedPiece!==undefined)parts.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    const marks=new Map();let start=0;
    m.groups.forEach((length,k)=>{marks.set(start,k+1);start+=length});
    const notes=new Map();
    for(const n of t.notes){
      for(let j=n.step;j<n.step+n.dur&&j<m.steps;j++)notes.set(n.string*m.steps+j,n);
    }
    let rows='<div class="tb-count" aria-hidden="true"></div>';
    for(let col=from;col<to;col++){
      const label=marks.get(col);
      rows+='<span class="tb-count'+(label?' tb-first':'')+'" data-tab-pos="'+(offset+col)+'">'+(label||'·')+'</span>';
    }
    for(let s=5;s>=0;s--){
      rows+='<span class="tb-name" aria-hidden="true">'+strings[s]+'</span>';
      for(let col=from;col<to;col++){
        const j=offset+col,n=notes.get(s*m.steps+j);
        const head=n?.step===j,prev=n&&j>n.step,tail=n&&j<n.step+n.dur-1;
        const classes=['tb-cell',marks.has(col)?'tb-first':'',prev?'tb-hold':'',tail?'tb-next':'',head?'tb-headnote':''].join(' ');
        const label=spoken[s]+', mesure '+(bar+1)+', pas '+(col+1)+', '+
          (n?((head?'case ':'tenue, case ')+n.fret+', '+n.dur+' pas'):'silence');
        const active=cursor.step===j&&cursor.string===s;
        rows+='<button type="button" tabindex="'+(active?0:-1)+'" class="'+classes+'" style="--wire:'+(1+(5-s)*.22)+'px" '+
          'data-tab-string="'+s+'" data-tab-step="'+j+'" data-tab-pos="'+j+'" aria-pressed="'+!!head+'" aria-label="'+label+'" title="'+label+'">'+
          (head?'<b>'+n.fret+'</b>':'')+'</button>';
      }
    }
    staff.style.setProperty('--tab-steps',to-from);
    staff.innerHTML=rows;
    if(focusGrid)staff.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
    paintTools();
    highlight(pos);
  }
  function highlight(j){
    host.querySelectorAll('.tb-now').forEach(el=>el.classList.remove('tb-now'));
    if(j<0)return;
    const m=metric(state);
    const live=Math.floor(j/m.bar);
    host.querySelector('[data-tab-bar="'+live+'"]')?.classList.add('tb-now');
    if(live!==bar)return;
    const piece=pieces.find(p=>p.start<=j%m.bar&&p.end>j%m.bar);
    if(piece)host.querySelector('[data-tab-part="'+(piece.start+bar*m.bar)+'"]')?.classList.add('tb-now');
    staff.querySelectorAll('[data-tab-pos="'+j+'"]').forEach(el=>el.classList.add('tb-now'));
  }
  function follow(j){
    pos=j;
    if(!host||!staff.clientWidth)return;
    if(tracking&&j>=0){
      const m=metric(state);
      if(j<bar*m.bar+from||j>=bar*m.bar+to){locate(j);return}
    }
    highlight(j);
  }
  return {init,draw,follow};
})(); 

;
let resting=false,drumMemory=100;
function syncDrums(){
 const v=state.drumVol;
 if(v)drumMemory=v;
 $('drumVol').value=v;paintRange($('drumVol'));
 $('drumValue').textContent=v+' %';
 $('muteDrum').innerHTML=icon(v?'sound':'mute');
 $('muteDrum').setAttribute('aria-label',v?'Couper la batterie':'Rétablir la batterie');
}
function relayLight(rest,force=false){
 const h=state.harmony,enabled=!!(state.relay&&h.keys);
 const take=enabled&&rest;
 if(!force&&resting===take)return;
 resting=take;
 $('keys').querySelector('span').textContent=take?'À toi':timbres[h.tone];
 $('keys').classList.toggle('rest',take);
 $('stageRelay').hidden=!enabled;$('stageRelay').textContent=take?'À toi':timbres[h.tone];
 $('relay').parentNode.classList.toggle('lit',enabled);
}
function miniButton(on){
 $('miniPlay').innerHTML=icon(on?'stop':'play');
 $('miniPlay').setAttribute('aria-label',on?'Arrêter':'Jouer');
}
function initStudio(){
 $('muteDrum').onclick=()=>tweak('drumVol',state.drumVol?0:drumMemory);
 miniButton(false);
}

;
// Les prises restent dans IndexedDB, les blocs ne gardent que les liens et le mixage.
function validSequence(q){
 return Array.isArray(q)&&q.length<=16&&q.every(b=>b&&[1,2,4].includes(b.bars)&&typeof b.silent==='boolean'&&
  Array.isArray(b.clips)&&b.clips.length>0&&b.clips.length<=4&&b.clips.every(c=>c&&validPiece(c)));
}
function validPiece(p){
 return p===null||p&&typeof p.id==='string'&&/^[a-z0-9-]{1,70}$/.test(p.id)&&typeof p.name==='string'&&
  isInt(p.vol,100)&&typeof p.on==='boolean'&&[0,1,2,4].includes(p.mode);
}
const fragments=(()=>{
 const dbReady=new Promise(resolve=>{
  try{
   const req=indexedDB.open('detour-fragments',1);
   req.onupgradeneeded=()=>{for(const t of ['clips','index'])req.result.createObjectStore(t,{keyPath:'id'})};
   req.onsuccess=()=>resolve(req.result);
   req.onerror=req.onblocked=()=>resolve(null);
  }catch{resolve(null)}
 });
 const ram=new Map(),index=new Map();
 let current=null,requested='',stamp=0,ready=false,loading=false;
 const pool=new Map();
 let block=0,layer=0,pending='add',live=-1;
 const selected=()=>state.sequence[block]?.clips[layer];
 const totalBars=()=>state.sequence.reduce((t,b)=>t+b.bars,0);
 const selectedBars=()=>state.sequence[block]?.bars||2;
 const id=()=>crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 const seconds=v=>v.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' s';
 const cycle=(bars=2)=>metric(state).bar*bars*15/state.bpm;
 const duration=x=>x.left.length/x.rate;
 async function read(table,key){
  const db=await dbReady;if(!db)return;
  return new Promise((ok,fail)=>{
   const store=db.transaction(table).objectStore(table);
   const request=key?store.get(key):store.getAll();
   request.onsuccess=()=>ok(request.result);request.onerror=fail;
  });
 }
 async function write(key,x=null){
  const db=await dbReady;
  if(!db)throw Error('Mémoire temporaire');
  return new Promise((ok,fail)=>{
   const tx=db.transaction(['clips','index'],'readwrite');
   if(x){tx.objectStore('clips').put(x);tx.objectStore('index').put(index.get(key))}
   else for(const t of ['clips','index'])tx.objectStore(t).delete(key);
   tx.oncomplete=ok;tx.onerror=tx.onabort=fail;
  });
 }
 async function get(key){return ram.get(key)||pool.get(key)||await read('clips',key)}
 async function decode(file,start=0,end=null,name='Micro'){
  const ctx=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,44100);
  const buffer=await ctx.decodeAudioData(await file.arrayBuffer());
  const a=Math.round(start*buffer.sampleRate),b=Math.min(buffer.length,Math.round((end??buffer.duration)*buffer.sampleRate));
  if(b-a<.08*buffer.sampleRate)throw Error('Passage trop court');
  return {name:name.slice(0,60),left:buffer.getChannelData(0).slice(a,b),right:buffer.getChannelData(buffer.numberOfChannels-1).slice(a,b),rate:buffer.sampleRate};
 }
 function saveFile(name,data,type='audio/wav'){
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
  a.href=url;a.download=name.replace(/[^\p{L}\p{N} ._-]/gu,'_');document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),20000);
 }
 function slice(x,a,b){
  const out={rate:x.rate,left:x.left.slice(a,b),right:x.right.slice(a,b)};
  for(const ch of [out.left,out.right])for(let i=0;i<ch.length;i++)ch[i]=Math.max(-1,Math.min(1,ch[i]));
  return out;
 }
 function peaks(x,n=200){
  const out=new Float32Array(n),stride=x.left.length/n;
  let max=.001;
  for(let i=0;i<n;i++){
   let v=0;
   for(let j=Math.floor(i*stride);j<(i+1)*stride&&j<x.left.length;j++)v=Math.max(v,Math.abs(x.left[j]),Math.abs(x.right[j]));
   out[i]=v;max=Math.max(max,v);
  }
  return out.map(v=>Math.sqrt(v/max));
 }
 function canvas(el){
  const w=Math.round(el.clientWidth*1.6),h=Math.round(el.clientHeight*1.6);
  if(!w||!h)return;
  if(el.width!==w||el.height!==h){el.width=w;el.height=h}
  const g=el.getContext('2d');g.clearRect(0,0,w,h);return {g,w,h};
 }
 function waveform(el,data,a=0,b=1,now=-1){
  const box=canvas(el);if(!box)return;
  const {w,h,g}=box,n=Math.min(data.length,Math.ceil(w/4));
  g.fillStyle='#ffbf652b';g.fillRect(w*a,0,w*(b-a),h);
  for(let i=0;i<n;i++){
   const k=i/n,amp=Math.max(2,data[Math.floor(data.length*k)]*h*.91);
   g.fillStyle=k<a||k>b?'#a6a599':k<now?'#ca472a':'#183849';
   g.fillRect(i*w/n,(h-amp)/2,Math.max(1,w/n*.72),amp);
  }
  if(now>=0){g.fillStyle='#fe6136';g.fillRect(now*w-1,0,3,h)}
 }
 function position(phase,songStep){
  if(!state.sequence.length)return null;
  const m=metric(state),bars=Math.ceil(totalBars()/2)*2;
  let t=(Math.floor(Math.max(0,songStep)/m.steps)*2+phase*2)%bars;
  for(let i=0;i<state.sequence.length;i++){
   const b=state.sequence[i];
   if(t<b.bars)return {index:i,b,progress:t/b.bars};
   t-=b.bars;
  }
  return null;
 }
 function follow(phase,pos,force=false,songStep=pos){
  if(!ready||!force&&(pos<0&&stamp===-1||pos>=0&&performance.now()-stamp<38))return;
  stamp=pos<0?-1:performance.now();
  const el=$('ribbon'),cursor=pos>=0?position(phase,songStep):null;
  const active=cursor?.index??-1;
  if(live!==active||force){
   live=active;
   all('#chain button').forEach((btn,i)=>btn.classList.toggle('liveBlock',i===active));
  }
  if(active>=0)$('chain').children[active]?.style.setProperty('--played',(cursor.progress*100)+'%');
  const p=cursor?.b.clips[0]||selected(),sample=pool.get(p?.id);
  if(sample){
   const ratio=(cursor?.progress||0)*(p.mode||cycle(cursor?.b.bars)/duration(sample));
   waveform(el,sample.peaks,0,1,!cursor||cursor.b.silent?-1:ratio%1);return;
  }
  const box=canvas(el);if(!box)return;
  const {g,w,h}=box,t=motion?phase*2*Math.PI:0;
  const colors=['#d85239','#ed9036','#dfaa28','#167b73','#25536b','#8674b5'];
  for(let k=0;k<12;k++){
   g.beginPath();g.strokeStyle=colors[Math.floor(k/2)];g.lineWidth=1.6;
   for(let j=0;j<=150;j++){
    const u=j/150;
    const v=Math.sin(Math.PI*u*5+t+k*.27)*Math.cos(2*Math.PI*u-t-k*.12);
    g.lineTo(u*w,h*(.5+.43*v*Math.pow(Math.sin(Math.PI*u),.6)));
   }
   g.stroke();
  }
 }
 function shelf(){
  const n=index.size;
  $('recent').hidden=!n;
  $('recent').textContent='Mes fragments  ·  '+n;
  $('threadLabel').textContent=state.sequence.length?'Fragments':n?'Fragments · '+n:'Fragments';
 }
 function audible(){return state.sequence.some(b=>!b.silent&&b.clips.some(p=>p.on&&p.vol&&pool.has(p.id)))}
 function energy(phase,songStep){
  const cur=position(phase,songStep);if(!cur||cur.b.silent)return 0;
  let e=0;
  for(const p of cur.b.clips){
   const x=pool.get(p.id);if(!x||!p.on)continue;
   const ratio=cur.progress*(p.mode||cycle(cur.b.bars)/duration(x));
   e=Math.max(e,p.vol*.01*x.peaks[Math.floor((ratio%1)*x.peaks.length)]);
  }
  return e;
 }
 function mix(pcm){
  if(!audible())return pcm;
  return mixFor(pcm,state,pool);
 }
 function mixFor(pcm,s,sources,finish=true){
  const {bars,clipBars}=form(s);
  if(!clipBars)return pcm;
  const n=pcm.left.length,bar=n/bars,period=Math.ceil(clipBars/2)*2,fade=.004*pcm.rate;
  for(let songBar=0;songBar<bars;songBar+=period){
   let head=songBar;
   for(const b of s.sequence){
    const from=Math.round(head*bar),to=Math.round((head+b.bars)*bar),length=to-from;
    head+=b.bars;
    if(b.silent||from>=n)continue;
    for(const p of b.clips){
     const x=sources.get(p.id);if(!p.on||!p.vol||!x)continue;
     const m=x.left.length,speed=p.mode?m*p.mode/length:x.rate/pcm.rate;
     const level=p.vol/100;
     for(let j=from;j<Math.min(n,to);j++){
      const at=(j-from)*speed%m,i=Math.floor(at),f=at-i,k=Math.min(m-1,i+1);
      const wet=level*Math.min(1,Math.min(at,m-at)/speed/fade,(j-from)/fade,(Math.min(n,to)-j)/fade);
      pcm.left[j]+=(x.left[i]*(1-f)+x.left[k]*f)*wet;
      pcm.right[j]+=(x.right[i]*(1-f)+x.right[k]*f)*wet;
     }
    }
   }
  }
  if(!finish)return pcm;
  for(const ch of [pcm.left,pcm.right])for(let i=0;i<n;i++){
   const v=ch[i],over=Math.abs(v)-.90;
   if(over>0)ch[i]=Math.sign(v)*(.90+over/(1+over/.09));
  }
  return pcm;
 }
 function timing(len,mode,bars=selectedBars()){
  const ratio=mode?len*mode/cycle(bars):1;
  const delta=(ratio-1)*100;
  const direction=delta>=0?'+':'−';
  return mode?'Vitesse '+direction+Math.abs(delta).toFixed(1).replace('.',',')+' % · hauteur liée à la vitesse':
   len>cycle(bars)+.001?'Vitesse originale · les '+seconds(cycle(bars))+' premières du son':'Vitesse originale · reprise au début du bloc';
 }
 function details(){
  const p=selected();if(!p)return;
  const ok=current?.id===p.id;
  $('echo').textContent=ok&&current.echo?'« '+current.echo+' »':'';
  $('echo').hidden=!$('echo').textContent;
  $('pieceName').textContent=p.name;
  $('pieceOn').innerHTML=icon(p.on&&ok?'sound':'mute');press($('pieceOn'),ok&&p.on);
  $('pieceOn').setAttribute('aria-label',p.on?'Couper le fragment':'Rétablir le fragment');
  for(const el of ['pieceEdit','pieceOn','match','pieceMode','pieceVol'])$(el).disabled=!ok;
  $('pieceMode').value=p.mode;$('pieceVol').value=p.vol;paintRange($('pieceVol'));
  $('pieceInfo').textContent=ok?seconds(duration(current))+' · '+timing(duration(current),p.mode):loading?'Chargement…':'Audio absent de cet appareil. Importe le WAV ou choisis un autre fragment.';
 }
 function chain(){
  const q=state.sequence;
  $('piece').hidden=!q.length;
  if(!q.length){block=layer=0;return}
  block=Math.min(q.length-1,Math.max(0,block));layer=Math.min(layer,q[block].clips.length-1);
  const target=q[block];
  $('spanInfo').textContent=totalBars()+' mes. · '+form(state).bars+' au total';
  $('chain').innerHTML='';$('layers').innerHTML='';
  q.forEach((b,j)=>{
   const el=document.createElement('button');el.dataset.block=j;
   el.innerHTML='<small></small><strong></strong><canvas aria-hidden="true"></canvas>';
   el.querySelector('small').textContent=(j+1)+' · '+b.bars+' m.'+(b.clips.length>1?' ×'+b.clips.length:'');
   el.querySelector('strong').textContent=b.silent?'Silence':b.clips[0].name;
   el.classList.toggle('quiet',b.silent);
   el.title=b.clips.map(c=>c.name).join(' + ');press(el,j===block);
   el.onclick=()=>{block=j;layer=0;sync()};
   $('chain').append(el);
  });
  q.forEach((b,j)=>{
   const peaks=pool.get(b.clips[0].id)?.peaks;
   if(peaks)waveform($('chain').children[j].querySelector('canvas'),peaks);
  });
  target.clips.forEach((p,j)=>{
   const btn=document.createElement('button');btn.dataset.layer=j;
   btn.textContent=(j+1)+' · '+p.name;press(btn,j===layer);
   btn.onclick=()=>{layer=j;sync()};$('layers').append(btn);
  });
  $('layers').hidden=target.clips.length<2;
  $('blockLeft').disabled=block===0;$('blockRight').disabled=block===q.length-1;
  $('doubleBlock').disabled=totalBars()+target.bars>16;
  $('superpose').disabled=target.clips.length>=4;
  $('appendLoop').disabled=totalBars()>=16;
  $('blankBlock').textContent=target.silent?'Rétablir':'Silence';press($('blankBlock'),target.silent);
  $('clipBars').value=target.bars;
  for(const o of $('clipBars').options)o.disabled=totalBars()-target.bars+Number(o.value)>16;
  const active=$('chain').children[block],row=$('chain');
  if(active.offsetLeft<row.scrollLeft||active.offsetLeft+active.offsetWidth>row.scrollLeft+row.clientWidth)
   row.scrollLeft=active.offsetLeft-4;
 }
 function sync(){
  if(!ready)return;
  const keys=Array.from(new Set(state.sequence.flatMap(b=>b.clips.map(x=>x.id))));
  const request=keys.join('/');
  if(requested!==request){
   requested=request;
   for(const key of pool.keys())if(!keys.includes(key))pool.delete(key);
   const missing=keys.filter(k=>!pool.has(k));
   loading=missing.length>0;
   if(loading)Promise.all(missing.map(k=>get(k).catch(()=>null))).then(found=>{
    if(requested!==request)return;
    for(const clip of found)if(clip)pool.set(clip.id,clip);
    loading=false;sync();player.update();score();
   });
  }
  chain();current=pool.get(selected()?.id)||null;
  details();shelf();follow(0,-1,true);
 }
 function modify(fn,record=true){
  if(!selected())return;
  if(record)remember();fn(selected());persist();showHome();details();player.update();score();
 }
 function playBlock(){
  const bar=state.sequence.slice(0,block).reduce((sum,b)=>sum+b.bars,0);
  return play(bar);
 }
 function attach(x,mode=0,dest='add'){
  remember();pool.set(x.id,x);
  const p={id:x.id,name:x.name,vol:68,on:true,mode},q=state.sequence;
  if(dest==='replace'&&selected()){
   p.vol=selected().vol;p.on=selected().on;q[block].clips[layer]=p;
  }else if(dest==='layer'&&q[block]&&q[block].clips.length<4){
   layer=q[block].clips.push(p)-1;
  }else{
   if(totalBars()>=16){notice('Séquence pleine. Le son reste dans Fragments.');return}
   block=q.push({bars:Math.min(2,16-totalBars()),silent:false,clips:[p]})-1;layer=0;
  }
  update();
 }
 function remove(){
  remember();const q=state.sequence;
  q[block].clips.splice(layer,1);if(!q[block].clips.length)q.splice(block,1);
  layer=0;update();
 }
 function match(){
  if(!current||!selected())return;
  const choices=[1,2,4].map(mode=>({mode,bpm:cycle(selectedBars())*state.bpm/duration(current)/mode}))
   .filter(o=>o.bpm>=49.5&&o.bpm<=170.49).sort((a,b)=>Math.abs(a.bpm-state.bpm)-Math.abs(b.bpm-state.bpm));
  if(!choices.length)return notice('Ce passage ne tient pas dans le bloc entre 50 et 170 BPM. Ajuste la découpe.');
  const before=state.bpm;remember();
  state.bpm=Math.round(choices[0].bpm);selected().mode=choices[0].mode;update();
  notice(before+' → '+state.bpm+' BPM · '+state.meter+' · '+timing(duration(current),selected().mode));
 }
 function browse(dest='add'){
  if(dest!=='layer')dest='add';
  closeShelf();
  dialog(dest==='layer'?'Superposer au bloc '+(block+1):'Fragments',`
   <p>${index.size?'Touche un fragment pour le réécouter ou le jouer sur ce groove.':'Prélève un passage entre Début et Fin dans un fichier, ou joue quelques notes au micro. Tu pourras garder le son et ce qu’il t’évoque.'}</p>
   <input type="search" id="findCut" placeholder="Un titre, une sensation, un souvenir…" aria-label="Retrouver un fragment" ${index.size?'':'hidden'}>
   <div id="cutList"></div>
   <p id="nothing" hidden>Aucun fragment pour ces mots.</p>
   <div class="fragActions"><button type="button" class="outline" id="cutImport">${icon('phones')} Fichier</button><button type="button" class="outline" id="cutMic">${icon('mic')} Micro</button></div>
   <p>Seuls les extraits que tu gardes sont stockés dans ce navigateur.</p>`);
  const words=t=>t.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  $('findCut').oninput=e=>{
   const parts=words(e.target.value).trim().split(/\s+/);
   const rows=all('.cutRow');
   for(const node of rows)node.hidden=!parts.every(q=>node.dataset.search.includes(q));
   $('nothing').hidden=rows.some(el=>!el.hidden);
  };
  for(const item of Array.from(index.values()).sort((a,b)=>b.created-a.created)){
   const row=document.createElement('div');row.className='cutRow';
   row.dataset.search=words(item.name+' '+(item.echo||''));
   row.innerHTML='<button type="button"><strong></strong><canvas></canvas><small></small></button><button type="button" aria-label="Supprimer ce fragment">'+icon('trash')+'</button>';
   row.querySelector('strong').textContent=item.name;
   if(item.echo){
    const sub=document.createElement('em');sub.textContent=item.echo;
    row.querySelector('button').append(sub);
   }
   row.querySelector('small').textContent=seconds(item.length);
   $('cutList').append(row);
   waveform(row.querySelector('canvas'),item.peaks);
   row.firstChild.onclick=async()=>{
    const x=await get(item.id).catch(()=>null);
    if(!x)return notice('Ce fragment a été effacé.');
    edit(x,player.playing,dest);
   };
   row.lastChild.onclick=()=>{
    if(atlas.uses(item.id)||[...saved,home,state,base].some(s=>s?.sequence?.some(b=>b.clips.some(c=>c.id===item.id)))){
     row.querySelector('strong').textContent='Utilisé dans la séance, le parcours ou une idée';return;
    }
    dialog('Effacer ce fragment ?',`<p id="removeName"></p><button class="outline danger" type="submit">Effacer de cet appareil</button><button class="outline" id="cutCancel" type="button">Annuler</button>`,async()=>{
     try{if(!ram.has(item.id))await write(item.id);ram.delete(item.id);index.delete(item.id);if(current?.id===item.id)current=null;shelf();browse()}
     catch{$('removeName').textContent='Suppression impossible.'}
    });
    $('removeName').textContent=item.name;$('cutCancel').onclick=browse;
   };
  }
  $('cutImport').onclick=()=>{pending=dest;$('panel').close();listen()};
  $('cutMic').onclick=()=>record(dest);
 }
 function edit(x,resume=false,dest=pending){
  pending='add';
  const bars=dest==='add'?Math.min(2,Math.max(1,16-totalBars())):selectedBars();
  if(player.playing)player.stop();
  const n=x.left.length,rate=x.rate,data=x.peaks||peaks(x,340);
  let a=0,b=n,source=null,frame=0,ctx,done=false;
  const close=()=>{stop();ctx?.close().catch(()=>{});if(resume&&!done)play()};
  dialog('Un fragment',`
   <div class="cutIdentity"><input type="text" aria-label="Nom du fragment" id="cutName" maxlength="60">
   <input type="text" id="cutEcho" placeholder="Ça me rappelle…" aria-label="Ça me rappelle…" maxlength="210"></div>
   <canvas id="cutWave" aria-label="Passage retenu"></canvas>
   <div class="trim"><label for="cutStart">Début</label><input id="cutStart" type="range"><output id="cutA"></output></div>
   <div class="trim"><label for="cutEnd">Fin</label><input id="cutEnd" type="range"><output id="cutB"></output></div>
   <div class="fragActions"><button type="button" class="outline" id="cutPlay">Écouter</button><button type="button" class="outline" id="cutWav">Extraire WAV</button></div>
   <label>Dans le groove<select id="cutMode"><option value="0">Vitesse originale</option><option value="1">Caler sur ce bloc</option><option value="2">Deux passages par tour</option><option value="4">Quatre passages par tour</option></select></label>
   <p id="cutInfo"></p>
   <button id="cutUse" class="primary" type="submit">Garder et jouer avec</button>`,async()=>{
    if(done)return;
    done=true;stop();$('cutUse').disabled=true;
    const name=$('cutName').value.trim()||x.name,mode=+$('cutMode').value,echo=$('cutEcho').value.trim();
    let take=x,stored=true;
    if(!x.id||a!==0||b!==n||name!==x.name||echo!==(x.echo||'')){
     take={...slice(x,a,b),name,echo,id:id()};take.peaks=peaks(take);
     index.set(take.id,{id:take.id,name,echo,length:duration(take),peaks:take.peaks,created:Date.now()});
     try{await write(take.id,take)}catch{stored=false;ram.set(take.id,take)}
    }
    if(!$('panel').open||!$('cutUse'))return;
    attach(take,mode,dest);$('panel').close();arranger.mode(false);atlas.open('sequence');playBlock();
    if(!stored)notice('Stockage indisponible. Exporte ce fragment en WAV avant de fermer.');
   });
  $('panel').addEventListener('close',close,{once:true});
  $('cutName').value=x.name;$('cutEcho').value=x.echo||'';
  if(dest==='replace'&&x.id===selected()?.id)$('cutMode').value=selected().mode;
  $('cutUse').textContent=dest==='layer'?'Superposer et jouer':dest==='replace'?'Appliquer et jouer':state.sequence.length?'Ajouter à la suite et jouer':'Garder et jouer avec';
  function draw(now=-1){waveform($('cutWave'),data,a/n,b/n,now)}
  function stop(){
   cancelAnimationFrame(frame);if(source){source.stop();source.disconnect();source=null}
   if($('cutPlay')){$('cutPlay').textContent='Écouter';draw()}
  }
  function show(){
   for(const [which,t] of [['Start',a],['End',b]]){
    const el=$('cut'+which);el.min=0;el.max=n;el.step=1;el.value=t;paintRange(el);
    el.setAttribute('aria-valuetext',seconds(t/rate));
   }
   $('cutA').textContent=seconds(a/rate);$('cutB').textContent=seconds(b/rate);
   const len=(b-a)/rate;
   $('cutInfo').textContent=seconds(len)+' · '+state.meter+' · '+state.bpm+' BPM · '+bars+' mes. · '+timing(len,+$('cutMode').value,bars)+'. Le WAV conserve la vitesse originale.';
   draw();
  }
  const minimum=Math.min(n,Math.round(.1*rate));
  $('cutStart').oninput=e=>{stop();a=Math.min(+e.target.value,b-minimum);show()};
  $('cutEnd').oninput=e=>{stop();b=Math.max(+e.target.value,a+minimum);show()};
  $('cutMode').onchange=()=>{stop();show()};
  $('cutPlay').onclick=()=>{
   if(source){stop();return}
   ctx??=new (window.AudioContext||window.webkitAudioContext)();ctx.resume().catch(()=>{});
   const buf=ctx.createBuffer(2,b-a,rate);
   for(const [j,ch] of [x.left,x.right].entries()){
    const out=buf.getChannelData(j);
    for(let i=0;i<out.length;i++)out[i]=ch[a+i]*Math.min(1,i/(.004*rate),(out.length-i)/(.004*rate));
   }
   const gain=ctx.createGain();gain.gain.value=+$('gain').value/100;gain.connect(ctx.destination);
   source=ctx.createBufferSource();source.buffer=buf;source.loop=true;source.connect(gain);
   const ratio=+$('cutMode').value*buf.duration/cycle(bars)||1;
   source.playbackRate.value=ratio;
   const start=ctx.currentTime;
   source.start();$('cutPlay').textContent='Arrêter';
   function animate(){
    if(!source||!$('cutWave'))return;
    draw((a+((ctx.currentTime-start)*rate*ratio)%(b-a))/n);
    frame=requestAnimationFrame(animate);
   }
   animate();
  };
  $('cutWav').onclick=()=>saveFile(($('cutName').value.trim()||'Fragment')+'.wav',Drum.wav(slice(x,a,b)));
  show();
 }
 function record(dest='add'){
  if(dest!=='layer')dest='add';
  const resume=player.playing;if(resume)player.stop();
  let stream=null,rec=null,chunks=[],timer,closed=false,begin=0,active=false;
  dialog('Au micro',`
   <div id="micFace">${icon('mic')}<strong id="micClock">0,0 s</strong></div>
   <p id="micMsg">À toi de lancer la prise. Le groove se met en pause pour laisser le micro capter ta guitare. Jusqu’à une minute, sur cet appareil.</p>
   <button class="primary" type="button" id="record">Enregistrer</button>
   <button class="outline" type="button" id="raw" hidden>Garder la prise originale</button>
   <button class="outline" type="button" id="micFile">Choisir une prise du téléphone</button>`);
  function release(){clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());stream=null}
  function cancel(){
   closed=true;
   if(rec?.state==='recording')rec.stop();
   release();window.removeEventListener('pagehide',cancel);
   if(resume&&!active&&document.visibilityState==='visible')play();
  }
  $('panel').addEventListener('close',cancel,{once:true});
  window.addEventListener('pagehide',cancel,{once:true});
  $('micFile').onclick=()=>{pending=dest;active=true;$('panel').close();listen()};
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
   $('record').disabled=true;
   $('micMsg').textContent='Micro indisponible ici. Ouvre l’application en HTTPS ou choisis une prise enregistrée sur ton téléphone.';return;
  }
  function halt(){
   if(rec?.state!=='recording')return;
   rec.stop();release();
   $('record').disabled=true;$('micMsg').textContent='Ouverture de la prise…';
  }
  $('record').onclick=async()=>{
   if(rec?.state==='recording'){halt();return}
   $('record').disabled=$('micFile').disabled=true;
   $('micMsg').textContent='En attente de l’accès au micro…';
   try{
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
    if(closed||!$('panel').open){release();return}
    chunks=[];rec=new MediaRecorder(stream);
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    rec.onstop=async()=>{
     release();if(closed||!$('panel').open)return;
     const type=rec.mimeType||chunks[0]?.type||'audio/webm',blob=new Blob(chunks,{type});
     const ext=type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':'webm';
     const name='Prise '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
     const original=()=>saveFile(name+'.'+ext,blob,type);
     try{
      const x=await decode(blob,0,60,name);
      if(closed||!$('panel').open)return;
      active=true;$('panel').removeEventListener('close',cancel);cancel();
      edit(x,resume,dest);
      const raw=document.createElement('button');raw.type='button';raw.id='raw';raw.className='outline';raw.textContent='Garder la prise originale';raw.onclick=original;
      $('body').append(raw);
     }catch{
      if(closed||!$('micMsg'))return;
      $('micMsg').textContent='Décodage impossible. Garde la prise originale et essaie de l’ouvrir dans Écouter.';
      $('raw').hidden=false;$('raw').onclick=original;$('micFile').disabled=false;
     }
    };
    rec.start();begin=performance.now();
    $('micFace').classList.add('recording');$('record').textContent='Arrêter la prise';$('record').disabled=false;
    $('micMsg').textContent='Micro ouvert · enregistrement local';
    timer=setInterval(()=>{
     if(closed||!$('micClock')){release();return}
     const t=(performance.now()-begin)/1000;$('micClock').textContent=t.toFixed(1).replace('.',',')+' s';
     if(t>=60)halt();
    },70);
   }catch(e){
    release();if(closed||!$('micMsg'))return;
    $('record').disabled=$('micFile').disabled=false;
    $('micMsg').textContent=e.name==='NotAllowedError'?'Micro non autorisé. Tu peux reprendre une prise existante.':'Micro inaccessible. Vérifie le périphérique ou ouvre une prise existante.';
   }
  };
 }
 function init(){
  ready=true;$('threadOpen').onclick=$('recent').onclick=browse;
  $('mic').onclick=record;
  $('detach').onclick=remove;$('match').onclick=match;
  $('pieceOn').onclick=()=>modify(p=>{p.on=!p.on;if(p.on&&!p.vol)p.vol=68});
  $('pieceEdit').onclick=()=>{if(current)edit(current,player.playing,'replace')};
  $('appendLoop').onclick=()=>browse();$('superpose').onclick=()=>browse('layer');
  $('cueBlock').onclick=playBlock;
  $('blankBlock').onclick=()=>{remember();const b=state.sequence[block];b.silent=!b.silent;update()};
  $('doubleBlock').onclick=()=>{remember();const next=clone(state.sequence[block]);block++;state.sequence.splice(block,0,next);update()};
  $('clipBars').onchange=()=>{remember();state.sequence[block].bars=+$('clipBars').value;update()};
  const move=d=>{remember();const q=state.sequence,item=q.splice(block,1)[0];block+=d;q.splice(block,0,item);update()};
  $('blockLeft').onclick=()=>move(-1);$('blockRight').onclick=()=>move(1);
  $('pieceMode').onchange=()=>modify(p=>p.mode=+$('pieceMode').value);
  let drag=false;
  $('pieceVol').oninput=()=>{modify(p=>{p.vol=+$('pieceVol').value;p.on=p.vol>0},!drag);drag=true};
  $('pieceVol').onchange=$('pieceVol').onblur=()=>drag=false;
  new ResizeObserver(()=>follow(0,-1,true)).observe($('ribbon'));
  read('index').then(list=>{for(const v of list||[])index.set(v.id,v);shelf()}).catch(()=>{});
 }
 return {init,sync,follow,audible,energy,mix,mixFor,getClip:get,decode,edit,selected,resetTarget:()=>{pending='add'}};
})();

;
// Une seule séance et une seule horloge audio pour le jeu et les quatre éditeurs.
const atlas=(()=>{
// Des contours successifs passent de l'arrière de la forme à sa bouche.
const copper=['#ff9b64','#ff4727','#ffdb95','#f5301a','#601c14'];
const lights=[copper,
 ['#8ad6cb','#349ba4','#ffe5ab','#30c2b1','#103642'],
 ['#ffd687','#f79127','#fff5cd','#ffb43d','#65320d'],
 ['#b2a5f3','#a264b6','#ffd3ac','#ca87d8','#472345'],
 ['#ffb6a2','#fa566e','#ffdfa0','#ea6559','#5a2128']];
const meshes=new WeakMap();
function pattern(c){
 const weights=c.grid.map((row,n)=>c.mutes[n]?0:row.reduce((s,v,j)=>s+v*cos(j*.89),0)*c.drumVol/100);
 return {angle:-.46+.085*weights[0]+(c.harmony.bass?.24:0),phase:.24*weights[1]+.072*weights[2]+(c.harmony.keys?.7+.24*c.harmony.feel:0),ribs:c.harmony.keys?5:3,weight:c.harmony.bass?.087:0};
}

const tau=Math.PI*2;
const {sin,cos,pow,abs}=Math;
function sculpture(canvas,c,t,beat,hue=0,bend=0){
 const {angle,phase,ribs,weight}=pattern(c);
 const w=canvas.width,h=canvas.height,g=canvas.getContext('2d'),colors=lights[hue%lights.length];
 if(!w||!h)return;
 g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);
 const a=angle+.07*sin(t*.4)+bend*.28,ca=cos(a),sa=sin(a);
 const loops=Math.round(Math.min(186,Math.max(82,Math.min(w,h)*.225))),points=112;
 const count=(loops+1)*points*2;
 let p=meshes.get(canvas);
 if(!p||p.length!==count)meshes.set(canvas,p=new Float32Array(count));
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 const flare=ribs,seed=phase;
 const cur=.21*sin(.72*t+seed)+.035*beat+.38*bend;
 for(let j=0;j<=loops;j++){
  const u=j/loops,turn=u*tau;
  const x=.48*sin(turn-1.42+seed*.2)+.052*sin(turn*3+seed+t*.3);
  const y=.42*sin(turn+.21+seed*.24)+.055*cos(turn*2.7+seed+t*.44);
  const radius=(.48+.115*sin(turn*2.27+.9+seed)+.05*cos(turn*3+seed))*(1+.02*beat);
  const size=radius*(.21+.79*Math.min(1,Math.pow(Math.max(0,1-u)*5.2,.53)))*(.68+.32*Math.min(1,u*7));
  const spin=turn*.74+cur+seed;
  const tilt=.49+.46*sin(turn*1.28+seed+cur);
  const st=sin(tilt),ct=cos(tilt);
  const thick=.58+weight+.24*cos(turn*1.5+seed+t*.27);
  for(let i=0;i<points;i++){
   const k=i*tau/points;
   const r=size*(1+.195*cos(flare*k+spin)+.081*sin(k*2-turn*2+seed+cur)+.036*sin(7*k+turn+seed));
   const a=r*1.15*cos(k),b=r*thick*sin(k)+.11*r*sin(k*3+turn*1.4+seed+t*.38);
   const idx=(j*points+i)*2;
   const px=p[idx]=x+a*ct-b*st,py=p[idx+1]=y+b*ct+a*st;
   const xx=px*ca-py*sa,yy=px*sa+py*ca;
   minX=Math.min(minX,xx);minY=Math.min(minY,yy);
   maxX=Math.max(maxX,xx);maxY=Math.max(maxY,yy);
  }
 }
 // Cadrage sur les contours projetés, quelle que soit la métrique ou l'inclinaison.
 const scale=Math.min(w/(maxX-minX),h/(maxY-minY))*(.93+.022*Math.min(beat,1.6));
 g.translate((w-(maxX+minX)*scale)/2,(h-(maxY+minY)*scale)/2);g.scale(scale,scale);g.rotate(a);
 const light=g.createLinearGradient(-1,-.38,.84,.48);
 for(const [u,i] of [[0,2],[.14,0],[.28,1],[.39,4],[.59,3],[.72,2],[.84,0],[1,1]])light.addColorStop(u,colors[i]);
 const shadow=g.createLinearGradient(-.62,-.52,.62,.56);
 shadow.addColorStop(0,colors[4]);shadow.addColorStop(.42,'#281417');shadow.addColorStop(.76,colors[4]);shadow.addColorStop(1,'#23141e');
 for(let j=0;j<=loops;j++){
  const start=j*points*2,turn=j/loops*tau;
  g.beginPath();g.moveTo(p[start],p[start+1]);for(let k=start+2;k<start+points*2;k+=2)g.lineTo(p[k],p[k+1]);g.closePath();
  g.globalAlpha=1;
  g.fillStyle=shadow;g.fill();
  g.globalAlpha=.74+.25*sin(turn*3.4+cur+t*.58);
  g.lineWidth=1.12/scale+.0015;
  g.strokeStyle=light;
  if(j%17===0){g.lineWidth*=1.52;g.strokeStyle=colors[2]}
  if(j%17===1){g.strokeStyle=colors[3]}
  g.stroke();
 }
 g.globalAlpha=1;
}
// Deux mesures se lisent dans le sens horaire. Les anneaux du centre
// indiquent la durée des notes de basse et des accords.
function miniature(canvas,c,light){
 const g=canvas.getContext('2d'),s=c;
 canvas.width=canvas.height=224;g.translate(112,112);g.rotate(-Math.PI/2);
 const ink=light?'#162c40':'#ffe6c1',red=light?'#c73d19':'#fb6235',gold=light?'#a16a08':'#ffc979';
 const arc=(r,from,to,color,width)=>{
  g.beginPath();g.strokeStyle=color;g.lineWidth=width;g.arc(0,0,r,from*tau,to*tau);g.stroke();
 };
 for(let i=0;i<s.grid[0].length;i++){
  const a=i/s.grid[0].length;
  arc(102,a,a+.0025,ink,i%4?5:14);
  if(!c.drumVol)continue;
  for(let n=0;n<4;n++){
   const k=s.grid[n][i];
   if(!k||c.mutes[n])continue;
   g.globalAlpha=(.4+.2*k)*c.drumVol/100;
   arc(89-n*9,a,a+.012+.004*k,n===1?red:ink,4+2*k);
  }
  g.globalAlpha=1;
 }
 if(c.harmony.bass||c.harmony.keys||c.tab?.notes.length){
  const events=Band.events(s);
  for(const e of events){
   const bass=e.part==='bass';
   arc(bass?27:42+e.note%9,e.at/form(s).beats,(e.at+e.dur)/form(s).beats,bass?gold:red,bass?16:6);
  }
 }
 arc(9,0,1,ink,4);
}

 const titles={perform:'Jouer',music:'Accords',drums:'Batterie',tabEditor:'Tablature',sequence:'Séquence'};
 let panel='perform',trial,ready=false,avoidClick,frame=0,energy=0,previous=-1,lastBar=-1;
 const art=$('living'),desk=$('desk'),root=document.body;
 const key='canaptrack.parcours.1';
 let tree=[],index=-1,timer;
 try{
  const memo=JSON.parse(localStorage.getItem(key));
  if(memo&&Number.isInteger(memo.i)&&memo.rows?.[memo.i]&&memo.rows.length<=56&&memo.rows.every((n,i)=>Number.isInteger(n.p)&&n.p>=-1&&n.p<i&&valid(n.s))){
   tree=memo.rows;index=memo.i;
  }
 }catch{}
 function persistTree(){
  try{localStorage.setItem(key,JSON.stringify({rows:tree,i:index}))}catch{notice('Parcours temporaire. Exporte ta séance avant de fermer.')}
 }
 function checkpoint(){
  clearTimeout(timer);
  if(!ready||trial||index>=0&&!changed(tree[index].s,state))return;
  const found=tree.findIndex(n=>n.p===index&&!changed(n.s,state));
  index=found<0?tree.push({s:clone(state),p:index})-1:found;
  if(tree.length>56){
   tree.shift();index--;tree.forEach(n=>n.p=Math.max(-1,n.p-1));
  }
  persistTree();
 }
 function open(next){
  checkpoint();
  panel=next;
  root.dataset.view=next;
  const edit=panel!=='perform';
  $('studio').hidden=!edit;
  for(const name of Object.keys(titles))if(name!=='perform')$(name).hidden=name!==panel;
  for(const b of all('#desk [data-panel]'))press(b,b.dataset.panel===panel);
  $('editorName').textContent=titles[next];
  previous=-3;
  if(lastStep<0)follow(0,-1,-1,resting);
  $('editorScroll').scrollTop=0;
  if(panel==='tabEditor'){tabView.draw();tabView.follow(lastStep)}
  if(panel==='music'){score();showCard(Math.max(0,atSlot(state,lastSong)))}
  if(panel==='sequence'){fragments.sync();timeline();arranger.draw()}
  if(panel==='drums')drawGrid();
  if(motion&&edit)$('editorScroll').animate([{opacity:.55,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:200,easing:'ease-out'});
  resize();
 }
 function layoutTitle(){
  const el=$('name');el.style.fontSize='';
  const width=$('coverArea').clientWidth;
  if(!width)return;
  const max=width*(innerWidth>=941&&panel==='perform'?.48:.98);
  if(el.scrollWidth>max)el.style.fontSize=Math.floor(parseFloat(getComputedStyle(el).fontSize)*max/el.scrollWidth)+'px';
 }
 function resize(){
  layoutTitle();
  const w=art.clientWidth,h=art.clientHeight;if(!w||!h)return;
  const scale=Math.min(1.7,devicePixelRatio||1,1280/Math.max(w,h));
  art.width=Math.round(w*scale);art.height=Math.round(h*scale);
  sculpture(art,state,0,0);
 }
 let drag=0,bend=0;
 function loop(now){
  if(!document.hidden&&art.clientWidth&&motion&&!document.querySelector('dialog[open]')&&now-frame>(drag||bend?25:player.playing?42:80)){
   bend+=(drag-bend)*.32;
   if(!drag&&abs(bend)<.002)bend=0;
   frame=now;sculpture(art,state,now*.00072,energy,0,bend);energy*=.65;
  }
  requestAnimationFrame(loop);
 }
 // Une fin de grille incomplète reste silencieuse jusqu'au prochain cycle.
 function cue(s,pos,next){
  const f=form(s),p=pos%f.chordSteps;
  const boundary=f.slots.find(v=>v>p)??f.chordSteps;
  const landing=pos-p+boundary;
  const dest=landing>=f.steps?next:s;
  if(!dest||!(dest.harmony.keys||dest.harmony.bass))return '';
  const k=atSlot(dest,landing>=f.steps?0:landing),h=dest.harmony;
  return k<0||h.rests[k]?'—':symbols[pitch(h.root+h.chords[k][0])]+suffix[h.chords[k][1]];
 }
 function follow(phase,pos,song,rest){
  if(!ready)return;
  const m=metric(state),f=form(state);
  if(pos>=0){
   if(previous!==song){
    const hits=state.grid.map((row,j)=>state.mutes[j]?0:row[pos]||0);
    energy=Math.max(energy,state.drumVol/100*Math.max(hits[0]/3,hits[1]/4,hits[2]/10),fragments.energy(phase,song));
   }
   $('needle').style.left=phase*100+'%';
  }
  $('needle').hidden=pos<0;
  if(previous===song)return;
  previous=song;
  const bar=Math.floor(Math.max(0,song)/m.bar);
  const h=state.harmony,slot=atSlot(state,Math.max(0,song)),chord=slot>=0&&!h.rests[slot]?names()[slot]:'—';
  $('liveName').textContent=pos<0?(panel==='perform'?'Maintiens une flèche pour essayer':state.name):
   rest?'À toi':h.keys||h.bass?chord:state.name;
  $('liveThen').textContent=pos<0||rest||!(h.keys||h.bass)?'':cue(state,song,state);
  $('liveBars').textContent=pos<0?f.bars+' mes.':'M. '+(bar+1)+' / '+f.bars;
  if(panel==='sequence'&&(lastBar!==bar||pos<0)){
   lastBar=bar;
   all('#timeline [data-at]').forEach(x=>x.classList.toggle('here',pos>=0&&+x.dataset.at===bar));
   const b=$('timeline').querySelector('button.here');
   if(b){
    const row=$('timeline');
    if(b.offsetLeft+b.offsetWidth>row.scrollLeft+row.clientWidth||b.offsetLeft<row.scrollLeft+93)
      row.scrollLeft=Math.max(0,b.offsetLeft-106);
   }
  }
 }
 function timeline(){
  const s=state,h=s.harmony,m=metric(s),f=form(s),box=$('timeline'),offset=box.scrollLeft;
  const t=f.beats*60/s.bpm,fmt=t=>t.toLocaleString('fr-FR',{maximumFractionDigits:1});
  $('total').textContent=f.bars+' mesures · '+s.meter;
  $('duration').textContent=fmt(t)+' s';
  $('emptySeq').hidden=!!s.sequence.length;
  const cols=fn=>repeat(f.bars,fn),n=names(),tabs=s.tab.notes;
  let html='<div class="measures" style="--bars:'+f.bars+'"><b>Mesure</b>'+cols(i=>'<button data-at="'+i+'" aria-label="Jouer mesure '+(i+1)+'">'+(i+1)+'</button>');
  const row=(k,name,on,fn)=>{html+='<button class="laneName" data-lane="'+k+'" aria-pressed="'+on+'">'+name+'</button>'+cols(i=>'<div class="lane '+k+(on?'':' off')+'" data-at="'+i+'">'+fn(i)+'</div>')};
  function harmony(i){
   const parts=[];
   for(let j=0;j<m.bar;j++){
    const slot=atSlot(s,i*m.bar+j);
    if(slot>=0&&!h.rests[slot]&&(j===0||slot!==atSlot(s,i*m.bar+j-1)))parts.push(n[slot]);
   }
   return parts.length?parts[0]+(parts.length>1?' +'+(parts.length-1):''):'';
  }
  row('drums','Batterie',s.drumVol>0,i=>repeat(m.bar,j=>{
   const at=i%2*m.bar+j;
   const hit=s.grid.reduce((v,r,k)=>v+(s.mutes[k]?0:r[at]),0);
   return '<i style="height:'+Math.min(24,hit*3)+'px"></i>'
  }));
  row('music','Accords',h.keys,i=>harmony(i));
  row('low','Basse',h.bass,i=>harmony(i)?'━':'');
  row('tabEditor','Tab',s.tab.on&&tabs.length>0,i=>{
   const count=tabs.filter(x=>Math.floor(x.step/m.bar)===i%2).length;
   return count?count+(count===1?' note':' notes'):'';
  });
  const clips=s.sequence.flatMap((b,i)=>Array.from({length:b.bars},()=>b.silent?'—':'B'+(i+1)+(b.clips.length>1?' ×'+b.clips.length:'')));
  row('cuts','Boucles',fragments.audible(),i=>clips[i%(Math.ceil(clips.length/2)*2)]||'');
  box.innerHTML=html+'</div>';box.scrollLeft=offset;lastBar=-1;
 }
 function sync(){
  if(!ready)return;
  const m=metric(state),h=state.harmony;
  $('rate').textContent=state.bpm;$('meterText').textContent='BPM · '+state.meter;
  $('name').textContent=state.name;
  for(const [id,on] of [['quickBass',h.bass],['quickKeys',h.keys]]){
   press($(id),on);$(id).querySelector('i').innerHTML=icon(on?'check':'plus');
  }
  $('ticks').innerHTML=repeat(m.steps,i=>{
   const hit=state.grid.reduce((v,row,k)=>v+(state.mutes[k]?0:row[i]),0);
   const accent=m.cuts.includes(i%m.bar);
   return '<b style="height:'+(accent?14+hit:4+2*hit)+'px" class="'+(accent?'accent':'')+'"></b>';
  });
  if(panel==='sequence')timeline();
  arranger.sync();
  previous=-3;follow(0,lastStep,lastSong,resting);
  layoutTitle();
  if(!motion&&art.clientWidth)sculpture(art,state,0,0);
  if(!trial){clearTimeout(timer);timer=setTimeout(checkpoint,850)}
 }
 function refreshTrial(next){
  state=next;controls();score();redrawDial();sync();player.update();
 }
 function cancel(){
  if(!trial)return;
  const a=trial;clearTimeout(a.timer);
  if(a.active){
   if(!a.playing)player.stop();
   refreshTrial(a.previous);
   a.el.classList.remove('listening');$('toast').hidden=true;
  }
  trial=null;
 }
 function hold(el,get,choose){
  el.oncontextmenu=e=>e.preventDefault();
  el.onpointerdown=e=>{
   if(e.button!==0||trial||!e.isPrimary)return;
   checkpoint();
   el.setPointerCapture(e.pointerId);
   const a=trial={el,id:e.pointerId,x:e.clientX,y:e.clientY,previous:state,playing:player.playing};
   a.timer=setTimeout(()=>{
    if(a!==trial)return;
    const candidate=get();
    a.active=true;el.classList.add('listening');
    refreshTrial(candidate);if(!a.playing)player.start();
    if(!$('panel').open)notice('Essai · '+state.name+' · Relâche pour revenir');
   },235);
  };
  el.onpointermove=e=>{if(trial?.el===el&&!trial.active&&Math.hypot(e.clientX-trial.x,e.clientY-trial.y)>14)cancel()};
  el.onpointerup=e=>{
   if(trial?.el!==el||trial.id!==e.pointerId)return;
   const held=trial.active;avoidClick=performance.now()+430;cancel();if(!held)choose();
  };
  el.onpointercancel=el.onlostpointercapture=()=>{if(trial?.el===el)cancel()};
  el.onclick=e=>{if(!e.detail||!avoidClick||performance.now()>avoidClick){checkpoint();choose()}};
 }

 function journey(){
  checkpoint();
  dialog('Parcours','<p>Maintiens un cercle pour écouter ou touche-le pour reprendre cette version. Les 56 dernières étapes restent sur cet appareil.</p><div id="trail"></div><div class="trailFoot"><button type="button" class="outline" id="clearTrail">Effacer le parcours</button><button type="button" class="primary" id="ideasJump">Mes idées</button></div>');
  const box=$('trail'),nodes=[],lines=[];
  tree.forEach(({s},j)=>{
   const el=document.createElement('button');el.type='button';el.dataset.node=j;
   el.innerHTML='<canvas aria-hidden="true"></canvas><strong></strong><small></small>';
   el.querySelector('strong').textContent=s.name;
   const h=s.harmony,desc=[s.drumVol?'Batt.':'',h.keys?timbres[h.tone]:'',h.bass?'Basse':'',s.tab.on&&s.tab.notes.length?'Tab':'',s.sequence.length?'Boucles':''].filter(Boolean);
   el.querySelector('small').textContent=s.bpm+' BPM · '+s.meter+' · '+desc.join(' + ');
   miniature(el.firstChild,s,true);press(el,j===index);box.append(el);
   hold(el,()=>clone(s),()=>{index=j;persistTree();$('panel').close();load(s)});
  });
  for(const el of box.children){
   const circle=el.firstChild;
   nodes.push({x:el.offsetLeft+circle.offsetLeft+circle.offsetWidth/2,y:el.offsetTop+circle.offsetTop+circle.offsetHeight/2});
  }
  tree.forEach((v,j)=>{
   if(v.p<0)return;
   const a=nodes[v.p],b=nodes[j],x=box.clientWidth/2+(j%4-1)*6;
   lines.push('<path d="M'+a.x+' '+a.y+' C'+x+' '+a.y+' '+(x+14)+' '+a.y+' '+x+' '+((a.y+b.y)*.5)+' S'+x+' '+b.y+' '+b.x+' '+b.y+'" stroke="'+['#163b54','#d64720','#b88319'][j%3]+'"/>');
  });
  box.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 '+box.clientWidth+' '+box.scrollHeight+'" preserveAspectRatio="none" fill="none" stroke-width="1.5">'+lines.join('')+'</svg>');
  box.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  $('ideasJump').onclick=()=>{$('panel').close();tab=1;library();openShelf()};
  $('clearTrail').onclick=()=>{
   dialog('Effacer le parcours ?','<p>La séance actuelle, les idées gardées et les fragments restent en place.</p><button class="primary" type="submit">Effacer les étapes</button>',()=>{
    tree=[];index=-1;checkpoint();$('panel').close();
   });
  };
 }
 function init(){
  ready=true;
  arranger.init();
  all('#desk [data-panel]').forEach(btn=>btn.onclick=()=>open(btn.dataset.panel));
  $('closeEdit').onclick=()=>open('perform');
  $('showStyles').onclick=()=>{tab=0;library();openShelf()};
  $('travel').onclick=journey;
  $('ear').onclick=listen;
  $('settings').onclick=()=>{$('clockPanel').showModal();sizeCanvas()};
  $('doneClock').onclick=$('tempoOK').onclick=()=>$('clockPanel').close();
  $('clockPanel').onclose=()=>{layout=null;checkpoint()};
  $('miniPlay').onclick=toggle;
  $('extras').addEventListener('click',e=>{if(e.target.closest('button:not(#speaker)'))$('extras').hidePopover()},true);
  for(const [id,d] of [['prev',-1],['next',1]])hold($(id),()=>variation(state.index+d),()=>pick(state.index+d));
  for(const [id,k] of [['quickBass','bass'],['quickKeys','keys']]){
   hold($(id),()=>{
    const s=clone(state),h=s.harmony;h[k]=!h[k];
    if(k==='keys'&&!h.keyVol)h.keyVol=72;
    if(k==='bass'&&!h.bassVol)h.bassVol=72;
    return s;
   },()=>$(k).click());
  }
  $('timeline').onclick=e=>{
   const cell=e.target.closest('button');if(!cell)return;
   if(cell.dataset.at!=null){play(+cell.dataset.at);return}
   const k=cell.dataset.lane;
   if(k==='cuts'){$('threadOpen').click();return}
   if(k==='low'){$('bass').click();return}
   if(k==='music'){$('keys').click();return}
   if(k==='drums'){$('muteDrum').click();return}
   if(k==='tabEditor'){
    if(!state.tab.notes.length){open('tabEditor');return}
    remember();state.tab.on=!state.tab.on;update();
   }
  };
  let swipe;
  $('coverArea').onpointerdown=e=>{
   if(e.target.closest('button'))return;
   swipe={x:e.clientX,y:e.clientY};$('coverArea').setPointerCapture(e.pointerId);
  };
  $('coverArea').onpointermove=e=>{if(swipe)drag=Math.max(-1,Math.min(1,(e.clientX-swipe.x)/125))};
  $('coverArea').onpointercancel=$('coverArea').onlostpointercapture=()=>{swipe=null;drag=0};
  $('coverArea').onpointerup=e=>{
   if(!swipe)return;
   const x=e.clientX-swipe.x,y=e.clientY-swipe.y;swipe=null;drag=0;
   if(abs(x)>45&&abs(x)>abs(y)*1.3){checkpoint();pick(state.index-Math.sign(x))}
  };
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();checkpoint()}});
  window.addEventListener('pagehide',checkpoint);
  $('panel').addEventListener('close',cancel);
  new ResizeObserver(resize).observe(art);
  document.fonts.ready.then(resize);
  requestAnimationFrame(loop);open('perform');
 }
 return {init,open,sync,follow,hold,checkpoint,stamp:miniature,sculpture,cue,previewing:()=>!!trial,uses:id=>arranger.uses(id)||tree.some(n=>n.s.sequence.some(b=>b.clips.some(p=>p.id===id))),escape:()=>{if(panel!=='perform'&&!$('extras').matches(':popover-open'))open('perform')}};
})();

;
// Une section est une photographie indépendante du pupitre, audio référencé localement.
const arranger=(()=>{
 const key='canaptrack.arrangement.1',tones=['#ff9b6b','#a1d6c6','#f5ce70','#cfbcdf','#f7a8a4'];
 const colors=i=>tones[i%tones.length];
 const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 let rows=[],undo=[],chosen=0,expanded=false,ready=false,writing=null;
 const validRows=r=>Array.isArray(r)&&r.length<=16&&r.every(x=>x&&valid(x.s)&&typeof x.label==='string'&&x.label.trim()&&x.label.length<=38&&Number.isInteger(x.repeats)&&x.repeats>=1&&x.repeats<=8)&&suiteAudio.duration(r)<=180.000001;
 const length=r=>form(r.s).bars*r.repeats;
 const total=()=>rows.reduce((n,r)=>n+length(r),0);
 const summary=()=>total()+' mes. · '+time(Math.round(suiteAudio.duration(rows)));
 const parts=s=>{
  const h=s.harmony;
  return [s.drumVol&&!s.mutes.every(Boolean)?'Batterie':'',h.bass&&h.bassVol?'Basse':'',h.keys&&h.keyVol?timbres[h.tone]:'',s.tab.on&&s.tab.notes.length?'Tab':'',s.sequence.some(b=>!b.silent&&b.clips.some(p=>p.on&&p.vol))?'Audio':''].filter(Boolean).join(' · ')||'Silence';
 };
 const detail=s=>s.bpm+' BPM · '+s.meter+' · '+form(s).bars+' mes.';
 function rememberParts(){
  undo.push({rows,chosen});
  if(undo.length>24)undo.shift();
 }
 function save(){
  try{localStorage.setItem(key,JSON.stringify(rows))}catch{notice('Arrangement en mémoire temporaire. Exporte ta séance en JSON.')}
  draw();
 }
 function change(next,index,record=true){
  if(!validRows(next)){
   notice('Limite de 16 sections et 3 minutes. Réduis le nombre de tours.');return false;
  }
  if(record)rememberParts();
  rows=next;chosen=Math.max(0,Math.min(index,rows.length-1));save();
  return true;
 }
 function sync(){
  if(!ready)return;
  $('partCount').textContent=rows.length||'';
  $('performSong').hidden=!rows.length;
  $('performSong').querySelector('span').textContent='Morceau · '+time(Math.round(suiteAudio.duration(rows)));
  $('songHint').textContent='Boucle actuelle · '+detail(state)+' · '+parts(state);
  if(!rows.length&&expanded)firstOptions();
 }
 function firstOptions(){
  const s=state;
  const can=s.drumVol>0&&s.grid.some((row,j)=>!s.mutes[j]&&row.some(Boolean))&&
   !s.harmony.rests.every(Boolean)&&form(s).beats*60/s.bpm<=60;
  $('trioSong').hidden=!can;
  $('firstHint').textContent=can?'Ajoute ta boucle telle quelle ou crée trois sections d’un geste. La batterie ouvre, la basse la rejoint, puis les accords entrent avec tes autres pistes.':
   'Garde ta boucle comme première section. Change la grille ou le rythme, puis ajoute la nouvelle version.';
 }
 function trio(){
  if(rows.length)return;
  const turns=form(state).beats*60/state.bpm<=45?2:1;
  const list=['Intro','Duo','Ensemble'].map((label,i)=>{
   const s=clone(state),h=s.harmony;
   h.bass=i>0;h.keys=i===2;
   if(h.bass&&!h.bassVol)h.bassVol=72;
   if(h.keys&&!h.keyVol)h.keyVol=72;
   if(i<2){s.tab.on=false;for(const b of s.sequence)b.silent=true}
   return {label,s,repeats:i===2?turns:1};
  });
  if(change(list,0))concert(0);
 }
 function mode(song){
  expanded=song;
  press($('modeLoop'),!song);press($('modeSong'),song);
  $('loopEditor').hidden=song;$('songEditor').hidden=!song;
  if($('editorScroll'))$('editorScroll').scrollTop=0;
  if(song)draw();
  else if(!$('sequence').hidden)fragments.sync();
 }
 function draw(){
  sync();
  if(!expanded||!ready)return;
  const list=$('songList'),line=$('songOverview'),has=!!rows.length;
  $('startSong').hidden=has;
  $('allPlay').hidden=$('allPlay').disabled=!has;$('songExport').hidden=$('songExport').disabled=!has;
  $('trioSong').hidden=true;
  if(!has)firstOptions();
  $('recover').hidden=!has&&!undo.length;
  $('recover').disabled=!undo.length;$('newPart').disabled=rows.length>=16;
  $('songSummary').textContent=has?summary():'Première section';
  list.replaceChildren();line.replaceChildren();line.hidden=!has;
  if(!has)atlas.sculpture($('songArt'),state,1.3,0);
  rows.forEach((r,j)=>{
   const el=document.createElement('div'),cue=document.createElement('button');
   cue.type='button';cue.title=r.label+' · '+length(r)+' mesures';
   cue.setAttribute('aria-label','Sélectionner '+r.label);cue.style.flex=String(length(r));
   cue.style.background=colors(j);cue.textContent=j+1;press(cue,j===chosen);
   cue.onclick=()=>{chosen=j;draw();reveal()};line.append(cue);
   el.className='setRow';el.dataset.index=j;el.style.setProperty('--section',colors(j));
   el.innerHTML='<button class="sectionMain"><b></b><span><strong></strong><small></small></span><em></em></button><button class="runPart">'+icon('play')+'</button>';
   const main=el.firstChild;
   press(main,chosen===j);
   main.querySelector('b').textContent=String(j+1).padStart(2,'0');
   main.querySelector('strong').textContent=r.label;
   main.querySelector('small').textContent=r.s.name+' · '+detail(r.s);
   main.querySelector('em').textContent='×'+r.repeats;
   main.onclick=()=>{chosen=j;draw();reveal()};
   el.lastChild.setAttribute('aria-label','Jouer à partir de '+r.label);
   el.lastChild.onclick=()=>concert(j);
   if(chosen===j){
    const actions=document.createElement('div');actions.className='partActions';
    actions.innerHTML='<p></p><div><button data-op="up" aria-label="Monter" title="Monter">'+icon('prev')+'</button><button data-op="down" aria-label="Descendre" title="Descendre">'+icon('next')+'</button><button data-op="edit">Régler</button><button data-op="copy">Copier</button><button data-op="load">Reprendre</button></div>';
    actions.firstChild.textContent=parts(r.s);
    actions.querySelector('[data-op=up]').disabled=!j;
    actions.querySelector('[data-op=down]').disabled=j===rows.length-1;
    actions.querySelector('[data-op=copy]').disabled=rows.length>=16;
    actions.onclick=e=>{
     const op=e.target.closest('button')?.dataset.op;if(!op)return;
     if(op==='edit')return edit(j);
     if(op==='load'){
      atlas.checkpoint();load(r.s);mode(false);
      notice('Boucle reprise. Pour changer la section, ouvre Arrangement puis Régler.');return;
     }
     const next=rows.slice(),at=j+(op==='up'?-1:1);
     if(op==='copy')next.splice(at,0,{...r,label:(r.label+' bis').slice(0,38)});
     else next.splice(at,0,...next.splice(j,1));
     if(change(next,at))reveal();
    };
    el.append(actions);
   }
   list.append(el);
  });
 }
 function reveal(){
  $('songList').children[chosen]?.scrollIntoView({block:'nearest',behavior:motion?'smooth':'instant'});
 }
 function edit(j){
  const item=rows[j],adding=!item;
  let replace=adding;
  dialog(adding?'Nouvelle section':'Section '+(j+1),`
   <label>Nom de la section<input id="partTitle" maxlength="38" autocomplete="off" required></label>
   <div id="shortcuts"></div>
   <div class="sectionCount"><label for="partRepeats">Répétitions</label><select id="partRepeats">${repeat(8,i=>'<option value="'+(i+1)+'">'+(i+1)+(i?' tours':' tour')+'</option>')}</select></div>
   ${adding?'':'<label class="switch"><input id="swapSource" type="checkbox"><b></b>Remplacer par la boucle actuelle</label>'}
   <div id="partPreview"><strong></strong><p></p></div>
   <p role="status" id="partError"></p>
   <button id="submitPart" type="submit" class="primary">${adding?'Ajouter au morceau':'Appliquer'}</button>
   ${adding?'':'<button id="removePart" type="button" class="outline danger">Retirer la section</button>'}`,()=>{
    const label=$('partTitle').value.trim();
    if(!label){$('partTitle').focus();return}
    const next=rows.slice();
    next[j]={label,s:clone(replace?state:item.s),repeats:+$('partRepeats').value};
    if(!validRows(next)){$('partError').textContent='Maximum 16 sections et 3 minutes. Raccourcis la boucle ou retire un tour.';return}
    $('panel').close();change(next,j);mode(true);reveal();
   });
  $('partTitle').value=item?.label||'Partie '+String.fromCharCode(65+j);
  $('partRepeats').value=item?.repeats||1;
  for(const label of ['Intro','Couplet','Refrain','Pont','Solo','Outro']){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.onclick=()=>$('partTitle').value=label;$('shortcuts').append(b);
  }
  function preview(){
   const s=replace?state:item.s,n=+$('partRepeats').value;
   $('partPreview').firstChild.textContent=s.name+' · '+detail(s);
   $('partPreview').lastChild.textContent=parts(s)+' · '+form(s).bars*n+' mesures au total';
   $('partError').textContent='';
  }
  $('partRepeats').onchange=preview;
  if(!adding){
   $('swapSource').onchange=e=>{replace=e.target.checked;preview()};
   $('removePart').onclick=()=>{
    $('panel').close();change(rows.filter((_,k)=>k!==j),j);
    notice('Section retirée. La flèche de l’arrangement permet de la rétablir.');
   };
  }
  preview();$('partTitle').select();
 }
 function file(ext,data,type){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));
  a.download='Canaptrack-'+total()+'-mesures.'+ext;a.href=url;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
 }
 function files(){
  if(!rows.length)return;
  $('songFiles').hidden=false;$('songInfo').textContent='Arrangement · '+summary();
  const status=$('fileStatus'),wav=$('songWav');
  $('songMid').onclick=()=>{
   try{file('mid',suiteMidi(rows),'audio/midi')}catch(e){status.textContent=e.message}
  };
  wav.onclick=async()=>{
   if(writing){writing.abort();return}
   const task=writing=new AbortController();
   const abort=()=>task.abort();
   $('panel').addEventListener('close',abort,{once:true});
   wav.textContent='Annuler';
   try{
    const pcm=await suiteAudio.render(rows,v=>status.textContent='Préparation du WAV · '+Math.round(100*v)+' %',task.signal);
    if(!task.signal.aborted){
     file('wav',Drum.wav(pcm),'audio/wav');status.textContent='WAV prêt · '+summary();
    }
   }catch(e){status.textContent=task.signal.aborted?'Export annulé.':e.message}
   finally{$('panel').removeEventListener('close',abort);if(task===writing)writing=null;wav.textContent='Morceau WAV'}
  };
 }

 let active=null;
 const modal=$('concert');
 async function concert(first){
  if(active||!rows.length)return;
  player.stop();
  const controller=new AbortController(),art=$('setArt');
  const duration=suiteAudio.duration(rows);
  const base=active={controller,index:first,beat:-1,key:'',sec:-1,offset:0,stamp:-1,loop:false,duration,source:null,raf:0};
  const go=$('showPlay'),message=$('showMessage'),ribbon=$('showRibbon');
  const buttons=[$('showPrev'),go,$('showNext'),$('replaySong')];
  for(const b of buttons)b.disabled=true;
  $('bigChord').textContent='…';$('showLabel').textContent=rows[first].label;
  $('showBar').textContent='';$('showThen').textContent='';$('showBeat').replaceChildren();$('nextSection').textContent='';
  $('quitSong').lastChild.textContent=document.body.dataset.view==='perform'?'Jouer':'Arrangement';
  message.textContent='Préparation…';go.setAttribute('aria-label','Jouer');
  $('showTime').textContent=time(Math.round(duration));press($('replaySong'),false);
  go.innerHTML=icon('play');ribbon.replaceChildren();
  modal.showModal();
  const area=art.getContext('2d');area.clearRect(0,0,art.width,art.height);
  modal.addEventListener('close',terminate,{once:true});
  $('quitSong').onclick=()=>modal.close();
  function terminate(){
   controller.abort();cancelAnimationFrame(base.raf);
   base.source?.stop();base.ctx?.close().catch(()=>{});
   for(const b of buttons)b.onclick=null;
   ribbon.replaceChildren();active=null;
   base.pcm=null;base.buffer=null;
  }
  try{
   const ctx=base.ctx=new (window.AudioContext||window.webkitAudioContext)();
   const gain=ctx.createGain();gain.connect(ctx.destination);gain.gain.value=+$('gain').value/100;
   await ctx.resume();
   if(controller.signal.aborted)return;
   const pcm=base.pcm=await suiteAudio.render(rows,v=>message.textContent='Préparation · '+Math.round(100*v)+' %',controller.signal);
   if(controller.signal.aborted)return;
   const buffer=base.buffer=ctx.createBuffer(2,pcm.left.length,pcm.rate);
   buffer.copyToChannel(pcm.left,0);buffer.copyToChannel(pcm.right,1);
   const wave=buffer.getChannelData(0);pcm.left=pcm.right=null;
   const spans=pcm.spans;
   const startOf=i=>spans.find(p=>p.index===i).start;
   const endOf=i=>i+1<rows.length?startOf(i+1):buffer.duration;
   const now=()=>base.source?Math.max(0,ctx.currentTime-base.origin)%(base.loop?buffer.duration:Infinity):base.offset;
   rows.forEach((r,i)=>{
    const el=document.createElement('button');el.textContent=r.label;
    el.setAttribute('aria-label','Rejoindre '+r.label);el.title=r.label;
    el.style.setProperty('--section',colors(i));el.style.flex=String(endOf(i)-startOf(i));
    el.onclick=()=>begin(startOf(i));ribbon.append(el);
   });
   function stop(){
    if(!base.source)return;
    const src=base.source;base.source=null;src.onended=null;
    const f=src.fade.gain,t=ctx.currentTime;
    f.cancelScheduledValues(t);f.setTargetAtTime(0,t,.003);src.stop(t+.02);
   }
   function begin(at){
    stop();
    ctx.resume().catch(()=>{message.textContent='Relance la lecture.'});
    const src=base.source=ctx.createBufferSource();
    src.buffer=buffer;src.loop=base.loop;src.fade=ctx.createGain();src.connect(src.fade);src.fade.connect(gain);
    const t=ctx.currentTime+.006;
    src.fade.gain.setValueAtTime(0,t);src.fade.gain.linearRampToValueAtTime(1,t+.006);
    base.offset=at;base.origin=t-at;src.start(t,at);
    src.onended=()=>{
     if(src!==base.source||controller.signal.aborted)return;
     base.source=null;base.offset=buffer.duration;base.key='';base.sec=-1;
     go.innerHTML=icon('play');go.setAttribute('aria-label','Rejouer');
    };
    message.textContent='';go.setAttribute('aria-label','Pause');
    go.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>';
   }
   function update(){
    if(controller.signal.aborted)return;
    base.raf=requestAnimationFrame(update);
    const t=Math.min(now(),buffer.duration-.00001);
    const span=spans.find(x=>t<x.end)||spans.at(-1),i=span.index,{s,label,repeats}=rows[i];
    const f=form(s),m=metric(s),at=Math.max(0,(t-span.start)/(span.end-span.start)*f.steps);
    const bar=Math.floor(at/m.bar),beat=m.cuts.findIndex(n=>n>at%m.bar)-1;
    const fresh=base.stamp!==i;
    if(fresh){
     base.index=base.stamp=i;
     modal.style.setProperty('--section',colors(i));
     $('showLabel').textContent=label;$('showLabel').title=label;
     $('showBeat').innerHTML=repeat(m.groups.length,()=>'<i></i>');
     for(let j=0;j<rows.length;j++){
      press(ribbon.children[j],i===j);ribbon.children[j].style.setProperty('--read',j<i?'100%':'0%');
     }
     ribbon.children[i].scrollIntoView({block:'nearest',inline:'nearest',behavior:motion?'smooth':'instant'});
     $('showPrev').disabled=i===0&&t<.12;$('showNext').disabled=i===rows.length-1;
    }
    const finished=!base.source&&base.offset===buffer.duration;
    const sec=finished?Math.round(duration):Math.floor(t);
    if(sec!==base.sec){
     $('showTime').textContent=time(sec)+' / '+time(Math.round(duration));base.sec=sec;
     $('showPrev').disabled=i===0&&sec===0;
    }
    const k=atSlot(s,Math.floor(at)),h=s.harmony;
    const showChord=h.keys||h.bass;
    const chord=showChord?(k<0||h.rests[k]?'—':symbols[pitch(h.root+h.chords[k][0])]+suffix[h.chords[k][1]]):grooves[s.index].style;
    const token=[i,span.turn,bar,k,beat,base.loop].join('.');
    if(base.key!==token){
     base.key=token;
     if($('bigChord').textContent!==chord){
      $('bigChord').textContent=chord;$('bigChord').classList.toggle('long',chord.length>5);
      if(motion)$('bigChord').animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:150});
     }
     Array.from($('showBeat').children).forEach((el,j)=>el.classList.toggle('beatOn',j===beat));
     $('showBar').textContent='Mesure '+(bar+1)+' / '+f.bars+(repeats>1?' · Tour '+(span.turn+1)+' / '+repeats:'')+' · '+s.bpm+' BPM · '+s.meter;
     const left=f.bars*(repeats-span.turn)-bar;
     const target=rows[i+1]||(base.loop?rows[0]:null);
     const next=span.turn+1<repeats?s:target?.s;
     $('showThen').textContent=finished||!showChord?'':atlas.cue(s,Math.floor(at),next);
     $('nextSection').textContent=finished?'Fin du morceau':(target?'Ensuite · '+target.label:'Fin')+' dans '+left+(left===1?' mesure':' mesures');
    }
    ribbon.children[i].style.setProperty('--read',100*(t-startOf(i))/(endOf(i)-startOf(i))+'%');
    const ms=performance.now();
    const scale=Math.min(1.7,devicePixelRatio||1,1280/Math.max(art.clientWidth,art.clientHeight,1));
    const w=Math.round(scale*art.clientWidth),height=Math.round(scale*art.clientHeight);
    const resize=w!==art.width||height!==art.height;
    if(w&&height&&(resize||fresh||motion&&base.source&&ms-(base.frame||0)>42)){
     if(resize){art.width=w;art.height=height}
     base.frame=ms;let sum=0;
     const p=Math.floor(t*pcm.rate);
     for(let j=p;j<Math.min(p+1200,wave.length);j+=4)sum+=wave[j]*wave[j];
     base.power=Math.max((base.power||0)*.72,Math.min(1.6,Math.sqrt(sum/300)*6));
     atlas.sculpture(art,s,motion?t*.94:0,motion?base.power:0,i);
    }
   }
   for(const b of buttons)b.disabled=false;
   go.onclick=()=>{
    if(!base.source){begin(base.offset>=buffer.duration?0:base.offset);return}
    base.offset=Math.min(now(),buffer.duration-.001);stop();
    go.innerHTML=icon('play');go.setAttribute('aria-label','Reprendre');
   };
   $('showPrev').onclick=()=>begin(startOf(Math.max(0,base.index-1)));
   $('showNext').onclick=()=>begin(startOf(Math.min(rows.length-1,base.index+1)));
   $('replaySong').onclick=()=>{
    const pos=now();base.loop=!base.loop;press($('replaySong'),base.loop);
    if(base.source){base.source.loop=base.loop;base.origin=ctx.currentTime-pos}
   };
   begin(startOf(first));update();
  }catch(e){
   if(!controller.signal.aborted){
    message.textContent=e.name==='RangeError'?'Mémoire insuffisante. Réduis le nombre de sections.':e.message;
    $('bigChord').textContent='—';
   }
  }
 }
 function restore(list){if(change(clone(list),0)){atlas.open('sequence');mode(true)}}
 function init(){
  try{const saved=JSON.parse(localStorage.getItem(key));if(validRows(saved))rows=saved}catch{}
  ready=true;$('modeLoop').onclick=()=>mode(false);$('modeSong').onclick=()=>mode(true);
  $('allPlay').onclick=$('performSong').onclick=()=>concert(0);
  $('trioSong').onclick=trio;
  $('newPart').onclick=$('toSong').onclick=()=>edit(rows.length);
  $('songExport').onclick=exportsPanel;
  $('recover').onclick=()=>{const last=undo.pop();if(last){$('toast').hidden=true;change(last.rows,last.chosen,false)}};
  sync();
 }
 return {init,mode,draw,sync,validRows,restore,rows:()=>rows,files,
  uses:id=>rows.some(r=>r.s.sequence.some(b=>b.clips.some(p=>p.id===id)))};
})();

;
function dialog(title,html,done){
 $('panelTitle').textContent=title;$('body').innerHTML=html;
 $('form').onsubmit=e=>{e.preventDefault();done?.()};
 if(!$('panel').open)$('panel').showModal();
}
function saveIdea(){
 dialog('Garder une idée',`
 <label>Nom<input type="text" id="title" maxlength="42" required autocomplete="off"></label>
 <label>Note ou morceau associé<textarea id="note" maxlength="1000" placeholder="Une ligne de basse, un titre, un passage…"></textarea></label>
 <label class="switch"><input type="checkbox" id="pin" checked><b></b>En faire mon point de départ</label>
 <p>${disk?'Les idées restent dans ce navigateur.':'Stockage indisponible. Exporte cette idée avant de fermer.'}</p>
 <button class="primary" type="submit">Garder dans mes idées</button>`,()=>{
  const name=$('title').value.trim();
  if(!name){$('title').focus();return}
  state={...clone(state),name,note:$('note').value.trim(),id:Date.now()};
  saved.unshift(clone(state));base=clone(state);historySteps=[];
  if($('pin').checked)home=clone(state);
  $('panel').close();tab=1;update();
  notice(disk?'Idée gardée dans ce navigateur.':'Mémoire temporaire. Utilise Exporter pour garder ton idée.');
 });
 $('title').value=state.name;$('title').select();$('note').value=state.note;
}
function manage(g){
 dialog('Gérer mon idée',`<p id="itemName"></p>
 <button type="button" class="outline" id="newHome">Définir comme point de départ</button>
 <button type="button" class="outline danger" id="remove">Supprimer cette idée</button>`);
 $('itemName').textContent=g.name+' · '+g.bpm+' BPM';
 $('newHome').onclick=()=>{home=clone(g);persist();showHome();$('panel').close();closeShelf();notice('Nouveau point de départ.')};
 $('remove').onclick=()=>{
  dialog('Supprimer cette idée ?',`<p id="itemName"></p><button class="outline danger" type="submit">Confirmer la suppression</button>`,()=>{
   saved=saved.filter(x=>x.id!==g.id);
   if(home?.id===g.id)home=null;
   if(state.id===g.id){delete state.id;delete base.id;historySteps=[]}
   library();showHome();persist();$('panel').close();
  });
  $('itemName').textContent=g.name;
 };
}
function compareKits(){
 if(state.drumVol===0){notice('Remonte le volume de la batterie pour comparer les kits.');return}
 if(state.grid.every((lane,k)=>state.mutes[k]||!lane.some(Boolean))){
  notice('Active au moins une piste de batterie pour comparer.');return;
 }
 const before=player.playing;
 const takes=[0,3].map(kit=>Drum.render({...state,kit}));
 const rms=({left,right})=>{
  let sum=0;
  for(let i=0;i<left.length;i++)sum+=left[i]*left[i]+right[i]*right[i];
  return Math.sqrt(sum/(left.length*2));
 };
 // On baisse uniquement le côté le plus fort. La séance reste intacte.
 const level=takes.map(rms),target=Math.min(...level);
 if(!(target>0)){notice('Aucune frappe audible.');return}
 takes.forEach((take,i)=>{
  const trim=target/level[i];
  for(const a of [take.left,take.right])for(let n=0;n<a.length;n++)a[n]*=trim;
 });
 dialog('Comparer les batteries',`
 <p id="compareTitle"></p>
 <div class="ab"><button type="button" id="aKit"><strong>A</strong>Feutré<small>Synthèse</small></button>
 <button type="button" id="bKit"><strong>B</strong>Acoustique<small>Prises de batterie</small></button></div>
 <button type="button" class="primary" id="abPlay"></button>
 <p id="db"></p><p>Seule la batterie joue pendant la comparaison. Ferme cette fenêtre pour retrouver ta séance.</p>`);
 $('compareTitle').textContent=state.name+' · '+state.bpm+' BPM · swing '+state.swing+' %';
 $('db').textContent='Niveau moyen ajusté à '+(20*Math.log10(target)).toLocaleString('fr-FR',{maximumFractionDigits:1})+' dBFS RMS sur les deux versions.';
 const show=()=>$('abPlay').textContent=player.playing?'Arrêter':'Écouter';
 function select(i){
  press($('aKit'),i===0);press($('bKit'),i===1);player.audition(takes[i]);show();
 }
 $('aKit').onclick=()=>select(0);$('bKit').onclick=()=>select(1);
 $('abPlay').onclick=()=>{if(player.playing)player.stop();else player.start().then(show);show()};
 select(state.kit===0?0:1);
 $('panel').addEventListener('close',()=>{
  if(!before)player.stop();
  player.audition(null);
  if(before&&!player.playing)player.start();
 },{once:true});
}
function help(){
 dialog('Jouer avec Canaptrack',`
 <p><strong>Pupitre.</strong> Choisis un éditeur en bas. Jouer retrouve la vue animée. Touche le nom du style pour le changer. Maintiens une flèche pour essayer et relâche pour revenir. Touche le tempo pour régler la mesure. L’icône des branches retrouve tes essais dans Parcours.</p>
 <p><strong>Une grille, plusieurs tours.</strong> Touche le disque pour démarrer ou arrêter. La batterie et la tablature se répètent par deux mesures. La grille et les fragments peuvent s’étendre jusqu’à seize mesures. Touche le nombre de BPM pour choisir parmi neuf signatures rythmiques. Tape au moins trois fois sur Tap pour donner le tempo à la noire.</p>
 <p><strong>Accords.</strong> Touche un accord pour l’entendre, le crayon pour le modifier. Active les accords et la basse séparément. Choisis un son, puis un jeu plaqué, syncopé, en arpège aux doigts, montant ou descendant, en pompe, en cocotte ou en contretemps. + Accord ajoute une case à la fin. Doubler recopie la grille à la suite. Le crayon permet de déplacer, dupliquer, supprimer et choisir la durée ou le silence.</p>
 <p><strong>Relais.</strong> Active les accords. Écoute un ou deux tours, puis prends leur place pendant autant de tours. L’alternance continue jusqu’à ce que tu choisisses « Sans relais ».</p>
 <p><strong>Tab.</strong> Choisis une durée et une case (0 à vide), puis touche une corde. Le mi aigu est en haut. Fais glisser une note, ou utilise Déplacer pour changer de mesure ou de case. Tu peux choisir un timbre différent des accords.</p>
 <p><strong>Fragments.</strong> Dans Écouter, marque Début et Fin, puis découpe le passage. Micro ouvre l’enregistreur. Garde un souvenir avec le son et retrouve-le en touchant l’onde colorée. Modifier le nom ou la découpe crée une nouvelle version.</p>
 <p><strong>Séquence.</strong> Ajoute un fragment à la suite ou superpose jusqu’à quatre sons sur le même bloc. Sélectionne un bloc pour changer sa durée, le déplacer ou le dupliquer. Silence coupe ce bloc sans changer son emplacement. La croix retire la prise sélectionnée de la séquence.</p>
 <p><strong>Arrangement.</strong> Dans Séquence, ajoute la boucle, donne un nom à ta section et choisis le nombre de tours. Modifie ensuite la boucle et ajoute la section suivante. Tout jouer enchaîne le morceau. La flèche près du nom de la section annonce l’accord suivant. Pour retravailler une section, touche Reprendre. Valide les changements dans Régler avec « Remplacer par la boucle actuelle ». Limite de 16 sections et 3 minutes.</p>
 <p><strong>Calage.</strong> Naturel garde la vitesse et repart au début de chaque tour. Calé change aussi la hauteur. Adapter le tempo rapproche le groove de ta prise. Utilise Annuler pour comparer.</p>
 <p><strong>Batterie.</strong> Choisis une frappe de 1 à 3. Touche une case pour la poser ou l’effacer, le nom de la piste pour la couper. Le curseur sous le kit règle toute la batterie. En reggae, les accords tombent sur les « et » avec une attaque courte. Coupe les accords pour entendre ce que joue le charleston.</p>
 <p><strong>Scène.</strong> Touche le nom du motif pour parcourir les cinq animations. Le plein écran est disponible si ton navigateur le permet.</p>
 <label class="switch"><input type="checkbox" id="motion"><b></b>Animation des motifs</label>
 <div class="volume"><span>Volume</span><input id="gainHelp" aria-label="Volume général" type="range" min="0" max="100"></div>
 <p><strong>Explorer.</strong> Garde une idée comme point de départ. Change de groove avec les flèches ou ouvre un morceau local et marque A et B. Le bouton Retour retrouve ton idée.</p>
 <p><strong>Retrouver sa séance.</strong> Les idées restent dans ce navigateur. Utilise Exporter puis JSON pour les transférer. Les fichiers écoutés restent sur ton appareil.</p>
 <p><strong>Sons CC0.</strong> Virtuosity Drums (Austin McMahon, Versilian Studios et Karoryfer Samples), contrebasse Sneakybass de Karoryfer Samples, piano Steinway B et Stage FM (TX81Z) de VCSL, orgue FreePats (setBfree). Guitare classique espagnole de FreePats. Les trois autres batteries sont simulées.</p>`);
 const v=$('gainHelp');v.value=$('gain').value;v.style.cssText='--fill:var(--ink);--rail:#dce1ea;flex:1;margin-left:12px';paintRange(v);
 v.oninput=()=>{$('gain').value=v.value;volume();paintRange(v);persist()};
 $('motion').checked=motion;
 $('motion').onchange=()=>{motion=$('motion').checked;sizeCanvas()};
}
function download(ext,data,type){
 const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
 a.href=url;
  a.download=state.name.replace(/[^\p{L}\p{N} -]/gu,'_')+'-'+state.bpm+'bpm'+(ext==='json'?(arranger.rows().length?'-arrangement':'-detour-v5'):'')+'.'+ext;
 document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),20000);
}
function exportsPanel(){
 dialog('Exporter',`
 <div id="songFiles" hidden>
  <strong id="songInfo"></strong>
  <div class="filePair"><button type="button" class="outline" id="songWav">Morceau WAV</button><button type="button" class="outline" id="songMid">Morceau MIDI</button></div>
  <p id="fileStatus" role="status"></p>
 </div>
 <p id="summary"></p>
 <button type="button" class="outline" id="wav">${icon('download')} Boucle WAV</button>
 <button type="button" class="outline" id="mid">${icon('download')} Pistes MIDI</button>
 <p>Toute la séquence avec les pistes actives. Le relais s’applique uniquement à la lecture. Le WAV reprend les timbres de Canaptrack. Le MIDI utilise les instruments de ton logiciel.</p>
 <button type="button" class="outline" id="json">${icon('download')} Séance et idées · JSON</button>
 <button type="button" class="outline" id="restore">Importer une séance</button>
 <input id="file" type="file" accept=".json,application/json" hidden>
 <p id="status" role="status">Séances 1 à 6. Le JSON garde l’arrangement et les liens vers tes fragments locaux. Pour les emporter, exporte aussi leur WAV depuis Fragments. Le MIDI ne contient aucun enregistrement.</p>`);
 arranger.files();
 $('summary').textContent=state.name+' · '+state.meter+' · '+state.bpm+' BPM · '+form(state).bars+' mesures · '+(form(state).beats*60/state.bpm).toLocaleString('fr-FR',{maximumFractionDigits:2})+' s';
 if(isSilent()){
  $('summary').textContent+=' · Toutes les pistes sont silencieuses.';
  $('wav').disabled=$('mid').disabled=true;
 }
 $('wav').onclick=()=>download('wav',Drum.wav(fragments.mix(Band.render(state))),'audio/wav');
 $('mid').onclick=()=>download('mid',bandMidi(state),'audio/midi');
 $('json').onclick=()=>download('json',JSON.stringify({...(arranger.rows().length?{detour:6,arrangement:arranger.rows()}:{detour:5}),state,saved,home,base,lock:$('lock').checked,gain:Number($('gain').value)}),'application/json');
 $('restore').onclick=()=>$('file').click();
 $('file').onchange=async()=>{
  const file=$('file').files[0];if(!file)return;
  try{
   if(file.size>5e6)throw Error();
   const d=JSON.parse(await file.text());
   if(![1,2,3,4,5,6].includes(d.detour)||!Array.isArray(d.saved))throw Error();
   if(d.detour===6&&!arranger.validRows(d.arrangement))throw Error();
   if(d.detour<3){
    for(const obj of [d.state,d.home,d.base,...d.saved]){
     if(!obj)continue;
     oldState(obj);obj.relay=0;
    }
   }
   if(d.detour<4)for(const obj of [d.state,d.home,d.base,...d.saved])if(obj){obj.tab.tone=3;obj.piece=null}
   if(d.detour<5)for(const obj of [d.state,d.home,d.base,...d.saved])if(obj){
    obj.harmony.durations=Array(obj.harmony.chords.length).fill('half');
    obj.harmony.rests=Array(obj.harmony.chords.length).fill(false);
    obj.sequence=obj.piece?[{bars:2,clips:[obj.piece],silent:false}]:[];delete obj.piece;
   }
   for(const s of [d.state,d.home,d.base,...d.saved])if(s&&!s.id&&grooves[s.index])s.name=grooves[s.index].style;
   if(!valid(d.state)||!d.saved.every(valid)||(d.home!=null&&!valid(d.home))||(d.base!=null&&!valid(d.base)))throw Error();
   // Conserver les liens avec une idée même si son identifiant est déjà pris ici.
   const key=({id,...idea})=>JSON.stringify(idea);
   const keep=new Map(saved.map(s=>[key(s),s.id])),remap=new Map();
   const ids=new Map(saved.map(s=>[s.id,key(s)]));let id=Date.now();
   for(const g of d.saved){
    const old=g.id,k=key(g);
    if(ids.get(old)===k)continue;
    if((ids.has(old)||!Number.isSafeInteger(old))&&keep.has(k)){
     if(Number.isSafeInteger(old))remap.set(old,keep.get(k));
     continue;
    }
    if(ids.has(old)||!Number.isSafeInteger(old)){
     while(ids.has(id))id++;
     g.id=id++;
    }
    if(Number.isSafeInteger(old))remap.set(old,g.id);
    ids.set(g.id,k);keep.set(k,g.id);saved.push(g);
   }
   for(const obj of [d.state,d.home,d.base])if(obj&&remap.has(obj.id))obj.id=remap.get(obj.id);
   if(typeof d.lock==='boolean')$('lock').checked=d.lock;
   if(Number.isFinite(d.gain)&&d.gain>=0&&d.gain<=100){$('gain').value=d.gain;volume()}
   home=d.home===undefined?clone(d.state):d.home;tab=saved.length?1:0;load(d.state);
   if(valid(d.base)){base=clone(d.base);showHome();persist()}
   if(d.detour===6)arranger.restore(d.arrangement);
   $('panel').close();notice(disk?'Séance importée.':'Séance ouverte en mémoire temporaire.');
  }catch{$('status').textContent='Fichier illisible. Choisis une séance JSON exportée par Canaptrack.'}
  $('file').value='';
 };
}
bind();

})();