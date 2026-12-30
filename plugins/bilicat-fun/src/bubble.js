const styles = `
.bc-companion {
  position: fixed; top: 52px; left: 16px; z-index: 2147483646;
  box-sizing: border-box; width: min(356px, calc(100vw - 32px));
  display: flex; align-items: center; gap: 12px; padding: 14px 40px 14px 15px;
  border: 1px solid #ff669940; border-radius: 20px;
  background: linear-gradient(110deg, #ff669917, transparent 68%), var(--bc-float, var(--bg1, Canvas));
  box-shadow: 0 10px 30px #0002, 0 2px 6px #0001;
  pointer-events: none; text-align: left;
}
.bc-companion img {
  box-sizing: content-box; width: 46px; height: 46px; flex: none;
  padding: 2px; border-radius: 50%; border: 2px solid var(--bc-accent, #ff6699);
  background: var(--bc-surface, Canvas); box-shadow: 0 3px 10px #ff66992b;
}
.bc-companion strong { display: block; font-weight: 600; font-size: 15px; line-height: 1.45; color: var(--bc-text, CanvasText); }
.bc-companion span { display: block; margin-top: 3px; font-size: 13px; line-height: 1.55; color: var(--bc-secondary, var(--text2, CanvasText)); }
.bc-companion button {
  position: absolute; top: 9px; right: 9px; width: 26px; height: 26px;
  border: 0; border-radius: 50%; padding: 0; background: transparent;
  color: var(--bc-muted, var(--text3, CanvasText)); font: 19px/26px sans-serif;
  cursor: pointer; pointer-events: auto; -webkit-app-region: no-drag;
}
.bc-companion button:is(:hover, :focus-visible) { color: var(--bc-accent, #ff6699); background: #ff669918; }
@media (prefers-reduced-motion: no-preference) {
  .bc-companion { animation: bc-companion-in 220ms ease-out; }
  .bc-companion.leaving { animation: bc-companion-out 160ms ease-in forwards; }
}
@keyframes bc-companion-out { to { opacity: 0; transform: translateY(-5px); } }
@keyframes bc-companion-in {
  from { opacity: 0; transform: translateY(-8px) scale(.98); }
  to { opacity: 1; transform: none; }
}`;

let removeCurrent;

export function showBubble(assets, { heading, message }) {
  removeCurrent?.();
  const bubble = document.createElement("div");
  bubble.className = "bc-scope bc-companion";
  bubble.innerHTML = '<style></style><img alt=""><div role="status"><strong></strong><span></span></div><button type="button" aria-label="关闭提醒">×</button>';
  bubble.querySelector("style").textContent = styles;
  bubble.querySelector("img").src = assets.url("avatar.jpg");
  bubble.querySelector("strong").textContent = heading;
  bubble.querySelector("span").textContent = message;
  function remove() {
    clearTimeout(timer);
    bubble.remove();
    if (removeCurrent === remove) removeCurrent = null;
  }
  function close() {
    if (bubble.classList.contains("leaving")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return remove();
    bubble.classList.add("leaving");
    clearTimeout(timer);
    timer = setTimeout(remove, 160);
  }
  bubble.querySelector("button").addEventListener("click", close);
  let timer = setTimeout(close, 5500);
  removeCurrent = remove;
  document.body.append(bubble);
  return remove;
}
