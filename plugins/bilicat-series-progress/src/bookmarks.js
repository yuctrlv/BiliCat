const limit = 30;

function clock(time) {
  return [Math.floor(time / 60), Math.floor(time % 60)].map(n => String(n).padStart(2, "0")).join(":");
}

export function toolbar(save, jump, position) {
  const bar = document.createElement("div");
  bar.className = "bc-sp-bar";
  bar.innerHTML = `<div class="bc-sp-actions">
    <button type="button" class="bc-sp-add">＋ 书签</button>
    <button type="button" class="bc-sp-mark">✓ 已看</button>
    <button type="button" class="bc-sp-fold"></button>
  </div><div class="bc-sp-list"></div>
  <div class="bc-sp-editor" hidden>
    <input class="bc-sp-note" maxlength="24" aria-label="书签备注" placeholder="添加备注（最多 24 字）">
    <button type="button" class="bc-sp-save">保存</button>
    <button type="button">取消</button>
  </div>`;
  const [add, mark, fold, confirm, cancel] = bar.querySelectorAll("button");
  const list = bar.querySelector(".bc-sp-list");
  const editor = bar.querySelector(".bc-sp-editor");
  const input = bar.querySelector("input");
  let item, watched, editing, signature, collapsed = false, marks = [];
  bar.onclick = event => event.stopPropagation();
  for (const type of ["keydown", "keyup", "keypress"]) {
    bar.addEventListener(type, event => {
      event.stopPropagation();
      if (event.target !== input || event.isComposing || type !== "keydown") return;
      if (event.key === "Enter") confirm.click();
      if (event.key === "Escape") cancel.click();
    });
  }
  function close() {
    editor.hidden = true;
    editing = undefined;
  }
  function edit(bookmark) {
    editing = bookmark.time;
    input.value = bookmark.note;
    editor.hidden = false;
    input.focus({ preventScroll: true });
  }
  cancel.onclick = close;
  confirm.onclick = () => {
    const bookmarks = marks.map(b => b.time === editing
      ? { ...b, note: input.value.trim().slice(0, 24), updatedAt: Date.now() } : b);
    close();
    save(item, { bookmarks });
  };
  mark.onclick = () => save(item, { watched: !watched });
  add.onclick = () => {
    const time = position();
    if (!Number.isFinite(time) || time < 0) return;
    const existing = marks.find(b => Math.abs(b.time - time) < 2);
    if (existing) return edit(existing);
    if (marks.length >= limit) return;
    const bookmark = { time, note: "", updatedAt: Date.now() };
    collapsed = false;
    save(item, { bookmarks: [...marks, bookmark].sort((a,b) => a.time - b.time) });
    edit(bookmark);
  };
  fold.onclick = () => {
    collapsed = !collapsed;
    close();
    draw();
  };
  function draw() {
    fold.hidden = !marks.length;
    fold.textContent = (collapsed ? "展开 " : "收起 ") + marks.length;
    fold.setAttribute("aria-expanded", String(!collapsed));
    list.replaceChildren();
    if (collapsed) return;
    for (const b of marks) {
      const chip = document.createElement("span");
      chip.className = "bc-sp-chip";
      chip.innerHTML = `<button type="button" class="bc-sp-jump"></button>
        <button type="button" class="bc-sp-edit" title="编辑备注">✎</button>
        <button type="button" class="bc-sp-delete" title="删除书签">×</button>`;
      const [go, pencil, remove] = chip.children;
      go.textContent = go.title = clock(b.time) + (b.note ? " " + b.note : "");
      go.onclick = () => jump(b.time);
      pencil.onclick = () => edit(b);
      remove.onclick = () => save(item, { bookmarks: marks.filter(mark => mark.time !== b.time) });
      list.append(chip);
    }
  }
  return {
    bar,
    update(current, record, ready) {
      if (item?.cid !== current.cid) {
        close();
        signature = undefined;
        collapsed = false;
      }
      item = current;
      const disabled = !ready || record?.bookmarks?.length >= limit;
      if (add.disabled !== disabled) add.disabled = disabled;
      const next = JSON.stringify([!!record?.watched, record?.bookmarks]);
      if (signature === next) return;
      signature = next;
      watched = !!record?.watched;
      mark.setAttribute("aria-pressed", String(watched));
      mark.title = watched ? "撤销已看" : "标为已看";
      marks = record?.bookmarks || [];
      add.title = marks.length >= limit ? "每集最多 30 条书签" : "保存当前时间，间隔不足 2 秒时编辑已有书签";

      if (!marks.some(b => b.time === editing)) close();
      draw();
    },
  };
}
