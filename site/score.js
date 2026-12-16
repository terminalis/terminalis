function createScore(cues) {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const grain = noise.getChannelData(0);
  for (let i = 0; i < grain.length; i++) grain[i] = Math.random() * 2 - 1;

  const room = ctx.createBuffer(2, ctx.sampleRate * 1.5, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = room.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
  }

  let dry, hall;
  function openTake() {
    if (dry) [dry, hall].forEach(node => node.disconnect());
    dry = ctx.createGain();
    dry.connect(master);
    hall = ctx.createConvolver();
    hall.buffer = room;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    hall.connect(wet).connect(dry);
  }

  function output(pan, echoes) {
    const gain = ctx.createGain();
    const side = ctx.createStereoPanner();
    gain.gain.value = 0;
    side.pan.value = pan;
    gain.connect(side).connect(dry);
    if (echoes) side.connect(hall);
    return gain;
  }

  function oscillate(target, freq, at, until) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(freq, at);
    osc.connect(target);
    osc.start(at);
    osc.stop(until);
    return osc;
  }

  function gate(param, at, dur, vol, edge) {
    param.setValueAtTime(0, at);
    param.linearRampToValueAtTime(vol, at + edge);
    param.setValueAtTime(vol, at + dur - edge);
    param.linearRampToValueAtTime(0, at + dur);
  }

  function sine(at, freq, dur, vol, pan = 0) {
    const out = output(pan, false);
    gate(out.gain, at, dur, vol, 0.002);
    oscillate(out, freq, at, at + dur + 0.01);
  }

  function ping(at, freq, dur, vol, pan = 0) {
    const out = output(pan, true);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(vol, at + 0.004);
    out.gain.setTargetAtTime(0, at + 0.004, dur / 4);
    oscillate(out, freq, at, at + dur * 2);
  }

  function drone(at, freq, dur, vol, beat = 0.4) {
    [-1, 1].forEach(side => {
      const out = output(side * 0.8, false);
      out.gain.setValueAtTime(0, at);
      out.gain.linearRampToValueAtTime(vol, at + dur * 0.3);
      out.gain.setValueAtTime(vol, at + dur);
      out.gain.linearRampToValueAtTime(0, at + dur * 1.3);
      oscillate(out, freq + (side * beat) / 2, at, at + dur * 1.3);
    });
  }

  function hiss(at, dur, freq, pan, echoes, to = freq) {
    const out = output(pan, echoes);
    const src = ctx.createBufferSource();
    const shape = ctx.createBiquadFilter();
    src.buffer = noise;
    src.loop = true;
    shape.type = 'bandpass';
    shape.frequency.setValueAtTime(freq, at);
    shape.frequency.exponentialRampToValueAtTime(to, at + dur);
    src.connect(shape).connect(out);
    src.start(at, Math.random());
    src.stop(at + dur + 0.01);
    return out.gain;
  }

  const burst = (at, dur, vol, freq, pan = 0) => gate(hiss(at, dur, freq, pan, false), at, dur, vol, 0.001);
  const tick = (at, vol = 0.3, pan = 0) => burst(at, 0.005, vol, 5200, pan);

  function sweep(at, dur, vol, from, to) {
    const gain = hiss(at, dur, from, 0, true, to);
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(vol, at + dur);
  }

  function thud(at, vol = 0.5, from = 130) {
    const out = output(0, false);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(vol, at + 0.002);
    out.gain.setTargetAtTime(0, at + 0.05, 0.09);
    const osc = oscillate(out, from, at, at + 1);
    osc.frequency.exponentialRampToValueAtTime(46, at + 0.07);
  }

  function hush(at, dur) {
    dry.gain.setTargetAtTime(0, at, 0.008);
    dry.gain.setTargetAtTime(1, at + dur, 0.05);
  }

  const tools = { sine, ping, drone, burst, tick, sweep, thud, hush };
  const events = cues
    .map(([time, tool, ...args]) => ({ time, play: at => tools[tool](at, ...args) }))
    .sort((a, b) => a.time - b.time);

  let origin = 0;
  let next = 0;
  let muted = false;
  return {
    now: () => ctx.currentTime - origin,
    seek(time) {
      openTake();
      origin = ctx.currentTime - time;
      next = events.findIndex(event => event.time >= time);
      if (next < 0) next = events.length;
    },
    feed() {
      const horizon = ctx.currentTime - origin + 0.3;
      while (next < events.length && events[next].time < horizon) {
        const event = events[next++];
        event.play(Math.max(ctx.currentTime, origin + event.time));
      }
    },
    pause: () => ctx.suspend(),
    resume: () => ctx.resume(),
    toggleMute() {
      muted = !muted;
      master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
      return muted;
    },
  };
}
