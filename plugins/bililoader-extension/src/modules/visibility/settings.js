export function visibilitySettings(view, { config }) {
  const { Checkbox, CheckboxGroup } = window.BiliComponents;
  const { HOME_TABS, getSidebarPages, getSidebarButtons } = window.__bililoader_visibility;
  return {
    home: view.bind(config, "hide-home-tabs", CheckboxGroup, {
      label: "隐藏首页标签",
      options: HOME_TABS,
    }),
    sidebar: [
      view.bind(config, "hide-sidebar-game", Checkbox, {
        label: "隐藏侧边栏游戏与活动推广",
        description: "隐藏头像下方的游戏/活动推广图标及红点，换活动图也会自动拦截",
      }),
      view.bind(config, "hide-sidebar-dots", Checkbox, {
        label: "隐藏侧边栏提示红点",
        description: "隐藏侧边栏设置更新红点、活动红点与更多按钮红点，保留未读消息提醒",
      }),
      view.bind(config, "hide-sidebar-pages", CheckboxGroup, {
        label: "隐藏导航页面",
        options: getSidebarPages(),
      }),
      view.bind(config, "hide-sidebar-buttons", CheckboxGroup, {
        label: "隐藏快捷按钮",
        options: getSidebarButtons(),
      }),
    ],
  };
}
