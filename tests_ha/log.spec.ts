// Runs last (the files go in alphabetical order): what Home Assistant had to say
// about everything the other files did to it.

import { expect, test } from '@playwright/test';
import { containerLog } from './homeAssistant';

test('nothing in the log of Home Assistant', async () => {
  const expected = [
    // It says this about every integration that is not its own.
    /We found a custom integration (realm|test_house) which has not been tested/,
    // What was refused on purpose (devices.spec.ts, live.spec.ts), once each and by name.
    /call to switch\.turn_on with target .*stubborn_plug.*: The plug is out of reach$/,
    /call to todo\.update_item with target .*refusing_list.*: The service is not reachable$/,
    /\[homeassistant\.components\.websocket_api\.http\.connection\] \[\d+\] (Wrong code|invalid_code)$/,
    // The demo integration, not us.
    /legacy device tracker platform demo/,
    // Things of the tests themselves. The refusals are the four that were asked for
    // from Node: the panel must not try anything it is not allowed to.
    /\bslow_house\b/,
    /Unauthorized \(unauthorized\) Test Viewer from .* \(node\)/,
    // The test that sends it something no JSON parser takes.
    /Disconnected: Received invalid JSON/,
    // The demo's album covers, which are on the internet. The container is not.
    /Error retrieving proxied image from (img\.youtube|graph\.facebook)\.com/,
  ];
  const lines = (await containerLog())
    .split('\n')
    .filter((line) => /\b(WARNING|ERROR|CRITICAL)\b|Traceback/.test(line))
    .filter((line) => !expected.some((about) => about.test(line)));
  expect(lines).toEqual([]);
});
