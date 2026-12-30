const line = (body, width = 1.9) => `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const duo = body => `<svg viewBox="0 0 28 28" fill="none">${body}</svg>`;
const thin = (body, width = 1.65) => line(body, width);

// 底栏图标按 24px 实际显示尺寸绘制，外轮廓预留半个描边，圆弧和星尖略向外扩。
const tray = '<path d="M3.2 14L3.2 18Q3.2 20.6 6 20.6L18 20.6Q20.8 20.6 20.8 18L20.8 14"/>';
const arrow = '<path d="M12 15L12 3.4M7.2 8.2L12 3.4L16.8 8.2"/>';
const face = '<path d="M4.4 8.9L4 3.4L9.3 6.4L14.7 6.4L20 3.4L19.6 8.9Q20.8 10 20.8 12L20.8 16Q20.8 20.6 16.2 20.6L7.8 20.6Q3.2 20.6 3.2 16L3.2 12Q3.2 10 4.4 8.9Z"/>';
const eyes = '<circle cx="9" cy="13" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="13" r="1.1" fill="currentColor" stroke="none"/>';
const smile = '<path d="M10 16Q11 17.3 12 16Q13 17.3 14 16"/>';
const envelope = '<rect x="3.2" y="3.5" width="17.6" height="17" rx="4"/><path d="M4 7L12 13L20 7"/>';
const gear = '<path d="M10 5Q10 3.2 12 3.2Q14 3.2 14 5L15.5 5.7Q17.5 4.5 18.5 5.5Q19.5 6.5 18.3 8.5L19 10Q20.8 10 20.8 12Q20.8 14 19 14L18.3 15.5Q19.5 17.5 18.5 18.5Q17.5 19.5 15.5 18.3L14 19Q14 20.8 12 20.8Q10 20.8 10 19L8.5 18.3Q6.5 19.5 5.5 18.5Q4.5 17.5 5.7 15.5L5 14Q3.2 14 3.2 12Q3.2 10 5 10L5.7 8.5Q4.5 6.5 5.5 5.5Q6.5 4.5 8.5 5.7Z"/>';
const hub = '<circle cx="12" cy="12" r="3"/>';
const quickShapes = {
  "watch-later": '<path d="M18.4 17.8C16.8 19.8 14.4 21 11.7 21C6.8 21 2.9 17 2.9 12C2.9 7 6.8 3 11.7 3C16.4 3 19.8 7 19.8 12.5M16.6 10.3L19.8 12.5L21.1 8.8"/><path fill="currentColor" stroke="none" d="M9.6 9Q9.6 8 10.5 8.5L15.3 11.5Q16.1 12 15.3 12.5L10.5 15.5Q9.6 16 9.6 15Z"/>',
  favorite: '<path d="M12 3.3L14.9 9L21.1 10L16.6 14.5L17.7 20.7L12 17.7L6.3 20.7L7.4 14.5L2.9 10L9.1 9Z"/>',
  history: '<path d="M3 5L3 10L8 10M3.2 10C4.1 6 7.7 3 12 3C17 3 21 7 21 12C21 17 17 21 12 21C8.8 21 6 19.4 4.4 17M12 7L12 12L15.5 14.6"/>',
  download: tray + '<path d="M12 3.4L12 15M7.2 10.2L12 15L16.8 10.2"/>',
};

function bottomIcons(width, shapes, tinted = false) {
  const icons = {};
  for (const [key, body] of Object.entries({ ...quickShapes, ...shapes })) {
    let shape = body;
    if (tinted) {
      const fill = 'fill="currentColor" fill-opacity="0.16"';
      shape = Object.hasOwn(quickShapes, key)
        ? `<circle cx="12" cy="12" r="8.5" ${fill} stroke="none"/>${body}`
        : body.replace(/^<(path|rect) /, `<$1 ${fill} `);
    }
    icons[key] = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
  }
  return icons;
}

const bilicat = {
  home: line('<path d="M4 13 7 10.5V4l4 3 3-2 3 2 4-3v6.5l3 2.5"/><path d="M7.5 10.8V22a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V10.8"/><path d="M11.6 17.6c.8.9 1.6.9 2.4 0 .8.9 1.6.9 2.4 0"/>'),
  selected: line('<path d="M14 4.5 16.7 10l6.1.9-4.4 4.3 1 6.1L14 18.4l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L14 4.5Z"/><circle cx="14" cy="13.5" r="1.3" fill="currentColor" stroke="none"/>'),
  dynamic: line('<path d="M7 9 6 5l4.2 2.4h7.6L22 5l-1 4"/><rect x="5" y="8" width="18" height="14.5" rx="4.5"/><path d="M9.5 15.2c1.2-2.2 2.8-2.2 4 0s2.8 2.2 4.5-.6"/>'),
  mine: line('<path d="M9.6 8.6 8.8 5.4l3 1.8h4.4l3-1.8-.8 3.2"/><circle cx="14" cy="11.5" r="4.3"/><path d="M6.5 23c1.1-3.8 4-5.7 7.5-5.7s6.4 1.9 7.5 5.7"/>'),
  ...bottomIcons(1.8, {
    upload: tray + arrow,
    message: face + '<path d="M5 8.8L19 8.8"/>' + '<path d="M4.6 9L11 14Q12 14.8 13 14L19.4 9M5.5 18.8L8.5 16.4M15.5 16.4L18.5 18.8"/>',
    bilicat: face + eyes + smile,
    settings: gear + hub,
  }),
};

const duotone = {
  home: duo('<path d="M6.5 12.2 14 5.5l7.5 6.7V22a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9.8Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><rect x="11.5" y="16" width="5" height="8" rx="1.5" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.6"/>'),
  selected: duo('<path d="M14 4.8 16.9 10.4l6.2.9-4.5 4.4 1.1 6.2L14 19l-5.7 2.9 1.1-6.2-4.5-4.4 6.2-.9L14 4.8Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>'),
  dynamic: duo('<rect x="4.5" y="6" width="19" height="16" rx="5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85"/><circle cx="10.5" cy="13.5" r="2" fill="currentColor"/><path d="M15 11.5h4.5M15 15.5h3.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
  mine: duo('<circle cx="14" cy="10.2" r="4.4" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85"/><path d="M6.2 22.8c1.2-3.9 4.2-5.8 7.8-5.8s6.6 1.9 7.8 5.8" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>'),
  ...bottomIcons(1.7, {
    upload: '<rect x="3.2" y="14" width="17.6" height="6.6" rx="2.6"/>' + arrow,
    message: envelope,
    bilicat: face + eyes + smile,
    settings: '<path d="M12 3L20.5 7.5L20.5 16.5L12 21L3.5 16.5L3.5 7.5Z"/>' + hub,
  }, true),
};

const minimal = {
  home: thin('<path d="M5.5 12.8 14 5.8l8.5 7"/><path d="M8 11.2V22h12V11.2"/>'),
  selected: thin('<path d="M14 5v18M5 14h18M8 8l12 12M20 8 8 20" opacity="0.28"/><path d="M14 5.5 16.2 11.8 22.5 14l-6.3 2.2L14 22.5l-2.2-6.3L5.5 14l6.3-2.2L14 5.5Z"/>'),
  dynamic: thin('<circle cx="14" cy="14" r="8.5"/><circle cx="14" cy="14" r="3"/>'),
  mine: thin('<circle cx="14" cy="10" r="3.8"/><path d="M7 22.2a7 7 0 0 1 14 0"/>'),
  ...bottomIcons(1.6, {
    upload: arrow + '<path d="M3.2 20.6L20.8 20.6"/>',
    message: '<path d="M3.3 3.5L20.7 3.5L20.7 17L12 17L7 20.5L7 17L3.3 17ZM8 10L16 10"/>',
    bilicat: face + '<path d="M8 13L10 13M14 13L16 13"/>',
    settings: '<path d="M3.2 5.9L20.8 5.9M3.2 18.1L20.8 18.1"/><circle cx="9" cy="5.9" r="2.4" fill="var(--bg1, #ffffff)"/><circle cx="15" cy="18.1" r="2.4" fill="var(--bg1, #ffffff)"/>',
  }),
};

const sun = '<path d="M7 14V7l5 3h4l5-3v7c2 10-16 10-14 0Z"/><path d="M11 14v1m6-1v1M14 2v3M3 6l1 1m20 0 1-1M2 14h2m20 0h2M5 23l1-1M14 24v2m8-4 1 1"/>';
const moon = '<path d="M13 4 9 9 5 8a10 10 0 1 0 18 10Q12 19 13 4Z"/><path d="M8 14v1m4 1v1M20 4v6m-3-3h6"/>';
export const nightIcons = {};
for (const [key, pack, width] of [["bilicat", bilicat, 2], ["minimal", minimal, 1.5], ["duotone", duotone, 1.8]]) {
  const draw = shape => line(pack === duotone ? shape.replace("<path ", '<path fill="currentColor" fill-opacity=".18" ') : shape, width);
  pack.theme = draw(moon);
  nightIcons[key] = draw(sun);
}

export const artwork = { bilicat, duotone, minimal };
