// Is this page Home Assistant's own? Then a hass object is coming, even if it was not set
// yet when the element was attached: the dashboard waits for it instead of flashing the
// browser's copy, and a new one begins without the page of samples. False on `npm run dev`.
export const insideHomeAssistant = (): boolean => document.querySelector('home-assistant') !== null;
