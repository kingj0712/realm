import { useState, type FC, type ReactNode } from 'react';
import { mdiLightbulb, mdiLightbulbOutline, mdiPlay } from '@mdi/js';
import {
  Button,
  Lamp,
  Meter,
  Row,
  Segmented,
  Slider,
  Stepper,
  Switch,
  useSetpoint,
  type CommandView,
} from '../components/pane';
import { RequestLine } from '../components/pane/RequestLine';

const noop = () => {};
const percent = (v: number) => `${v}%`;
const FAN = ['Off', 'Low', 'High'].map((label) => ({ value: label.toLowerCase(), label }));
const MODES = ['Off', 'Heat', 'Cool', 'Heat/Cool', 'Fan only'].map((label) => ({ value: label, label }));

const State: FC<{ name: string; children: ReactNode }> = ({ name, children }) => (
  <div className="controls-demo__state">
    <span className="controls-demo__name">{name}</span>
    {children}
  </div>
);

const Kind: FC<{ name: string; children: ReactNode }> = ({ name, children }) => (
  <div className="controls-demo__kind" data-kind={name}>
    <h3 className="controls-demo__title">{name}</h3>
    {children}
  </div>
);

const says: CommandView = { phase: 'asked', says: 'Turning on' };
const failed: CommandView = { phase: 'failed', reason: 'No response' };

// Every control in every state it can be in, next to each other. The states a
// device causes (asked, waiting, off line) are held still here, because the demo
// store answers at once. Hover, focus and press are yours to try.
export const ControlsDemo: FC = () => {
  const [on, setOn] = useState(true);
  const [fan, setFan] = useState('low');
  const [mode, setMode] = useState('Heat');
  const [level, setLevel] = useState(60);
  const [target, setTarget] = useState(70);
  const live = useSetpoint({ value: target, min: 60, max: 80, step: 1, onCommit: setTarget });
  const asked = useSetpoint({ value: 68, requested: 71, min: 60, max: 80, step: 1, onCommit: noop });
  const top = useSetpoint({ value: 80, min: 60, max: 80, step: 1, onCommit: noop });
  return (
    <section className="demo-section">
      <h2 className="demo-section__title">Controls and rows</h2>
      <p className="demo-section__note">
        The first of each works. The others hold one state still: asked for and not reported, no answer yet,
        disabled.
      </p>
      <div className="controls-demo">
        <Kind name="Lamp">
          <State name="Works">
            <Lamp
              state={on ? 'on' : 'off'}
              icon={mdiLightbulbOutline}
              iconOn={mdiLightbulb}
              label="Demo light"
              onPress={() => setOn(!on)}
            />
          </State>
          <State name="Off">
            <Lamp state="off" icon={mdiLightbulbOutline} label="Off" onPress={noop} />
          </State>
          <State name="Its own color">
            <Lamp state="on" icon={mdiLightbulb} color="rgb(255, 128, 64)" label="Orange" onPress={noop} />
          </State>
          <State name="No answer yet, off and on">
            <Lamp state="off" pending icon={mdiLightbulbOutline} label="Pending off" onPress={noop} />
            <Lamp state="on" pending icon={mdiLightbulb} label="Pending on" onPress={noop} />
          </State>
          <State name="Unavailable">
            <Lamp state="unavailable" icon={mdiLightbulbOutline} label="Unavailable" />
          </State>
          <State name="What was asked, what went wrong">
            <RequestLine command={says} />
            <RequestLine command={failed} />
          </State>
        </Kind>

        <Kind name="Button">
          <State name="Plain">
            <Button label="Open" onPress={noop} />
            <Button label="Close" onPress={noop} />
          </State>
          <State name="Primary, one per view">
            <Button label="Run test" kind="primary" icon={mdiPlay} onPress={noop} />
          </State>
          <State name="No answer yet">
            <Button label="Open" pending onPress={noop} />
          </State>
          <State name="Disabled">
            <Button label="Open" disabled onPress={noop} />
            <Button label="Run test" kind="primary" disabled onPress={noop} />
          </State>
        </Kind>

        <Kind name="Switch">
          <State name="Works">
            <Switch on={on} requested={on} word={on ? 'On' : 'Off'} label="Demo switch" onChange={setOn} />
          </State>
          <State name="Off, on">
            <Switch on={false} requested={false} word="Off" label="Off" onChange={noop} />
            <Switch on requested word="On" label="On" onChange={noop} />
          </State>
          <State name="No answer yet">
            <Switch on={false} requested pending word="Off" label="Pending off" onChange={noop} />
            <Switch on requested={false} pending word="On" label="Pending on" onChange={noop} />
          </State>
          <State name="Disabled">
            <Switch on={false} requested={false} disabled word="Off" label="Disabled off" onChange={noop} />
            <Switch on requested disabled word="On" label="Disabled on" onChange={noop} />
          </State>
        </Kind>

        <Kind name="Segmented">
          <State name="Works">
            <Segmented label="Fan" options={FAN} value={fan} requested={undefined} onSelect={setFan} />
          </State>
          <State name="Asked for High">
            <Segmented label="Fan" options={FAN} value="low" requested="high" onSelect={noop} />
          </State>
          <State name="No answer yet">
            <Segmented label="Fan" options={FAN} value="low" requested="high" pending onSelect={noop} />
          </State>
          <State name="Too many to show">
            <Segmented label="Mode" options={MODES} value={mode} requested={undefined} onSelect={setMode} />
          </State>
          <State name="Disabled">
            <Segmented label="Fan" options={FAN} value="low" requested={undefined} disabled onSelect={noop} />
          </State>
        </Kind>

        <Kind name="Stepper">
          <State name="Works">
            <Stepper label="target" setpoint={live} text={String(live.value)} unit={'\u00b0F'} />
          </State>
          <State name="Asked for 71">
            <Stepper label="target" setpoint={asked} text={String(asked.value)} unit={'\u00b0F'} />
          </State>
          <State name="No answer yet">
            <Stepper label="target" setpoint={asked} text={String(asked.value)} unit={'\u00b0F'} pending />
          </State>
          <State name="At its highest">
            <Stepper label="target" setpoint={top} text="80" unit={'\u00b0F'} />
          </State>
          <State name="Disabled">
            <Stepper label="target" setpoint={live} text="70" unit={'\u00b0F'} disabled />
          </State>
        </Kind>

        <Kind name="Slider">
          <State name="Works">
            <Slider
              label="Brightness"
              value={level}
              requested={undefined}
              format={percent}
              onCommit={setLevel}
            />
          </State>
          <State name="Asked for more, asked for less">
            <Slider label="More" value={30} requested={70} format={percent} onCommit={noop} />
            <Slider label="Less" value={70} requested={30} format={percent} onCommit={noop} />
          </State>
          <State name="No answer yet">
            <Slider label="Pending" value={30} requested={70} pending format={percent} onCommit={noop} />
          </State>
          <State name="A track that is the choice">
            <Slider
              label="Color temperature"
              value={3000}
              requested={undefined}
              min={2200}
              max={6500}
              step={50}
              track="linear-gradient(to right, #ffb46b, #fff4e5, #cfe2ff)"
              format={(v) => `${v} K`}
              onCommit={noop}
            />
          </State>
          <State name="Disabled">
            <Slider
              label="Disabled"
              value={40}
              requested={undefined}
              disabled
              format={percent}
              onCommit={noop}
            />
          </State>
        </Kind>

        <Kind name="Row">
          <Row name="Front door" word="Open" active aside="4 min" wordPx={52} />
          <Row name="Back door" word="Closed" aside="3 h" wordPx={52} />
          <Row name="Patio door" word="Open" active glyph="warn" aside="35 min" wordPx={52} />
          <Row name="Sump pit" word="High" active glyph="alarm" aside="2 min" wordPx={52} />
          <Row name="Water filter" word="Due" glyph="advisory" wordPx={52} />
          <Row name="Shed door" word="Offline" glyph="offline" />
          <Row
            name="Garden"
            active={on}
            aside="18 min"
            control={
              <Switch on={on} requested={on} word={on ? 'On' : 'Off'} label="Garden" onChange={setOn} />
            }
          />
        </Kind>

        <Kind name="Meter">
          <Meter label="Fuel" value={78} text="78" unit="%" labelPx={44} />
          <Meter
            label="Filter"
            value={67}
            text="67"
            unit="%"
            labelPx={44}
            thresholds={{ warn: { lt: 20 }, alarm: { lt: 5 } }}
          />
          <Meter label="Disk" value={88} text="88" unit="%" labelPx={44} thresholds={{ warn: { gt: 85 } }} />
          <Meter
            label="Salt"
            value={4}
            text="4"
            unit="%"
            labelPx={44}
            thresholds={{ warn: { lt: 20 }, alarm: { lt: 10 } }}
          />
        </Kind>
      </div>
    </section>
  );
};
