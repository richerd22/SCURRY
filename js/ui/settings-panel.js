// SCURRY - the settings drawer on the pause screen.
import { S } from '../state.js';
import { changeSetting } from '../systems/settings.js';
import { setVolume } from '../systems/audio.js';

export function initSettingsPanel() {
  const panel = document.getElementById('settings');
  const inputs = [...panel.querySelectorAll('[data-setting]')];
  const show = () => {
    for (const input of inputs) {
      const value = S.settings[input.dataset.setting];
      if (input.type === 'checkbox') input.checked = value;
      else input.value = value;
    }
    document.getElementById('snow-setting').hidden = !S.pantryEarned;
  };
  panel.addEventListener('toggle', show);
  panel.addEventListener('input', e => {
    const { setting } = e.target.dataset;
    if (!setting) return;
    changeSetting(setting, e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value));
    setVolume(S.settings.sound);
  });
  setVolume(S.settings.sound);
  show();
}
