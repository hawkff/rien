export interface MenuSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  title: string;
  /** The value as the listener reads it */
  shown: string;
  onImmediateValueChanged?: (value: CustomEvent<{ value: number }>) => void;
  onWheel?: (event: WheelEvent) => void;
}

export const MenuSlider = (props: MenuSliderProps) => (
  <div
    aria-disabled="false"
    aria-selected="false"
    class="style-scope menu-item ytmusic-menu-popup-renderer"
    role="option"
    tabindex="-1"
  >
    <div
      class="yt-simple-endpoint style-scope ytmusic-menu-navigation-item-renderer"
      id="navigation-endpoint"
      tabindex="-1"
    >
      <tp-yt-paper-slider
        aria-disabled="false"
        aria-label={props.title}
        aria-valuemax={props.max}
        aria-valuemin={props.min}
        aria-valuenow={props.value}
        aria-valuetext={props.shown}
        class="volume-slider style-scope ytmusic-player-bar on-hover"
        dir="ltr"
        max={props.max}
        min={props.min}
        on:immediate-value-changed={(e) => props.onImmediateValueChanged?.(e)}
        onWheel={(e) => props.onWheel?.(e)}
        role="slider"
        step={props.step}
        style={{ 'display': 'inherit !important' }}
        tabindex="0"
        title={props.title}
        value={props.value}
      >
        <div class="style-scope tp-yt-paper-slider" id="sliderContainer">
          <div class="bar-container style-scope tp-yt-paper-slider">
            <tp-yt-paper-progress
              aria-disabled="false"
              aria-hidden="true"
              aria-valuemax="2"
              aria-valuemin="0"
              aria-valuenow="1"
              class="style-scope tp-yt-paper-slider"
              id="sliderBar"
              role="progressbar"
              style={{ 'touch-action': 'none' }}
              value="1"
            >
              <div
                class="style-scope tp-yt-paper-progress"
                id="progressContainer"
              >
                <div
                  class="style-scope tp-yt-paper-progress"
                  hidden={true}
                  id="secondaryProgress"
                  style={{ 'transform': 'scaleX(0)' }}
                />
                <div
                  class="style-scope tp-yt-paper-progress"
                  id="primaryProgress"
                  style={{ 'transform': 'scaleX(0.5)' }}
                />
              </div>
            </tp-yt-paper-progress>
          </div>
          <div
            class="slider-knob style-scope tp-yt-paper-slider"
            id="sliderKnob"
            style={{ 'left': '50%', 'touch-action': 'none' }}
          >
            <input
              class="slider-knob-inner style-scope tp-yt-paper-slider"
              value={1}
            />
          </div>
        </div>
      </tp-yt-paper-slider>
      <div class="text style-scope ytmusic-menu-navigation-item-renderer">
        {props.title} ({props.shown})
      </div>
    </div>
  </div>
);
