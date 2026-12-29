const styles = `
  .bc-search-kitten {
    position: absolute; top: -10px; right: 17%; width: 50px; height: 15px;
    pointer-events: none; color: var(--text2); z-index: 1;
  }
  .bc-search-kitten svg { display: block; width: 100%; height: 100%; }
  .bc-meow {
    position: fixed; z-index: 10000; pointer-events: none; font: 600 12px/22px system-ui;
    color: var(--brand_pink); background: var(--bg1_float, var(--bg1)); padding: 0 9px;
    border: 1px solid var(--line_regular); border-radius: 12px 12px 12px 3px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .bc-search-kitten .ears { transform-box: fill-box; transform-origin: bottom; transition: transform .32s cubic-bezier(.2,1.9,.4,1); }
    .app_header--right-search:focus-within .ears { transform: scaleY(1.32); }
    .bc-header-brand:hover > :first-child, .bc-shortcut:not(.bc-mine-link):hover .bc-custom-icon-slot {
      transform-origin: 50% 80%; animation: bc-wiggle .52s ease-out;
    }
    .bc-meow { animation: bc-float .9s ease-out forwards; }
    @keyframes bc-wiggle { 25% { transform: rotate(-9deg); } 55% { transform: rotate(6deg); } 80% { transform: rotate(-2deg); } }
    @keyframes bc-float { 0% { opacity: 0; } 25%,60% { opacity: 1; } 100% { transform: translate(5px,-15px); opacity: 0; } }
  }
`;

export function decorations(brand) {
  const style = document.createElement("style");
  style.textContent = styles;
  const cat = document.createElement("span");
  cat.className = "bc-search-kitten";
  cat.setAttribute("aria-hidden", "true");
  cat.innerHTML = `<svg viewBox="0 0 60 18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill="var(--bg1)">
    <path d="M28 11Q39 2 47 9Q53 13 55 7Q57 4 58 7Q59 13 48 13H28Z"/>
    <path class="ears" d="M11 10L10 3Q10 1 16 6H25Q32 1 31 4L30 10"/>
    <path d="M11 8Q6 15 19 14H24Q34 14 30 8"/>
    <path d="M14 9q1 2 3 0m7 0q1 2 3 0m-7 2h1M4 9l3 1m-4 3h4" fill="none"/>
    <rect x="10" y="12" width="7" height="5" rx="2.5"/><rect x="25" y="12" width="7" height="5" rx="2.5"/>
  </svg>`;
  let bubble, timer;
  function clear() {
    clearTimeout(timer);
    bubble?.remove();
    bubble = null;
  }
  function meow() {
    if (bubble || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || Math.random() >= .25) return;
    const { right, bottom } = brand.getBoundingClientRect();
    bubble = document.createElement("span");
    bubble.className = "bc-meow";
    bubble.textContent = "喵~";
    bubble.style.cssText = "left:" + right + "px;top:" + (bottom - 18) + "px";
    document.body.append(bubble);
    timer = setTimeout(clear, 900);
  }
  function dispose() {
    clear();
    cat.remove();
    style.remove();
    brand.removeEventListener("click", meow);
  }
  document.head.append(style);
  brand.addEventListener("click", meow);
  return {
    sync(search) {
      if (!search) cat.remove();
      else if (cat.parentNode !== search) search.append(cat);
      if (!brand.isConnected) clear();
    },
    dispose,
  };
}
