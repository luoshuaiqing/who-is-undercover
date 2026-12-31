# 用自己的 ChatGPT 套餐出题

手机只需游戏访问密码。授权、续期和出题都在机主控制的单个服务进程上完成。知道游戏密码的人可以使用机主的套餐，请勿公开分享密码。请勿运行多个拥有同一份订阅会话的服务进程。

## 先在电脑上登录

安装 Node.js 22 或更高版本。在仓库中运行下面的命令。请把数据目录放到项目和同步盘之外，例如 Mac 上的应用支持目录。

```sh
npm ci
export GAME_DATA_DIR="$HOME/Library/Application Support/WhoIsUndercover/owner"
npm run chatgpt
```

在同一台电脑上打开命令显示的本机网址，点击 **Continue with ChatGPT**。授权窗口有效期 15 分钟。程序只在本机监听登录回调。数据目录必须仅机主可读写访问，目录权限为 700，文件权限为 600。凭证保存在 `account.json`，每台机器有单独的 `host.json`。

打开 [ChatGPT 用量设置](https://chatgpt.com/settings/usage)。确认允许「谁是卧底」使用套餐，关掉达到用量上限后允许其他应用使用额外点数的开关。也可限制游戏占用的套餐份额。该开关由机主核对，游戏无法自动读取。账号、工作区或额度设置变化时请先关闭在线功能并再次检查。

- 游戏不读取 OpenAI API Key。使用 OAuth 授权访问账号可用的模型和 Responses 接口。没有按量计费回退。
- 如果未得到套餐权限、不能确认点数设置或不希望消耗用量，请勿设置 `GAME_INCLUDED_ONLY`。未开启时可以继续玩本地题。
- 确认后通过密钥管理器在进程环境中提供独立的 `GAME_PASSWORD`，再设置 `GAME_INCLUDED_ONLY=confirmed`，运行 `npm start`。打开 [本机游戏](http://127.0.0.1:4173)。默认选账号模型列表中首个公开可选模型，可用 `GAME_MODEL` 指定列表中的模型标识。只在模型支持时选用较低推理强度。
- 刷新题库会提交主题、补充兴趣和难度。自定义兴趣会保存在当前设备，不要填入私人信息。客户端只保存筛选条件、最近 100 组标识和最多 500 组验证过的题目。登录、模型、语音和原始搜索结果不进入应用缓存。使用公共设备后请退出并清除站点数据。

## 验收普通题和热点

登录后选「AI 科技圈」并刷新，等待库存变动。开局后按住猫咪卡片和提示，松手应恢复卡背。结束再开一局时不会重复使用上一对词。

普通热点先读取 TechCrunch 和 9to5Mac 的公开新闻源，检查媒体域名、发布时间和链接日期。带兴趣要求的热点或新闻源不可用时使用订阅的联网搜索。搜索服务返回的报道网址要和事件记录、日期匹配。优先取最近 7 天，不够再取 30 天内的内容。报道日以 UTC 核对，新闻摘要和趣评仍可能有误，结算页提供原始出处。服务只请求固定新闻源和 OpenAI 接口，不主动打开生成的链接。

出题仅接受完成的返回，逐项检查主题、难度、两词、简短释义和反序重复。日期或来源无法核实时舍弃。有时可用数量少于 20。无合格题时可以刷新或主动调整条件。开机主设置可以检查登录和用量状态。

## 放到自有 Linux 主机

可以在已有主机或可用的免费虚拟机上部署。自行核对主机、流量和静态地址费用，程序不会创建云资源。无主机时可继续用本机服务和 [免费真人版](https://luoshuaiqing.github.io/who-is-undercover/)。公开静态站点不能保存订阅密钥。

1. 使用单独的 `undercover` 系统用户，禁用交互登录。将 Node.js 放到 `/opt/undercover/node/bin/node`，已审核的发布版本放到 `/opt/undercover/current`。服务端运行游戏不需要浏览器测试依赖。保留根目录 JS、package.json 和 web 资源即可。
2. 仅向公网开放 TCP 80 和 443，SSH 限机主来源。保持 Node 服务只监听回环地址。新建 `/var/lib/undercover`，所有者为 `undercover`，权限为 700。用该用户在发布目录运行 `GAME_DATA_DIR=/var/lib/undercover /opt/undercover/node/bin/node account.js init` 生成主机标识。
3. 停止本机游戏服务，通过已核验主机的 SSH 加密通道只传 `account.json` 到该目录。先以 600 权限保存临时文件，确认所有者为服务用户，再原子替换。不要复制电脑的 `host.json`，不要用聊天、网页表单、镜像或 Git 传输凭证。此后由虚拟机单独续期。本机移除已转移的令牌，保留注册信息用于再次授权。此时请勿在本机对已转移的令牌执行 logout。
4. 将 [服务单元](../deploy/undercover.service) 安装到 `/etc/systemd/system/`。在 `/etc/undercover/game.env` 写入下列配置，每行一项。配置文件只允许 root 读写。替换示例来源及密码，确认点数开关后才加最后一行。

```text
PORT=4173
GAME_ORIGIN=https://game.example
GAME_PASSWORD=<独立的随机访问密码，至少12个字符>
GAME_DATA_DIR=/var/lib/undercover
GAME_INCLUDED_ONLY=confirmed
```

5. 使用 nginx，把 [HTTP](../deploy/http.conf) 和 [HTTPS](../deploy/https.conf) 里的 `GAME_HOST` 替换为实际域名或固定公网 IPv4。先启用 HTTP 站点和 `/var/www/acme`，签发名为 `undercover` 的证书后启用 HTTPS 站点。固定 IP 可以使用 [Let's Encrypt 短期证书](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)，需 Certbot 5.4 或更新版本。示例命令需要先完成 ACME 账号设置。

```sh
sudo certbot certonly --webroot -w /var/www/acme --preferred-profile shortlived \
  --ip-address "$IP" --cert-name undercover --deploy-hook 'nginx -t && systemctl reload nginx'
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl daemon-reload && sudo systemctl enable --now undercover
sudo certbot renew --cert-name undercover --dry-run --run-deploy-hooks
```

确认续期定时器已启用。验证浏览器信任 HTTPS、HTTP 跳转、未登录调用返回 401、登录成功、在线备题和断网重开。用手机从 Safari 分享菜单添加到主屏幕并实际开一局。更新时切换版本后重启服务，关闭旧页面，重新打开并登录。

## 停用、换密码和断开授权

- 退出设备、撤销所有设备或重启服务都会使相应游戏会话失效。换访问密码时更改 `GAME_PASSWORD` 并重启。
- 达到用量上限时整个进程暂停新的订阅请求，库存仍可用。机主在用量设置确认额度恢复后再重启。额度暂时无法核实时至少暂停一分钟，不会自动重试或扣费回退。
- 要完全断开，先停止运行游戏的进程，在当前负责续期的主机上使用原数据目录运行 `node account.js logout`。也可以在 ChatGPT 设置中断开应用。凭证失效后在电脑重新授权，按上面的步骤更新虚拟机凭证。
- [OpenAI 自托管说明](https://developers.openai.com/siwc/token-sharing-open-source/self-hosted-vms) 和 [接口限制](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) 说明了授权范围与支持的功能。模型、搜索和限制取决于具体账号。
