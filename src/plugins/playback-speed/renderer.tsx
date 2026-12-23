import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';

import { t } from '@/i18n';
import {
  isMusicOrVideoTrack,
  isPlayerMenu,
} from '@/plugins/utils/renderer/check';
import { addAudioEffect, getAudioContext } from '@/providers/audio-output';
import { getSongMenu } from '@/providers/dom-elements';

import { MenuSlider } from './components/slider';
import { createPitchNode, pitchRatio } from './pitch';

const MIN_PLAYBACK_SPEED = 0.07;
const MAX_PLAYBACK_SPEED = 16;

const forcePlaybackRate = (e: Event) => {
  if (e.target instanceof HTMLVideoElement) {
    const videoElement = e.target;
    if (videoElement.playbackRate !== speed()) {
      videoElement.playbackRate = speed();
    }
  }
};

const roundToTwo = (n: number) => Math.round(n * 1e2) / 1e2;

const [speed, setSpeed] = createSignal(1);
const [pitch, setPitch] = createSignal(0);
const sliderContainer = document.createElement('div');

// Asked for once, however fast the slider moves
let pitchNode: Promise<AudioWorkletNode> | undefined;
let removePitch: (() => void) | undefined;
// In semitones. The sound goes through the shifter only while it has work.
const changePitch = async (semitones: number) => {
  setPitch(Math.min(Math.max(Math.round(semitones), -12), 12));
  const context = getAudioContext();
  if (!context) return;
  if (pitch() !== 0) {
    const node = await (pitchNode ??= createPitchNode(context));
    node.parameters.get('ratio')!.value = pitchRatio(pitch());
    // The slider may be back at 0 by now
    if (pitch() !== 0) {
      removePitch ??= addAudioEffect([node]);
      return;
    }
  }
  removePitch?.();
  removePitch = undefined;
};

// Another plugin's speed, such as mpv-keys', becomes this plugin's speed, which
// it then keeps on the video. Cancelling tells the sender it was taken.
const takeSpeed = (e: Event) => {
  const targetSpeed = Number((e as CustomEvent<number>).detail);
  if (isNaN(targetSpeed)) return;
  e.preventDefault();
  setSpeed(
    Math.min(Math.max(MIN_PLAYBACK_SPEED, targetSpeed), MAX_PLAYBACK_SPEED),
  );
  const videoElement = document.querySelector<HTMLVideoElement>('video');
  if (videoElement) videoElement.playbackRate = speed();
};

export const onPlayerApiReady = () => {
  const observePopupContainer = () => {
    const updatePlayBackSpeed = () => {
      const videoElement = document.querySelector<HTMLVideoElement>('video');
      if (videoElement) {
        videoElement.playbackRate = speed();
      }

      setSpeed(speed());
    };

    render(
      () => (
        <>
          <MenuSlider
            max={2}
            min={0}
            onImmediateValueChanged={(e) => {
              let targetSpeed = Number(e.detail.value ?? MIN_PLAYBACK_SPEED);

              if (isNaN(targetSpeed)) {
                targetSpeed = 1;
              }

              targetSpeed = Math.min(
                Math.max(MIN_PLAYBACK_SPEED, targetSpeed),
                MAX_PLAYBACK_SPEED,
              );

              setSpeed(targetSpeed);
              updatePlayBackSpeed();
            }}
            onWheel={(e) => {
              e.preventDefault();

              if (isNaN(speed())) {
                setSpeed(1);
              }

              // E.deltaY < 0 means wheel-up
              setSpeed((prev) =>
                roundToTwo(
                  e.deltaY < 0
                    ? Math.min(prev + 0.01, MAX_PLAYBACK_SPEED)
                    : Math.max(prev - 0.01, MIN_PLAYBACK_SPEED),
                ),
              );

              updatePlayBackSpeed();
            }}
            shown={String(speed())}
            step={0.125}
            title={t('plugins.playback-speed.templates.button')}
            value={speed()}
          />
          <MenuSlider
            max={12}
            min={-12}
            onImmediateValueChanged={(e) => {
              const semitones = Number(e.detail.value);
              if (!isNaN(semitones) && semitones !== pitch()) {
                changePitch(semitones);
              }
            }}
            onWheel={(e) => {
              e.preventDefault();
              changePitch(pitch() + (e.deltaY < 0 ? 1 : -1));
            }}
            shown={pitch() > 0 ? `+${pitch()}` : String(pitch())}
            step={1}
            title={t('plugins.playback-speed.templates.pitch')}
            value={pitch()}
          />
        </>
      ),
      sliderContainer,
    );

    const observer = new MutationObserver(() => {
      const menu = getSongMenu();

      if (
        menu &&
        !menu.contains(sliderContainer) &&
        isMusicOrVideoTrack() &&
        isPlayerMenu(menu)
      ) {
        menu.prepend(sliderContainer);
      }
    });

    const popupContainer = document.querySelector('ytmusic-popup-container');
    if (popupContainer) {
      observer.observe(popupContainer, {
        childList: true,
        subtree: true,
      });
    }
  };

  const observeVideo = () => {
    const video = document.querySelector<HTMLVideoElement>('video');
    if (video) {
      video.addEventListener('ratechange', forcePlaybackRate);
      video.addEventListener('peard:src-changed', forcePlaybackRate);
    }
  };

  observePopupContainer();
  observeVideo();
  window.addEventListener('peard:set-playback-speed', takeSpeed);
};

export const onUnload = () => {
  window.removeEventListener('peard:set-playback-speed', takeSpeed);
  const video = document.querySelector<HTMLVideoElement>('video');
  if (video) {
    video.removeEventListener('ratechange', forcePlaybackRate);
    video.removeEventListener('peard:src-changed', forcePlaybackRate);
  }
  changePitch(0);
  sliderContainer.remove();
};
