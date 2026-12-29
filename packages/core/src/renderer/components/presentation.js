// 仅供渲染层读取，不参与配置序列化。
export const presentation = Symbol("setting");

export function describe(control, metadata) {
  Object.defineProperty(control, presentation, { value: Object.freeze(metadata) });
}
