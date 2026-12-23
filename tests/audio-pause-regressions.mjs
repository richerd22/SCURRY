import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {sampleAudioZones} from '../js/systems/audio-zones.js';
import {MAP} from '../js/state.js';
const src=readFileSync(new URL('../js/systems/audio.js',import.meta.url),'utf8');
test('park ambience has distinct, clock-wrapping quiet profiles',async()=>{
  const m=await import('data:text/javascript;base64,'+Buffer.from(src+'\n// ambience rules instance').toString('base64'));
  assert.equal(m.ambienceProfile(6),'dawn');
  assert.equal(m.ambienceProfile(12),'day');
  assert.equal(m.ambienceProfile(17.6),'golden');
  assert.equal(m.ambienceProfile(20),'evening');
  assert.equal(m.ambienceProfile(2),'night');
  assert.equal(m.ambienceProfile(26),m.ambienceProfile(2),'clock wraps');
  for(const profile of ['dawn','day','golden','evening','night']){
    const delay=m.ambienceDelay(profile,()=>.5);
    assert.ok(delay>=2300&&delay<=7000,profile+' remains sparse');
  }
});
test('mute before first gesture sets master gain to zero and starts no timer',async()=>{
  const priorW=globalThis.window,priorSet=globalThis.setTimeout,priorClear=globalThis.clearTimeout;
  let created=0,timers=0,cancelled=0,ctx;
  class FakeAudio{
    constructor(){this.state='running';this.destination={};this.gains=[];ctx=this;created++;}
    createGain(){const gain={gain:{value:0},connect(){}};this.gains.push(gain);return gain;}
    suspend(){this.state='suspended';return Promise.resolve();}
    resume(){this.state='running';return Promise.resolve();}
  }
  try{
    globalThis.window={AudioContext:FakeAudio};
    globalThis.setTimeout=()=>++timers;
    globalThis.clearTimeout=()=>{cancelled++;};
    const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
    m.setMuted(true);
    m.initAudio();
    assert.equal(created,1);
    assert.equal(ctx.gains[0].gain.value,0,'saved mute must apply on context creation');
    assert.equal(timers,0,'muted game does not schedule birds/crickets');
    m.setMuted(false);
    assert.equal(ctx.gains[0].gain.value,.5);
    assert.equal(timers,1,'unmuting starts one ambience timer');
    m.initAudio();m.setGameAudioPaused(false);
    assert.equal(timers,1,'repeated starts do not duplicate timers');
    m.setGameAudioPaused(true);
    assert.equal(ctx.state,'suspended');
    assert.equal(cancelled,1,'pause actually cancels ambient timer');
    m.setGameAudioPaused(false);
    assert.equal(ctx.state,'running');
    assert.equal(timers,2,'resume starts only one replacement timer');
    m.setMuted(true);
    assert.equal(cancelled,2,'mute cancels active timer too');
    m.setGameAudioPaused(true);
    m.setGameAudioPaused(false);
    assert.equal(timers,2,'resuming while still muted does not wake timer');
    assert.equal(ctx.gains[0].gain.value,0);
    assert.equal(created,1,'one audio context for entire session');
  }finally{
    if(priorW===undefined)delete globalThis.window;else globalThis.window=priorW;
    globalThis.setTimeout=priorSet;
    globalThis.clearTimeout=priorClear;
  }
});
test('pause before any WebAudio gesture is safe and schedules nothing',async()=>{
  const priorSet=globalThis.setTimeout;
  let called=0;globalThis.setTimeout=()=>{called++;return 1;};
  try{
    const m=await import('data:text/javascript;base64,'+
      Buffer.from(src+'\n// second independent instance').toString('base64'));
    m.setGameAudioPaused(true);
    assert.equal(m.isGameAudioPaused(),true);
    m.setGameAudioPaused(false);
    assert.equal(m.isGameAudioPaused(),false);
    assert.equal(called,0);
  }finally{globalThis.setTimeout=priorSet;}
});
test('touch UI exposes a separate accessible sound control and main wires it to saved mute state',()=>{
  const touch=readFileSync(new URL('../js/ui/touch.js',import.meta.url),'utf8');
  const main=readFileSync(new URL('../js/main.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/id="btn-mute"[^>]*aria-label="Toggle sound"[^>]*aria-pressed="false"/);
  assert.match(touch,/muteButton\?\.addEventListener\('click'/);
  assert.match(touch,/muteButton\.textContent = muted \? 'SOUND OFF' : 'SOUND ON'/);
  assert.match(main,/onToggleMute: \(\) =>/);
  assert.match(main,/isMuted,/);
});
test('ambience follows shore distance, ear direction, street edges and station portals',()=>{
  const sample=(x,z,flags={},yaw=0,y=0)=>sampleAudioZones({pos:{x,y,z},yaw,...flags},6,true);
  const bank=sample(-103,0), around=sample(-103,0,{},Math.PI);
  assert.ok(bank.water>.8 && bank.waterPan<-.8);
  assert.ok(around.waterPan>.8);
  assert.equal(sample(-86,0).water<bank.water,true);
  assert.equal(sample(-103,0,{},0,45).water,0);
  assert.ok(sample(-46,0).street>.9);
  assert.equal(sample(54,0).street,0);
  assert.ok(sample(165.6,-79).transit>.5);
  assert.equal(sample(54,0).transit,0);
  for(const realm of ['inFenway','inGarden','inCityHall','inEsplanade','inBurrow','inHollow']){
    const z=sample(-103,0,{[realm]:true});
    assert.equal(z.water+z.street+z.transit,0,realm);
  }
  const t=sample(8076,-7990,{inMBTA:true});
  assert.ok(t.enclosed>.5 && t.transit>.8 && t.wind===0);
  assert.equal(sample(0,0,{inBurrow:true}).enclosed,1);
});
test('Charles Street gain and pan stay continuous across both curbs and the center at both ends',()=>{
  const at=(x,z=0,yaw=0)=>sampleAudioZones({pos:{x,y:0,z},yaw},12,false);
  const center=(MAP.charlesMinX+MAP.charlesMaxX)/2;
  for(const z of [MAP.minZ, MAP.garden.minZ-3, 0, MAP.garden.maxZ+3, MAP.maxZ]){
    for(const x of [MAP.charlesMinX,center,MAP.charlesMaxX]){
      for(const yaw of [0,Math.PI/2]){
        const west=at(x-.001,z,yaw), east=at(x+.001,z,yaw);
        assert.ok(west.street>.85 && east.street>.85);
        assert.ok(Math.abs(west.street-east.street)<.001,`gain jump at ${x}, ${z}`);
        assert.ok(Math.abs(west.streetPan-east.streetPan)<.001,`pan jump at ${x}, ${z}`);
      }
    }
  }
  assert.ok(at(MAP.charlesMinX).streetPan>.9,'traffic is east at the west curb');
  assert.equal(at(center).streetPan,0);
  assert.ok(at(-46).streetPan<0,'traffic is west on the eastern half of the road');
});
test('train rumble follows the simulated MBTA maintenance window without muting station enclosure',()=>{
  const underground={pos:{x:8076,y:0,z:-7990},yaw:0,inMBTA:true};
  const surface={pos:{x:165.6,y:0,z:-79},yaw:0};
  for(const hour of [1.5,3,4.99,27]){
    const station=sampleAudioZones(underground,hour,false);
    assert.equal(station.transit,0);
    assert.equal(station.enclosed,.78);
    assert.equal(sampleAudioZones(surface,hour,false).transit,0);
  }
  for(const hour of [1.49,5,12]){
    assert.ok(sampleAudioZones(underground,hour,false).transit>.8);
    assert.ok(sampleAudioZones(surface,hour,false).transit>.5);
  }
});
