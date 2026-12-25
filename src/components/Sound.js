import React, { useState } from 'react';
import { GoMute, GoUnmute } from 'react-icons/go';
import { Button } from '../styledComponents/Button';
import { storage } from '../storage';
import dice from '../audio/diceSound.mp3';
import keep from '../audio/swish.mp3';
import message from '../audio/intuition.mp3';

const files = { dice, keep, message };
const loaded = {};
let muted = storage.get('muted') === '1';

export function playSound(name) {
  if (muted) return;
  loaded[name] = loaded[name] || new Audio(files[name]);
  loaded[name].currentTime = 0;
  // Browsers refuse sound until the player has clicked something
  const playing = loaded[name].play();
  if (playing) playing.catch(() => {});
}

export default function SoundToggle() {
  const [isMuted, setIsMuted] = useState(muted);

  function toggle() {
    muted = !muted;
    storage.set('muted', muted ? '1' : '0');
    setIsMuted(muted);
  }

  return (
    <Button onClick={toggle} aria-pressed={!isMuted} aria-label='Sound' title={isMuted ? 'Sound is off' : 'Sound is on'}>
      {isMuted ? <GoMute /> : <GoUnmute />}
    </Button>
  );
}
