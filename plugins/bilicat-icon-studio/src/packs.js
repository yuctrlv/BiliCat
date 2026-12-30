const line = (body, width = 1.9) => `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const duo = body => `<svg viewBox="0 0 28 28" fill="none">${body}</svg>`;
const thin = (body, width = 1.65) => line(body, width);

const bilicat = {
  home: line('<path d="M4 13 7 10.5V4l4 3 3-2 3 2 4-3v6.5l3 2.5"/><path d="M7.5 10.8V22a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V10.8"/><path d="M11.6 17.6c.8.9 1.6.9 2.4 0 .8.9 1.6.9 2.4 0"/>'),
  selected: line('<path d="M14 4.5 16.7 10l6.1.9-4.4 4.3 1 6.1L14 18.4l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L14 4.5Z"/><circle cx="14" cy="13.5" r="1.3" fill="currentColor" stroke="none"/>'),
  dynamic: line('<path d="M7 9 6 5l4.2 2.4h7.6L22 5l-1 4"/><rect x="5" y="8" width="18" height="14.5" rx="4.5"/><path d="M9.5 15.2c1.2-2.2 2.8-2.2 4 0s2.8 2.2 4.5-.6"/>'),
  mine: line('<path d="M9.6 8.6 8.8 5.4l3 1.8h4.4l3-1.8-.8 3.2"/><circle cx="14" cy="11.5" r="4.3"/><path d="M6.5 23c1.1-3.8 4-5.7 7.5-5.7s6.4 1.9 7.5 5.7"/>'),
  upload: line('<path d="M4 16v4q0 3 3 3h14q3 0 3-3v-4M14 17V4m-5.5 5.5L14 4l5.5 5.5"/>', 2.2),
  message: line('<path d="M4 12V4q0-2 2-1l5 4h6l5-4q2-1 2 1v8"/><rect x="3" y="7" width="22" height="16" rx="5"/><path d="m4 10 8 6q2 1.5 4 0l8-6M6 21l4-3m8 0 4 3"/>'),
  bilicat: line('<path d="M6.8 10.5 5.6 5.5l5.1 3h6.6l5.1-3-1.2 5"/><rect x="4.5" y="9.2" width="19" height="14" rx="5"/><circle cx="10.8" cy="15.8" r="1.2" fill="currentColor" stroke="none"/><circle cx="17.2" cy="15.8" r="1.2" fill="currentColor" stroke="none"/><path d="M12 18.8c.6.8 1.4.8 2 0 .6.8 1.4.8 2 0"/>', 1.95),
  settings: line('<path d="M12.2 5.3a2 2 0 0 1 3.6 0l.5 1.1a2 2 0 0 0 2.5 1l1.2-.4a2 2 0 0 1 2.5 2.5l-.4 1.2a2 2 0 0 0 1 2.5l1.1.5a2 2 0 0 1 0 3.6l-1.1.5a2 2 0 0 0-1 2.5l.4 1.2a2 2 0 0 1-2.5 2.5l-1.2-.4a2 2 0 0 0-2.5 1l-.5 1.1a2 2 0 0 1-3.6 0l-.5-1.1a2 2 0 0 0-2.5-1l-1.2.4a2 2 0 0 1-2.5-2.5l.4-1.2a2 2 0 0 0-1-2.5l-1.1-.5a2 2 0 0 1 0-3.6l1.1-.5a2 2 0 0 0 1-2.5l-.4-1.2a2 2 0 0 1 2.5-2.5l1.2.4a2 2 0 0 0 2.5-1l.5-1.1Z"/><circle cx="14" cy="14" r="3.2"/>'),
};

const duotone = {
  home: duo('<path d="M6.5 12.2 14 5.5l7.5 6.7V22a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9.8Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><rect x="11.5" y="16" width="5" height="8" rx="1.5" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.6"/>'),
  selected: duo('<path d="M14 4.8 16.9 10.4l6.2.9-4.5 4.4 1.1 6.2L14 19l-5.7 2.9 1.1-6.2-4.5-4.4 6.2-.9L14 4.8Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>'),
  dynamic: duo('<rect x="4.5" y="6" width="19" height="16" rx="5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85"/><circle cx="10.5" cy="13.5" r="2" fill="currentColor"/><path d="M15 11.5h4.5M15 15.5h3.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
  mine: duo('<circle cx="14" cy="10.2" r="4.4" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85"/><path d="M6.2 22.8c1.2-3.9 4.2-5.8 7.8-5.8s6.6 1.9 7.8 5.8" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>'),
  upload: duo('<rect x="5" y="15.5" width="18" height="7.5" rx="3" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85"/><path d="M14 17V6.5M9.8 10.5 14 6.3l4.2 4.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
  message: duo('<rect x="4.5" y="6.5" width="19" height="14.5" rx="4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85"/><path d="M6.5 9.5 14 15l7.5-5.5" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>'),
  bilicat: duo('<path d="M6.8 10.5 5.6 5.5l5.1 3h6.6l5.1-3-1.2 5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><rect x="4.5" y="9.2" width="19" height="14" rx="5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85"/><circle cx="10.8" cy="15.8" r="1.3" fill="currentColor"/><circle cx="17.2" cy="15.8" r="1.3" fill="currentColor"/><path d="M12 18.8c.6.8 1.4.8 2 0 .6.8 1.4.8 2 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  settings: duo('<path d="M14 4.8 21.8 9.4v9.2L14 23.2l-7.8-4.6V9.4L14 4.8Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><circle cx="14" cy="14" r="3.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.85"/>'),
};

const minimal = {
  home: thin('<path d="M5.5 12.8 14 5.8l8.5 7"/><path d="M8 11.2V22h12V11.2"/>'),
  selected: thin('<path d="M14 5v18M5 14h18M8 8l12 12M20 8 8 20" opacity="0.28"/><path d="M14 5.5 16.2 11.8 22.5 14l-6.3 2.2L14 22.5l-2.2-6.3L5.5 14l6.3-2.2L14 5.5Z"/>'),
  dynamic: thin('<circle cx="14" cy="14" r="8.5"/><circle cx="14" cy="14" r="3"/>'),
  mine: thin('<circle cx="14" cy="10" r="3.8"/><path d="M7 22.2a7 7 0 0 1 14 0"/>'),
  upload: thin('<path d="M14 18.5V6.5M9.5 11 14 6.5 18.5 11M6.5 21.5h15"/>'),
  message: thin('<path d="M5.5 7.5h17v11.5h-9l-4.5 3v-3H5.5V7.5Z"/><path d="M10 13h8"/>'),
  bilicat: thin('<path d="M7.2 10.5 6 6l4.8 2.8h6.4L22 6l-1.2 4.5"/><rect x="5" y="9.8" width="18" height="13" rx="4"/><path d="M10.5 15.8h1.8M15.7 15.8h1.8"/>', 1.7),
  settings: thin('<path d="M6.5 9.5h15M6.5 18.5h15"/><circle cx="11" cy="9.5" r="2.2" fill="var(--bg1, #ffffff)"/><circle cx="17" cy="18.5" r="2.2" fill="var(--bg1, #ffffff)"/>'),
};

// 客户端封面 .bili-watch-later__icon 的填充路径，箭头超出原 200 单位画布。
const watchLater = '<path fill="currentColor" d="M17.5 100c0-45.563 36.937-82.5 82.501-82.5 44.504 0 80.778 35.238 82.442 79.334l-7.138-7.137a7.5 7.5 0 0 0-10.607 10.606l20.001 20a7.5 7.5 0 0 0 10.607 0l20.002-20a7.5 7.5 0 0 0-10.607-10.606l-7.245 7.245c-1.616-52.432-44.63-94.441-97.455-94.441-53.848 0-97.501 43.652-97.501 97.5s43.653 97.5 97.501 97.5c32.719 0 61.673-16.123 79.346-40.825a7.5 7.5 0 0 0-12.199-8.728c-14.978 20.934-39.472 34.553-67.147 34.553-45.564 0-82.501-36.937-82.501-82.5zm109.888-12.922c9.215 5.743 9.215 20.101 0 25.843l-29.62 18.46c-9.215 5.742-20.734-1.436-20.734-12.922V81.541c0-11.486 11.519-18.664 20.734-12.921l29.62 18.459z"/>';
// 缩放后原生圆环宽 1.5，再补足各套图标的线宽。
for (const [pack, width] of [[bilicat, 2], [minimal, 1.65], [duotone, 1.85]]) {
  pack["watch-later"] = line('<g transform="translate(3.5 4) scale(.1)">' + watchLater + '</g>', width * 10 - 15);
}

const quickShapes = {
  favorite: '<path d="m14 3.5 3.4 6.7 7.3 1.1-5.3 5.2 1.3 7.3-6.7-3.5-6.7 3.5 1.3-7.3-5.3-5.2 7.3-1.1Z"/>',
  history: '<path d="M4 6v6h6M4 12a10 10 0 1 1 2 8M14 8v6l4 3"/>',
  download: '<path d="M14 4v13m-5-5 5 5 5-5M5 16v5q0 2 2 2h14q2 0 2-2v-5"/>',
};
for (const [key, shape] of Object.entries(quickShapes)) {
  bilicat[key] = line(shape, 2);
  minimal[key] = thin(shape);
  duotone[key] = line('<circle cx="14" cy="14" r="10" fill="currentColor" fill-opacity=".16" stroke="none"/>' + shape, 1.85);
}

const sun = '<path d="M7 14V7l5 3h4l5-3v7c2 10-16 10-14 0Z"/><path d="M11 14v1m6-1v1M14 2v3M3 6l1 1m20 0 1-1M2 14h2m20 0h2M5 23l1-1M14 24v2m8-4 1 1"/>';
const moon = '<path d="M13 4 9 9 5 8a10 10 0 1 0 18 10Q12 19 13 4Z"/><path d="M8 14v1m4 1v1M20 4v6m-3-3h6"/>';
export const nightIcons = {};
for (const [key, pack, width] of [["bilicat", bilicat, 2], ["minimal", minimal, 1.5], ["duotone", duotone, 1.8]]) {
  const draw = shape => line(pack === duotone ? shape.replace("<path ", '<path fill="currentColor" fill-opacity=".18" ') : shape, width);
  pack.theme = draw(moon);
  nightIcons[key] = draw(sun);
}

export const artwork = { bilicat, duotone, minimal };
