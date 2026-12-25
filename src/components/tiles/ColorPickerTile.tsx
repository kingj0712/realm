import type { ChangeEvent, CSSProperties, FC, ReactNode } from 'react';
import { useState } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { useEntity, useHass } from '../../hass';
import { hsToRgb, rgbToHs, type Hs, type Rgb } from '../../format/color';

interface ColorPickerTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

// What the light is showing right now, as HA reports it. hs_color is the
// direct answer; rgb_color is the fallback for integrations that only send
// that. A light that is off (or has never had a color) reports neither.
function readColor(attrs: Record<string, unknown>): { hs: Hs; rgb: Rgb } | null {
  const hs = attrs.hs_color;
  const rgb = attrs.rgb_color;
  const isNumbers = (v: unknown, n: number): v is number[] =>
    Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
  if (isNumbers(rgb, 3)) {
    const c: Rgb = [rgb[0], rgb[1], rgb[2]];
    return { hs: isNumbers(hs, 2) ? [hs[0], hs[1]] : rgbToHs(c[0], c[1], c[2]), rgb: c };
  }
  if (isNumbers(hs, 2)) return { hs: [hs[0], hs[1]], rgb: hsToRgb(hs[0], hs[1]) };
  return null;
}

export const ColorPickerTile: FC<ColorPickerTileProps> = ({ entityId, label, icon }) => {
  const entity = useEntity(entityId);
  const store = useHass();
  const [dragHue, setDragHue] = useState<number | null>(null);
  const [dragBright, setDragBright] = useState<number | null>(null);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;

  if (!entity) {
    return (
      <BaseTile label={friendly} status="stale" icon={icon} pill="unavail">
        <div className="color-picker-tile">n/a</div>
      </BaseTile>
    );
  }

  // Notes to self: the swatch is the bulb's real color. It used to be rebuilt
  // from the hue alone at full saturation, so a pastel bulb showed vivid and a
  // white one showed red.
  const color = readColor(entity.attributes);
  const realHue = color ? Math.round(color.hs[0]) : 0;
  // Saturation to keep when only the hue changes. A bulb with no color yet (or
  // sitting on pure white) has none to keep, and hue at 0% saturation is still
  // white, so the slider would look dead. Picking a hue there means "give me
  // that color", which is full saturation.
  const keepSaturation = color && color.hs[1] >= 1 ? color.hs[1] : 100;
  const brightnessRaw = entity.attributes.brightness as number | undefined;
  const realBright = brightnessRaw != null ? Math.round((brightnessRaw / 255) * 100) : 100;

  const hue = dragHue ?? realHue;
  const bright = dragBright ?? realBright;
  // While dragging, preview the hue under the thumb at the saturation the
  // commit will send. At rest, show exactly what the light reports. A light
  // reporting no color gets an empty swatch, not an invented one.
  const preview = dragHue != null ? hsToRgb(dragHue, keepSaturation) : (color?.rgb ?? null);
  const previewRgb = preview ? `rgb(${preview[0]}, ${preview[1]}, ${preview[2]})` : undefined;
  const isOn = entity.state === 'on';
  const status: TileStatus = isOn ? 'info' : 'idle';

  const onHueChange = (e: ChangeEvent<HTMLInputElement>) => setDragHue(Number(e.target.value));
  const onBrightChange = (e: ChangeEvent<HTMLInputElement>) => setDragBright(Number(e.target.value));

  const commitHue = () => {
    if (dragHue == null) return;
    // hs_color changes the hue and leaves the saturation where it was. The old
    // call sent a full-saturation rgb_color, which wiped a pastel setting the
    // moment the slider was touched.
    store.callService(
      'light',
      'turn_on',
      { hs_color: [dragHue, Math.round(keepSaturation * 10) / 10] },
      { entity_id: entityId },
    );
    setDragHue(null);
  };

  const commitBright = () => {
    if (dragBright == null) return;
    if (dragBright === 0) {
      store.callService('light', 'turn_off', undefined, { entity_id: entityId });
    } else {
      store.callService('light', 'turn_on', { brightness_pct: dragBright }, { entity_id: entityId });
    }
    setDragBright(null);
  };

  return (
    <BaseTile label={friendly} status={status} icon={icon} pill={isOn ? 'ON' : 'OFF'}>
      <div className="color-picker-tile">
        <div className="color-picker-tile__swatch-row">
          <div
            className="color-picker-tile__swatch"
            style={previewRgb ? { background: previewRgb } : undefined}
          />
          <div className="color-picker-tile__readout">
            <span className="color-picker-tile__rgb">{previewRgb ?? 'no color'}</span>
            <span className="color-picker-tile__bright">{bright}% bright</span>
          </div>
        </div>
        <input
          type="range"
          className="color-picker-tile__hue"
          min={0}
          max={360}
          step={1}
          value={hue}
          onChange={onHueChange}
          onMouseUp={commitHue}
          onTouchEnd={commitHue}
          onKeyUp={commitHue}
          aria-label="hue"
        />
        <input
          type="range"
          className="color-picker-tile__bright-slider"
          min={0}
          max={100}
          step={1}
          value={bright}
          onChange={onBrightChange}
          onMouseUp={commitBright}
          onTouchEnd={commitBright}
          onKeyUp={commitBright}
          style={
            {
              // With no color the track keeps the stylesheet's default fill.
              ...(previewRgb ? { ['--slider-fg' as string]: previewRgb } : {}),
              ['--slider-pct' as string]: `${bright}%`,
            } as CSSProperties
          }
          aria-label="brightness"
        />
      </div>
    </BaseTile>
  );
};
