import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from './App';
import { createLiveHistoryProvider, createMockStore, type HassStore } from './hass';
import type { HassLike } from './types';
import tokensCss from './styles/tokens.css?inline';
import componentsCss from './styles/components.css?inline';
import paneCss from './styles/pane.css?inline';
import storageCss from './styles/storage.css?inline';
import controlsCss from './styles/panes/controls.css?inline';
import chartsCss from './styles/panes/charts.css?inline';
import environmentCss from './styles/panes/environment.css?inline';
import listsCss from './styles/panes/lists.css?inline';
import systemsCss from './styles/panes/systems.css?inline';
import shellCss from './styles/editor/shell.css?inline';
import dockCss from './styles/editor/dock.css?inline';
import canvasCss from './styles/editor/canvas.css?inline';
import listCss from './styles/editor/list.css?inline';
import popoverCss from './styles/editor/popover.css?inline';
import windowsCss from './styles/editor/windows.css?inline';
import panelCss from './styles/editor/panel.css?inline';
import houseCss from './styles/editor/house.css?inline';
import fieldsCss from './styles/editor/fields.css?inline';
import startCss from './styles/editor/start.css?inline';
import { fontRequestUrl } from './styles/fonts';
import { setModalPortalRoot } from './components/ModalPortal';
import { noteSidebar } from './hass/haSidebar';
import { inWords } from './hass/refusal';
import { dashboardSync } from './state';
// react-grid-layout ships its own stylesheet; as ?inline it lands inside our Shadow DOM along with the rest of Realm's CSS.
import rglCss from 'react-grid-layout/css/styles.css?inline';

// Load Realm's typography at the document level: Barlow Semi Condensed for
// labels, Barlow for sentences and the mono named by --font-mono-face in
// tokens.css for live numerals (see src/styles/fonts.ts for the exact request).
// Fonts loaded via a link in document.head are available to Shadow DOM children
// because font registration is global; an @font-face rule inside the shadow
// root would NOT be registered. Idempotent: re-mounting the element doesn't
// re-add the link.
function ensureFonts(): void {
  const id = 'realm-fonts';
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = fontRequestUrl(tokensCss);
  document.head.appendChild(link);
}

// Is this page Home Assistant's own? Then a hass object is coming, even if it
// was not set yet when the element was attached, and the dashboard waits for it
// instead of flashing the browser's copy. False on `npm run dev`.
function insideHomeAssistant(): boolean {
  return document.querySelector('home-assistant') !== null;
}

// Custom element HA mounts when the user opens the Realm panel.
// HA assigns hass/narrow/route/panel as properties on the element. When `hass`
// is set we sync its states into our store (live wins over mock for collisions)
// and install a live service handler. From then on a pane that points at a sample
// says so (HassStore.isHiddenSample).
class RealmPanel extends HTMLElement {
  private root: Root | null = null;
  private mountNode: HTMLElement | null = null;
  private modalRoot: HTMLElement | null = null;
  // Mock store provides the demo baseline. syncFromLive overlays real HA
  // entities on top whenever HA pushes a `hass` property update.
  private store: HassStore = createMockStore();
  private _hass: HassLike | null = null;
  private _narrow = false;
  private liveHandlerInstalled = false;
  private liveHistoryInstalled = false;

  set hass(value: HassLike | null | undefined) {
    this._hass = value ?? null;
    if (!value) return;
    noteSidebar(this._narrow, value);
    dashboardSync.setHass(value);
    // Both before the first state sync on purpose: entities that turn live in that
    // sync then ask Home Assistant straight away, instead of briefly getting generated
    // demo history. The link looks for itself what this version of HA can do.
    this.store.setLiveLink(value);
    if (!this.liveHistoryInstalled && typeof value.callApi === 'function') {
      // The provider reads `this._hass` per request, so it always uses the
      // freshest callApi. Request format and parsing live in liveHistory.ts.
      this.store.setLiveHistoryProvider(createLiveHistoryProvider(() => this._hass));
      this.liveHistoryInstalled = true;
    }
    // Locale, entity registry and HA's state formatter, for src/format.
    // Before the state sync so the first render of a live entity already
    // has the right clock format and decimals. Cheap to call on every
    // update: the store ignores it unless one of the three was replaced.
    // The formatter is only passed on when it really is a function (it is
    // missing before HA 2023.9).
    const house_zone = value.config?.time_zone;
    this.store.setEnv({
      locale: house_zone ? { ...(value.locale ?? { language: '' }), house_zone } : value.locale,
      entities: value.entities,
      formatEntityState: typeof value.formatEntityState === 'function' ? value.formatEntityState : undefined,
    });
    // What the editor knows the house by. Before the states too, or the first look at
    // the real devices would be on the floors of the sample house.
    this.store.setRegistries(value);
    if (value.states) {
      this.store.syncFromLive(value.states);
    }
    if (!this.liveHandlerInstalled && typeof value.callService === 'function') {
      // We read `this._hass` at call time, not the captured `value`, so it
      // always uses the freshest callService reference.
      this.store.setLiveServiceHandler(async (domain, service, data, target) => {
        const hass = this._hass;
        if (!hass?.callService) return;
        // Let errors propagate so HassStore.callService can emit an
        // error ServiceEvent; the global ToastHost surfaces them.
        // Not from Home Assistant as well (the last argument): its own message lay across
        // the bottom of the page while the pane and its toast said the same.
        try {
          await hass.callService(domain, service, data, target as object, false);
        } catch (e) {
          throw await inWords(e, hass);
        }
      });
      this.liveHandlerInstalled = true;
    }
  }
  get hass(): HassLike | null {
    return this._hass;
  }

  // Home Assistant has a phone's width to work with and has folded its sidebar
  // away. Realm's own layout measures itself and does not use this.
  set narrow(value: boolean) {
    this._narrow = value;
    noteSidebar(value, this._hass);
  }
  get narrow(): boolean {
    return this._narrow;
  }

  connectedCallback() {
    // Before the first render, which needs to know whether there is a
    // dashboard to paint yet.
    dashboardSync.mount(this, this._hass !== null || insideHomeAssistant());
    if (!this.shadowRoot) this.buildShadow();
    // Every time, not only on the first: another element may have claimed it.
    setModalPortalRoot(this.modalRoot!);

    this.root = createRoot(this.mountNode!);
    this.root.render(
      <StrictMode>
        <App store={this.store} />
      </StrictMode>,
    );
  }

  // Once per element. HA can take the panel off the page and put the same
  // element back (it does that after the browser tab was hidden for a while),
  // and a shadow root cannot be attached twice.
  private buildShadow() {
    ensureFonts();

    const shadow = this.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = [
      tokensCss,
      componentsCss,
      paneCss,
      storageCss,
      controlsCss,
      chartsCss,
      environmentCss,
      listsCss,
      systemsCss,
      rglCss,
      // Behind the grid's own: they change some of its rules.
      popoverCss,
      shellCss,
      dockCss,
      canvasCss,
      listCss,
      windowsCss,
      fieldsCss,
      houseCss,
      panelCss,
      startCss,
    ].join('\n');
    shadow.appendChild(style);

    this.mountNode = document.createElement('div');
    this.mountNode.id = 'realm-root';
    shadow.appendChild(this.mountNode);

    const modalRoot = document.createElement('div');
    modalRoot.id = 'realm-modal-root';
    shadow.appendChild(modalRoot);
    this.modalRoot = modalRoot;
  }

  disconnectedCallback() {
    this.root?.unmount();
    this.root = null;
    // Sends what is still waiting, then stops listening.
    dashboardSync.unmount(this);
  }
}

if (!customElements.get('realm-panel')) {
  customElements.define('realm-panel', RealmPanel);
}
