// Two drawn camera frames for the demo cameras, so a camera pane shows what it is
// for before a real camera is connected. In the grays of a night camera, and
// plainly a drawing: nobody should take one for their own porch.
//
// Notes to self: they are data: addresses, so there is no file to deploy and
// nothing to fetch. CameraTile does not add its refresh key to these.
const frame = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 640 360">` +
      `<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#1d2126"/><stop offset="1" stop-color="#40464d"/></linearGradient>` +
      `<linearGradient id="g" x2="0" y2="1"><stop stop-color="#4b5157"/><stop offset="1" stop-color="#7b8187"/></linearGradient>` +
      `<radialGradient id="v" cx=".5" cy=".62" r=".72"><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient></defs>` +
      `<rect width="640" height="360" fill="url(#s)"/>${body}<rect width="640" height="360" fill="url(#v)"/></svg>`,
  )}`;

// Trees as a row of round crowns.
const trees = (y: number, fill: string, xs: ReadonlyArray<readonly [x: number, r: number]>) =>
  `<g fill="${fill}">${xs.map(([x, r]) => `<circle cx="${x}" cy="${y - r * 0.55}" r="${r}"/>`).join('')}<rect y="${y - 14}" width="640" height="20"/></g>`;

// From above the front door: the path, the drive with a car on it, the street.
export const FRONT_PORCH = frame(
  trees(150, '#24282d', [
    [30, 46],
    [98, 34],
    [160, 44],
    [252, 30],
    [420, 38],
    [492, 52],
    [570, 40],
    [628, 48],
  ]) +
    `<rect y="150" width="640" height="210" fill="url(#g)"/>` +
    `<path d="M0 160H640V182H0Z" fill="#33383d"/><path d="M0 170.500H640" stroke="#8d9399" stroke-width="1.500" stroke-dasharray="26 20"/>` +
    `<path d="M40 182H196L150 360H-120Z" fill="#8c9298"/>` +
    `<path d="M338 182H366L432 318H282Z" fill="#a3a9ae"/>` +
    `<path d="M322 226H388M306 262H407M290 298H424" stroke="#7b8187" stroke-width="2"/>` +
    `<g transform="translate(46 186)"><path d="M6 34Q8 20 24 18L36 4Q38 1 43 1H88Q93 1 96 4L108 18Q122 20 124 34V58H6Z" fill="#2b3035"/><path d="M41 6H63V18H31ZM68 6H89L100 18H68Z" fill="#7f868d"/><rect x="10" y="26" width="16" height="7" rx="3" fill="#dfe3e6"/><rect x="104" y="26" width="16" height="7" rx="3" fill="#dfe3e6"/><rect x="14" y="54" width="20" height="15" rx="4" fill="#15181b"/><rect x="96" y="54" width="20" height="15" rx="4" fill="#15181b"/></g>` +
    `<path d="M486 186V214" stroke="#22262a" stroke-width="5"/><path d="M474 176Q474 168 482 168H500V188H474Z" fill="#c3c8cc"/>` +
    `<g fill="#3c4247"><ellipse cx="236" cy="300" rx="34" ry="24"/><ellipse cx="204" cy="318" rx="30" ry="22"/><ellipse cx="478" cy="300" rx="34" ry="24"/><ellipse cx="512" cy="318" rx="32" ry="22"/></g>` +
    `<path d="M0 318H640V360H0Z" fill="#9aa0a5"/><path d="M0 331H640M0 345H640" stroke="#777d83" stroke-width="2"/>` +
    `<g fill="#c9ced2"><path d="M0 0H18V360H0Z"/><path d="M622 0H640V360H622Z"/><path d="M18 262H112V270H18ZM528 262H622V270H528Z"/><path d="M106 262H112V318H106ZM528 262H534V318H528Z"/></g>` +
    `<path d="M36 270V318M58 270V318M80 270V318M560 270V318M582 270V318M604 270V318" stroke="#b4babf" stroke-width="5"/>`,
);

// Over the back garden: the fence, a shed, raised beds and a fire pit.
export const BACKYARD = frame(
  trees(138, '#22262b', [
    [20, 52],
    [104, 40],
    [186, 56],
    [280, 38],
    [352, 48],
    [446, 60],
    [540, 42],
    [616, 54],
  ]) +
    `<rect y="138" width="640" height="222" fill="url(#g)"/>` +
    `<g fill="#6c7278">${Array.from({ length: 41 }, (_, i) => `<path d="M${i * 16} 124L${i * 16 + 6.5} 118L${i * 16 + 13} 124V172H${i * 16}Z"/>`).join('')}</g>` +
    `<path d="M0 134H640M0 160H640" stroke="#51575d" stroke-width="3"/>` +
    `<path d="M448 110L516 74L584 110V206H448Z" fill="#3a4046"/><path d="M438 114L516 70L594 114" fill="none" stroke="#a7adb2" stroke-width="6"/><path d="M494 140H538V206H494Z" fill="#7f858b"/><path d="M516 140V206" stroke="#3a4046" stroke-width="2"/>` +
    `<g><path d="M58 208H176L166 246H36Z" fill="#33383d"/><path d="M36 246H166V258H36Z" fill="#a7adb2"/><path d="M206 208H314L316 246H196Z" fill="#33383d"/><path d="M196 246H316V258H196Z" fill="#a7adb2"/></g>` +
    `<g fill="#5b6167"><circle cx="72" cy="226" r="9"/><circle cx="98" cy="222" r="11"/><circle cx="126" cy="227" r="9"/><circle cx="150" cy="222" r="8"/><circle cx="226" cy="224" r="10"/><circle cx="256" cy="227" r="9"/><circle cx="286" cy="222" r="11"/></g>` +
    `<ellipse cx="430" cy="290" rx="58" ry="20" fill="#2a2e33"/><ellipse cx="430" cy="284" rx="58" ry="20" fill="none" stroke="#a7adb2" stroke-width="9"/><ellipse cx="430" cy="284" rx="26" ry="8" fill="#e4e7ea"/>` +
    `<path d="M0 322Q320 292 640 322V360H0Z" fill="#8c9298"/><path d="M118 311V360M250 306V360M390 306V360M522 311V360M0 340Q320 312 640 340" stroke="#73797f" stroke-width="2" fill="none"/>`,
);
