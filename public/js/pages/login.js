import { api } from '../api.js';
import {
  esc, icon, avatar, toast, setButtonLoading, relativeFuture, dateText, notice,
} from '../ui.js';

const TABS = [
  { key: 'qr', label: '扫码登录', icon: 'qr' },
  { key: 'phone', label: '手机号', icon: 'phone' },
  { key: 'token', label: 'Token', icon: 'key' },
];

function loginArt() {
  return `<div class="login-art rise">
    <div class="eyebrow login-art__badge"><span class="live-dot"></span> SECURE SESSION · LOCAL PROXY</div>
    <h1>登录之后，<br><span class="grad-text">数据开始呼吸</span>。</h1>
    <p>使用微信扫码、手机号验证码或已有 Token 登录。凭证只会写入本机 Node 服务的 HttpOnly 会话，浏览器脚本无法读取，也不会被上传到任何第三方。</p>
    <div class="login-points">
      <div class="login-point"><span class="login-point__icon">${icon('shield')}</span>Token 服务端保管，前端零接触</div>
      <div class="login-point"><span class="login-point__icon">${icon('zap')}</span>登录后自动解锁全部个人功能</div>
      <div class="login-point"><span class="login-point__icon">${icon('refresh')}</span>支持 refresh_token 自动续期</div>
    </div>
  </div>`;
}

function sessionCard(session) {
  const user = session.user || {};
  return `<div class="login-card rise">
    <div class="login-card__head">
      <div class="row row--between">
        <div>
          <div class="login-card__title">已连接</div>
          <div class="login-card__sub">当前浏览器持有一个有效的舞立方会话</div>
        </div>
        ${badgeSafe('在线', 'lime', 'wifi')}
      </div>
    </div>
    <div class="login-body">
      <div class="session-panel">
        <div class="session-user">
          ${avatar(user.avatar, user.name, 'lg', 'avatar--ring')}
          <div>
            <div class="session-name">${esc(user.name || '舞立方玩家')}</div>
            <div class="session-sub">UID ${esc(user.id || '—')} ${user.teamName ? `· ${esc(user.teamName)}` : ''}</div>
            <div class="row" style="margin-top:5px;gap:5px">
              ${user.vip ? badgeSafe('VIP', 'amber', 'star') : ''}
              ${user.gameLevName ? badgeSafe(user.gameLevName, 'violet', 'medal') : ''}
            </div>
          </div>
        </div>
        <dl class="session-meta">
          <div><dt>会话到期</dt><dd>${esc(relativeFuture(session.expiresAt))}</dd></div>
          <div><dt>Token 到期</dt><dd>${esc(relativeFuture(session.tokenExpiresAt))}</dd></div>
          <div><dt>登录时间</dt><dd>${esc(dateText(session.createdAt, true))}</dd></div>
          <div><dt>刷新令牌</dt><dd>${session.hasRefreshToken ? '可用' : '无'}</dd></div>
        </dl>
        <div class="row" style="gap:8px">
          <a class="btn btn--primary" href="#/player" data-nav="player" style="flex:1">${icon('user')}打开我的档案</a>
          <button class="btn btn--soft" data-action="login-refresh">${icon('refresh')}续期</button>
        </div>
        <button class="btn btn--ghost btn--block" data-action="login-logout">${icon('logout')}退出登录 / 切换账号</button>
        ${notice('退出后服务端会立即销毁会话。若在公共设备使用，请务必退出。', '', 'shield')}
      </div>
    </div>
  </div>`;
}

function badgeSafe(text, tone, iconName) {
  return `<span class="badge ${tone ? `badge--${tone}` : ''}">${icon(iconName)}${esc(text)}</span>`;
}

function tabsHtml(active) {
  return `<div class="login-tabs">${TABS.map((t) => `<button class="login-tab ${active === t.key ? 'active' : ''}" data-tab="${t.key}">${icon(t.icon)}${esc(t.label)}</button>`).join('')}</div>`;
}

function qrBody() {
  return `<div class="qr-stage">
    <div class="qr-frame" id="qrFrame">
      <div class="qr-placeholder" id="qrPlaceholder">${icon('qr')}<span>正在生成登录二维码…</span></div>
      <img id="qrImage" alt="微信登录二维码" style="display:none" referrerpolicy="no-referrer">
    </div>
    <div class="qr-status" id="qrStatus">正在连接官方登录服务</div>
    <div class="qr-countdown" id="qrCountdown"></div>
    <div class="qr-progress"><span id="qrProgress" style="width:0%"></span></div>
    <button class="btn btn--primary btn--block" data-action="qr-refresh" style="margin-top:4px">${icon('refresh')}刷新二维码</button>
    ${notice('使用微信扫一扫，在手机上确认登录。二维码有效期约 5 分钟。', '', 'info')}
  </div>`;
}

function phoneBody() {
  return `<form class="stack" id="phoneForm" novalidate>
    <div class="field">
      <label class="field__label" for="phoneInput">手机号 <span class="req">*</span></label>
      <input class="input" id="phoneInput" name="phone" inputmode="tel" autocomplete="tel" maxlength="11" placeholder="请输入 11 位手机号">
    </div>
    <div class="field">
      <label class="field__label" for="graphInput">图形验证码 <span class="req">*</span></label>
      <div class="captcha-box">
        <input class="input" id="graphInput" name="graphCode" inputmode="numeric" maxlength="6" placeholder="输入右侧字符">
        <img class="captcha-img" id="captchaImg" alt="点击刷新图形验证码" title="点击刷新" style="display:none">
        <div id="captchaLoading" style="width:110px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:10px;background:#fff;color:#5c697b;font-size:10px">加载中</div>
      </div>
    </div>
    <div class="field">
      <label class="field__label" for="smsInput">短信验证码 <span class="req">*</span></label>
      <div class="input-group">
        <input class="input" id="smsInput" name="code" inputmode="numeric" maxlength="8" placeholder="短信中的数字验证码">
        <button class="btn btn--soft" type="button" data-action="sms-send" style="flex:none">获取验证码</button>
      </div>
      <div class="field__hint" id="phoneHint">先填写手机号并获取图形验证码</div>
    </div>
    <button class="btn btn--primary btn--block" type="submit" data-action="phone-submit">${icon('phone')}登录</button>
    ${notice('登录需要图形验证码与短信验证码。开发环境可能直接返回验证码，正式环境请查看手机短信。', '', 'info')}
  </form>`;
}

function tokenBody() {
  return `<form class="stack" id="tokenForm" novalidate>
    <div class="field">
      <label class="field__label" for="tokenInput">访问 Token <span class="req">*</span></label>
      <textarea class="textarea" id="tokenInput" name="token" rows="4" placeholder="粘贴 access_token，不要包含 Bearer 前缀" spellcheck="false" style="font-family:var(--mono);font-size:11px"></textarea>
      <div class="field__hint">Token 会通过本地服务验证后写入 HttpOnly 会话，不会保存在 localStorage。</div>
    </div>
    <div class="field">
      <label class="field__label" for="tokenUserId">玩家 ID <span class="faint">（可选，验证失败时填写）</span></label>
      <input class="input" id="tokenUserId" name="userId" inputmode="numeric" placeholder="例如 468251" autocomplete="off">
    </div>
    <button class="btn btn--primary btn--block" type="submit" data-action="token-submit">${icon('key')}验证并登录</button>
    ${notice('如果你是从旧版工具复制的 Token，可能还需要填写对应玩家 ID 才能完成验证。', '', 'info')}
  </form>`;
}

function bodyFor(tab) {
  if (tab === 'phone') return phoneBody();
  if (tab === 'token') return tokenBody();
  return qrBody();
}

function safeNext(raw) {
  if (!raw) return '';
  const value = decodeURIComponent(raw);
  const route = value.replace(/^#?\/?/, '').split(/[?/]/)[0];
  return ['player', 'home', 'charts', 'rankings', 'shop', 'machines', 'community', 'team', 'maker'].includes(route) ? value : '';
}

export async function render(view, ctx) {
  let session = ctx.session();
  let tab = ctx.params.get('tab') || 'qr';
  let timers = [];
  let pollBusy = false;

  const stopTimers = () => {
    timers.forEach((t) => clearInterval(t));
    timers = [];
  };
  ctx.setDestroy(stopTimers);

  const finishLogin = async (message = '登录成功') => {
    stopTimers();
    await ctx.refreshSession();
    toast(message, 'success');
    const next = safeNext(ctx.params.get('next'));
    setTimeout(() => ctx.navigate(next || 'player', { replace: true }), 350);
  };

  const renderShellPage = () => {
    session = ctx.session();
    if (session.authenticated) {
      view.innerHTML = `<div class="login-wrap">${loginArt()}${sessionCard(session)}</div>`;
      bindSession();
      return;
    }
    view.innerHTML = `<div class="login-wrap">
      ${loginArt()}
      <div class="login-card rise">
        <div class="login-card__head">
          <div class="login-card__title">连接你的舞立方</div>
          <div class="login-card__sub">选择一种登录方式，所有操作都在本机完成</div>
        </div>
        ${tabsHtml(tab)}
        <div class="login-body" id="loginBody">${bodyFor(tab)}</div>
      </div>
    </div>`;
    bindTabs();
    bindTab(tab);
  };

  const bindTabs = () => {
    view.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopTimers();
        tab = btn.dataset.tab;
        view.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        const body = view.querySelector('#loginBody');
        body.innerHTML = bodyFor(tab);
        bindTab(tab);
      });
    });
  };

  const bindSession = () => {
    view.querySelector('[data-action="login-refresh"]')?.addEventListener('click', async (event) => {
      const btn = event.currentTarget;
      setButtonLoading(btn, true, '续期中');
      try {
        await api.refreshToken();
        await ctx.refreshSession();
        toast('Token 已续期', 'success');
        renderShellPage();
      } catch (err) {
        toast(err.message, 'error');
        setButtonLoading(btn, false);
      }
    });
    view.querySelector('[data-action="login-logout"]')?.addEventListener('click', async () => {
      const { confirmDialog } = await import('../ui.js');
      const ok = await confirmDialog({ title: '退出登录', message: '服务端会话会立即销毁，需要重新登录才能使用个人功能。', confirmText: '退出登录', danger: true });
      if (!ok) return;
      await api.logout();
      await ctx.refreshSession();
      toast('已退出登录', 'success');
      renderShellPage();
    });
  };

  const bindTab = (key) => {
    if (key === 'qr') bindQR();
    if (key === 'phone') bindPhone();
    if (key === 'token') bindToken();
  };

  const bindQR = () => {
    const img = view.querySelector('#qrImage');
    const placeholder = view.querySelector('#qrPlaceholder');
    const status = view.querySelector('#qrStatus');
    const countdown = view.querySelector('#qrCountdown');
    const progress = view.querySelector('#qrProgress');
    const refreshBtn = view.querySelector('[data-action="qr-refresh"]');
    const frame = view.querySelector('#qrFrame');
    let current = null;
    let expireAt = 0;
    let tickTimer = null;
    let pollTimer = null;

    const setStatus = (text, color = '') => {
      if (!status) return;
      status.textContent = text;
      status.style.color = color;
    };

    const stop = () => {
      clearInterval(tickTimer);
      clearInterval(pollTimer);
      tickTimer = null;
      pollTimer = null;
      pollBusy = false;
    };

    const check = async () => {
      if (!current || pollBusy) return;
      if (Date.now() > expireAt) {
        stop();
        setStatus('二维码已过期，请刷新', 'var(--red)');
        if (countdown) countdown.textContent = 'EXPIRED';
        return;
      }
      pollBusy = true;
      try {
        const res = await api.qrStatus(current.id);
        if (!view.isConnected) return;
        if (res.status === 'authorized') {
          stop();
          setStatus('登录成功，正在跳转…', 'var(--lime)');
          if (img) img.style.display = 'none';
          if (placeholder) {
            placeholder.style.display = 'flex';
            placeholder.innerHTML = `${icon('check')}<span style="color:#1f9d55">登录成功</span>`;
          }
          await finishLogin('扫码登录成功');
        } else if (res.status === 'expired') {
          stop();
          setStatus('二维码已过期，请刷新', 'var(--red)');
          if (countdown) countdown.textContent = 'EXPIRED';
        } else if (res.status === 'error') {
          setStatus(res.message || '等待确认中…');
        } else {
          setStatus('等待手机端确认…');
        }
      } catch (err) {
        setStatus(`轮询失败：${err.message}`, 'var(--red)');
      } finally {
        pollBusy = false;
      }
    };

    const start = async () => {
      stop();
      setStatus('正在生成二维码…');
      if (countdown) countdown.textContent = '';
      if (progress) progress.style.width = '0%';
      if (refreshBtn) setButtonLoading(refreshBtn, true, '生成中');
      try {
        const res = await api.qr();
        if (!view.isConnected) return;
        current = res;
        const serverExpire = res.expireTime ? new Date(String(res.expireTime).replace(' ', 'T')).getTime() : Date.now() + 5 * 60 * 1000;
        const serverLeft = Number.isFinite(serverExpire) ? serverExpire - Date.now() : 5 * 60 * 1000;
        // 轮询上限 5 分钟，避免服务端给出的小时级时间导致长时间空转
        const duration = Math.max(60 * 1000, Math.min(serverLeft > 0 ? serverLeft : 5 * 60 * 1000, 5 * 60 * 1000));
        expireAt = Date.now() + duration;
        if (img) {
          img.src = res.qrcodeUrl;
          img.style.display = 'block';
          img.onload = () => { if (placeholder) placeholder.style.display = 'none'; };
        }
        if (placeholder) placeholder.style.display = 'none';
        setStatus('请使用微信扫一扫，并在手机上确认', 'var(--lime)');
        if (refreshBtn) setButtonLoading(refreshBtn, false);
        tickTimer = setInterval(() => {
          const left = expireAt - Date.now();
          if (left <= 0) {
            clearInterval(tickTimer);
            if (countdown) countdown.textContent = '已过期';
            if (progress) progress.style.width = '100%';
            return;
          }
          if (countdown) {
            const total = Math.floor(left / 1000);
            const h = Math.floor(total / 3600);
            const m = Math.floor((total % 3600) / 60);
            const s = total % 60;
            countdown.textContent = h > 0
              ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} 后过期`
              : `${m}:${String(s).padStart(2, '0')} 后过期`;
          }
          if (progress) progress.style.width = `${Math.min(100, Math.max(0, 100 - (left / duration) * 100))}%`;
        }, 1000);
        pollTimer = setInterval(check, 2500);
        timers.push(tickTimer, pollTimer);
      } catch (err) {
        if (!view.isConnected) return;
        setStatus(`二维码生成失败：${err.message}`, 'var(--red)');
        if (placeholder) {
          placeholder.style.display = 'flex';
          placeholder.innerHTML = `${icon('alert')}<span>${esc(err.message)}</span>`;
        }
        if (refreshBtn) setButtonLoading(refreshBtn, false);
      }
    };

    refreshBtn?.addEventListener('click', start);
    frame?.addEventListener('click', () => { if (img?.style.display !== 'block') start(); });
    if (!session.authenticated) setTimeout(start, 300);
    view.addEventListener('click', (event) => {
      if (event.target.closest('[data-tab]')) stop();
    }, { once: true });
    ctx.setDestroy(() => { stop(); });
  };

  const bindPhone = () => {
    const form = view.querySelector('#phoneForm');
    const phoneInput = view.querySelector('#phoneInput');
    const graphInput = view.querySelector('#graphInput');
    const smsInput = view.querySelector('#smsInput');
    const captchaImg = view.querySelector('#captchaImg');
    const captchaLoading = view.querySelector('#captchaLoading');
    const hint = view.querySelector('#phoneHint');
    const smsBtn = view.querySelector('[data-action="sms-send"]');
    const submitBtn = view.querySelector('[data-action="phone-submit"]');
    let countdownTimer = null;
    let seconds = 0;

    const validPhone = () => /^1[3-9]\d{9}$/.test(phoneInput.value.trim());

    const loadCaptcha = async () => {
      if (!validPhone()) {
        hint.textContent = '请先输入正确的 11 位手机号';
        hint.style.color = 'var(--amber)';
        return;
      }
      hint.textContent = '正在加载图形验证码…';
      hint.style.color = '';
      if (captchaLoading) captchaLoading.style.display = 'grid';
      if (captchaImg) captchaImg.style.display = 'none';
      try {
        const res = await api.captcha(phoneInput.value.trim());
        if (!view.isConnected) return;
        if (captchaImg) {
          captchaImg.src = res.image;
          captchaImg.style.display = 'block';
          captchaImg.onload = () => { if (captchaLoading) captchaLoading.style.display = 'none'; };
        }
        hint.textContent = '请输入图片中的字符，然后获取短信验证码';
        hint.style.color = '';
        graphInput.focus();
      } catch (err) {
        if (captchaLoading) captchaLoading.style.display = 'none';
        hint.textContent = err.message;
        hint.style.color = 'var(--red)';
      }
    };

    phoneInput?.addEventListener('blur', () => {
      if (validPhone() && captchaImg?.style.display !== 'block') loadCaptcha();
    });
    phoneInput?.addEventListener('input', () => {
      phoneInput.value = phoneInput.value.replace(/\D/g, '').slice(0, 11);
    });
    captchaImg?.addEventListener('click', loadCaptcha);

    const startCountdown = () => {
      seconds = 60;
      clearInterval(countdownTimer);
      smsBtn.disabled = true;
      smsBtn.textContent = `${seconds}s 后重发`;
      countdownTimer = setInterval(() => {
        seconds -= 1;
        if (seconds <= 0) {
          clearInterval(countdownTimer);
          smsBtn.disabled = false;
          smsBtn.textContent = '获取验证码';
        } else {
          smsBtn.textContent = `${seconds}s 后重发`;
        }
      }, 1000);
      timers.push(countdownTimer);
    };

    smsBtn?.addEventListener('click', async () => {
      if (!validPhone()) { hint.textContent = '手机号格式不正确'; hint.style.color = 'var(--red)'; phoneInput.focus(); return; }
      if (!graphInput.value.trim()) { hint.textContent = '请先填写图形验证码'; hint.style.color = 'var(--red)'; graphInput.focus(); return; }
      setButtonLoading(smsBtn, true, '发送中');
      try {
        const res = await api.sms(phoneInput.value.trim(), graphInput.value.trim());
        if (!view.isConnected) return;
        if (res.code) {
          smsInput.value = res.code;
          hint.textContent = `验证码已获取：${res.code}`;
          hint.style.color = 'var(--lime)';
          toast('短信验证码已自动填入', 'success');
        } else {
          hint.textContent = res.message || '验证码已发送，请查看手机短信';
          hint.style.color = 'var(--lime)';
          toast('验证码已发送', 'success');
        }
        startCountdown();
      } catch (err) {
        hint.textContent = err.message;
        hint.style.color = 'var(--red)';
        toast(err.message, 'error');
      } finally {
        setButtonLoading(smsBtn, false);
        if (seconds > 0) {
          smsBtn.disabled = true;
          smsBtn.textContent = `${seconds}s 后重发`;
        }
      }
    });

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!validPhone()) { hint.textContent = '手机号格式不正确'; hint.style.color = 'var(--red)'; return; }
      if (!/^\d{4,8}$/.test(smsInput.value.trim())) { hint.textContent = '请输入短信验证码'; hint.style.color = 'var(--red)'; smsInput.focus(); return; }
      setButtonLoading(submitBtn, true, '登录中');
      try {
        await api.phoneLogin(phoneInput.value.trim(), smsInput.value.trim());
        await finishLogin('手机号登录成功');
      } catch (err) {
        hint.textContent = err.message;
        hint.style.color = 'var(--red)';
        toast(err.message, 'error');
        setButtonLoading(submitBtn, false);
      }
    });

    ctx.setDestroy(() => { clearInterval(countdownTimer); });
  };

  const bindToken = () => {
    const form = view.querySelector('#tokenForm');
    const tokenInput = view.querySelector('#tokenInput');
    const userIdInput = view.querySelector('#tokenUserId');
    const btn = view.querySelector('[data-action="token-submit"]');
    tokenInput?.focus();
    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const token = tokenInput.value.trim();
      if (token.length < 16) { toast('Token 长度不足，请检查是否复制完整', 'warn'); return; }
      setButtonLoading(btn, true, '验证中');
      try {
        await api.tokenLogin(token, userIdInput.value.trim());
        await finishLogin('Token 验证成功');
      } catch (err) {
        toast(err.message, 'error', 5000);
        setButtonLoading(btn, false);
      }
    });
  };

  renderShellPage();
  return () => stopTimers();
}
