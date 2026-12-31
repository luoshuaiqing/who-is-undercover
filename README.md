# 谁是卧底

3–8 个朋友，一台手机。按住猫咪卡牌私下看词，松手后传给下一位。大家面对面描述和投票，点选出局者后由游戏判断胜负。

## 本地试玩

安装 Node.js 22 或更高版本后，运行 `npm start`，用浏览器打开 [本地游戏](http://127.0.0.1:4173)。运行真人版无需安装依赖或登录。服务默认只监听本机。

## 开发验证

运行 `npm ci` 和 `npx playwright install chromium webkit`，再运行 `npm test`。测试从手机网页入口分别在 Chromium 和 WebKit 跑完整流程。

[开发规格与验收标准](docs/game-spec.md) 包含分阶段交付的功能。
