# dsh-ucu-requests

把 [UCU](https://github.com/aha-duoduoduo/UCU) 的待处理请求接入 DeepSeek Harness（DSH）。

> [!IMPORTANT]
> **本项目是基于 UCU 构建的 DSH 插件，不是独立工具，也不是 UCU 的替代品。使用前必须先安装并运行 UCU。**
>
> - **UCU 仓库（必须先安装）**：<https://github.com/aha-duoduoduo/UCU>
> - **UCU 下载**：<https://github.com/aha-duoduoduo/UCU/releases/latest>
> - **UCU 的 `requests` 接口说明**：<https://github.com/aha-duoduoduo/UCU/blob/main/docs/requests.md>
> - **UCU 源码克隆**：`git clone https://github.com/aha-duoduoduo/UCU.git`
>
> UCU 负责在你的 Mac 上发现并执行实际电脑操作、处理 macOS 权限弹窗、管理系统权限与钥匙串。本插件只负责：把 UCU 的待处理请求显示在 DSH 中，并把你的按钮选择或（动作要求的）密码回传给本机 UCU。没有 UCU，本插件无法工作。

*A DeepSeek Harness plugin built on top of [UCU](https://github.com/aha-duoduoduo/UCU). It is not a standalone tool — install and run UCU first. See [docs/DETAIL.md](docs/DETAIL.md) for the full behavioral reference.*

> [!NOTE]
> **远程手机端审批的前提**：需要在 Mac 上安装并运行 UCU + 本插件 + DSH，并额外安装、配对 [dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote)（或使用 DSH 直连 HTTPS 远程访问）。本插件本身不提供远程通道；具体条件和图文流程见[远程手机端审批流程](#远程手机端审批流程)。

## 目录

- [它能做什么](#它能做什么)
- [作者声明](#作者声明)
- [相关项目链接](#相关项目链接)
- [先决条件](#先决条件)
- [安装](#安装)
- [使用说明](#使用说明)
- [配置](#配置)
- [远程手机端审批流程](#远程手机端审批流程)
- [密码的隐私与安全](#密码的隐私与安全)
- [安全与隐私](#安全与隐私)
- [关于 OrZen 与本插件的定位](#关于-orzen-与本插件的定位)
- [已知限制](#已知限制)
- [故障排查](#故障排查)
- [开发与测试](#开发与测试)
- [许可与致谢](#许可与致谢)

## 它能做什么

- **在 DSH 中处理 UCU 请求**：当 UCU 有等待处理的请求（例如应用访问授权、`ask_user` 提示、危险操作确认、系统隐私提示、需要密码的授权框等），在 DSH 当前对话的输入区位置显示请求卡。
- **把选择回传给 UCU**：动作按钮全部来自 UCU 的 `actions` 定义，不硬编码标签；点击后把动作回传给本机 UCU，由 UCU 在 Mac 上执行真实操作。
- **密码输入**：仅当所选动作要求密码时，在卡片内显示掩码密码输入框。密码只提交给本机 UCU，不保存、不写日志、不写入对话或模型上下文。
- **自动显示截图**：如果 UCU 标记请求带截图，Host 自动向 UCU 取图并显示在卡片中；截图不会持久化。
- **按会话归属显示**：已经知道所属 DSH 会话的请求只会在该会话显示；无会话的主机/系统请求显示在当前对话和首页兜底中。多个请求可以分页切换。
- **远程手机端审批与通知**：可选通过本机 `dsh-zen-remote` 的 Web Push 网关向已配对的手机 PWA 发送通用通知；手机 PWA 中也能打开请求卡并提交动作/密码，带会话的请求点击通知可进入对应会话。详见[远程手机端审批流程](#远程手机端审批流程)。
- **自动唤醒**：当已知会话的 UCU 调用已返回、并且请求已经被处理时，向该会话发送一条固定、无 UCU 内容的提示，让智能体重新调用 UCU 查看结果。
- **`request.auto` 提示**：UCU 按规则自动处理请求时，在页面显示可关闭的非阻塞提示，不进入待处理队列。
- **设置**：在 DSH 插件页的组件设置中切换“仅显示 DSH 来源”（`onlyDshRequests`）；默认关闭。

更完整的 UI、请求状态与安全行为见 [docs/DETAIL.zh.md](docs/DETAIL.zh.md)（English: [docs/DETAIL.md](docs/DETAIL.md)）。

## 作者声明

**先说好：作者完全不懂代码编程，本插件的代码 100% 由 DeepSeek V4.1 独立完成。** 作者负责的事情包括：提需求、点按钮、试用、说“这里不对”，以及在 AI 修好之后说“嗯，可以”。（定位大致是：产品经理 + 首席试错官 + 气氛组。）

所以，**有特殊需求或发现问题，最有效的办法是让 AI 帮你改。** 你可以把报错、复现步骤、截图和期望效果一起交给 AI；也欢迎提交 Issue 让大家一起看。直接问作者的话，作者大概率只能礼貌而诚实地回答：**“让 AI 看看吧，问我我也不懂，我也不知道该怎么办。”** 😅

AI 生成的代码经过自动化测试和实际使用验证，但不可能保证零缺陷；如果你要把插件用在重要场景，请先让 AI 或懂代码的人审阅。

## 相关项目链接

| 项目 | 链接 | 与本项目的关系 |
|---|---|---|
| **UCU** | [GitHub](https://github.com/aha-duoduoduo/UCU) · [下载最新版](https://github.com/aha-duoduoduo/UCU/releases/latest) | **必须先安装并运行**。负责真实的 Mac 操作、系统弹窗和权限提示；没有 UCU，本插件不能工作。 |
| **UCU `requests` 接口** | [docs/requests.md](https://github.com/aha-duoduoduo/UCU/blob/main/docs/requests.md) | 本插件接入 UCU 的协议说明。 |
| **OrZen** | [GitHub](https://github.com/aha-duoduoduo/OrZen) | UCU 的原生 App 接入端；本插件参考/模仿了它的思路，但整体体验不如它（详见下文）。 |
| **dsh-zen-remote** | [GitHub](https://github.com/KyoMio/dsh-zen-remote) · [网站](https://zen-remote.com/en) | DSH 的手机 PWA 远程访问、设备配对和 Web Push 网关；**远程手机审批/推送需要它**（可选）。 |
| **DeepSeek Harness（DSH）** | [GitHub](https://github.com/deepseek-ai/deepseek-harness) | 本插件的宿主应用。 |
| **dsh-ucu-requests（本项目）** | [GitHub](https://github.com/Leo-Ning/dsh-ucu-requests) | 本插件的源码、Issue 与 Release。 |

## 先决条件

| 组件 | 要求 | 说明 |
|---|---|---|
| **UCU** | **v0.5.1 或更新**（v0.5.0 也观察到兼容） | **必需**。先安装并运行 UCU，按 UCU 的提示授予 macOS 权限。本插件调用 UCU 的 `requests` 接口。 |
| **[DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness)** | **0.4.0-rc.1 或更新** | **必需**。在 DSH Desktop（实测 0.4.0-rc.2）中安装本插件。 |
| macOS | 仅支持 macOS | 在 macOS 27.2.1（Apple Silicon）上测试；Windows、Linux 与 Intel Mac 尚未验证。 |
| [dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote) | 可选（远程手机审批/推送需要） | 提供 DSH 手机 PWA 远程访问、设备配对和 Web Push。没有它时只能在已打开的 DSH 页面内看到请求卡；详见[远程手机端审批流程](#远程手机端审批流程)。 |

> **再次强调**：UCU 不是可选依赖。请先阅读 [UCU 仓库](https://github.com/aha-duoduoduo/UCU) 并安装 UCU；本插件本身不会执行点击、输入、操作 App 或接管 macOS 权限弹窗。

## 安装

### 1. 安装并运行 UCU

1. 从 [UCU Releases](https://github.com/aha-duoduoduo/UCU/releases/latest) 下载并安装 UCU，或从 [UCU 仓库](https://github.com/aha-duoduoduo/UCU) 获取源码。
2. 打开 UCU，按 UCU 的首次启动提示授予所需权限（无障碍、屏幕与系统音频录制、输入监控等；以 UCU 当前版本的说明为准）。
3. 确认 UCU 正在运行。本插件会启动 `ucu requests` 接入方；如果 UCU 的守护进程未运行，插件连接后会等待 UCU 启动。

### 2. 获取本插件

```sh
git clone https://github.com/Leo-Ning/dsh-ucu-requests.git
cd dsh-ucu-requests
```

也可以在 GitHub 页面选择 **Code → Download ZIP** 并解压。记住解压/克隆后**包含 `package.json` 的那个目录**。

### 3. 在 DSH 中安装插件

在 DSH Desktop 中打开 **插件（Plugins）** 页面，使用 **添加插件 / Add plugin**，选择本仓库根目录（即包含 `package.json` 的 `dsh-ucu-requests` 目录）。安装完成后启用 **UCU 请求接入**。

如果当前 DSH 版本提供 CLI，也可以在终端中安装本地目录：

```sh
dsh plugin --profile desktop add /absolute/path/to/dsh-ucu-requests
```

> 本插件是纯 ESM 包，没有 npm 依赖、不需要构建。不要在插件目录内运行 `pnpm install`；由 DSH 的插件管理器负责安装与加载。

### 4. 配置 DSH 的 UCU MCP 服务（推荐；影响会话归属和通知跳转）

如果要让 DSH 中的智能体通过 UCU 操作电脑，并且希望 UCU 请求能归属到发起它的对话，需要确认 DSH 实际启动的 `ucu mcp` 子进程带有环境变量 **`DSH_UCU_ORIGIN=1`**。

先检查现有的 UCU MCP 配置（可能位于主目录共享 patch 或当前 profile 的 patch 中）：

```sh
grep -RIn "serverName: ucu" ~/.dsh/*.yml ~/.dsh/profiles/*/cordis.patch.yml 2>/dev/null
```

**只保留一条生效的 `serverName: ucu` 配置行**，并给它的 `config.env` 加上 `DSH_UCU_ORIGIN: "1"`。示例（放在 `~/.dsh/cordis.patch.yml` 中；如果你已有 UCU MCP 行，只需在现有行中加 `env`）：

```yaml
- insert:
    - id: mcp-ucu
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: ucu
        transport: stdio
        command: /Applications/UCU.app/Contents/MacOS/ucu
        args:
          - mcp
        toolCallTimeoutMs: 660000
        env:
          DSH_UCU_ORIGIN: "1"
```

注意事项：

- `command` 是 UCU 可执行文件路径；如果你的 UCU 不在 `/Applications/UCU.app`，改成实际路径。
- 如果你的主目录共享 patch 和 profile patch 中都声明了 `serverName: ucu`，DSH 只会有一行真正占用 `ucu` 名称；另一行会被重名拒绝。**把 `env` 加在未生效的重复行上不会起作用**，还会导致请求没有会话归属、在全部对话中显示，通知也无法定位会话。请删除或停用多余的重复行。
- 保存配置后，重启 DSH（或等待该 MCP 行自动重载）。随后检查由当前 DSH 启动的 `ucu mcp` 进程环境：

  ```sh
  pgrep -fl 'ucu mcp'
  # 选择父进程是当前 DSH Host 的那个 PID，然后：
  ps eww -p <PID> | tr ' ' '\n' | grep '^DSH_UCU_ORIGIN='
  ```

  输出应包含 `DSH_UCU_ORIGIN=1`。

> 如果不需要 DSH 智能体调用 UCU、只是希望 DSH 显示其他程序触发的 UCU 请求，可以跳过本步；但这样共享 UCU MCP 发起的请求不会自动归属到具体的 DSH 会话。

### 5. 可选：配置远程手机审批（dsh-zen-remote）

要在手机上远程查看和审批 UCU 请求，需要额外安装 [dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote)：

1. 在 DSH 插件页安装并启用 `dsh-zen-remote`（或按其项目说明安装），完成它的设置向导。
2. 在它的 **Phone / Browser Access (PWA)** 中生成一次性二维码，用 iPhone Safari 或 Android Chrome 扫码打开 DSH PWA，并按提示添加到主屏幕、保持登录。
3. 在手机 PWA 中允许通知并开启推送订阅；保持 Mac 在线、不休眠且本机网关运行。
4. 触发一个 UCU 请求后，按[远程手机端审批流程](#远程手机端审批流程)检查通知、请求卡与跳转。

本插件不提供远程访问通道或推送服务；没有 `dsh-zen-remote` 时，只能在已打开的 DSH 页面内看到请求卡。

### 6. 验证安装

1. 打开 DSH，在某个对话中让智能体调用任意 UCU 工具（例如请求 UCU 做一个 `ask_user` 测试，或让 UCU 访问某个 App）。
2. UCU 创建等待处理的请求后，DSH 应在**发起请求的对话**输入区位置出现请求卡。
3. 点击卡片上的动作；实际点击/输入由 UCU 在 Mac 上完成，DSH 只负责把选择传回。
4. 如果配置了通知，手机应收到通用通知；点击通知应打开对应会话（需要 PWA 加载最新插件客户端）。

## 使用说明

- **请求卡出现的位置**：有会话上下文时，卡片出现在当前对话底部的输入区接管位；没有会话上下文（例如插件设置页）时，使用页面底部的非模态兜底卡。卡片不是模态弹窗，不阻止你操作页面其他部分。
- **多请求**：底部显示“当前位置 / 总数”和上一/下一按钮。点卡片头部隐藏只会折叠为状态条，不会回答请求；重新展开即可。
- **动作**：按钮文字与图标顺序来自 UCU 的 `actions`；不翻译、不编造按钮。密码动作会打开独立的掩码输入子视图。
- **密码**：提交后输入框立即清空；请求关闭、被拒、断线、请求内容变化或取消输入时也会清空并关闭。密码不写入对话、日志、浏览器存储或 URL。
- **截图**：带 `hasScreenshot=true` 的未结束请求会自动取图并显示；可手动刷新或重试，不自动轮询，不持久化。
- **终态**：请求一旦处理、过期、撤回或关闭，卡片立即消失，不再显示“知道了”。
- **归属规则**：
  - 带 `DSH_SESSION_ID` 的请求归属该会话；
  - 共享 `ucu mcp` 请求只有在**恰好一个** DSH 会话正在执行 `mcp__ucu__*` 工具调用时，才归属该会话；
  - 系统弹窗、无法唯一归属的请求和无会话主机请求属于“无会话”，显示在当前对话与首页兜底中；这是有意设计。
  - 多个会话同时执行 UCU MCP 调用时不会猜测归属，请求按无会话处理。

## 配置

插件在 `cordis.patch.yml` 中的行 id 为 `ucu-requests`，配置项均可选：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `ucuPath` | 自动发现 | UCU 可执行文件绝对路径；未配置时依次查找 `~/.local/bin/ucu` 和 `/Applications/UCU.app/Contents/MacOS/ucu` |
| `onlyDshRequests` | `false` | 为 `true` 时只显示带 `DSH_SESSION_ID` 或 `DSH_UCU_ORIGIN` 的请求；`source=system` 始终显示。可在插件页的组件设置中切换 |
| `reconnectInitialMs` | `1000` | 子进程退出后的初始重连退避（毫秒） |
| `reconnectMaxMs` | `30000` | 重连退避上限（毫秒） |
| `maxEventLineBytes` | `4194304` | 单行 stdout 保护上限（字节）；实际生效上限会按 `maxScreenshotBytes` 的 base64 长度提升 |
| `terminalRetentionMs` | `300000` | 终态记录保留时间（毫秒） |
| `terminalMaxEntries` | `50` | 终态记录最大条数 |
| `maxPasswordLength` | `4096` | 密码输入长度上限（字符） |
| `screenshotTimeoutMs` | `15000` | 截图请求超时（毫秒） |
| `maxScreenshotBytes` | `2097152` | 截图 PNG 解码后最大字节数（2 MiB） |

本插件固定以 `--env DSH_SESSION_ID --env DSH_UCU_ORIGIN` 启动 `ucu requests`，不请求其他环境变量。

## 远程手机端审批流程

如果你希望在离开 Mac 后，仍能在手机上查看并审批 UCU 请求，需要额外准备一条**手机到 DSH 的远程访问通道**。本插件推荐配合 [dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote) 使用；它提供手机 PWA、设备配对、远程访问和 Web Push。**本插件本身不提供远程通道或推送服务。**

### 远程手机审批需要什么

1. **Mac 安装并运行 UCU（必须）**：按[安装第 1 步](#1-安装并运行-ucu)完成，保持 UCU 运行并授予它需要的系统权限。
2. **DSH + 本插件**：DSH Desktop 正常运行，本插件已安装并启用；Mac 保持开机、联网、不休眠。
3. **远程访问插件**：安装 [dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote)。可在 DSH 插件页搜索安装，或按它的 [README](https://github.com/KyoMio/dsh-zen-remote) / [网站](https://zen-remote.com/en) 操作。安装后运行它的设置向导；在 **Phone / Browser Access (PWA)** 中生成一次性二维码，用 iPhone Safari 或 Android Chrome 扫码打开 DSH PWA，并添加到主屏幕。请保持登录与网络正常，并让本机网关保持运行。
4. **锁屏通知（可选但推荐）**：在手机 PWA 中允许通知权限并开启推送订阅。只有当本机 `dsh-zen-remote` 网关运行、至少一台设备已配对且开启推送时，插件才会发送系统通知；否则只能在已打开的页面里看到请求卡。
5. **会话归属（推荐配置）**：按[安装第 4 步](#4-配置-dsh-的-ucu-mcp-服务推荐影响会话归属和通知跳转)在实际生效的 `serverName: ucu` MCP 行设置 `DSH_UCU_ORIGIN=1`，并避免重复的 `serverName: ucu` 行。否则共享 MCP 请求可能成为无会话请求，通知也只能打开首页。
6. **安全传输**：插件只在 Host 判定为安全时允许提交动作/密码（本机回环且未启用远程 authority，或 DSH 直连 HTTPS）。通过 `dsh-zen-remote` 配对 PWA 的常规访问经本机网关回环，能够正常提交；**如果你让 DSH 监听非回环明文 HTTP，或在 DSH 前加终止 TLS 的反向代理，插件会显示只读并禁用动作/密码，无法从手机审批**。具体规则见[密码的隐私与安全](#密码的隐私与安全)与[安全与隐私](#安全与隐私)。
7. **PWA 客户端**：手机端必须加载 DSH 当前页面及本插件的新版客户端。若之前打开过旧页面，升级插件后请彻底关闭并重开 PWA，或按页面提示刷新。本插件只支持 DSH Web/PWA；第三方原生客户端（如 Whaleness / `dsh-plugin-mobile-gateway`）不会渲染本插件的 Web 请求卡。

> `dsh-zen-remote` 的具体安装、配对、远程连接方式和自托管选项以它自己的文档为准。本插件只调用本机网关发送通用通知，并在 DSH PWA 页面内呈现请求卡。

![远程手机端审批流程示意](docs/images/remote-approval-flow.png)

*图 1：从 Mac 上的 UCU 请求到手机通知、请求卡处理、UCU 执行的流程示意。远程访问与推送由 dsh-zen-remote 提供。*

### 手机端界面

![手机端的 UCU 请求卡与密码子视图](docs/images/remote-approval-phone.png)

*图 2：手机窄屏（390×844）下的请求卡与密码子视图，来自项目测试环境；请求内容为测试数据，实际界面会随请求、主题和版本变化。*

- **请求卡**：顶部显示来源、会话归属与请求类型；标题、正文和有效期来自 UCU；动作按钮按 UCU 的 `actions` 动态生成；如果请求带 `hasScreenshot=true`，截图会自动显示在正文与动作之间（图 2 的示例请求不带截图）。
- **密码子视图**：只有选择 `password:true` 的动作时才出现；在请求卡内部输入，不是新弹窗。密码只回传本机 UCU，不保存、不写日志、不进入对话；提交后立即清空，见[密码的隐私与安全](#密码的隐私与安全)。
- **多个请求**：底部显示“当前位置 / 总数”与上一/下一按钮；点卡片头部隐藏只折叠为状态栏，不会回答请求。

### 操作步骤

1. **UCU 产生请求**：Mac 上的 UCU 发现需要你处理的请求（应用授权、系统隐私弹窗、需要密码的授权框等）。
2. **归属并发送通知**：本插件把请求显示在对应 DSH 会话；若配置了 `dsh-zen-remote`，Host 通过本机网关发送一条通用 Web Push。通知不含 UCU 的标题、正文、动作、密码、截图或来源。
3. **手机收到通知**：锁屏/通知中心出现“UCU 等你处理”（或英文“UCU needs your attention”）。点击通知会打开 DSH PWA，并尝试进入对应会话；也可以手动打开 PWA 找到该会话。
4. **查看并处理请求**：在对话输入区看到请求卡后，按 UCU 提供的按钮选择动作；若按钮要求密码，输入密码并确认。截图如存在会自动显示供你核对。
5. **UCU 执行**：你的选择/密码经本机 Host 回传给 UCU；UCU 在 Mac 上完成真实点击或输入。请求结束后卡片自动消失，没有“知道了”确认页。
6. **若没有跳转到正确会话**：先确认请求确实属于某个 DSH 会话且该会话只有一个活动 UCU MCP 调用；再刷新/重开手机 PWA，或按[故障排查](#故障排查)检查。

### 通知机制与边界

- 系统通知由本机 `dsh-zen-remote` 网关发送；无网关、无配对设备、未开启推送或推送订阅失效时，插件静默跳过通知，不影响页面内请求卡。
- 250 ms 内的新请求合并为一条通知；每个请求只提醒一次。
- 带归属的通知 URL 形如 `/?session=<session-id>#ucu-request`；插件 Client 在启动 URL 或 `dsh-pwa:notification-click` 事件中识别标记，并通过 `uiWorkspace.openSession` 打开对应会话。`dsh-zen-remote` 自身的手机端会话跳转也可同时生效。
- 无会话请求（系统弹窗、主机/其他来源、无法唯一归属的共享 MCP 请求）的通知不带会话路由，点击只打开应用/首页。
- 通知不含 `requestId`；同一会话中多条待处理请求只能打开该会话并显示请求卡，不保证选中某一张。请求只保存在当前 DSH Host 的内存中，重启后不会保留。
- `dsh-zen-remote` 的配对、通道与推送能力不属于本插件；它自身的安装与使用问题请查看它的文档。

## 密码的隐私与安全

涉及密码的请求，请先读这一节。

**密码的路径**：密码只在你当前打开的 DSH 页面输入，通过受信任的 DSH 连接送到**本机 DSH Host 内存**，再通过本机管道写入**本机 UCU 子进程的标准输入**，由 UCU 在你的 Mac 系统弹窗中完成输入。DSH Host 本身不执行系统弹窗里的输入，只把密码交给 UCU。

- **不保存**：插件不把密码写入配置、临时文件、浏览器存储、URL、对话/Session、模型上下文、日志、推送通知或外部服务；插件不新增遥测，也不直接访问互联网。通过 `dsh-zen-remote` 远程使用时，密码会经其远程连接回到本机 Host，链路的加密和配对安全由 `dsh-zen-remote` 负责；本插件只校验到达 Host 后的提交策略。
- **立即清空**：提交后输入框立即清空；请求关闭、取消输入、密码被拒、连接断开、表单失效或标题/正文变化时，也会清空并关闭密码子视图。密码被拒后不会自动重试。
- **仅安全传输可提交**：插件只在 Host 判定为安全时接受密码（本机回环且未启用远程 authority，或 DSH 直连 HTTPS）。非回环明文 HTTP、启用远程 authority 的回环 HTTP、自建 TLS 终止反向代理等只读场景会禁用提交。若你通过远程 HTTPS 使用 DSH，密码会在 TLS 保护下经过网络——请只在自己的可信设备/网络上操作。
- **模型不可见**：模型不能读取或回答 UCU 请求；请勿把密码输入到聊天输入框、Issue、日志或截图中。
- **浏览器与系统层**：密码输入框是网页表单；插件不提供显示密码、复制密码或预填，不读写剪贴板，但浏览器扩展、系统级键盘/屏幕记录器、共享屏幕、旁人观看和浏览器自带密码管理器提示不在插件控制范围内。浏览器/Electron 内存无法保证物理擦除，插件通过不存储、不广播、不记录、尽早清空来缩短暴露时间。
- **UCU 的“始终允许”**：如果你选择 UCU 的“始终允许 / always”类动作，UCU 可能把密码保存到 macOS 钥匙串并在以后自动填写。这是 UCU 自身的行为，插件不保存该密码；可在 UCU 中删除这些规则/密码。本插件不提供 Face ID / 钥匙串密码保管器，所有密码仍由你手动输入。
- **iOS 端**：DSH PWA 中的密码输入是网页表单，不是原生安全输入；如果你不信任当前手机、浏览器或网络，请不要在手机上处理密码请求，改在 Mac 本地处理。

更完整的权限、传输与隐私说明见 [docs/DETAIL.zh.md](docs/DETAIL.zh.md) / [docs/DETAIL.md](docs/DETAIL.md)。

## 安全与隐私

- **仅已认证的 DSH owner 可以读取和回答请求**；非 owner 请求由 Host 拒绝。前端隐藏不是安全边界。
- **回答与密码的传输策略**：只有本机回环（且未启用远程 authority）或 DSH 直连 HTTPS 监听允许提交回答/密码。非回环明文 HTTP、启用远程 authority 的回环 HTTP、以及无法证明传输安全的情况一律只读，Host 返回 `insecure_transport`。
- **密码边界**：密码只在“浏览器 → DSH Host 内存 → 本机 UCU 子进程标准输入”之间传递；不保存、不写日志、不广播、不写入会话。完整说明、浏览器/系统层风险以及远程传输边界见[密码的隐私与安全](#密码的隐私与安全)。
- **截图隐私**：带截图权限的系统弹窗截图可能包含账号、路径等敏感信息；截图直接在页面中显示，不持久化，但同屏可见者或浏览器/OS 级截屏不在插件控制范围内。
- **通知隐私**：系统通知内容是通用的（如“UCU 等你处理 / 有一个请求正在等待你在 Mac 上处理”），不包含 UCU 的请求标题、正文、动作、密码、截图或来源；通知只经过本机 `dsh-zen-remote` 网关发送。
- **无遥测**：本插件不新增遥测，也不直接访问互联网；DSH 平台自身的遥测/日志策略由 DSH 控制。更多细节见 [docs/DETAIL.zh.md](docs/DETAIL.zh.md)。

## 关于 OrZen 与本插件的定位

- **本插件来自对 [OrZen](https://github.com/aha-duoduoduo/OrZen) 的模仿/借鉴。** 会话归属、无会话请求的处理、请求卡的呈现和通知思路，都参考了 OrZen 接入 UCU 的产品设计；本插件的代码是独立实现。
- **总体实现效果不如 OrZen 原生 App。** OrZen 是面向手机的原生应用，本插件只是 DSH Web/PWA 上的一个插件；如果你追求成熟的手机审批、原生系统集成和更好的交互体验，应该直接使用 OrZen。本插件不是 OrZen 的等价替代品，只是给习惯在 DSH 中工作的人提供一个顺手处理 UCU 请求的方式。
- 主要局限：
  - **没有原生 App**：没有独立手机 App、Face ID / 钥匙串密码保管器或原生触感/推送体验；密码需要手动输入，远程界面依赖 DSH PWA。
  - **远程审批依赖额外组件**：手机访问、配对和系统通知依赖 `dsh-zen-remote` 与已配对设备；通知只有通用文案，不带 UCU 标题/正文，也不含 `requestId`——同一会话多条请求只能打开会话，不能保证定位到具体请求卡。
  - **会话归属是推断而不是原生绑定**：共享 `ucu mcp` 进程拿不到具体会话变量，Host 只能在“恰好一个会话正在执行 UCU MCP 调用”时推断归属。多个会话并发、没有活动调用或请求来源不明时，请求会按无会话处理、显示在当前对话和首页，通知可能只能打开首页。只有显式带 `DSH_SESSION_ID` 的请求才更可靠。
  - **没有请求历史**：状态只保存在 DSH Host 内存中，重启后消失；多个 Host/标签页可能重复显示同一请求，且不跨 Host 去重。
  - **仅支持 DSH Web/PWA**：第三方原生移动客户端（如 Whaleness / `dsh-plugin-mobile-gateway`）不会渲染本插件的 Web 请求卡。
  - **系统与权限限制**：真实 macOS 弹窗、管理员密码成功、“始终允许”保存和真实自动唤醒等仍受 macOS/UCU 版本与权限影响；仓库自动化测试使用假 UCU/假 Agent，无法覆盖全部真实场景。
  - **代码由 AI 生成**：见[作者声明](#作者声明)；虽然经过测试，关键场景仍建议让 AI 或懂代码的人审阅。
- 想获得更好的 UCU 手机体验，请直接使用 [OrZen](https://github.com/aha-duoduoduo/OrZen)。

## 已知限制

- **必须搭配 UCU 使用**：本插件不包含任何电脑操作实现；没有 UCU 时它不能处理或执行任何请求。
- 仅支持 macOS；尚未验证 Intel Mac、Windows 或 Linux。
- 当前版本面向 DSH 0.4.0-rc.1+ 的插件 API（在 0.4.0-rc.2 上测试）；DSH API 未来变更可能需要适配。
- 请求状态只保存在当前 DSH Host 内存中，没有持久历史；Host 重启后旧请求不会重新显示，需要重新触发。
- 多个 DSH Host/标签页可能同时显示同一请求；UCU 接受第一个到达的回答，插件不在 Host 之间去重。
- 共享 `ucu mcp` 的会话归属依赖“唯一活动 UCU MCP 调用”，仅用于显示和通知；这类请求不会自动唤醒。只有明确带 `DSH_SESSION_ID` 的已知会话请求才会自动唤醒。
- 不提供 Face ID / 钥匙串密码保管器；密钥串保存行为仅来自 UCU（当你选择“始终允许”时）。
- 通知点击定位需要 PWA 已加载当前插件客户端；旧缓存客户端可能只打开首页。系统通知依赖可选的 `dsh-zen-remote` 与已配对设备。
- 自动化测试使用假 UCU 与假 Agent；真实 macOS 系统弹窗、管理员密码成功、`always` 保存和真实自动唤醒等路径受系统/UCU 版本与权限影响，不能由仓库内假 UCU 测试完全覆盖。
- 本仓库是独立的 DSH 插件项目，**不是 UCU 官方仓库**，也不代表 UCU 作者；UCU 的版权与许可见其仓库。

## 故障排查

### 请求卡在每个会话都显示，通知点击只回首页

通常是请求被判定为无会话请求。按顺序检查：

1. **确认 UCU MCP 的 `DSH_UCU_ORIGIN` 已进入实际进程**：按[安装第 4 步](#4-配置-dsh-的-ucu-mcp-服务推荐影响会话归属和通知跳转)检查 `ps eww -p <ucu mcp pid>`。没有该变量时，请求会落入“主机/其他来源”并全局显示。
2. **检查是否有多条 `serverName: ucu` 配置行**：主目录共享 patch 与 profile patch 中同时存在同名行时，只有一行生效；标记可能加在未生效的那行。
3. **看卡片标签、确认请求来源**：系统弹窗和无会话主机请求按设计在所有对话与首页显示，且通知没有会话路由。
4. **确认请求由某个 DSH 会话触发且仍有活动 `mcp__ucu__*` 调用**；多个会话同时调用时不会猜测归属。
5. **刷新/重开 PWA**：确认已加载当前插件客户端；旧缓存客户端不会处理带会话的通知路由。
6. 旧的未处理请求在 Host 重启后可能失去归属；先处理或清掉旧请求，再发起新请求测试。

### 看不到请求卡或状态条

- 确认插件已安装并在 DSH 插件页启用。
- 确认 UCU 正在运行、UCU 版本满足要求，并且 `ucuPath` 或自动发现路径正确。
- 如果开启了“仅显示 DSH 来源”，需要请求带 `DSH_SESSION_ID` 或 `DSH_UCU_ORIGIN` 才会显示。
- 查看 DSH 日志/插件页面是否有启动或连接错误；本插件不会把请求正文或密码写入日志。

### 手机收不到系统通知

- 确认 `dsh-zen-remote` 正在运行并至少有一台已配对、开启推送的设备。
- 检查 `$DSH_HOME/lan-gate-runtime.json` 存在且对应网关进程存活。
- 手机 PWA 的网络与通知权限；可先用 DSH 原生提问通知验证同一通道。
- 通知的通用文案由设计决定，不显示 UCU 请求标题/正文。

### 密码输入或实际点击失败

本插件只把动作/密码交给 UCU；如果实际点击、输入或系统授权失败，请检查 UCU 的 macOS 权限（无障碍、屏幕录制、输入监控等）与 UCU 自身提示。密码错误可能触发 macOS 拒绝或锁定，插件不会自动重试密码。

## 开发与测试

```sh
# 需要 Node.js（开发时使用 Node 24）；本包无第三方 npm 依赖
npm test
```

当前测试套件包含 93 项自动化测试，使用假 UCU 子进程与假 Agent，不触发真实系统弹窗、不接触真实密码。测试覆盖：

- UCU 协议编解码与事件状态机；
- Host 进程监督、重连、协议错误处理；
- 请求存储、归属、过滤与回答协调；
- 密码校验与内存清理路径、传输安全策略；
- 截图请求/PNG 校验/缓存；
- 通知器逻辑与去重；
- 自动唤醒条件与去重；
- 插件设置读取/持久化；
- Client 的请求排序/归属、卡片状态与无障碍交互。

更多实现说明见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。源码结构：

```text
index.js            Host 插件入口
client.js           DSH Client 端（请求卡与通知跳转）
typert.js           手写 Typert Remote 协议声明
lib/                Host 逻辑（桥接、存储、监督、截图、通知、唤醒等）
locale/             中文/英文 DSH 插件元数据与文案
docs/               插件详情文档与开发说明
test/               Node 自动化测试（假 UCU/假 Agent）
cordis.patch.yml    插件行声明
```

## 许可与致谢

- 本仓库代码使用 [MIT License](LICENSE)。
- 本插件基于 [UCU](https://github.com/aha-duoduoduo/UCU) 的 `requests` 接口构建；**UCU 必须单独安装并运行**。UCU 由其作者维护，采用独立项目与许可（当前为 MIT），本仓库不包含 UCU 的源码或二进制。
- 感谢 UCU 项目提供可编程的请求协议；没有 UCU，本插件无法执行任何 Mac 操作或处理系统弹窗。
- 特别感谢 [OrZen](https://github.com/aha-duoduoduo/OrZen) 提供 UCU 原生接入的产品参考；本插件的交互与归属模型受其启发。
- 手机远程访问与 Web Push 由 [dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote) 提供；本插件不包含这些能力。
- 本插件代码由 DeepSeek V4.1 完成（见[作者声明](#作者声明)）。

---

**再次提醒：先安装并运行 [UCU](https://github.com/aha-duoduoduo/UCU)，再安装本插件。**
