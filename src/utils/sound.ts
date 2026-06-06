/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

/**
 * Play a simple diagnostic beep
 */
export function playBeep(frequency = 880, duration = 0.15, type: OscillatorType = "sine") {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    
    // Smooth volume fade-out to avoid pop noises
    gainNode.gain.setValueAtTime(0.15, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (error) {
    console.warn("Audio Context blocked or unsupported:", error);
  }
}

/**
 * Play a polite but persistent medicine alarm ring (Buzzer sound)
 */
export function playMedicineAlarm() {
  // Beepa three times in rapid succession
  playBeep(987.77, 0.1, "triangle"); // B5
  setTimeout(() => playBeep(987.77, 0.1, "triangle"), 150);
  setTimeout(() => playBeep(987.77, 0.1, "triangle"), 300);
}

/**
 * Play a melodic high success sound when confirming pill takes
 */
export function playSuccessBell() {
  try {
    const ctx = getAudioContext();
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 (Major Chime)
    
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        osc.type = "sine";
        
        gainNode.gain.setValueAtTime(0.12, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
        
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
      }, idx * 80);
    });
  } catch (error) {
    console.warn("Audio Context play failure:", error);
  }
}

/**
 * Play an urgent siren alarm for caregivers when a pill is missed
 */
export function playCaregiverSiren() {
  try {
    const ctx = getAudioContext();
    const duration = 0.8;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = "sine";
    // Slide frequency from 400Hz to 800Hz and back to create a siren effect
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(880, ctx.currentTime + 0.4);
    osc.frequency.linearRampToValueAtTime(440, ctx.currentTime + duration);

    gainNode.gain.setValueAtTime(0.1, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (err) {
    console.warn("Audio warning blocked", err);
  }
}
