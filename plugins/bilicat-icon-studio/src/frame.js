// 同一帧内的尺寸与结构变化只处理一次，停用插件时撤销待执行任务。
export function oncePerFrame(ctx, run) {
  let frame, queued = false, disposed = false;
  ctx.onDispose(() => {
    disposed = true;
    if (queued) cancelAnimationFrame(frame);
    queued = false;
  });
  return () => {
    if (queued || disposed) return;
    queued = true;
    frame = requestAnimationFrame(() => {
      queued = false;
      if (!disposed) run();
    });
  };
}
