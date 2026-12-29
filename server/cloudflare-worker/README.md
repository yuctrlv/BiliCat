# 哔哩猫公开认亲服务

1. 在本目录执行 `npx wrangler login` 和 `npx wrangler kv namespace create CATS`，把返回的 ID 填入 wrangler.toml。限流器编号 2401 应在账号内独立使用。
2. 执行 `npx wrangler deploy`，访问返回地址下的 `/uids.json`。空名单显示 `{}`，边缘节点缓存 5 分钟，KV 同步也可能延迟。
3. 在趣味工坊填入 HTTPS 服务根地址，打开评论区猫猫认亲。自愿公开时再打开「参与自动认亲」，客户端会向 `/register` 发送数字 UID 字符串和成长称号。

适合小型社群。名单公开可下载，限流按节点、IP 和 UID 生效，无法证明 UID 归属，可能被冒名。服务端可见 IP，KV 只存 UID 和称号。关闭上报后，如需撤回请联系部署者删除对应 KV 键。
