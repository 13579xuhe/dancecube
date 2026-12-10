import { api } from '../api.js';
import {
  esc, icon, num, toast, pageHead, emptyState, errorState, loadingBlock,
  avatar, confirmDialog, dateText, badge, sectionHead,
} from '../ui.js';

const ADMIN_ID = '4124904';

const MUTE_UNITS = [
  { value: 'seconds', label: '秒' },
  { value: 'minutes', label: '分钟' },
  { value: 'hours', label: '小时' },
  { value: 'days', label: '天' },
  { value: 'weeks', label: '周' },
  { value: 'months', label: '月' },
  { value: 'quarters', label: '季' },
  { value: 'years', label: '年' },
  { value: 'permanent', label: '永久' },
  { value: 'unmute', label: '解除禁言' },
];

const SYSTEM_TYPES = [
  { value: 'warning', label: '警告（橙色）', text: '警告', tone: 'amber', icon: 'alert' },
  { value: 'notice', label: '通知（绿色）', text: '通知', tone: 'green', icon: 'info' },
  { value: 'punishment', label: '处罚（红色）', text: '处罚', tone: 'red', icon: 'lock' },
];

const UNIT_LABELS = Object.fromEntries(MUTE_UNITS.map((unit) => [unit.value, unit.label]));

export async function render(view, ctx) {
  const session = ctx.session();
  const isAdmin = String(session.user?.id || '') === ADMIN_ID;
  if (!isAdmin) {
    view.innerHTML = pageHead({ kicker: 'ADMIN', title: '管理后台' }) + emptyState('没有访问权限', '该页面仅限指定管理员使用。', '', 'lock');
    return () => {};
  }

  let messages = [];
  let mutes = {};
  let bannedWords = [];
  let messageQuery = '';

  view.innerHTML = `${pageHead({
    kicker: 'ADMIN CONSOLE',
    title: '管理后台',
    desc: '管理世界频道消息、系统公告与用户禁言。',
    actions: `<button class="btn btn--soft btn--sm" data-action="admin-refresh">${icon('refresh')}刷新</button>`,
  })}
  <div id="adminRoot"><div class="loading-block"><div class="skeleton" style="height:180px;border-radius:20px"></div></div></div>`;
  const root = view.querySelector('#adminRoot');

  const formatUntil = (until) => {
    if (Number(until) === 0) return '永久';
    return dateText(Number(until), true);
  };

  const systemMeta = (type) => SYSTEM_TYPES.find((item) => item.value === type) || SYSTEM_TYPES[1];
  const systemBadge = (type) => {
    const meta = systemMeta(type);
    return badge(meta.text, meta.tone, meta.icon);
  };

  const load = async () => {
    root.innerHTML = loadingBlock('正在读取世界频道数据');
    try {
      const [messageData, muteData, wordData] = await Promise.all([
        api.worldMessages(),
        api.adminMutes(),
        api.adminBannedWords(),
      ]);
      messages = Array.isArray(messageData.messages) ? messageData.messages : [];
      mutes = muteData.mutes || {};
      bannedWords = Array.isArray(wordData.words) ? wordData.words : [];
      renderPage();
    } catch (err) {
      root.innerHTML = errorState(err.message);
    }
  };

  const muteLabel = (item) => {
    if (Number(item.until) === 0) return '永久禁言';
    const detail = item.unit && item.amount ? `（${item.amount} ${UNIT_LABELS[item.unit] || item.unit}）` : '';
    return `禁言至 ${formatUntil(item.until)}${detail}`;
  };

  const renderPage = () => {
    const mutedIds = Object.keys(mutes);
    const systemCount = messages.filter((item) => item.system).length;
    root.innerHTML = `<div class="section-grid grid-3" style="margin-bottom:14px">
      <div class="stat-card"><span class="stat-card__label">世界频道消息</span><span class="stat-card__num">${num(messages.length)}</span><span class="stat-card__foot">最近 30 天</span></div>
      <div class="stat-card"><span class="stat-card__label">系统消息</span><span class="stat-card__num">${num(systemCount)}</span><span class="stat-card__foot">警告 / 通知 / 处罚</span></div>
      <div class="stat-card"><span class="stat-card__label">当前禁言</span><span class="stat-card__num">${num(mutedIds.length)}</span><span class="stat-card__foot">名用户</span></div>
    </div>

    <div class="card card--pad" style="margin-bottom:16px">
      ${sectionHead('违规词检测', '命中后自动撤回消息，并发送警告系统消息', `<span class="badge badge--cyan">${num(bannedWords.length)} 个词</span>`, 'alert')}
      <textarea class="textarea" id="adminBannedWords" rows="5" placeholder="每行一个违规词，例如：加微信">${esc(bannedWords.join('\n'))}</textarea>
      <div class="row row--between" style="margin-top:8px;gap:8px">
        <div class="fs-11 faint">支持换行或逗号分隔；留空保存表示关闭检测。</div>
        <button class="btn btn--primary btn--sm" data-action="admin-save-words">${icon('check')}保存违规词</button>
      </div>
    </div>

    <div class="card card--pad" style="margin-bottom:16px">
      ${sectionHead('发送系统消息', '以系统身份居中显示，不显示头像和名称', '', 'message')}
      <div class="admin-system-row">
        <select class="select" id="adminSystemType">${SYSTEM_TYPES.map((item) => `<option value="${item.value}">${item.label}</option>`).join('')}</select>
        <input class="input" id="adminSystemText" maxlength="500" placeholder="输入系统消息，例如：请文明发言，共同维护频道秩序">
        <button class="btn btn--primary btn--sm" data-action="admin-system-send">${icon('send')}发送</button>
      </div>
      <div class="fs-11 faint" style="margin-top:7px">颜色：警告 橙 · 通知 绿 · 处罚 红；发送后会实时出现在世界频道。</div>
    </div>

    <div class="card card--pad" style="margin-bottom:16px">
      ${sectionHead('用户禁言', '自定义时长，支持秒 / 分钟 / 小时 / 天 / 周 / 月 / 季 / 年 / 永久', '', 'lock')}
      <div class="admin-mute-row">
        <input class="input" id="adminMuteId" inputmode="numeric" placeholder="舞立方 ID">
        <input class="input" id="adminMuteName" placeholder="备注名（可选）">
        <input class="input" id="adminMuteAmount" type="number" min="1" step="1" value="1" placeholder="数量">
        <select class="select" id="adminMuteUnit">${MUTE_UNITS.map((unit) => `<option value="${unit.value}" ${unit.value === 'hours' ? 'selected' : ''}>${unit.label}</option>`).join('')}</select>
        <button class="btn btn--primary btn--sm" data-action="admin-mute">${icon('lock')}执行</button>
      </div>
      <div class="fs-11 faint" style="margin-top:7px">选择「解除禁言」可直接解除；选择「永久」时无需填写数量。</div>
      <div class="admin-mute-list">
        ${mutedIds.length ? mutedIds.map((id) => `<div class="admin-mute-item">
          <div><b class="mono">${esc(id)}</b><span class="fs-11 muted">${esc(mutes[id].name || '')} · ${esc(muteLabel(mutes[id]))}</span></div>
          <button class="btn btn--xs btn--soft" data-action="admin-unmute" data-id="${esc(id)}">解除</button>
        </div>`).join('') : '<div class="fs-11 faint">当前没有被禁言的用户</div>'}
      </div>
    </div>

    <div class="card card--pad">
      ${sectionHead('世界频道消息', '删除违规消息、对发送者禁言；系统消息可直接删除', '', 'globe')}
      <div class="admin-message-toolbar">
        <div class="search-field">
          ${icon('search')}
          <input class="input" id="adminMessageSearch" type="search" placeholder="搜索消息内容，定位到对应消息" value="${esc(messageQuery)}" autocomplete="off">
        </div>
        <span class="fs-11 faint" id="adminMessageCount"></span>
      </div>
      <div class="admin-message-list" id="adminMessageList"></div>
    </div>`;

    const unitSelect = root.querySelector('#adminMuteUnit');
    const amountInput = root.querySelector('#adminMuteAmount');
    const messageList = root.querySelector('#adminMessageList');
    const messageCount = root.querySelector('#adminMessageCount');

    const highlightText = (value) => {
      const raw = String(value || '');
      const needle = messageQuery.trim();
      if (!needle) return esc(raw).replace(/\n/g, '<br>');
      const lower = raw.toLowerCase();
      const query = needle.toLowerCase();
      let cursor = 0;
      let html = '';
      while (cursor <= raw.length) {
        const index = lower.indexOf(query, cursor);
        if (index < 0) {
          html += esc(raw.slice(cursor));
          break;
        }
        html += esc(raw.slice(cursor, index));
        html += `<mark class="admin-search-hit">${esc(raw.slice(index, index + query.length))}</mark>`;
        cursor = index + query.length;
      }
      return html.replace(/\n/g, '<br>');
    };

    const messageHtml = (item) => {
      if (item.system) {
        return `<div class="admin-message admin-message--system">
          <div class="admin-message__body">
            <div class="admin-message__meta">${systemBadge(item.systemType)}<span>${esc(dateText(item.createdAt, true))}</span></div>
            <div class="admin-message__text">${highlightText(item.content)}</div>
          </div>
          <div class="admin-message__actions">
            <button class="btn btn--xs btn--danger" data-action="admin-delete" data-id="${esc(item.id)}">${icon('trash')}删除</button>
          </div>
        </div>`;
      }
      return `<div class="admin-message">
        ${avatar(item.avatar, item.name, 'sm')}
        <div class="admin-message__body">
          <div class="admin-message__meta"><b>${esc(item.name || '玩家')}</b><span class="mono">UID ${esc(item.userId || '—')}</span><span>${esc(dateText(item.createdAt, true))}</span>${item.recalled ? badge(item.moderation?.reason === 'banned_word' ? '违规自动撤回' : '已撤回', 'red', 'alert') : ''}</div>
          ${item.recalled
            ? `<div class="admin-message__text faint">${item.moderation?.reason === 'banned_word' ? '消息包含违规词，已被系统自动撤回' : '消息已撤回'}</div>`
            : `${item.content ? `<div class="admin-message__text">${highlightText(item.content)}</div>` : ''}
              ${item.imageUrl ? `<img class="admin-message__img" src="${esc(item.imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}`}
        </div>
        <div class="admin-message__actions">
          <button class="btn btn--xs btn--danger" data-action="admin-delete" data-id="${esc(item.id)}">${icon('trash')}删除</button>
          <button class="btn btn--xs btn--soft" data-action="admin-mute-user" data-id="${esc(item.userId || '')}" data-name="${esc(item.name || '')}">${icon('lock')}禁言</button>
        </div>
      </div>`;
    };

    const bindMessageActions = () => {
      messageList?.querySelectorAll('[data-action="admin-delete"]').forEach((btn) => btn.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '删除世界频道消息', message: '删除后无法恢复，确认删除？', confirmText: '删除', danger: true });
        if (!ok) return;
        try {
          await api.deleteWorldMessage(btn.dataset.id);
          toast('消息已删除', 'success');
          await load();
        } catch (err) { toast(err.message, 'error'); }
      }));
      messageList?.querySelectorAll('[data-action="admin-mute-user"]').forEach((btn) => btn.addEventListener('click', () => {
        const idInput = root.querySelector('#adminMuteId');
        const nameInput = root.querySelector('#adminMuteName');
        if (idInput) idInput.value = btn.dataset.id || '';
        if (nameInput) nameInput.value = btn.dataset.name || '';
        idInput?.focus();
        toast('已填入用户 ID，选择时长后执行', 'info');
      }));
    };

    const renderMessageList = () => {
      if (!messageList) return;
      const needle = messageQuery.trim().toLowerCase();
      const list = [...messages].reverse().filter((item) => !needle || String(item.content || '').toLowerCase().includes(needle));
      if (messageCount) messageCount.textContent = needle ? `找到 ${list.length} / 共 ${messages.length} 条` : `共 ${messages.length} 条`;
      if (!list.length) {
        messageList.innerHTML = emptyState(
          needle ? `没有找到包含“${messageQuery}”的消息` : '世界频道还没有消息',
          needle ? '换个关键词试试。' : '',
          '',
          needle ? 'search' : 'globe',
        );
        return;
      }
      messageList.innerHTML = list.map(messageHtml).join('');
      bindMessageActions();
      if (needle) {
        requestAnimationFrame(() => {
          messageList.querySelector('.admin-search-hit')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
      }
    };

    const searchInput = root.querySelector('#adminMessageSearch');
    if (searchInput) {
      let searchTimer = null;
      const applySearch = () => {
        messageQuery = searchInput.value.trim();
        renderMessageList();
      };
      searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applySearch, 150);
      });
      searchInput.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        clearTimeout(searchTimer);
        applySearch();
      });
    }
    renderMessageList();
    const syncDurationInputs = () => {
      if (!unitSelect || !amountInput) return;
      const noAmount = unitSelect.value === 'permanent' || unitSelect.value === 'unmute';
      amountInput.disabled = noAmount;
      if (noAmount) amountInput.value = '';
      else if (!amountInput.value) amountInput.value = '1';
    };
    unitSelect?.addEventListener('change', syncDurationInputs);
    syncDurationInputs();

    root.querySelector('[data-action="admin-mute"]')?.addEventListener('click', async () => {
      const userId = root.querySelector('#adminMuteId')?.value.trim() || '';
      const name = root.querySelector('#adminMuteName')?.value.trim() || '';
      const unit = unitSelect?.value || 'hours';
      const amount = Number(amountInput?.value);
      if (!/^\d{3,}$/.test(userId)) { toast('请输入正确的玩家 ID', 'warn'); return; }
      if (!['permanent', 'unmute'].includes(unit) && (!Number.isFinite(amount) || amount <= 0)) {
        toast('禁言时长必须大于 0', 'warn');
        return;
      }
      try {
        await api.muteWorldUser(userId, {
          unit,
          amount: ['permanent', 'unmute'].includes(unit) ? undefined : amount,
        }, name);
        toast(unit === 'unmute' ? '已解除禁言' : '已设置禁言', 'success');
        await load();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelector('[data-action="admin-save-words"]')?.addEventListener('click', async () => {
      const input = root.querySelector('#adminBannedWords');
      const words = String(input?.value || '')
        .split(/[\n,，;；]+/)
        .map((word) => word.trim())
        .filter(Boolean);
      try {
        await api.saveBannedWords(words);
        toast('违规词已保存', 'success');
        await load();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelector('[data-action="admin-system-send"]')?.addEventListener('click', async () => {
      const type = root.querySelector('#adminSystemType')?.value || 'notice';
      const input = root.querySelector('#adminSystemText');
      const content = input?.value.trim() || '';
      if (!content) { toast('请输入系统消息内容', 'warn'); return; }
      try {
        await api.sendWorldSystemMessage(type, content);
        if (input) input.value = '';
        toast('系统消息已发送', 'success');
        await load();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelectorAll('[data-action="admin-unmute"]').forEach((btn) => btn.addEventListener('click', async () => {
      try {
        await api.muteWorldUser(btn.dataset.id, { unit: 'unmute' });
        toast('已解除禁言', 'success');
        await load();
      } catch (err) { toast(err.message, 'error'); }
    }));
  };

  view.querySelector('[data-action="admin-refresh"]')?.addEventListener('click', load);
  await load();
  return () => {};
}
