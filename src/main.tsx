import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from './App';
import { createLiveHistoryProvider, createMockStore, type HassStore } from './hass';
import type { HassLike } from './types';
import tokensCss from './styles/tokens.css?inline';
import componentsCss from './styles/components.css?inline';
import paneCss from './styles/pane.css?inline';
import controlsCss from './styles/panes/controls.css?inline';
import chartsCss from './styles/panes/charts.css?inline';
import environmentCss from './styles/panes/environment.css?inline';
import listsCss from './styles/panes/lists.css?inline';
import systemsCss from './styles/panes/systems.css?inline';
import { fontRequestUrl } from './styles/fonts';
import { setModalPortalRoot } from './components/ModalPortal';
// react-grid-layout ships its own stylesheets — pull them as ?inline so they
// land inside our Shadow DOM along with the rest of Realm's CSS.
import rglCss from 'react-grid-layout/css/styles.css?inline';
import resizableCss from 'react-resizable/css/styles.css?inline';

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

// Custom element HA mounts when the user opens the Realm panel.
// HA assigns hass/narrow/route/panel as properties on the element. When `hass`
// is set we sync its states into our store (live wins over mock for collisions)
// and install a live service handler. From then on a pane that points at a sample
// says so (HassStore.isHiddenSample).
class RealmPanel extends HTMLElement {
  private root: Root | null = null;
  private mountNode: HTMLElement | null = null;
  // Mock store provides the demo baseline. syncFromLive overlays real HA
  // entities on top whenever HA pushes a `hass` property update.
  private store: HassStore = createMockStore();
  private _hass: HassLike | null = null;
  private liveHandlerInstalled = false;
  private liveHistoryInstalled = false;

  set hass(value: HassLike | null | undefined) {
    this._hass = value ?? null;
    if (!value) return;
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
        await hass.callService(domain, service, data, target as object);
      });
      this.liveHandlerInstalled = true;
    }
  }
  get hass(): HassLike | null {
    return this._hass;
  }

  connectedCallback() {
    if (this.shadowRoot) return;

    ensureFonts();

    const shadow = this.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = [
      tokensCss,
      componentsCss,
      paneCss,
      controlsCss,
      chartsCss,
      environmentCss,
      listsCss,
      systemsCss,
      rglCss,
      resizableCss,
    ].join('\n');
    shadow.appendChild(style);

    this.mountNode = document.createElement('div');
    this.mountNode.id = 'realm-root';
    shadow.appendChild(this.mountNode);

    const modalRoot = document.createElement('div');
    modalRoot.id = 'realm-modal-root';
    shadow.appendChild(modalRoot);
    setModalPortalRoot(modalRoot);

    this.root = createRoot(this.mountNode);
    this.root.render(
      <StrictMode>
        <App store={this.store} />
      </StrictMode>,
    );
  }

  disconnectedCallback() {
    this.root?.unmount();
    this.root = null;
    this.mountNode = null;
  }
}

if (!customElements.get('realm-panel')) {
  customElements.define('realm-panel', RealmPanel);
}
