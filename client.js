// UCU requests Client: owner-only subscription + request card UI with password form.
// Loaded by the DSH browser module loader; no storage; password exists only in local component state.
window.__ModuleLoader__.load({
  id: 'dsh-ucu-requests',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const strictCodec = (typeSymbol, parse) => ({
      mode: 'strict',
      typeSymbol,
      create() {
        return { parse }
      },
    })
    const FRAME_TYPES = new Set(['snapshot', 'upsert', 'remove', 'status', 'auto'])
    const watchFrameCodec = strictCodec('dsh-ucu-requests#UcuWatchFrame', (value) => {
      if (typeof value !== 'object' || value === null || typeof value.type !== 'string'
        || !FRAME_TYPES.has(value.type)) {
        throw new Error('invalid UCU watch frame')
      }
      return value
    })
    const requestIdCodec = strictCodec('dsh-ucu-requests#RequestId', (value) => {
      if (typeof value !== 'string' || value.length === 0) throw new Error('invalid requestId')
      return value
    })
    const revisionCodec = strictCodec('dsh-ucu-requests#Revision', (value) => {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error('invalid revision')
      return value
    })
    const actionIdCodec = strictCodec('dsh-ucu-requests#ActionId', (value) => {
      if (typeof value !== 'string' || value.length === 0) throw new Error('invalid action')
      return value
    })
    // Never echo the value in a validation error.
    const passwordCodec = strictCodec('dsh-ucu-requests#Password', (value) => {
      if (typeof value !== 'string') throw new Error('invalid password')
      return value
    })
    const retryResultCodec = strictCodec('dsh-ucu-requests#RetryConnectionResult', (value) => {
      if (typeof value !== 'object' || value === null || typeof value.accepted !== 'boolean') {
        throw new Error('invalid retryConnection result')
      }
      return value
    })
    const submitAnswerResultCodec = strictCodec('dsh-ucu-requests#SubmitAnswerResult', (value) => {
      if (typeof value !== 'object' || value === null || typeof value.accepted !== 'boolean') {
        throw new Error('invalid submitAnswer result')
      }
      return value
    })
    const screenshotResultCodec = strictCodec('dsh-ucu-requests#RequestScreenshotResult', (value) => {
      if (typeof value !== 'object' || value === null || typeof value.ok !== 'boolean') {
        throw new Error('invalid screenshot result')
      }
      if (value.ok === true) {
        if (typeof value.pngBase64 !== 'string' || value.pngBase64.length === 0) {
          throw new Error('invalid screenshot png')
        }
        return { ok: true, pngBase64: value.pngBase64 }
      }
      if (typeof value.code !== 'string' || value.code.length === 0) {
        throw new Error('invalid screenshot code')
      }
      return { ok: false, code: value.code }
    })
    const booleanCodec = strictCodec('dsh-ucu-requests#Boolean', (value) => {
      if (typeof value !== 'boolean') throw new Error('invalid boolean')
      return value
    })
    const preferencesResultCodec = strictCodec('dsh-ucu-requests#PreferencesResult', (value) => {
      if (typeof value !== 'object' || value === null || typeof value.onlyDshRequests !== 'boolean') {
        throw new Error('invalid preferences result')
      }
      return { onlyDshRequests: value.onlyDshRequests }
    })
    const setPreferenceResultCodec = strictCodec('dsh-ucu-requests#SetPreferenceResult', (value) => {
      if (typeof value !== 'object' || value === null || typeof value.accepted !== 'boolean') {
        throw new Error('invalid set preference result')
      }
      if (value.accepted === true) {
        if (typeof value.onlyDshRequests !== 'boolean' || typeof value.persisted !== 'boolean') {
          throw new Error('invalid set preference value')
        }
        return { accepted: true, onlyDshRequests: value.onlyDshRequests, persisted: value.persisted }
      }
      if (typeof value.code !== 'string' || value.code.length === 0) {
        throw new Error('invalid set preference code')
      }
      return { accepted: false, code: value.code }
    })
    const contribution = {
      package: 'dsh-ucu-requests',
      descriptors: [
        {
          id: 'dsh-ucu-requests#ucuRequests/watch',
          service: 'ucuRequests',
          namespace: 'ucuRequests',
          method: 'watch',
          mode: 'stream',
          invocation: { kind: 'direct' },
          parameters: [],
          cancellation: { parameter: 'signal' },
          result: watchFrameCodec,
        },
        {
          id: 'dsh-ucu-requests#ucuRequests/retryConnection',
          service: 'ucuRequests',
          namespace: 'ucuRequests',
          method: 'retryConnection',
          invocation: { kind: 'direct' },
          parameters: [],
          result: retryResultCodec,
        },
        {
          id: 'dsh-ucu-requests#ucuRequests/submitAnswer',
          service: 'ucuRequests',
          namespace: 'ucuRequests',
          method: 'submitAnswer',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'requestId', wire: 'requestId', source: 'json', codec: requestIdCodec },
            { name: 'revision', wire: 'revision', source: 'json', codec: revisionCodec },
            { name: 'action', wire: 'action', source: 'json', codec: actionIdCodec },
            {
              name: 'password',
              wire: 'password',
              source: 'json',
              codec: passwordCodec,
              acceptsUndefined: true,
            },
          ],
          result: submitAnswerResultCodec,
        },
        {
          id: 'dsh-ucu-requests#ucuRequests/requestScreenshot',
          service: 'ucuRequests',
          namespace: 'ucuRequests',
          method: 'requestScreenshot',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'requestId', wire: 'requestId', source: 'json', codec: requestIdCodec },
            { name: 'revision', wire: 'revision', source: 'json', codec: revisionCodec, acceptsUndefined: true },
          ],
          result: screenshotResultCodec,
        },
        {
          id: 'dsh-ucu-requests#ucuRequests/getPreferences',
          service: 'ucuRequests',
          namespace: 'ucuRequests',
          method: 'getPreferences',
          invocation: { kind: 'direct' },
          parameters: [],
          result: preferencesResultCodec,
        },
        {
          id: 'dsh-ucu-requests#ucuRequests/setOnlyDshRequests',
          service: 'ucuRequests',
          namespace: 'ucuRequests',
          method: 'setOnlyDshRequests',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'enabled', wire: 'enabled', source: 'json', codec: booleanCodec },
          ],
          result: setPreferenceResultCodec,
        },
      ],
    }

    const MESSAGES = {
      zh: {
        'source.system': '系统弹窗',
        'source.ucu': 'UCU 请求',
        'source.unknown': '待处理请求',
        'kind.app_access': '应用/网站授权',
        'kind.dangerous_action': '危险操作确认',
        'kind.payment': '支付确认',
        'kind.ask_user': '等待你处理',
        'kind.system_password': '系统密码',
        'kind.system_biometric': '生物识别',
        'kind.system_privacy': '隐私权限',
        'kind.unknown': '待处理请求',
        'routing.currentSession': '当前会话',
        'routing.otherSession': '其他会话',
        'routing.dshUnscoped': '来自 DSH（会话未定）',
        'routing.unattributed': '主机/其他来源请求',
        'status.connecting': '正在连接 UCU…',
        'status.reconnecting': 'UCU 连接已断开，正在重连。当前请求不可操作；请先在 Mac 上处理。',
        'status.unavailable': '未找到 UCU 或 UCU 不可用，请检查安装路径后重试。',
        'status.clientUnavailable': '无法连接到 DSH 插件桥接，请重新加载页面或检查插件状态。',
        'status.reconnected': '已重新连接 UCU',
        'status.submitting': '正在交给 UCU…',
        'status.awaitingReply': '已发送给 UCU，等待回复…',
        'status.awaitingClose': '已提交，等待 UCU 确认关闭。',
        'status.unverified': '结果未知：已提交给 UCU，但无法确认系统是否接受。请查看 Mac 弹窗；在收到新状态前不要重复提交。',
        'status.replyTimeout': 'UCU 尚未回应，结果未知。请查看 Mac 弹窗；不要重复提交。',
        'status.busy': '该弹窗正在处理另一个回答。如果 Mac 上的弹窗仍在，约 10 秒后可再试。',
        'status.expiredPending': '请求已过期，等待 UCU 确认。',
        'status.resultUnknownDisconnected': '结果未知：连接中断，请查看 Mac 弹窗。',
        'status.pending': '{count} 个待处理',
        'status.othersPending': '另有 {count} 个待处理',
        'status.otherRequests': '另有 {count} 个请求',
        'terminal.answered': '已处理。',
        'terminal.answered_on_mac': '已在 Mac 上处理。',
        'terminal.dismissed': '请求已关闭（未由 DSH 处理）。',
        'terminal.expired': '请求已过期，未执行操作。',
        'terminal.withdrawn': '请求已撤回：发起方已不再等待或已取消。',
        'terminal.withdrawnCallWaiting': '原调用可能已返回；如需继续，请在对应会话重新发起操作。',
        'terminal.reply_expired': '已过期或已被处理。',
        'terminal.reply_dialog_gone': 'Mac 上的这个弹窗已无法操作（可能已被关闭或处理）。',
        'terminal.unknown': '请求已结束。',
        'errors.not_connected': 'UCU 尚未连接或正在重连。',
        'errors.not_ready': 'UCU 尚未连接或正在重连。',
        'errors.stale_revision': '请求已更新，请重新确认。',
        'errors.not_found': '请求已结束。',
        'errors.terminal': '请求已结束。',
        'errors.action_unavailable': '按钮已失效，请查看 Mac 弹窗。',
        'errors.password_required': '此操作需要输入密码。',
        'errors.password_not_allowed': '该操作不需要密码，已忽略输入的密码。',
        'errors.empty_password': '请输入密码。',
        'errors.password_too_long': '密码过长。',
        'errors.in_flight': '正在处理中，请稍候。',
        'errors.busy': '正在处理另一个回答，约 10 秒后可再试。',
        'errors.insecure_transport': '为保护授权操作与密码，此连接无法证明是安全的（TLS 终止反向代理或明文 HTTP）。请改用本机 DSH 或 DSH 直连 HTTPS，或直接在 Mac 上处理。',
        'errors.invalid': '操作无效，请核对后重试。',
        'errors.no_screenshot': '当前无法获取截图，请以 Mac 弹窗为准。',
        'errors.unavailable': 'UCU 不可用或连接中断，正在重连。',
        'errors.unknown': '操作未完成，请查看 Mac 弹窗。',
        'errors.internal': '操作未完成，请查看 Mac 弹窗。',
        'errors.password_rejected': '系统拒绝了这次密码。请核对后手动重试；不会自动重试。',
        'errors.request_still_open': '请求仍在等待；如 Mac 弹窗仍在，可重新选择。',
        'ui.retry': '重试连接',
        'ui.expand': '展开全文',
        'ui.collapse': '收起',
        'ui.hide': '隐藏',
        'ui.show': '展开',
        'ui.previousRequest': '上一个请求',
        'ui.nextRequest': '下一个请求',
        'ui.details': '详情',
        'ui.viewAll': '查看全部',
        'ui.showLess': '收起列表',
        'ui.expiresAt': '有效至 {time}',
        'ui.expiresIn': '约 {minutes} 分钟',
        'ui.noTitle': '（无标题）',
        'ui.emptyActions': '请到 Mac 上处理。',
        'ui.askUserNote': '此步骤需到 Mac 上完成。',
        'ui.passwordFor': '将提交给「{label}」',
        'ui.passwordDialogTitle': '输入密码',
        'ui.passwordFieldLabel': '密码（提交给「{label}」）',
        'ui.passwordConfirmShort': '确认',
        'ui.passwordCancelShort': '取消',
        'ui.passwordSubmit': '确认提交「{label}」',
        'ui.passwordCancel': '取消输入',
        'ui.passwordPrivacy': '密码只发送给本机 UCU，不保存，也不会写入对话、日志或发送给模型。',
        'ui.passwordRisk': '连续输错可能锁定账户。UCU 不会自动重试。',
        'ui.passwordAlwaysHint': '选择后 UCU 会把密码保存到 macOS 钥匙串，并在以后自动填写这个弹窗。只有信任该程序时才选择；可在 UCU 中删除规则。',
        'ui.passwordAlwaysOther': '带“始终”字样的选择可能会被 UCU 记住，具体以 UCU 说明为准。',
        'ui.saveErrorDowngrade': '本次已按“输入密码”处理，但未能保存为始终允许。',
        'ui.updatedReconfirm': '请求已更新，请重新确认。',
        'ui.readOnly': '当前连接只读：只有本机 DSH 或 DSH 直连 HTTPS 可提交回答或输入密码。',
        'ui.screenshotRefresh': '刷新截图',
        'ui.screenshotLoading': '正在获取截图…',
        'ui.screenshotRetry': '重试截图',
        'ui.screenshotWarning': '截图可能包含敏感信息；仅在当前请求卡内临时显示，不保存、不写入对话或日志。',
        'ui.screenshotAlt': 'UCU 弹窗截图',
        'ui.screenshotError': '当前无法获取截图，请以 Mac 弹窗为准。',
        'ui.screenshotExpired': '请求已过期或已结束，无法获取截图。',
        'ui.screenshotUnavailable': 'UCU 不可用，无法获取截图。',
        'ui.screenshotDialogGone': '弹窗已无法操作，无法获取截图。',
        'ui.screenshotNotConnected': 'UCU 尚未连接，无法获取截图。',
        'ui.screenshotInFlight': '截图请求正在处理中，请稍候。',
        'ui.screenshotNotFound': '请求已结束，无法获取截图。',
        'ui.autoHandled': 'UCU 已按规则自动处理：{title}',
        'ui.autoRule': '规则：{rule}',
        'ui.autoOrigin': '来源：{path}',
        'ui.autoDetails': '详情',
        'ui.autoDismiss': '关闭',
        'settings.title': '仅显示 DSH 来源',
        'settings.description': '开启后只显示带 DSH 会话变量或 DSH 标记的请求，以及系统弹窗；其他来源（终端、其他 Agent、UCU 自身确认框）会被隐藏且不保留内容。默认关闭，显示所有来源。',
        'settings.on': '已开启',
        'settings.off': '已关闭',
        'settings.unknown': '未读取',
        'settings.saving': '保存中…',
        'settings.toggle': '仅显示 DSH 来源',
        'settings.summary': '仅显示 DSH 来源：{state}',
        'settings.saved': '设置已保存并生效。',
        'settings.persistedHint': '设置已在本次运行中生效，但未能写入 DSH 配置（可能被命令行覆盖）；重启 DSH 后会恢复原值。',
        'settings.loadFailed': '读取设置失败，请重试。',
        'settings.saveFailed': '保存设置失败，请重试。',
        'settings.retry': '重试',
        'settings.safety': '系统弹窗始终显示；此开关不影响 owner 权限、传输策略或密码规则。开启后被隐藏请求的正文和来源不会保留在内存中。',
        'ui.saveError': '保存失败：{text}',
        'ui.notice': 'UCU 说明：{text}',
        'ui.actualAction': '实际生效动作：{label}',
        'ui.originEmptySystem': '系统未提供来源',
        'ui.originEmpty': '来源暂未识别',
        'ui.originTitle': '请求来源',
        'ui.footnote': '此请求由 UCU 转发。DSH 只展示并回传你的选择，实际点击/输入由 UCU 在 Mac 上完成。',
        'ui.cardRegion': 'UCU 待处理请求',
      },
      en: {
        'source.system': 'System prompt',
        'source.ucu': 'UCU request',
        'source.unknown': 'Pending request',
        'kind.app_access': 'App/site access',
        'kind.dangerous_action': 'Confirm dangerous action',
        'kind.payment': 'Payment confirmation',
        'kind.ask_user': 'Waiting for you',
        'kind.system_password': 'System password',
        'kind.system_biometric': 'Biometric',
        'kind.system_privacy': 'Privacy permission',
        'kind.unknown': 'Pending request',
        'routing.currentSession': 'Current session',
        'routing.otherSession': 'Other session',
        'routing.dshUnscoped': 'From DSH (session unknown)',
        'routing.unattributed': 'Host / other source request',
        'status.connecting': 'Connecting to UCU…',
        'status.reconnecting': 'UCU connection lost; reconnecting. Requests are disabled; handle them on the Mac first.',
        'status.unavailable': 'UCU was not found or is unavailable. Check the install path and retry.',
        'status.clientUnavailable': 'Cannot reach the DSH plugin bridge. Reload the page or check the plugin status.',
        'status.reconnected': 'Reconnected to UCU',
        'status.submitting': 'Sending to UCU…',
        'status.awaitingReply': 'Sent to UCU; waiting for a reply…',
        'status.awaitingClose': 'Submitted. Waiting for UCU to confirm closure.',
        'status.unverified': 'Result unknown: sent to UCU, but it could not confirm whether the system accepted it. Check the Mac prompt; do not resubmit until a new state arrives.',
        'status.replyTimeout': 'UCU has not replied; the result is unknown. Check the Mac prompt and do not resubmit.',
        'status.busy': 'Another answer is being processed for this prompt. If the Mac prompt is still open, try again in about 10 seconds.',
        'status.expiredPending': 'Request expired; waiting for UCU confirmation.',
        'status.resultUnknownDisconnected': 'Result unknown: connection lost. Check the Mac prompt.',
        'status.pending': '{count} pending',
        'status.othersPending': '{count} more pending',
        'status.otherRequests': '{count} more requests',
        'terminal.answered': 'Handled.',
        'terminal.answered_on_mac': 'Handled on the Mac.',
        'terminal.dismissed': 'Request closed (not handled by DSH).',
        'terminal.expired': 'Request expired; no action was taken.',
        'terminal.withdrawn': 'Request withdrawn: the caller is no longer waiting or cancelled it.',
        'terminal.withdrawnCallWaiting': 'The original call may have returned; start the action again in that session if you need to continue.',
        'terminal.reply_expired': 'Expired or already handled.',
        'terminal.reply_dialog_gone': 'The Mac prompt can no longer be operated (it may be closed or handled).',
        'terminal.unknown': 'Request ended.',
        'errors.not_connected': 'UCU is not connected or is reconnecting.',
        'errors.not_ready': 'UCU is not connected or is reconnecting.',
        'errors.stale_revision': 'The request was updated; confirm again.',
        'errors.not_found': 'The request has ended.',
        'errors.terminal': 'The request has ended.',
        'errors.action_unavailable': 'This action is no longer available; check the Mac prompt.',
        'errors.password_required': 'This action requires a password.',
        'errors.password_not_allowed': 'This action does not take a password; the entered password was ignored.',
        'errors.empty_password': 'Enter the password.',
        'errors.password_too_long': 'The password is too long.',
        'errors.in_flight': 'An answer is already being processed. Please wait.',
        'errors.busy': 'Another answer is being processed; try again in about 10 seconds.',
        'errors.insecure_transport': 'This connection cannot be proven secure (TLS-terminating reverse proxy or plain HTTP). Use local DSH or direct HTTPS, or handle it on the Mac.',
        'errors.invalid': 'The action was invalid. Check and try again manually.',
        'errors.no_screenshot': 'Screenshot is unavailable; rely on the Mac prompt.',
        'errors.unavailable': 'UCU is unavailable or disconnected; reconnecting.',
        'errors.unknown': 'Action did not complete; check the Mac prompt.',
        'errors.internal': 'Action did not complete; check the Mac prompt.',
        'errors.password_rejected': 'The system rejected this password. Re-enter it manually; it will not retry automatically.',
        'errors.request_still_open': 'The request is still waiting; select again if the Mac prompt is still open.',
        'ui.retry': 'Retry connection',
        'ui.expand': 'Show more',
        'ui.collapse': 'Show less',
        'ui.hide': 'Hide',
        'ui.show': 'Show',
        'ui.previousRequest': 'Previous request',
        'ui.nextRequest': 'Next request',
        'ui.details': 'Details',
        'ui.viewAll': 'View all',
        'ui.showLess': 'Show less',
        'ui.expiresAt': 'Expires {time}',
        'ui.expiresIn': '~{minutes} min',
        'ui.noTitle': '(No title)',
        'ui.emptyActions': 'Handle this on your Mac.',
        'ui.askUserNote': 'Complete this step on your Mac.',
        'ui.passwordFor': 'Will submit to “{label}”',
        'ui.passwordDialogTitle': 'Enter password',
        'ui.passwordFieldLabel': 'Password (for “{label}”)',
        'ui.passwordConfirmShort': 'Confirm',
        'ui.passwordCancelShort': 'Cancel',
        'ui.passwordSubmit': 'Confirm “{label}”',
        'ui.passwordCancel': 'Cancel input',
        'ui.passwordPrivacy': 'The password is sent only to the local UCU. It is not saved and is not written to the conversation, logs, or sent to the model.',
        'ui.passwordRisk': 'Repeated wrong entries may lock the account. UCU will not retry automatically.',
        'ui.passwordAlwaysHint': 'UCU will save this password in the macOS Keychain and may fill this prompt automatically in the future. Choose this only if you trust the program; you can delete the rule in UCU.',
        'ui.passwordAlwaysOther': 'Choices containing “Always” may be remembered by UCU; follow UCU\u2019s explanation.',
        'ui.saveErrorDowngrade': 'This time it was handled as “Enter password”; it was not saved as Always Allow.',
        'ui.updatedReconfirm': 'The request was updated; confirm again.',
        'ui.readOnly': 'This connection is read-only: answers and passwords can be submitted only through local DSH or a direct HTTPS listener.',
        'ui.screenshotRefresh': 'Refresh screenshot',
        'ui.screenshotLoading': 'Loading screenshot…',
        'ui.screenshotRetry': 'Retry screenshot',
        'ui.screenshotWarning': 'Screenshots may contain sensitive information. Shown only temporarily in the current request card; never saved, written to the conversation, or logged.',
        'ui.screenshotAlt': 'UCU dialog screenshot',
        'ui.screenshotError': 'Screenshot is unavailable; rely on the Mac prompt.',
        'ui.screenshotExpired': 'The request expired or ended; no screenshot is available.',
        'ui.screenshotUnavailable': 'UCU is unavailable; no screenshot is available.',
        'ui.screenshotDialogGone': 'The dialog can no longer be operated; no screenshot is available.',
        'ui.screenshotNotConnected': 'UCU is not connected; no screenshot is available.',
        'ui.screenshotInFlight': 'A screenshot request is already in progress. Please wait.',
        'ui.screenshotNotFound': 'The request has ended; no screenshot is available.',
        'ui.autoHandled': 'UCU handled automatically by rule: {title}',
        'ui.autoRule': 'Rule: {rule}',
        'ui.autoOrigin': 'Origin: {path}',
        'ui.autoDetails': 'Details',
        'ui.autoDismiss': 'Close',
        'settings.title': 'Show DSH-originated requests only',
        'settings.description': 'When on, only requests with a DSH session variable or DSH marker, plus system prompts, are shown. Other sources (terminal, other agents, UCU prompts) are hidden without retaining their content. Default is off (all sources shown).',
        'settings.on': 'On',
        'settings.off': 'Off',
        'settings.unknown': 'Not loaded',
        'settings.saving': 'Saving…',
        'settings.toggle': 'Show DSH-originated requests only',
        'settings.summary': 'DSH-originated requests only: {state}',
        'settings.saved': 'Setting saved and applied.',
        'settings.persistedHint': 'Applied for this run, but DSH configuration could not be written (possibly overridden by a command line). The old value returns after DSH restarts.',
        'settings.loadFailed': 'Could not read the setting. Try again.',
        'settings.saveFailed': 'Could not save the setting. Try again.',
        'settings.retry': 'Retry',
        'settings.safety': 'System prompts stay visible. This switch does not affect owner-only access, transport policy, or password rules. Hidden requests are not retained in memory.',
        'ui.saveError': 'Could not save: {text}',
        'ui.notice': 'UCU note: {text}',
        'ui.actualAction': 'Effective action: {label}',
        'ui.originEmptySystem': 'No origin provided by the system',
        'ui.originEmpty': 'Origin not identified',
        'ui.originTitle': 'Request origin',
        'ui.footnote': 'UCU forwards this request. DSH only displays it and sends your choice back; UCU performs the actual click/typing on the Mac.',
        'ui.cardRegion': 'Pending UCU request',
      },
    }

    const normalizeLocale = (value) => (typeof value === 'string' && value.toLowerCase().startsWith('en') ? 'en' : 'zh')
    const translate = (locale, key, params = {}) => {
      const table = MESSAGES[locale] ?? MESSAGES.en
      const text = table[key] ?? MESSAGES.en[key] ?? key
      return text.replace(/\{(\w+)\}/g, (_m, name) => String(params[name] ?? ''))
    }
    const parseTime = (value) => {
      if (typeof value !== 'string' || value.length === 0) return null
      const parsed = Date.parse(value)
      return Number.isFinite(parsed) ? parsed : null
    }
    const textHash = (value) => {
      let hash = 2166136261
      const text = String(value)
      for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index)
        hash = Math.imul(hash, 16777619)
      }
      return (hash >>> 0).toString(36)
    }
    const formatNumber = (value) => String(value).padStart(2, '0')
    const expiryText = (view, now, t) => {
      const expires = parseTime(view.expiresAt)
      if (expires === null) return null
      const date = new Date(expires)
      const current = new Date(now)
      const sameDay = date.getFullYear() === current.getFullYear()
        && date.getMonth() === current.getMonth()
        && date.getDate() === current.getDate()
      const time = sameDay
        ? `${formatNumber(date.getHours())}:${formatNumber(date.getMinutes())}`
        : `${formatNumber(date.getMonth() + 1)}-${formatNumber(date.getDate())} ${formatNumber(date.getHours())}:${formatNumber(date.getMinutes())}`
      let label = t('ui.expiresAt', { time })
      const remaining = expires - now
      if (remaining > 0 && remaining < 3600000) {
        label += ` · ${t('ui.expiresIn', { minutes: Math.max(1, Math.ceil(remaining / 60000)) })}`
      }
      return label
    }
    const kindLabel = (kind, t) => {
      const key = `kind.${typeof kind === 'string' ? kind : ''}`
      return MESSAGES.zh[key] !== undefined || MESSAGES.en[key] !== undefined ? t(key) : t('kind.unknown')
    }
    const sourceLabel = (source, t) => {
      if (source === 'system') return t('source.system')
      if (source === 'ucu') return t('source.ucu')
      return t('source.unknown')
    }
    const routingLabel = (view, sessionId, t) => {
      const routing = view.routing
      if (!routing || typeof routing !== 'object') return null
      if (routing.scope === 'dsh_session') {
        return sessionId !== undefined && routing.sessionId === sessionId
          ? t('routing.currentSession')
          : t('routing.otherSession')
      }
      if (routing.scope === 'dsh_unscoped') return t('routing.dshUnscoped')
      if (routing.scope === 'unattributed') return t('routing.unattributed')
      return null
    }
    const actionLabel = (view, actionId) => {
      if (typeof actionId !== 'string' || actionId.length === 0) return null
      const found = (view.actions ?? []).find((action) => action.id === actionId)
      return found && typeof found.label === 'string' && found.label.length > 0 ? found.label : actionId
    }
    const errorMessage = (code, t) => {
      if (typeof code === 'string' && MESSAGES.zh[`errors.${code}`] !== undefined) return t(`errors.${code}`)
      return t('errors.internal')
    }
    const connectionMessage = (connection, lastErrorCode, t) => {
      if (lastErrorCode === 'rpc_unavailable' || lastErrorCode === 'rpc_mount_failed') {
        return t('status.clientUnavailable')
      }
      if (connection === 'starting') return t('status.connecting')
      if (connection === 'reconnecting') {
        if (lastErrorCode === 'ucu_not_found' || lastErrorCode === 'spawn_failed') {
          return t('status.unavailable')
        }
        return t('status.reconnecting')
      }
      if (connection === 'unavailable') return t('status.unavailable')
      return t('status.reconnecting')
    }
    const terminalMessage = (view, t) => {
      const reason = view.terminal?.reason
      const key = `terminal.${typeof reason === 'string' ? reason : 'unknown'}`
      let text = MESSAGES.zh[key] !== undefined || MESSAGES.en[key] !== undefined ? t(key) : t('terminal.unknown')
      if (reason === 'withdrawn' && view.terminal?.callWaiting === false) {
        text += ` ${t('terminal.withdrawnCallWaiting')}`
      }
      return text
    }
    const screenshotErrorMessage = (code, t) => {
      switch (code) {
        case 'no_screenshot': return t('ui.screenshotError')
        case 'expired': return t('ui.screenshotExpired')
        case 'unavailable': return t('ui.screenshotUnavailable')
        case 'dialog_gone': return t('ui.screenshotDialogGone')
        case 'not_connected': return t('ui.screenshotNotConnected')
        case 'in_flight': return t('ui.screenshotInFlight')
        case 'not_found': return t('ui.screenshotNotFound')
        default: return t('ui.screenshotError')
      }
    }

    const CSS = `
.ucu-req-root {
  --ucu-surface: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, #fff));
  --ucu-text: var(--dsw-alias-label-primary, #111827);
  --ucu-muted: var(--dsw-alias-label-secondary, #4b5563);
  --ucu-faint: var(--dsw-alias-label-tertiary, #6b7280);
  --ucu-hover: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .08));
  --ucu-line: var(--dsw-alias-border-l1, #e5e7eb);
  --ucu-line-strong: var(--dsw-alias-border-l2, #d1d5db);
  --ucu-code: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-module-platform, #f3f4f6));
  --ucu-warm: var(--dsw-alias-state-warn-primary, #9a6200);
  --ucu-danger: var(--dsw-alias-state-error-primary, #dc2626);
  --ucu-focus: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #2563eb));
  font-family: inherit;
  color: var(--ucu-text);
  box-sizing: border-box;
}
.ucu-req-root *, .ucu-req-root *::before, .ucu-req-root *::after { box-sizing: border-box; }
.ucu-req-root.ucu-req-overlay { position: fixed; inset: 0; z-index: 30; pointer-events: none; }
.ucu-req-frame { display: flex; justify-content: center; width: 100%; padding: 6px calc(var(--dsh-composer-side-clearance, 16px) + 16px) 10px; }
.ucu-req-fallback { position: fixed; right: 0; bottom: 0; left: 0; z-index: 2; display: flex; justify-content: center; padding: 0 16px max(16px, env(safe-area-inset-bottom)); pointer-events: none; }
.ucu-req-fallback > .ucu-req-card { pointer-events: auto; }
.ucu-req-mini { position: fixed; right: 0; bottom: max(16px, env(safe-area-inset-bottom)); left: 0; z-index: 2; display: flex; justify-content: center; padding: 0 12px; pointer-events: none; }
.ucu-req-dock-slot { display: flex; justify-content: center; width: 100%; max-width: var(--dsh-chat-content-width, 820px); margin: 0 auto; padding: 0 0 8px; }
.ucu-req-bar { display: flex; align-items: center; gap: 12px; max-width: 100%; min-height: 40px; padding: 4px 8px 4px 16px; border: 0; border-radius: var(--dsw-radius-lg, 12px); background: var(--ucu-surface); box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0, 0, 0, .12)); color: var(--ucu-text); font-size: 13px; line-height: 20px; pointer-events: auto; }
.ucu-req-dock-slot .ucu-req-bar { width: 100%; }
.ucu-req-bar-text { flex: 1 1 auto; min-width: 0; color: var(--ucu-muted); overflow-wrap: anywhere; }
.ucu-req-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--dsh-chat-content-width, 820px);
  max-height: min(60vh, 520px);
  padding: 0 0 10px;
  overflow: hidden;
  border: 0;
  border-radius: var(--dsw-radius-xl, 16px);
  background: var(--ucu-surface);
  box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0, 0, 0, .12));
  color: var(--ucu-text);
  pointer-events: auto;
  outline: none;
}
.ucu-req-card:focus { outline: none; }
.ucu-req-head { display: flex; flex: none; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 20px 20px 0 24px; }
.ucu-req-eyebrow { flex: 1 1 auto; min-width: 0; margin: 0; overflow: hidden; color: var(--ucu-faint); font-size: 11px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.ucu-req-head-actions { display: flex; flex: none; align-items: center; gap: 4px; margin-left: auto; }
.ucu-req-icon-btn { display: inline-grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--ucu-faint); cursor: pointer; }
.ucu-req-icon-btn svg { width: 16px; height: 16px; }
@media (hover: hover) {
  .ucu-req-icon-btn:hover:not(:disabled) { background: var(--ucu-hover); color: var(--ucu-text); }
  .ucu-req-choice:hover:not(:disabled) { background: var(--ucu-hover); }
  .ucu-req-shot-tool:hover:not(:disabled) { background: var(--ucu-surface); color: var(--ucu-text); }
  .ucu-req-more:hover, .ucu-req-hide:hover { color: var(--ucu-text); background: var(--ucu-hover); }
  .ucu-req-btn:hover:not(:disabled) { background: var(--ucu-hover); }
  .ucu-req-btn-primary:hover:not(:disabled) { opacity: .9; background: var(--ucu-text); }
}
.ucu-req-icon-btn:disabled { color: var(--ucu-faint); opacity: .45; cursor: default; }
.ucu-req-icon-btn:focus-visible, .ucu-req-choice:focus-visible, .ucu-req-btn:focus-visible, .ucu-req-hide:focus-visible, .ucu-req-more:focus-visible, .ucu-req-shot-tool:focus-visible, .ucu-req-password-input:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--ucu-focus); outline-offset: 2px; }
.ucu-req-scroll { display: flex; flex: 1 1 auto; flex-direction: column; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.ucu-req-title { margin: 5px 24px 0; color: var(--ucu-text); font-size: 16px; line-height: 22px; font-weight: 500; overflow-wrap: anywhere; }
.ucu-req-expiry { margin: 2px 24px 0; color: var(--ucu-faint); font-size: 11px; line-height: 16px; }
.ucu-req-body { margin: 5px 24px 0; color: var(--ucu-muted); font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.ucu-req-body-clamped { max-height: 120px; overflow: hidden; }
.ucu-req-more, .ucu-req-hide { padding: 2px 4px; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--ucu-faint); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }
.ucu-req-more { align-self: flex-start; margin: 2px 24px 0; }
.ucu-req-shot { margin: 8px 24px 0; }
.ucu-req-shot-frame { position: relative; height: 180px; overflow: hidden; border-radius: var(--dsw-radius-lg, 12px); background: var(--ucu-code); }
.ucu-req-shot-frame-error { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 12px; }
.ucu-req-shot-frame-loading { display: grid; place-items: center; padding: 12px; }
.ucu-req-shot-loading { color: var(--ucu-faint); font-size: 12px; line-height: 18px; }
.ucu-req-shot-img { display: block; width: 100%; height: 100%; padding: 6px; object-fit: contain; filter: grayscale(1); opacity: .85; }
.ucu-req-shot-error { color: var(--ucu-faint); font-size: 12px; line-height: 18px; text-align: center; overflow-wrap: anywhere; }
.ucu-req-shot-tools { position: absolute; top: 8px; right: 8px; display: flex; gap: 4px; }
.ucu-req-shot-tool { display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: color-mix(in srgb, var(--ucu-surface) 86%, transparent); color: var(--ucu-muted); box-shadow: 0 2px 8px rgba(0, 0, 0, .16); cursor: pointer; }
.ucu-req-shot-tool:disabled { opacity: .4; cursor: default; }
.ucu-req-shot-tool svg { width: 15px; height: 15px; }
.ucu-req-shot-frame-error .ucu-req-btn { min-height: 28px; padding: 2px 10px; font-size: 12px; line-height: 18px; }
.ucu-req-fine { margin: 4px 24px 0; color: var(--ucu-faint); font-size: 11px; line-height: 16px; overflow-wrap: anywhere; }
.ucu-req-notes { display: flex; flex-direction: column; gap: 4px; margin: 6px 24px 0; }
.ucu-req-note { color: var(--ucu-muted); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.ucu-req-note-warm { color: var(--ucu-warm); }
.ucu-req-msg { color: var(--ucu-muted); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.ucu-req-msg-alert { color: var(--ucu-danger); }
.ucu-req-msg-status, .ucu-req-msg-detail { color: var(--ucu-muted); }
.ucu-req-choices { display: flex; flex-direction: column; gap: 1px; margin: 8px 0 0; padding: 4px 12px; }
.ucu-req-empty { margin: 8px 24px 0; color: var(--ucu-muted); font-size: 13px; line-height: 20px; }
.ucu-req-choice { position: relative; display: flex; flex: none; align-items: flex-start; gap: 8px; width: 100%; min-width: 0; min-height: 40px; padding: 8px 12px 8px 8px; border: .5px solid transparent; border-radius: var(--dsw-radius-md, 8px); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease; }
.ucu-req-choice-icon { display: inline-grid; flex: 0 0 20px; place-items: center; width: 20px; height: 20px; margin-top: 2px; border-radius: var(--dsw-radius-xs, 4px); background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2, #f3f4f6)); color: var(--ucu-muted); }
.ucu-req-choice-icon svg { width: 14px; height: 14px; }
.ucu-req-choice-text { flex: 1 1 auto; min-width: 0; color: var(--ucu-text); font-size: 14px; line-height: 24px; font-weight: 500; overflow-wrap: anywhere; }
.ucu-req-choice:disabled { cursor: default; }
.ucu-req-choice:disabled .ucu-req-choice-text { color: var(--dsw-alias-label-dimmed, var(--ucu-faint)); }
.ucu-req-choice[aria-disabled="true"] { opacity: .55; cursor: default; }
.ucu-req-choice:active:not(:disabled) { background: var(--ucu-hover); }
.ucu-req-choice[data-ucu-pressed="true"] { background: color-mix(in srgb, var(--ucu-focus) 12%, transparent); border-color: var(--ucu-focus); }
.ucu-req-choice[data-ucu-pressed="true"] .ucu-req-choice-text { color: var(--ucu-text); }
.ucu-req-btn:active:not(:disabled), .ucu-req-icon-btn:active:not(:disabled), .ucu-req-shot-tool:active:not(:disabled) { opacity: .75; }
.ucu-req-pw { display: flex; flex-direction: column; gap: 6px; margin: 10px 24px 0; }
.ucu-req-pw-hints { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; color: var(--ucu-faint); font-size: 11px; line-height: 16px; }
.ucu-req-pw-hints .ucu-req-note { color: inherit; font-size: 11px; line-height: 16px; }
.ucu-req-pw-hints .ucu-req-password-warn { color: var(--ucu-warm); }
.ucu-req-password-label { display: block; color: var(--ucu-muted); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.ucu-req-password-input { display: block; width: 100%; min-height: 36px; padding: 7px 12px; border: .5px solid var(--dsw-alias-border-l4, var(--ucu-line-strong)); border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2, #f3f4f6)); color: var(--ucu-text); font: inherit; font-size: 14px; line-height: 20px; outline: none; }
.ucu-req-password-input:focus-visible { border-color: var(--dsw-alias-state-business-primary, #2563eb); }
.ucu-req-password-error { color: var(--ucu-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ucu-req-footer { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; padding: 0 24px 0 19px; }
.ucu-req-pager { display: flex; flex: none; align-items: center; gap: 6px; }
.ucu-req-progress { padding: 0 4px; color: var(--ucu-muted); font-size: 14px; line-height: 24px; font-weight: 500; white-space: nowrap; word-spacing: -2px; }
.ucu-req-footer-actions { display: flex; flex: none; align-items: center; gap: 8px; margin-left: auto; }
.ucu-req-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 4px 12px; border: .5px solid var(--dsw-alias-border-l4, var(--ucu-line-strong)); border-radius: var(--dsw-radius-md, 8px); background: transparent; color: var(--ucu-text); font: inherit; font-size: 13px; line-height: 20px; font-weight: 500; cursor: pointer; }
.ucu-req-btn:disabled { opacity: .5; cursor: default; }
.ucu-req-btn-primary { border-color: var(--ucu-text); background: var(--ucu-text); color: var(--dsw-alias-label-primary-foreground, #fff); }
.ucu-req-notice { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 0; border-radius: var(--dsw-radius-lg, 12px); background: var(--ucu-surface); box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0, 0, 0, .12)); color: var(--ucu-text); font-size: 13px; line-height: 20px; }
.ucu-req-notice-head { display: flex; align-items: flex-start; gap: 10px; }
.ucu-req-notice-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.ucu-req-banner { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--dsw-radius-lg, 12px); background: var(--ucu-surface); box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0, 0, 0, .12)); color: var(--ucu-text); font-size: 13px; line-height: 20px; }
.ucu-req-banner-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.ucu-req-reconnected { align-self: center; padding: 4px 10px; border-radius: 999px; background: var(--ucu-surface); box-shadow: var(--dsw-elevation-panel, 0 4px 16px rgba(0, 0, 0, .08)); color: var(--ucu-muted); font-size: 12px; line-height: 18px; }
.ucu-req-hud { position: fixed; top: max(12px, env(safe-area-inset-top)); left: 50%; z-index: 3; display: flex; flex-direction: column; gap: 8px; width: min(560px, calc(100vw - 24px)); transform: translateX(-50%); pointer-events: none; }
.ucu-req-hud > * { pointer-events: auto; }
@media (max-width: 720px) {
  .ucu-req-head { gap: 12px; padding: 10px 12px 0 18px; }
  .ucu-req-title { font-size: 15px; line-height: 21px; }
  .ucu-req-choices { padding: 4px 8px; }
  .ucu-req-choice { padding: 8px 6px; }
  .ucu-req-shot-frame { height: 150px; }
  .ucu-req-footer { align-items: flex-end; padding: 0 10px; }
  .ucu-req-fallback { padding: 0 8px max(8px, env(safe-area-inset-bottom)); }
  .ucu-req-root.ucu-req-frame { padding: 6px 12px 10px; }
  .ucu-req-hud { width: calc(100vw - 16px); }
  .ucu-req-bar { padding-left: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .ucu-req-choice { transition: none; }
}
`

    const ICON_PATHS = {
      allow: ['M20 6 9 17l-5-5'],
      allowAll: ['M21.5 12a9.5 9.5 0 1 1-4.9-8.3', 'M8.5 12.2l2.4 2.4 4.6-5.2'],
      deny: ['M18 6 6 18', 'M6 6l12 12'],
      denyAll: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M5.6 5.6l12.8 12.8'],
      password: ['M15.5 7.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z', 'M13.4 10.6 21 18.2', 'M16.7 14.9l2.2-2.2', 'M19 17.2l2.2-2.2'],
      later: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 7v5l3 2'],
      edits: ['M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z', 'M14 7l3 3'],
      asks: ['M21 11.5a8.5 8.5 0 0 1-8.5 8.5H9l-4 3v-4.3A8.5 8.5 0 1 1 21 11.5Z'],
      judges: ['M12 3 5 6v5c0 4.5 2.8 7.8 7 9.5 4.2-1.7 7-5 7-9.5V6l-7-3Z', 'M8.8 12.2l2.2 2.2 4.2-4.6'],
      open: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 0 1 7.6-1.8'],
      other: [],
      camera: ['M4 8h3l1.5-2h7L17 8h3v11H4z', 'M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z'],
      'chevron-left': ['m15 18-6-6 6-6'],
      'chevron-right': ['m9 18 6-6-6-6'],
      x: ['M18 6 6 18', 'M6 6l12 12'],
      check: ['M20 6 9 17l-5-5'],
      refresh: ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'],
    }
    const iconNode = (name, size) => {
      const paths = ICON_PATHS[name]
      if (!Array.isArray(paths) || paths.length === 0) return null
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size ?? 16,
        height: size ?? 16,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.75,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }, paths.map((d, index) => h('path', { key: index, d })))
    }
    const actionIconName = (action) => {
      const id = typeof action?.id === 'string' ? action.id.toLowerCase() : ''
      if (action?.password === true) return id.includes('always') ? 'allowAll' : 'password'
      if (id.includes('deny') || id.includes('cancel') || action?.style === 'destructive') {
        return id.includes('always') ? 'denyAll' : 'deny'
      }
      if (id.includes('always')) return 'allowAll'
      if (id.includes('later')) return 'later'
      return action?.style === 'primary' || id.includes('allow') ? 'allow' : 'other'
    }
    const actionRank = (icon) => {
      if (icon === 'allow' || icon === 'password') return 0
      if (icon === 'allowAll') return 1
      if (icon === 'deny') return 3
      if (icon === 'denyAll') return 4
      return 2
    }
    const orderedActions = (actions) => actions
      .map((action, index) => ({ action, index, rank: actionRank(actionIconName(action)) }))
      .sort((a, b) => (a.rank - b.rank) || (a.index - b.index))
      .map((entry) => entry.action)

    const triggerHaptic = (pattern = 12) => {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern)
          return true
        }
      } catch {}
      return false
    }

    const SETTINGS_CSS = `
.ucu-set { font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary, #111827); }
.ucu-set-title { font-weight: 600; font-size: 14px; margin-bottom: 4px; }
.ucu-set-desc { color: var(--dsw-alias-label-secondary, #4b5563); margin: 0 0 10px; }
.ucu-set-row { display: flex; align-items: center; gap: 8px; margin: 8px 0; cursor: pointer; }
.ucu-set-row input { accent-color: var(--dsw-alias-state-business-primary, #2563eb); width: 16px; height: 16px; }
.ucu-set-row input:disabled { opacity: .55; cursor: not-allowed; }
.ucu-set-note { color: var(--dsw-alias-label-secondary, #4b5563); font-size: 12px; margin-top: 8px; }
.ucu-set-msg { margin-top: 6px; font-size: 12px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ucu-set-msg-error { color: var(--dsw-alias-state-error-primary, #dc2626); }
.ucu-set-msg-ok { color: var(--dsw-alias-state-success-primary, #16a34a); }
`

    const createStateStore = (initialLocale) => {
      let state = {
        connection: 'starting',
        hostInstanceId: null,
        requests: new Map(),
        lastErrorCode: null,
        readOnly: false,
        locale: initialLocale,
        sessionId: null,
        composerReady: false,
        selectedRequestId: null,
        collapsed: false,
        attempts: new Map(),
        pending: new Map(),
        localErrors: new Map(),
        clockOffsetMs: 0,
        everConnected: false,
        statusNotice: null,
        notices: [],
        noticeSeq: 0,
      }
      const listeners = new Set()
      return {
        get: () => state,
        set: (next) => {
          if (next === state) return
          state = next
          for (const listener of listeners) {
            try {
              listener()
            } catch {}
          }
        },
        update: (updater) => {
          const next = updater(state)
          if (next === state) return
          state = next
          for (const listener of listeners) {
            try {
              listener()
            } catch {}
          }
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      }
    }

    const isValidView = (view) => typeof view === 'object' && view !== null
      && typeof view.requestId === 'string' && view.requestId.length > 0
      && typeof view.revision === 'number' && Number.isFinite(view.revision)
      && typeof view.phase === 'string'

    const ownerSessionOf = (view) => {
      if (view.ownerSessionId === null) return null
      if (typeof view.ownerSessionId === 'string' && view.ownerSessionId.length > 0) return view.ownerSessionId
      const routing = view.routing
      if (routing && routing.scope === 'dsh_session'
        && typeof routing.sessionId === 'string' && routing.sessionId.length > 0) {
        return routing.sessionId
      }
      return null
    }

    const sortRequests = (requests, currentSessionId) => {
      const hasSession = typeof currentSessionId === 'string' && currentSessionId.length > 0
      const rank = (view) => {
        const owner = ownerSessionOf(view)
        if (owner === null) return 1
        return hasSession && owner === currentSessionId ? 0 : 2
      }
      const time = (value) => parseTime(value) ?? Number.POSITIVE_INFINITY
      return [...requests.values()]
        .filter((view) => view.phase !== 'terminal')
        .filter((view) => {
          const owner = ownerSessionOf(view)
          if (owner === null) return true
          return hasSession && owner === currentSessionId
        })
        .sort((a, b) => {
          const group = rank(a) - rank(b)
          if (group !== 0) return group
          const expires = time(a.expiresAt) - time(b.expiresAt)
          if (expires !== 0) return expires
          return time(a.createdAt) - time(b.createdAt)
        })
    }

    const applyWatchFrame = (frame, setState, notifyReconnected) => {
      if (typeof frame !== 'object' || frame === null || typeof frame.type !== 'string') return
      if (typeof frame.hostInstanceId !== 'string' || frame.hostInstanceId.length === 0) return
      const serverTime = parseTime(frame.serverTime)
      setState((previous) => {
        let base = previous
        if (previous.hostInstanceId !== null && previous.hostInstanceId !== frame.hostInstanceId) {
          base = {
            ...previous,
            connection: 'reconnecting',
            hostInstanceId: frame.hostInstanceId,
            requests: new Map(),
            lastErrorCode: null,
            readOnly: false,
            sessionId: null,
            selectedRequestId: null,
            collapsed: false,
            attempts: new Map(),
            pending: new Map(),
            localErrors: new Map(),
            clockOffsetMs: 0,
            everConnected: false,
            statusNotice: null,
            notices: [],
            noticeSeq: 0,
          }
        } else if (previous.hostInstanceId === null) {
          base = { ...previous, hostInstanceId: frame.hostInstanceId }
        }
        if (serverTime !== null) base = { ...base, clockOffsetMs: serverTime - Date.now() }

        const nextConnection = (connection) => {
          const becameConnected = base.connection !== 'connected' && connection === 'connected'
          const shouldNotice = becameConnected && base.everConnected === true
          let statusNotice = base.statusNotice
          if (connection !== 'connected') statusNotice = null
          else if (shouldNotice) {
            statusNotice = { kind: 'reconnected', at: Date.now() }
            notifyReconnected?.()
          } else if (base.statusNotice !== null && Date.now() - base.statusNotice.at >= 4000) {
            statusNotice = null
          }
          return {
            connection,
            everConnected: base.everConnected === true || connection === 'connected',
            statusNotice,
          }
        }

        if (frame.type === 'snapshot') {
          if (typeof frame.connection !== 'string' || !Array.isArray(frame.requests)) return previous
          const requests = new Map()
          for (const request of frame.requests) {
            if (isValidView(request)) requests.set(request.requestId, request)
          }
          return {
            ...base,
            ...nextConnection(frame.connection),
            requests,
            lastErrorCode: null,
            readOnly: frame.readOnly === true,
            selectedRequestId: null,
            attempts: new Map(),
            localErrors: new Map(),
            notices: [],
          }
        }
        if (frame.type === 'upsert') {
          const request = frame.request
          if (!isValidView(request)) return previous
          const existing = base.requests.get(request.requestId)
          if (existing && existing.revision >= request.revision) return previous
          const requests = new Map(base.requests)
          requests.set(request.requestId, request)
          const localErrors = new Map(base.localErrors)
          if (request.phase === 'terminal') localErrors.delete(request.requestId)
          const attempts = existing && existing.phase === 'terminal' && request.phase !== 'terminal'
            ? (() => {
                const next = new Map(base.attempts)
                next.delete(request.requestId)
                return next
              })()
            : base.attempts
          return { ...base, requests, localErrors, attempts }
        }
        if (frame.type === 'remove') {
          if (typeof frame.requestId !== 'string') return previous
          const existing = base.requests.get(frame.requestId)
          if (!existing) return previous
          if (typeof frame.revision === 'number' && existing.revision > frame.revision) return previous
          const requests = new Map(base.requests)
          requests.delete(frame.requestId)
          const attempts = new Map(base.attempts)
          attempts.delete(frame.requestId)
          const pending = new Map(base.pending)
          pending.delete(frame.requestId)
          const localErrors = new Map(base.localErrors)
          localErrors.delete(frame.requestId)
          return {
            ...base,
            requests,
            attempts,
            pending,
            localErrors,
            selectedRequestId: base.selectedRequestId === frame.requestId ? null : base.selectedRequestId,
          }
        }
        if (frame.type === 'status') {
          if (typeof frame.connection !== 'string') return previous
          return {
            ...base,
            ...nextConnection(frame.connection),
            lastErrorCode: typeof frame.lastErrorCode === 'string' ? frame.lastErrorCode : null,
            readOnly: typeof frame.readOnly === 'boolean' ? frame.readOnly : base.readOnly,
          }
        }
        if (frame.type === 'auto') {
          const title = typeof frame.title === 'string' ? frame.title : ''
          const rule = typeof frame.rule === 'string' ? frame.rule : ''
          const originPaths = Array.isArray(frame.originChain)
            ? frame.originChain
              .map((entry) => entry && typeof entry.path === 'string' && entry.path.length > 0 ? entry.path : null)
              .filter(Boolean)
            : []
          if (title.length === 0 && rule.length === 0 && originPaths.length === 0) return previous
          const seq = base.noticeSeq + 1
          const notice = {
            key: `auto-${seq}`,
            title,
            rule,
            ...(typeof frame.at === 'string' && frame.at.length > 0 ? { at: frame.at } : {}),
            originPaths,
          }
          return {
            ...base,
            noticeSeq: seq,
            notices: [...base.notices, notice].slice(-5),
          }
        }
        return previous
      })
    }

    async function apply(ctx) {
      const localeService = ctx.get?.('locale') ?? ctx.locale
      const readLocale = () => {
        try {
          const active = localeService?.getSnapshot?.().active
          if (typeof active === 'string') return normalizeLocale(active)
        } catch {}
        if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
          return normalizeLocale(navigator.language)
        }
        return 'zh'
      }
      const stateStore = createStateStore(readLocale())
      const getT = () => (key, params) => translate(stateStore.get().locale, key, params)
      const uiSession = ctx.get?.('uiSession') ?? ctx.uiSession
      let composerPublisher = null
      if (typeof uiSession?.registerPendingInteraction === 'function') {
        try {
          composerPublisher = uiSession.registerPendingInteraction(() => -10)
        } catch {}
      }
      let disposed = false
      let abortController = null
      let retryTimer = null
      let retryResolve = null
      let disposeContribution = null
      let unsubLocale = null
      let offLocale = null
      let notifyOpenTimer = null
      let offNotificationClick = null

      const setState = (updater) => stateStore.update(updater)
      const notifyReconnected = () => {}

      let service = null
      const runtime = {
        stateStore,
        t: getT(),
        submit: (view, action, password) => submitAnswer(view, action, password),
        requestScreenshot: (requestId, revision, force) => requestScreenshot(requestId, revision, force),
        retainScreenshots: (views) => retainScreenshots(views),
        getPreferences: () => getPreferences(),
        setOnlyDshRequests: (enabled) => setOnlyDshRequests(enabled),
        retryConnection: () => retryConnection(),
        select: (requestId) => setState((prev) => (prev.selectedRequestId === requestId ? prev : { ...prev, selectedRequestId: requestId })),
        setSessionId: (sessionId) => setState((prev) => (prev.sessionId === sessionId ? prev : { ...prev, sessionId })),
        clearSessionId: (sessionId) => setState((prev) => (prev.sessionId === sessionId ? { ...prev, sessionId: null } : prev)),
        setComposerReady: (composerReady) => setState((prev) => (prev.composerReady === composerReady ? prev : { ...prev, composerReady })),
        dismissNotice: (key) => setState((prev) => {
          if (!prev.notices.some((notice) => notice.key === key)) return prev
          return { ...prev, notices: prev.notices.filter((notice) => notice.key !== key) }
        }),
        setCollapsed: (collapsed) => setState((prev) => (prev.collapsed === collapsed ? prev : { ...prev, collapsed })),
      }
      const t = runtime.t

      const submitAnswer = async (view, action, password) => {
        const requestId = view.requestId
        if (service === null || stateStore.get().pending.has(requestId)) return
        setState((prev) => {
          const pending = new Map(prev.pending)
          pending.set(requestId, true)
          const attempts = new Map(prev.attempts)
          attempts.set(requestId, { actionId: action.id, baseRevision: view.revision })
          const localErrors = new Map(prev.localErrors)
          localErrors.delete(requestId)
          return { ...prev, pending, attempts, localErrors }
        })
        let result
        try {
          // The client API checks the positional argument count strictly; optional
          // parameters must still be passed as explicit `undefined` placeholders.
          const wrapped = await service.submitAnswer(requestId, view.revision, action.id, password)
          if (wrapped && wrapped.ok === true) {
            result = wrapped.value
          } else {
            result = { accepted: false, code: 'not_connected' }
          }
        } catch {
          result = { accepted: false, code: 'not_connected' }
        }
        setState((prev) => {
          const pending = new Map(prev.pending)
          pending.delete(requestId)
          const attempts = new Map(prev.attempts)
          if (result && result.accepted === true) {
            const current = attempts.get(requestId) ?? {}
            attempts.set(requestId, {
              ...current,
              acceptedAt: Date.now() + prev.clockOffsetMs,
            })
          } else {
            attempts.delete(requestId)
          }
          const localErrors = new Map(prev.localErrors)
          if ((!result || result.accepted !== true) && prev.requests.has(requestId)) {
            localErrors.set(requestId, {
              code: typeof result?.code === 'string' ? result.code : 'internal',
              atRevision: view.revision,
            })
          }
          return { ...prev, pending, attempts, localErrors }
        })
      }

      const retryConnection = async () => {
        if (service === null) return
        try {
          await service.retryConnection()
        } catch {}
      }

      const requestScreenshotRaw = async (requestId, revision) => {
        if (service === null || typeof service.requestScreenshot !== 'function') {
          return { ok: false, code: 'not_connected' }
        }
        try {
          const wrapped = await service.requestScreenshot(requestId, revision)
          if (wrapped && wrapped.ok === true) {
            const value = wrapped.value
            if (value && value.ok === true && typeof value.pngBase64 === 'string') {
              return { ok: true, pngBase64: value.pngBase64 }
            }
            return {
              ok: false,
              code: value && typeof value.code === 'string' ? value.code : 'internal',
            }
          }
          return { ok: false, code: 'internal' }
        } catch {
          return { ok: false, code: 'internal' }
        }
      }

      // Screenshots are keyed by request revision so the fallback card and the
      // composer card (or a collapse/expand remount) share one in-flight request
      // and one in-memory result instead of issuing duplicate UCU commands.
      const screenshotCache = new Map()
      const screenshotInflight = new Map()
      const SCREENSHOT_CACHE_LIMIT = 4
      const screenshotKey = (requestId, revision) => `${requestId}\u0000${String(revision)}`
      const trimScreenshotCache = () => {
        while (screenshotCache.size > SCREENSHOT_CACHE_LIMIT) {
          const oldest = screenshotCache.keys().next().value
          screenshotCache.delete(oldest)
        }
      }
      const requestScreenshot = (requestId, revision, force = false) => {
        const key = screenshotKey(requestId, revision)
        if (force !== true) {
          const cached = screenshotCache.get(key)
          if (cached) {
            screenshotCache.delete(key)
            screenshotCache.set(key, cached)
            return Promise.resolve(cached)
          }
          const pending = screenshotInflight.get(requestId)
          if (pending && pending.revision === revision) return pending.promise
        } else {
          screenshotCache.delete(key)
        }
        const previous = screenshotInflight.get(requestId)?.promise
        let promise
        promise = (async () => {
          if (previous) {
            try { await previous } catch {}
          }
          const raw = await requestScreenshotRaw(requestId, revision)
          const result = raw && typeof raw === 'object'
            ? { ...raw, requestId, revision }
            : { ok: false, code: 'internal', requestId, revision }
          if (screenshotInflight.get(requestId)?.promise !== promise) return result
          screenshotInflight.delete(requestId)
          screenshotCache.set(key, result)
          trimScreenshotCache()
          return result
        })()
        screenshotInflight.set(requestId, { requestId, revision, promise })
        return promise
      }
      const retainScreenshots = (views) => {
        const keep = new Map()
        if (Array.isArray(views)) {
          for (const view of views) {
            if (view && typeof view.requestId === 'string' && view.revision != null
              && view.hasScreenshot === true && view.phase !== 'terminal') {
              keep.set(view.requestId, view.revision)
            }
          }
        }
        for (const [key, entry] of [...screenshotCache.entries()]) {
          if (keep.get(entry.requestId) !== entry.revision) screenshotCache.delete(key)
        }
        for (const [requestId] of [...screenshotInflight.entries()]) {
          if (!keep.has(requestId)) screenshotInflight.delete(requestId)
        }
      }

      const getPreferences = async () => {
        if (service === null || typeof service.getPreferences !== 'function') {
          return { ok: false, code: 'not_connected' }
        }
        try {
          const wrapped = await service.getPreferences()
          if (wrapped && wrapped.ok === true && wrapped.value
            && typeof wrapped.value.onlyDshRequests === 'boolean') {
            return { ok: true, value: wrapped.value }
          }
          return { ok: false, code: 'internal' }
        } catch {
          return { ok: false, code: 'internal' }
        }
      }

      const setOnlyDshRequests = async (enabled) => {
        if (service === null || typeof service.setOnlyDshRequests !== 'function') {
          return { ok: false, code: 'not_connected' }
        }
        try {
          const wrapped = await service.setOnlyDshRequests(enabled)
          if (wrapped && wrapped.ok === true && wrapped.value) {
            return { ok: true, value: wrapped.value }
          }
          return { ok: false, code: 'internal' }
        } catch {
          return { ok: false, code: 'internal' }
        }
      }

      const NOTIFICATION_HASH = '#ucu-request'
      const NOTIFICATION_CLICK_EVENT = 'dsh-pwa:notification-click'
      const notificationSessionFromUrl = (rawUrl) => {
        if (typeof rawUrl !== 'string' || rawUrl.length === 0) return null
        try {
          const origin = typeof window !== 'undefined' && window.location
            && typeof window.location.origin === 'string' && window.location.origin.length > 0
            ? window.location.origin
            : 'http://localhost'
          const url = new URL(rawUrl, origin)
          if (url.origin !== origin || url.hash !== NOTIFICATION_HASH) return null
          const sessionId = url.searchParams.get('session')
          return typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null
        } catch {
          return null
        }
      }
      const openNotificationSession = (sessionId) => {
        if (disposed || typeof sessionId !== 'string' || sessionId.length === 0) return
        if (notifyOpenTimer !== null) {
          clearTimeout(notifyOpenTimer)
          notifyOpenTimer = null
        }
        let attempts = 0
        const attempt = () => {
          if (disposed) return
          const workspace = ctx.get?.('uiWorkspace') ?? ctx.uiWorkspace
          if (typeof workspace?.openSession === 'function') {
            try {
              workspace.openSession(sessionId)
            } catch {}
            return
          }
          attempts += 1
          if (attempts > 50) return
          notifyOpenTimer = setTimeout(() => {
            notifyOpenTimer = null
            attempt()
          }, 200)
        }
        attempt()
      }

      const cleanup = () => {
        if (disposed) return
        disposed = true
        try {
          abortController?.abort()
        } catch {}
        if (retryTimer !== null) {
          clearTimeout(retryTimer)
          retryTimer = null
        }
        if (retryResolve !== null) {
          const resolve = retryResolve
          retryResolve = null
          resolve()
        }
        try {
          unsubLocale?.()
        } catch {}
        try {
          offLocale?.()
        } catch {}
        if (notifyOpenTimer !== null) {
          clearTimeout(notifyOpenTimer)
          notifyOpenTimer = null
        }
        try {
          offNotificationClick?.()
        } catch {}
        offNotificationClick = null
        try {
          disposeContribution?.()
        } catch {}
      }
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => cleanup, 'ucu-requests: client subscription')
      }

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        const onNotificationClick = (event) => {
          const sessionId = notificationSessionFromUrl(event?.detail?.url)
          if (sessionId !== null) openNotificationSession(sessionId)
        }
        window.addEventListener(NOTIFICATION_CLICK_EVENT, onNotificationClick)
        offNotificationClick = () => {
          try {
            window.removeEventListener(NOTIFICATION_CLICK_EVENT, onNotificationClick)
          } catch {}
        }
      }
      if (typeof window !== 'undefined' && window.location) {
        const sessionId = notificationSessionFromUrl(window.location.href)
        if (sessionId !== null) openNotificationSession(sessionId)
      }

      const useStoreState = () => {
        const [snapshot, setSnapshot] = React.useState(() => stateStore.get())
        React.useEffect(() => stateStore.subscribe(() => setSnapshot(stateStore.get())), [])
        return snapshot
      }
      const useTick = (enabled) => {
        const [, setTick] = React.useState(0)
        React.useEffect(() => {
          if (enabled !== true) return undefined
          const timer = setInterval(() => setTick((value) => value + 1), 500)
          return () => clearInterval(timer)
        }, [enabled])
      }

      const cardMessages = (view, state, now, attempt, localError, tt) => {
        const messages = []
        const add = (text, kind = 'status') => {
          if (typeof text === 'string' && text.length > 0) messages.push({ text, kind })
        }
        const addDowngrade = (reply) => {
          if (!reply || typeof reply !== 'object') return
          if (attempt?.actionId === 'always' && reply.action === 'password'
            && typeof reply.saveError === 'string') {
            add(tt('ui.saveErrorDowngrade'), 'detail')
          }
        }
        const addReplyDetails = (reply) => {
          if (!reply || typeof reply !== 'object') return
          if (typeof reply.action === 'string' && reply.action.length > 0
            && (attempt === null || attempt.actionId !== reply.action)) {
            add(tt('ui.actualAction', { label: actionLabel(view, reply.action) }), 'detail')
          }
          addDowngrade(reply)
          if (typeof reply.saveError === 'string') {
            add(tt('ui.saveError', { text: reply.saveError }), 'detail')
          }
          if (typeof reply.notice === 'string') {
            add(tt('ui.notice', { text: reply.notice }), 'detail')
          }
        }
        if (view.phase === 'terminal') {
          add(terminalMessage(view, tt), 'status')
          if (typeof view.terminal?.action === 'string' && view.terminal.action.length > 0) {
            add(tt('ui.actualAction', { label: actionLabel(view, view.terminal.action) }), 'detail')
          }
          addDowngrade(view.terminal)
          if (typeof view.terminal?.saveError === 'string') {
            add(tt('ui.saveError', { text: view.terminal.saveError }), 'detail')
          }
          if (typeof view.terminal?.notice === 'string') {
            add(tt('ui.notice', { text: view.terminal.notice }), 'detail')
          }
          return messages
        }
        if (state.connection !== 'connected' && attempt !== null) {
          add(tt('status.resultUnknownDisconnected'), 'alert')
        }
        if (localError !== null && typeof localError === 'object') {
          add(errorMessage(localError.code, tt), 'alert')
        }
        switch (view.phase) {
          case 'submitting':
            add(tt('status.submitting'), 'status')
            break
          case 'awaiting_reply': {
            const timedOut = attempt !== null && typeof attempt.acceptedAt === 'number'
              && now - attempt.acceptedAt >= 30000
            add(timedOut ? tt('status.replyTimeout') : tt('status.awaitingReply'), timedOut ? 'alert' : 'status')
            break
          }
          case 'awaiting_close':
            add(tt('status.awaitingClose'), 'status')
            addReplyDetails(view.lastReply)
            break
          case 'unverified':
            add(tt('status.unverified'), 'alert')
            addReplyDetails(view.lastReply)
            break
          case 'busy': {
            const retryAt = parseTime(view.retryAfter)
            if (retryAt !== null && retryAt > now) add(tt('status.busy'), 'status')
            break
          }
          case 'ready': {
            const code = view.lastError?.code
            if (typeof code === 'string' && code.length > 0) {
              add(errorMessage(code, tt), code === 'request_still_open' ? 'detail' : 'alert')
            } else if (view.passwordRejected === true) {
              add(tt('errors.password_rejected'), 'alert')
            }
            const expires = parseTime(view.expiresAt)
            if (expires !== null && expires <= now) add(tt('status.expiredPending'), 'status')
            break
          }
          default:
            break
        }
        return messages
      }

      const UcuCard = ({ view, state, sessionId, now, position, total, onPrevRequest, onNextRequest }) => {
        const tt = runtime.t
        const [bodyExpanded, setBodyExpanded] = React.useState(false)
        const [openPasswordActionId, setOpenPasswordActionId] = React.useState(null)
        const [passwordValue, setPasswordValue] = React.useState('')
        const [passwordErrorMessage, setPasswordErrorMessage] = React.useState(null)
        const [passwordUpdatedNotice, setPasswordUpdatedNotice] = React.useState(false)
        const [pressedActionId, setPressedActionId] = React.useState(null)
        const pressTimerRef = React.useRef(null)
        const passwordBaselineRef = React.useRef(null)
        const passwordInputRef = React.useRef(null)
        const passwordTriggerIdRef = React.useRef(null)
        const passwordFocusTargetRef = React.useRef(null)
        const passwordWasOpenRef = React.useRef(false)
        const previousFocusRef = React.useRef(null)
        const cardRef = React.useRef(null)
        const [screenshotLoading, setScreenshotLoading] = React.useState(false)
        const [screenshot, setScreenshot] = React.useState(null)
        const [screenshotError, setScreenshotError] = React.useState(null)
        const screenshotSeqRef = React.useRef(0)
        const autoScreenshotKeyRef = React.useRef(null)
        const viewRef = React.useRef(view)
        viewRef.current = view
        const aliveRef = React.useRef(true)
        const id = view.requestId
        const actions = Array.isArray(view.actions) ? view.actions : []
        const attempt = state.attempts.get(id) ?? null
        const localError = state.localErrors.get(id) ?? null
        const pending = state.pending.has(id)
        const expires = parseTime(view.expiresAt)
        const expired = expires !== null && expires <= now
        const terminal = view.phase === 'terminal'
        const inFlight = ['submitting', 'awaiting_reply', 'awaiting_close', 'unverified'].includes(view.phase)
        const retryAt = parseTime(view.retryAfter)
        const busyBlocked = view.phase === 'busy' && retryAt !== null && retryAt > now
        const optimistic = attempt !== null && view.phase === 'ready' && view.revision <= attempt.baseRevision
        const actionsEnabled = state.connection === 'connected' && state.readOnly !== true
          && !terminal && !expired
          && !inFlight && !busyBlocked && !pending && !optimistic
        const passwordAction = openPasswordActionId === null
          ? null
          : actions.find((action) => action.id === openPasswordActionId && action.password === true) ?? null
        const passwordFormOpen = passwordAction !== null && actionsEnabled && view.phase === 'ready'
        const passwordInputId = `ucu-pw-${String(id).replace(/[^a-zA-Z0-9_-]/g, '_')}-${textHash(id)}`
        const titleId = `ucu-title-${String(id).replace(/[^a-zA-Z0-9_-]/g, '_')}-${textHash(id)}`

        // Clear/keep rules for the local password form (product 4.2 update rules).
        React.useEffect(() => {
          if (openPasswordActionId === null) return
          if (view.phase === 'terminal') {
            setOpenPasswordActionId(null)
            setPasswordValue('')
            setPasswordErrorMessage(null)
            passwordBaselineRef.current = null
            return
          }
          const baseline = passwordBaselineRef.current
          // A rejection that appeared AFTER this form opened wins and closes it;
          // the old rejection already visible when the user reopens the form
          // (manual retry) must not immediately close the new input.
          if (view.passwordRejected === true && baseline !== null && baseline.passwordRejected !== true) {
            setOpenPasswordActionId(null)
            setPasswordValue('')
            setPasswordErrorMessage(null)
            passwordBaselineRef.current = null
            return
          }
          if (passwordAction === null) {
            setOpenPasswordActionId(null)
            setPasswordValue('')
            setPasswordErrorMessage(null)
            passwordBaselineRef.current = null
            if (actionsEnabled) setPasswordUpdatedNotice(true)
            return
          }
          if (!actionsEnabled) {
            setOpenPasswordActionId(null)
            setPasswordValue('')
            setPasswordErrorMessage(null)
            passwordBaselineRef.current = null
            return
          }
          if (baseline !== null && (baseline.title !== view.title || baseline.body !== view.body)) {
            setOpenPasswordActionId(null)
            setPasswordValue('')
            setPasswordErrorMessage(null)
            passwordBaselineRef.current = null
            setPasswordUpdatedNotice(true)
          }
        }, [openPasswordActionId, view.phase, view.passwordRejected, view.title, view.body, passwordAction, actionsEnabled])

        React.useEffect(() => {
          if (passwordFormOpen) {
            passwordWasOpenRef.current = true
            passwordInputRef.current?.focus?.()
            return
          }
          if (!passwordWasOpenRef.current) return
          passwordWasOpenRef.current = false
          const target = passwordFocusTargetRef.current
          passwordFocusTargetRef.current = null
          if (target === 'trigger' && passwordTriggerIdRef.current !== null) {
            const trigger = [...(cardRef.current?.querySelectorAll('[data-ucu-action]') ?? [])]
              .find((element) => element.getAttribute('data-ucu-action') === passwordTriggerIdRef.current)
            if (trigger) {
              trigger.focus?.({ preventScroll: true })
              return
            }
          }
          cardRef.current?.focus?.({ preventScroll: true })
        }, [passwordFormOpen])

        React.useEffect(() => {
          if (view.phase === 'terminal') {
            setPasswordUpdatedNotice(false)
            setPasswordErrorMessage(null)
          }
        }, [view.phase])

        React.useEffect(() => {
          setBodyExpanded(false)
          setPasswordUpdatedNotice(false)
          setPasswordErrorMessage(null)
          setOpenPasswordActionId(null)
          setPasswordValue('')
          if (pressTimerRef.current !== null) {
            clearTimeout(pressTimerRef.current)
            pressTimerRef.current = null
          }
          setPressedActionId(null)
          passwordBaselineRef.current = null
          passwordTriggerIdRef.current = null
          passwordFocusTargetRef.current = null
        }, [view.requestId])

        React.useEffect(() => {
          autoScreenshotKeyRef.current = null
          screenshotSeqRef.current += 1
          setScreenshot(null)
          setScreenshotError(null)
          setScreenshotLoading(false)
        }, [view.requestId, view.revision, view.hasScreenshot, view.phase])

        React.useEffect(() => () => {
          aliveRef.current = false
          screenshotSeqRef.current += 1
          if (pressTimerRef.current !== null) {
            clearTimeout(pressTimerRef.current)
            pressTimerRef.current = null
          }
        }, [])

        React.useEffect(() => {
          const active = typeof document !== 'undefined' ? document.activeElement : null
          const card = cardRef.current
          previousFocusRef.current = active instanceof HTMLElement && card !== null && !card.contains(active)
            ? active
            : null
          card?.focus?.({ preventScroll: true })
          return () => {
            const target = previousFocusRef.current
            previousFocusRef.current = null
            if (target instanceof HTMLElement && target.isConnected && target.getClientRects().length > 0) {
              try {
                target.focus({ preventScroll: true })
              } catch {}
            }
          }
        }, [])

        const closePasswordForm = (focusTarget = 'trigger') => {
          passwordFocusTargetRef.current = focusTarget
          setOpenPasswordActionId(null)
          setPasswordValue('')
          setPasswordErrorMessage(null)
          passwordBaselineRef.current = null
        }
        const markActionPressed = (actionId) => {
          triggerHaptic(12)
          setPressedActionId(actionId)
          if (pressTimerRef.current !== null) clearTimeout(pressTimerRef.current)
          pressTimerRef.current = setTimeout(() => {
            pressTimerRef.current = null
            setPressedActionId(null)
          }, 350)
        }
        const handleActionClick = (action) => {
          if (!actionsEnabled) return
          markActionPressed(action.id)
          setPasswordUpdatedNotice(false)
          if (action.password === true) {
            setPasswordErrorMessage(null)
            if (openPasswordActionId === action.id) {
              passwordInputRef.current?.focus?.()
              return
            }
            setPasswordValue('')
            passwordBaselineRef.current = {
              actionId: action.id,
              title: view.title,
              body: view.body,
              passwordRejected: view.passwordRejected === true,
            }
            passwordTriggerIdRef.current = action.id
            passwordFocusTargetRef.current = null
            setOpenPasswordActionId(action.id)
            return
          }
          if (openPasswordActionId !== null) closePasswordForm('trigger')
          void runtime.submit(view, action)
        }
        const submitPassword = () => {
          if (passwordAction === null || !actionsEnabled) return
          triggerHaptic(12)
          if (passwordErrorMessage !== null) setPasswordErrorMessage(null)
          if (passwordValue.length === 0) {
            setPasswordErrorMessage('empty_password')
            passwordInputRef.current?.focus?.()
            return
          }
          const value = passwordValue
          closePasswordForm('card')
          void runtime.submit(view, passwordAction, value)
        }
        const handlePasswordKeyDown = (event) => {
          if (event.key === 'Enter') {
            if (event.nativeEvent?.isComposing === true || event.isComposing === true) return
            event.preventDefault?.()
            submitPassword()
          } else if (event.key === 'Escape') {
            event.preventDefault?.()
            event.stopPropagation?.()
            closePasswordForm('trigger')
          }
        }
        const screenshotAllowed = view.hasScreenshot === true && view.phase !== 'terminal'
          && state.connection === 'connected'
        // Never render a screenshot from an older revision, even before the
        // passive effect that clears local state has run.
        const shownScreenshot = screenshot !== null && screenshot.revision === view.revision
          && view.hasScreenshot === true && view.phase !== 'terminal'
          ? screenshot
          : null
        const loadScreenshot = async (force = false) => {
          if (!screenshotAllowed || screenshotLoading) return
          const seq = screenshotSeqRef.current + 1
          screenshotSeqRef.current = seq
          const requestId = id
          const revision = view.revision
          setScreenshotLoading(true)
          setScreenshotError(null)
          setScreenshot(null)
          const result = await runtime.requestScreenshot(requestId, revision, force === true)
          if (!aliveRef.current || seq !== screenshotSeqRef.current) return
          const current = viewRef.current
          if (!current || current.requestId !== requestId || current.revision !== revision
            || current.hasScreenshot !== true || current.phase === 'terminal') {
            setScreenshotLoading(false)
            return
          }
          if (result && result.ok === true && typeof result.pngBase64 === 'string' && result.pngBase64.length > 0) {
            setScreenshot({ pngBase64: result.pngBase64, revision })
          } else {
            setScreenshotError(result && typeof result.code === 'string' ? result.code : 'no_screenshot')
          }
          setScreenshotLoading(false)
        }
        React.useEffect(() => {
          if (!screenshotAllowed) {
            autoScreenshotKeyRef.current = null
            return
          }
          if (screenshotLoading || screenshot !== null) return
          if (screenshotError !== null && screenshotError !== 'not_connected' && screenshotError !== 'unavailable') return
          const key = `${id}:${view.revision}:${view.phase}:${view.hasScreenshot === true ? '1' : '0'}`
          if (autoScreenshotKeyRef.current === key) return
          autoScreenshotKeyRef.current = key
          void loadScreenshot(screenshotError === 'not_connected' || screenshotError === 'unavailable')
        }, [screenshotAllowed, view.requestId, view.revision, view.hasScreenshot, view.phase,
          screenshotLoading, screenshot, screenshotError])
        const bodyText = typeof view.body === 'string' ? view.body : ''
        const longBody = bodyText.length > 300 || bodyText.split('\n').length > 6
        const hasAlwaysLike = actions.some((action) => {
          const label = typeof action.label === 'string' ? action.label : ''
          const alwaysPassword = action.id === 'always' && action.password === true
          return !alwaysPassword && (action.id === 'always' || /始终|always/i.test(label))
        })
        const messages = cardMessages(view, state, now, attempt, localError, tt)
        const expiry = expiryText(view, now, tt)
        const routing = routingLabel(view, sessionId, tt)

        const handleCardKeyDown = (event) => {
          if (event.nativeEvent?.isComposing === true || event.isComposing === true) return
          if (event.key !== 'Escape' || event.defaultPrevented) return
          if (typeof document !== 'undefined' && document.querySelector('[role="dialog"]')) return
          event.preventDefault?.()
          event.stopPropagation?.()
          if (passwordFormOpen) closePasswordForm('trigger')
          else runtime.setCollapsed(true)
        }

        const metaText = [sourceLabel(view.source, tt), routing, kindLabel(view.kind, tt)]
          .filter((part) => typeof part === 'string' && part.length > 0)
          .join(' · ')
        const header = h('header', { className: 'ucu-req-head' },
          h('div', { className: 'ucu-req-eyebrow', title: metaText }, metaText),
          h('div', { className: 'ucu-req-head-actions' },
            h('button', {
              type: 'button',
              className: 'ucu-req-icon-btn',
              'data-ucu-hide': true,
              'aria-label': tt('ui.hide'),
              title: tt('ui.hide'),
              onClick: () => runtime.setCollapsed(true),
            }, iconNode('x'))))

        const titleNode = h('h2', { id: titleId, className: 'ucu-req-title' },
          typeof view.title === 'string' && view.title.length > 0 ? view.title : tt('ui.noTitle'))
        const expiryNode = expiry !== null
          ? h('div', { className: 'ucu-req-expiry' }, expiry)
          : null
        const body = bodyText.length > 0
          ? h('div', {
              className: `ucu-req-body${longBody && !bodyExpanded ? ' ucu-req-body-clamped' : ''}`,
              'data-ucu-body': true,
            }, bodyText)
          : null
        const expandButton = longBody
          ? h('button', {
              type: 'button',
              className: 'ucu-req-more',
              'aria-expanded': bodyExpanded ? 'true' : 'false',
              onClick: () => setBodyExpanded(!bodyExpanded),
            }, bodyExpanded ? tt('ui.collapse') : tt('ui.expand'))
          : null

        const hasScreenshotUi = view.hasScreenshot === true && view.phase !== 'terminal'
        const screenshotState = shownScreenshot !== null ? 'ready' : (screenshotError !== null ? 'error' : 'loading')
        const screenshotPreview = hasScreenshotUi && !passwordFormOpen
          ? h('div', {
              className: 'ucu-req-shot',
              'data-ucu-screenshot': true,
              'data-ucu-screenshot-state': screenshotState,
            },
              shownScreenshot !== null
                ? h('div', { className: 'ucu-req-shot-frame' },
                    h('img', {
                      className: 'ucu-req-shot-img',
                      src: `data:image/png;base64,${shownScreenshot.pngBase64}`,
                      alt: tt('ui.screenshotAlt'),
                      'data-ucu-screenshot-img': true,
                      'data-ucu-screenshot-revision': String(shownScreenshot.revision),
                    }),
                    h('div', { className: 'ucu-req-shot-tools' },
                      h('button', {
                        type: 'button',
                        className: 'ucu-req-shot-tool',
                        'data-ucu-screenshot-refresh': true,
                        'aria-label': tt('ui.screenshotRefresh'),
                        title: tt('ui.screenshotRefresh'),
                        disabled: !screenshotAllowed,
                        onClick: () => { triggerHaptic(12); void loadScreenshot(true) },
                      }, iconNode('refresh'))))
                : screenshotError !== null
                  ? h('div', { className: 'ucu-req-shot-frame ucu-req-shot-frame-error' },
                    h('div', {
                      className: 'ucu-req-shot-error',
                      role: 'alert',
                      'data-ucu-screenshot-error': screenshotError,
                    }, screenshotErrorMessage(screenshotError, tt)),
                    h('button', {
                      type: 'button',
                      className: 'ucu-req-btn',
                      'data-ucu-screenshot-retry': true,
                      onClick: () => { triggerHaptic(12); void loadScreenshot(true) },
                    }, tt('ui.screenshotRetry')))
                  : h('div', { className: 'ucu-req-shot-frame ucu-req-shot-frame-loading' },
                      h('div', {
                        className: 'ucu-req-shot-loading',
                        role: 'status',
                        'data-ucu-screenshot-loading': true,
                      }, tt('ui.screenshotLoading'))),
              shownScreenshot !== null
                ? h('div', {
                    className: 'ucu-req-fine',
                    'data-ucu-screenshot-warning': true,
                  }, tt('ui.screenshotWarning'))
                : null)
          : null

        const choiceNodes = []
        if (!passwordFormOpen && !terminal) {
          const ordered = orderedActions(actions)
          for (const [actionIndex, action] of ordered.entries()) {
            const label = typeof action.label === 'string' && action.label.length > 0 ? action.label : action.id
            choiceNodes.push(h('button', {
              key: `action-${action.id}-${actionIndex}`,
              type: 'button',
              className: 'ucu-req-choice',
              'data-ucu-action': action.id,
              'data-ucu-pressed': pressedActionId === action.id ? 'true' : undefined,
              disabled: !actionsEnabled,
              onClick: () => handleActionClick(action),
            },
            h('span', { className: 'ucu-req-choice-icon' }, iconNode(actionIconName(action))),
            h('span', { className: 'ucu-req-choice-text' }, label)))
          }
        }
        const choicesNode = choiceNodes.length > 0
          ? h('div', { className: 'ucu-req-choices' }, choiceNodes)
          : null

        const notes = []
        if (!terminal) {
          if (view.kind === 'ask_user') {
            notes.push(h('div', { key: 'ask', className: 'ucu-req-note' }, tt('ui.askUserNote')))
          }
          if (hasAlwaysLike) {
            notes.push(h('div', {
              key: 'always',
              className: 'ucu-req-note ucu-req-note-warm',
              'data-ucu-always-note': true,
            }, tt('ui.passwordAlwaysOther')))
          }
          if (passwordUpdatedNotice) {
            notes.push(h('div', {
              key: 'pw-updated',
              className: 'ucu-req-note',
              role: 'status',
              'data-ucu-password-updated': true,
            }, tt('ui.updatedReconfirm')))
          }
        }
        const messageNodes = messages.map((message, index) => h('div', {
          key: `${id}-msg-${index}`,
          className: `ucu-req-msg ucu-req-msg-${message.kind}`,
          role: message.kind === 'alert' ? 'alert' : undefined,
          'data-ucu-message': message.kind,
        }, message.text))
        const infoNodes = [...messageNodes, ...notes]
        const infoNode = infoNodes.length > 0
          ? h('div', { className: 'ucu-req-notes' }, infoNodes)
          : null

        const emptyActions = !terminal && actions.length === 0
          ? h('div', { className: 'ucu-req-empty', 'data-ucu-empty-actions': true }, tt('ui.emptyActions'))
          : null

        const passwordBlock = passwordFormOpen && passwordAction !== null
          ? h('div', {
              key: 'password-block',
              className: 'ucu-req-pw',
              'data-ucu-password-form': passwordAction.id,
            },
            h('label', {
              className: 'ucu-req-password-label',
              htmlFor: passwordInputId,
              'data-ucu-password-label': true,
            }, tt('ui.passwordFieldLabel', { label: actionLabel(view, passwordAction.id) })),
            h('input', {
              ref: passwordInputRef,
              id: passwordInputId,
              type: 'password',
              className: 'ucu-req-password-input',
              value: passwordValue,
              autoComplete: 'off',
              autoCorrect: 'off',
              autoCapitalize: 'off',
              spellCheck: false,
              'data-ucu-password-input': true,
              'aria-invalid': passwordErrorMessage !== null ? 'true' : undefined,
              'aria-describedby': `${passwordInputId}-notes`,
              onChange: (event) => setPasswordValue(typeof event?.target?.value === 'string' ? event.target.value : ''),
              onKeyDown: handlePasswordKeyDown,
            }),
            passwordErrorMessage !== null
              ? h('div', {
                  className: 'ucu-req-password-error',
                  role: 'alert',
                  'data-ucu-password-error': true,
                }, errorMessage(passwordErrorMessage, tt))
              : null,
            h('div', { id: `${passwordInputId}-notes`, className: 'ucu-req-pw-hints' },
              h('div', {
                className: 'ucu-req-note',
                'data-ucu-password-privacy': true,
              }, tt('ui.passwordPrivacy')),
              h('div', {
                className: 'ucu-req-note',
                'data-ucu-password-risk': true,
              }, tt('ui.passwordRisk')),
              passwordAction.id === 'always'
                ? h('div', {
                    className: 'ucu-req-note ucu-req-password-warn',
                    'data-ucu-password-always-hint': true,
                  }, tt('ui.passwordAlwaysHint'))
                : null))
          : null

        const pager = total > 1
          ? h('div', { className: 'ucu-req-pager' },
              h('button', {
                type: 'button',
                className: 'ucu-req-icon-btn',
                'data-ucu-request-prev': true,
                'aria-label': tt('ui.previousRequest'),
                title: tt('ui.previousRequest'),
                disabled: (position ?? 0) <= 0,
                onClick: onPrevRequest,
              }, iconNode('chevron-left')),
              h('span', { className: 'ucu-req-progress' }, `${(position ?? 0) + 1} / ${total}`),
              h('button', {
                type: 'button',
                className: 'ucu-req-icon-btn',
                'data-ucu-request-next': true,
                'aria-label': tt('ui.nextRequest'),
                title: tt('ui.nextRequest'),
                disabled: (position ?? 0) >= total - 1,
                onClick: onNextRequest,
              }, iconNode('chevron-right')))
          : null
        const passwordActions = passwordFormOpen && passwordAction !== null
          ? h('div', { className: 'ucu-req-footer-actions' },
              h('button', {
                type: 'button',
                className: 'ucu-req-btn',
                'data-ucu-password-cancel': true,
                onClick: () => { triggerHaptic(12); closePasswordForm('trigger') },
              }, tt('ui.passwordCancelShort')),
              h('button', {
                type: 'button',
                className: 'ucu-req-btn ucu-req-btn-primary',
                'data-ucu-password-submit': true,
                'aria-label': tt('ui.passwordSubmit', { label: actionLabel(view, passwordAction.id) }),
                disabled: pending || !actionsEnabled,
                onClick: submitPassword,
              }, tt('ui.passwordConfirmShort')))
          : null
        const footer = passwordActions !== null
          ? h('footer', { className: 'ucu-req-footer' }, passwordActions)
          : pager !== null
            ? h('footer', { className: 'ucu-req-footer' }, pager)
            : null

        const scrollNodes = passwordFormOpen
          ? [titleNode, expiryNode, passwordBlock]
          : [titleNode, expiryNode, body, expandButton, screenshotPreview, infoNode, choicesNode, emptyActions]
        return h('section', {
          ref: cardRef,
          tabIndex: -1,
          className: 'ucu-req-card',
          'aria-labelledby': titleId,
          'data-ucu-request-id': id,
          'data-ucu-phase': view.phase,
          onKeyDown: handleCardKeyDown,
        },
        header,
        h('div', { className: 'ucu-req-scroll' }, scrollNodes),
        footer)
      }
      const UcuSurface = () => {
        const state = useStoreState()
        const now = Date.now() + state.clockOffsetMs
        const tt = runtime.t
        const visible = sortRequests(state.requests, state.sessionId ?? undefined)
        const connectionNotice = state.connection === 'connected'
          ? null
          : connectionMessage(state.connection, state.lastErrorCode, tt)
        const reconnectFresh = state.statusNotice !== null && state.statusNotice.kind === 'reconnected'
          && Date.now() - state.statusNotice.at < 4000
        const notices = state.notices ?? []
        // Only run the 500ms display timer while a card or timed notice is visible.
        useTick(visible.length > 0 || reconnectFresh)
        React.useEffect(() => { runtime.retainScreenshots(visible) })
        const hasVisible = visible.length > 0
        const pendingDisposeRef = React.useRef(null)
        const pendingKeyRef = React.useRef(null)
        React.useEffect(() => {
          if (!composerPublisher || !state.composerReady) return
          const shouldPublish = state.sessionId !== null && hasVisible && state.collapsed !== true
          const nextKey = shouldPublish ? `ucu-request:${state.sessionId}` : null
          if (pendingKeyRef.current === nextKey) return
          if (pendingDisposeRef.current) {
            pendingDisposeRef.current()
            pendingDisposeRef.current = null
            pendingKeyRef.current = null
          }
          if (!shouldPublish) return
          pendingKeyRef.current = nextKey
          pendingDisposeRef.current = composerPublisher({
            key: nextKey,
            kind: 'ucu-request',
            sessionId: state.sessionId,
          }, async () => {})
        }, [state.composerReady, state.sessionId, state.collapsed, hasVisible])
        React.useEffect(() => () => {
          if (pendingDisposeRef.current) {
            pendingDisposeRef.current()
            pendingDisposeRef.current = null
            pendingKeyRef.current = null
          }
        }, [])
        const hudNodes = []
        for (const notice of notices) {
          const noticeHead = h('div', { className: 'ucu-req-notice-head' },
            h('span', { className: 'ucu-req-notice-text' }, tt('ui.autoHandled', {
              title: typeof notice.title === 'string' && notice.title.length > 0 ? notice.title : tt('ui.noTitle'),
            })),
            h('button', {
              type: 'button',
              className: 'ucu-req-hide',
              'data-ucu-auto-dismiss': true,
              onClick: () => runtime.dismissNotice(notice.key),
            }, tt('ui.autoDismiss')))
          hudNodes.push(h('div', {
            key: notice.key,
            className: 'ucu-req-notice',
            role: 'status',
            'data-ucu-auto-notice': notice.key,
          }, noticeHead))
        }
        if (reconnectFresh) {
          hudNodes.push(h('div', {
            key: 'reconnected',
            className: 'ucu-req-reconnected',
            role: 'status',
            'data-ucu-status': 'reconnected',
          }, tt('status.reconnected')))
        }
        if (connectionNotice !== null) {
          hudNodes.push(h('div', {
            key: 'connection',
            className: 'ucu-req-banner',
            role: 'status',
            'data-ucu-connection': state.connection,
          },
          h('span', { className: 'ucu-req-banner-text' }, connectionNotice),
          h('button', {
            type: 'button',
            className: 'ucu-req-btn',
            'data-ucu-retry': true,
            onClick: () => void runtime.retryConnection(),
          }, tt('ui.retry'))))
        }
        if (state.readOnly === true && visible.length > 0) {
          hudNodes.push(h('div', {
            key: 'readonly',
            className: 'ucu-req-banner',
            role: 'status',
            'data-ucu-readonly': true,
          }, h('span', { className: 'ucu-req-banner-text' }, tt('ui.readOnly'))))
        }
        if (visible.length === 0 && hudNodes.length === 0) return null
        const children = [h('style', { key: 'ucu-requests-style' }, CSS)]
        if (hudNodes.length > 0) {
          children.push(h('div', { key: 'hud', className: 'ucu-req-hud' }, hudNodes))
        }
        if (visible.length === 0) {
          return h('div', { className: 'ucu-req-root ucu-req-overlay', 'data-ucu-surface': 'overlay' }, children)
        }
        const composerMode = composerPublisher !== null && state.composerReady === true && state.sessionId !== null
        if (composerMode) {
          return h('div', { className: 'ucu-req-root ucu-req-overlay', 'data-ucu-surface': 'overlay' }, children)
        }
        if (state.collapsed) {
          const pendingCount = visible.filter((view) => view.phase !== 'terminal').length
          const label = pendingCount > 0
            ? tt('status.pending', { count: pendingCount })
            : tt('status.otherRequests', { count: visible.length })
          children.push(h('div', { key: 'collapsed', className: 'ucu-req-mini' },
            h('div', { className: 'ucu-req-bar', 'data-ucu-collapsed': true },
              h('span', { className: 'ucu-req-bar-text' }, label),
              h('button', {
                type: 'button',
                className: 'ucu-req-btn',
                'data-ucu-expand': true,
                onClick: () => runtime.setCollapsed(false),
              }, tt('ui.show')))))
          return h('div', { className: 'ucu-req-root ucu-req-overlay', 'data-ucu-surface': 'overlay' }, children)
        }
        const pinned = visible.find((view) => ['submitting', 'awaiting_reply', 'awaiting_close', 'unverified'].includes(view.phase)
          || state.pending.has(view.requestId))
        const selected = state.selectedRequestId !== null
          ? visible.find((view) => view.requestId === state.selectedRequestId)
          : null
        const main = selected ?? pinned ?? visible[0]
        const position = visible.findIndex((view) => view.requestId === main.requestId)
        const total = visible.length
        const step = (delta) => {
          if (total <= 1) return
          const next = (position + delta + total) % total
          runtime.select(visible[next].requestId)
        }
        children.push(h('div', { key: 'fallback', className: 'ucu-req-fallback', 'data-ucu-fallback': true },
          h(UcuCard, {
            key: 'ucu-main',
            view: main,
            state,
            sessionId: state.sessionId ?? undefined,
            now,
            position,
            total,
            onPrevRequest: () => step(-1),
            onNextRequest: () => step(1),
          })))
        return h('div', { className: 'ucu-req-root ucu-req-overlay', 'data-ucu-surface': 'overlay' }, children)
      }

      const UcuComposer = (props) => {
        const state = useStoreState()
        const now = Date.now() + state.clockOffsetMs
        const sessionId = props && typeof props.sessionId === 'string' && props.sessionId.length > 0
          ? props.sessionId
          : (state.sessionId ?? undefined)
        const visible = sortRequests(state.requests, sessionId)
        if (state.collapsed || visible.length === 0) return null
        const pinned = visible.find((view) => ['submitting', 'awaiting_reply', 'awaiting_close', 'unverified'].includes(view.phase)
          || state.pending.has(view.requestId))
        const selected = state.selectedRequestId !== null
          ? visible.find((view) => view.requestId === state.selectedRequestId)
          : null
        const main = selected ?? pinned ?? visible[0]
        const position = visible.findIndex((view) => view.requestId === main.requestId)
        const total = visible.length
        const step = (delta) => {
          if (total <= 1) return
          const next = (position + delta + total) % total
          runtime.select(visible[next].requestId)
        }
        return h('div', {
          className: 'ucu-req-root ucu-req-frame',
          'data-ucu-surface': 'composer',
        }, h(UcuCard, {
          key: 'ucu-main',
          view: main,
          state,
          sessionId,
          now,
          position,
          total,
          onPrevRequest: () => step(-1),
          onNextRequest: () => step(1),
        }))
      }

      const Dock = (props) => {
        const sessionId = props && typeof props.sessionId === 'string' && props.sessionId.length > 0
          ? props.sessionId
          : null
        const state = useStoreState()
        React.useEffect(() => {
          if (sessionId === null) return undefined
          runtime.setSessionId(sessionId)
          return () => { runtime.clearSessionId(sessionId) }
        }, [sessionId])
        if (sessionId === null || state.collapsed !== true) return null
        const visible = sortRequests(state.requests, sessionId)
        if (visible.length === 0) return null
        const pendingCount = visible.filter((view) => view.phase !== 'terminal').length
        const label = pendingCount > 0
          ? runtime.t('status.pending', { count: pendingCount })
          : runtime.t('status.otherRequests', { count: visible.length })
        return h('div', {
          className: 'ucu-req-root ucu-req-dock-slot',
          'data-ucu-surface': 'dock',
        }, h('div', { className: 'ucu-req-bar', 'data-ucu-collapsed': true },
          h('span', { className: 'ucu-req-bar-text' }, label),
          h('button', {
            type: 'button',
            className: 'ucu-req-btn',
            'data-ucu-expand': true,
            onClick: () => runtime.setCollapsed(false),
          }, runtime.t('ui.show'))))
      }
      const Overlay = () => h(UcuSurface, {})
      const UcuSettings = (props) => {
        const tt = runtime.t
        const appState = useStoreState()
        const [pref, setPref] = React.useState({
          value: null, loading: true, saving: false, error: null, note: null,
        })
        const aliveRef = React.useRef(true)
        React.useEffect(() => () => { aliveRef.current = false }, [])

        const loadPreferences = async () => {
          setPref((prev) => ({ ...prev, loading: true, error: null }))
          const result = await runtime.getPreferences()
          if (!aliveRef.current) return
          if (result && result.ok === true && result.value
            && typeof result.value.onlyDshRequests === 'boolean') {
            setPref((prev) => ({
              ...prev,
              loading: false,
              value: result.value.onlyDshRequests,
              error: null,
            }))
          } else {
            setPref((prev) => ({ ...prev, loading: false, error: 'loadFailed' }))
          }
        }

        React.useEffect(() => {
          // The preference RPC only depends on the Host stream, not on the
          // UCU child connection: settings must stay usable while UCU is
          // missing or reconnecting.
          if (appState.hostInstanceId === null) return undefined
          let cancelled = false
          void (async () => {
            if (cancelled) return
            await loadPreferences()
          })()
          return () => { cancelled = true }
        }, [appState.hostInstanceId])

        const togglePreference = async (next) => {
          if (pref.saving || pref.value === null) return
          setPref((prev) => ({ ...prev, saving: true, error: null, note: null }))
          const result = await runtime.setOnlyDshRequests(next)
          if (!aliveRef.current) return
          if (result && result.ok === true && result.value && result.value.accepted === true
            && typeof result.value.onlyDshRequests === 'boolean') {
            if (result.value.onlyDshRequests === true) {
              setState((prev) => (prev.notices.length === 0 ? prev : { ...prev, notices: [] }))
            }
            setPref((prev) => ({
              ...prev,
              saving: false,
              value: result.value.onlyDshRequests,
              note: result.value.persisted === true ? 'saved' : 'persistedHint',
              error: null,
            }))
          } else {
            setPref((prev) => ({ ...prev, saving: false, error: 'saveFailed' }))
          }
        }

        const stateText = pref.value === true
          ? tt('settings.on')
          : pref.value === false ? tt('settings.off') : tt('settings.unknown')
        if (props && props.view === 'summary') {
          return h('span', null, tt('settings.summary', { state: stateText }))
        }

        const message = pref.note === 'saved'
          ? h('div', {
              className: 'ucu-set-msg ucu-set-msg-ok',
              role: 'status',
              'data-ucu-settings-note': 'saved',
            }, tt('settings.saved'))
          : pref.note === 'persistedHint'
            ? h('div', {
                className: 'ucu-set-msg ucu-set-msg-ok',
                role: 'status',
                'data-ucu-settings-note': 'runtime',
              }, tt('settings.persistedHint'))
            : null
        const errorNode = pref.error !== null
          ? h('div', {
              className: 'ucu-set-msg ucu-set-msg-error',
              role: 'alert',
              'data-ucu-settings-error': true,
            },
            tt(pref.error === 'loadFailed' ? 'settings.loadFailed' : 'settings.saveFailed'),
            h('button', {
              type: 'button',
              className: 'ucu-req-btn',
              'data-ucu-settings-retry': true,
              onClick: () => { void loadPreferences() },
            }, tt('settings.retry')))
          : null

        return h('div', { className: 'ucu-set', 'data-ucu-settings': true },
          h('style', null, SETTINGS_CSS),
          h('div', { className: 'ucu-set-title' }, tt('settings.title')),
          h('p', { className: 'ucu-set-desc' }, tt('settings.description')),
          h('label', { className: 'ucu-set-row', htmlFor: 'ucu-only-dsh-setting' },
            h('input', {
              id: 'ucu-only-dsh-setting',
              type: 'checkbox',
              checked: pref.value === true,
              disabled: pref.value === null || pref.saving,
              'data-ucu-setting-only-dsh': true,
              onChange: (event) => {
                const next = event?.target?.checked === true
                if (next !== (pref.value === true)) void togglePreference(next)
              },
            }),
            h('span', null, pref.saving ? tt('settings.saving') : tt('settings.toggle'))),
          message,
          errorNode,
          h('p', { className: 'ucu-set-note' }, tt('settings.safety')))
      }

      const slots = ctx.get?.('slots') ?? ctx.slots
      if (slots?.inject && slots?.register) {
        slots.inject('conversation.input.dock', () => slots.register({
          name: 'conversation.input.dock',
          id: 'ucu-requests',
          order: 20,
        }, Dock))
        slots.inject('shell.overlay', () => slots.register({
          name: 'shell.overlay',
          id: 'ucu-requests',
          order: 20,
        }, Overlay))
        slots.inject('conversation.composer', () => {
          const dispose = slots.register({
            name: 'conversation.composer',
            priority: 9,
            select: ({ pendingInteraction }) => pendingInteraction && pendingInteraction.kind === 'ucu-request'
              ? pendingInteraction
              : null,
          }, UcuComposer)
          runtime.setComposerReady(true)
          return () => {
            runtime.setComposerReady(false)
            if (typeof dispose === 'function') dispose()
          }
        })
        slots.inject('plugins.row.config', () => slots.register({
          name: 'plugins.row.config',
          key: 'dsh-ucu-requests#ucu-requests',
        }, UcuSettings))
      }

      try {
        unsubLocale = typeof localeService?.subscribe === 'function'
          ? localeService.subscribe(() => {
              const nextLocale = readLocale()
              setState((prev) => (prev.locale === nextLocale ? prev : { ...prev, locale: nextLocale }))
            })
          : null
      } catch {}
      if (typeof ctx.on === 'function') {
        try {
          offLocale = ctx.on('locale/change', () => {
            const nextLocale = readLocale()
            setState((prev) => (prev.locale === nextLocale ? prev : { ...prev, locale: nextLocale }))
          })
        } catch {}
      }

      const remote = ctx.get?.('remote') ?? ctx.remote
      if (remote === undefined || typeof remote.$mount !== 'function') {
        setState((prev) => ({ ...prev, connection: 'unavailable', lastErrorCode: 'rpc_unavailable' }))
        return
      }
      try {
        disposeContribution = await remote.$mount(contribution)
      } catch {
        setState((prev) => ({ ...prev, connection: 'unavailable', lastErrorCode: 'rpc_mount_failed' }))
        return
      }
      if (disposed) {
        try {
          disposeContribution?.()
        } catch {}
        return
      }
      service = ctx.get?.('remote:ucuRequests') ?? remote.ucuRequests
      if (service === undefined || typeof service.watch !== 'function') {
        setState((prev) => ({ ...prev, connection: 'unavailable', lastErrorCode: 'rpc_unavailable' }))
        return
      }

      void (async () => {
        while (!disposed) {
          const controller = new AbortController()
          abortController = controller
          try {
            const handle = service.watch(controller.signal)
            for await (const frame of handle) {
              if (disposed) break
              applyWatchFrame(frame, setState, notifyReconnected)
            }
          } catch {
            if (!disposed) {
              setState((prev) => ({ ...prev, connection: 'reconnecting', lastErrorCode: null, statusNotice: null }))
            }
          }
          if (disposed) break
          setState((prev) => ({ ...prev, connection: 'reconnecting', lastErrorCode: null, statusNotice: null }))
          await new Promise((resolve) => {
            retryResolve = resolve
            retryTimer = setTimeout(() => {
              retryTimer = null
              retryResolve = null
              resolve()
            }, 1000)
          })
        }
      })()
    }

    return {
      inject: ['remote', 'slots', 'uiSession', 'uiWorkspace'],
      apply,
      __test: { ownerSessionOf, sortRequests },
    }
  },
})
