import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, emptyState, errorState, loadingBlock,
  avatar, openModal, confirmDialog, setButtonLoading, notice, jsonView, dateText,
  relativeTime, sectionHead,
} from '../ui.js';
import {
  followButtonHtml, dmButtonHtml, bindSocialButtons, applyFollowStates,
} from '../social.js';

const TOPIC_TYPES = [
  { value: '', label: '全部类型' }, { value: 1, label: '公告' }, { value: 2, label: '日常' },
  { value: 3, label: '攻略' }, { value: 4, label: '成绩' }, { value: 5, label: '招新' },
];

const SORTS = [
  { value: 0, label: '推荐' }, { value: 1, label: '最新发布' }, { value: 2, label: '点赞最多' },
];

function htmlText(html) {
  const source = String(html || '').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n');
  try {
    return new DOMParser().parseFromString(source, 'text/html').body.textContent.replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return source.replace(/<[^>]+>/g, '').trim();
  }
}

function contentImages(html) {
  const source = String(html || '');
  const result = [];
  const re = /<img[^>]+src=["']([^"']+)["']/gi;
  let match;
  while ((match = re.exec(source))) {
    const url = match[1];
    if (/^(https?:\/\/|\/uploads\/)/i.test(url) && !result.includes(url)) result.push(url);
  }
  return result;
}

function topicCard(item, session) {
  const own = String(item.UserID) === String(session.user?.id);
  const photos = Array.isArray(item.PhotoList) ? item.PhotoList.filter((p) => p.Url) : [];
  const inlinePhotos = contentImages(item.Content).filter((url) => !photos.some((p) => p.Url === url));
  const allPhotos = photos.concat(inlinePhotos.map((Url) => ({ Url, Thumbnail: Url })));
  return `<article class="post-card post-card--feed" data-topic-open="${esc(item.TopicID)}" data-topic="${esc(item.TopicID)}">
    <div class="post-card__head">
      ${avatar(item.HeadimgURL, item.UserName, 'sm')}
      <div style="min-width:0;flex:1">
        <div class="post-card__name">${esc(item.UserName || '玩家')} ${item.IsTop ? badge('置顶', 'lime', 'pin') : ''}</div>
        <div class="post-card__time">${esc(item.AddTimeText || dateText(item.AddTime, true))} · ${num(item.VisitCount)} 次浏览</div>
      </div>
      ${own ? `<button class="icon-btn" data-action="topic-delete" data-id="${esc(item.TopicID)}" title="删除帖子" style="width:30px;height:30px">${icon('trash', '', 14)}</button>` : ''}
    </div>
    <div class="post-card__content">${esc(htmlText(item.Content)).replace(/\n/g, '<br>')}</div>
    ${allPhotos.length ? `<div class="snapshot-grid" style="margin-top:10px;grid-template-columns:repeat(auto-fill,minmax(120px,1fr))">${allPhotos.slice(0, 4).map((p) => `<img src="${esc(p.Thumbnail || p.Url)}" alt="帖子图片" style="aspect-ratio:1;object-fit:cover;border-radius:10px;border:1px solid var(--line)" loading="lazy" referrerpolicy="no-referrer" data-action="topic-photo" data-url="${esc(p.Url)}">`).join('')}</div>` : ''}
    <div class="post-card__foot">
      <button class="post-action ${item.IsLiked ? 'liked' : ''}" data-action="topic-like" data-id="${esc(item.TopicID)}" data-liked="${item.IsLiked ? '1' : '0'}">${icon('heart')}<span>${num(item.LikeCount)}</span></button>
      <button class="post-action" data-action="topic-reply" data-id="${esc(item.TopicID)}">${icon('message')}<span>${num(item.ReplyCount)}</span></button>
      <span class="post-action">${icon('eye')}<span>${num(item.VisitCount)}</span></span>
      ${item.ReplyForbidden ? badge('禁止回复', 'red', 'lock') : ''}
      <span class="mono fs-11 faint" style="margin-left:auto">#${esc(item.TopicID)}</span>
    </div>
  </article>`;
}

function matchLoose(data) {
  if (Array.isArray(data)) return `<div class="stack">${data.map((row) => `<div class="card card--tight">${Object.entries(row).slice(0, 8).map(([k, v]) => `<div class="kv__row"><span class="kv__key">${esc(k)}</span><span class="kv__val">${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</span></div>`).join('')}</div>`).join('')}</div>`;
  if (data && typeof data === 'object') {
    const list = Array.isArray(data.List) ? data.List : null;
    if (list) return matchLoose(list);
    return `<div class="card card--tight">${jsonView(data)}</div>`;
  }
  return emptyState('暂无记录', '暂时没有数据。', '', 'trophy');
}

export async function render(view, ctx) {
  const session = ctx.session();
  let tab = ['topics', 'world', 'search', 'match', 'dm'].includes(ctx.params.get('tab')) ? ctx.params.get('tab') : 'topics';
  let sort = 0;
  let type = '';
  let page = 1;
  let total = 1;
  let loading = false;
  let worldTimer = null;
  let worldLayoutCleanup = null;
  let worldEventSource = null;
  let dmPeerId = (ctx.params.get('peerId') || '').trim();
  let dmPollTimer = null;
  let dmEventCleanup = null;
  let dmLoadToken = 0;
  let dmMessages = [];
  let dmRelation = null;
  let dmPermission = null;
  const topicCache = new Map();

  const stopDm = () => {
    if (dmPollTimer) clearInterval(dmPollTimer);
    dmPollTimer = null;
    if (dmEventCleanup) {
      try { dmEventCleanup(); } catch { /* ignore */ }
      dmEventCleanup = null;
    }
    dmLoadToken += 1;
  };

  const stopWorldTimer = () => {
    if (worldTimer) clearInterval(worldTimer);
    worldTimer = null;
    if (worldEventSource) {
      worldEventSource.close();
      worldEventSource = null;
    }
    if (worldLayoutCleanup) {
      try { worldLayoutCleanup(); } catch { /* ignore */ }
      worldLayoutCleanup = null;
    }
    stopDm();
    document.documentElement.classList.remove('world-chat-active');
    document.body.classList.remove('world-chat-active');
  };

  view.innerHTML = `<div class="tabs community-tabs" style="margin-bottom:10px">
      <button class="tab ${tab === 'topics' ? 'active' : ''}" data-community-tab="topics">${icon('chat')}话题圈</button>
      <button class="tab ${tab === 'world' ? 'active' : ''}" data-community-tab="world">${icon('globe')}世界频道</button>
      <button class="tab ${tab === 'dm' ? 'active' : ''}" data-community-tab="dm">${icon('message')}私信<span class="tab-badge" data-dm-tab-badge hidden></span></button>
      <button class="tab ${tab === 'search' ? 'active' : ''}" data-community-tab="search">${icon('search')}玩家 / 战队</button>
      <button class="tab ${tab === 'match' ? 'active' : ''}" data-community-tab="match">${icon('trophy')}赛事</button>
    </div>
  <div id="communityPanel"></div>`;

  const panel = view.querySelector('#communityPanel');

  const setTab = (next) => {
    stopWorldTimer();
    tab = next;
    if (next === 'dm') dmPeerId = '';
    view.querySelectorAll('[data-community-tab]').forEach((b) => b.classList.toggle('active', b.dataset.communityTab === next));
    const url = new URL(location.href);
    url.hash = `#/community?tab=${next}`;
    history.replaceState(null, '', url);
    renderTab();
  };
  view.querySelectorAll('[data-community-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.communityTab)));
  view.querySelector('[data-action="topic-compose"]')?.addEventListener('click', () => openComposer(ctx, () => renderTopics()));

  const renderTab = () => {
    if (tab === 'world') renderWorld();
    else if (tab === 'dm') renderDm();
    else if (tab === 'search') renderSearch();
    else if (tab === 'match') renderMatch();
    else renderTopics();
  };

  const renderTopics = async () => {
    panel.innerHTML = `<div class="row row--between" style="margin-bottom:12px;gap:10px;flex-wrap:wrap">
      <div class="tabs">${SORTS.map((s) => `<button class="tab ${sort === s.value ? 'active' : ''}" data-topic-sort="${s.value}">${s.label}</button>`).join('')}</div>
      <div class="row" style="gap:8px">
        <select class="select" id="topicType" style="width:110px;height:32px;font-size:10px">${TOPIC_TYPES.map((t) => `<option value="${t.value}" ${String(type) === String(t.value) ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
        ${session.authenticated ? `<button class="btn btn--primary btn--sm" data-action="topic-compose">${icon('plus')}发帖</button>` : `<a class="btn btn--primary btn--sm" href="#/login" data-nav="login">${icon('key')}登录发帖</a>`}
        <button class="btn btn--soft btn--sm" data-action="topic-refresh">${icon('refresh')}刷新</button>
      </div>
    </div>
    <div id="topicFeed">${loadingBlock('正在加载话题圈')}</div>
    <div id="topicMore" style="text-align:center;margin-top:16px"></div>`;
    panel.querySelectorAll('[data-topic-sort]').forEach((btn) => btn.addEventListener('click', () => {
      sort = Number(btn.dataset.topicSort);
      page = 1;
      renderTopics();
    }));
    panel.querySelector('#topicType')?.addEventListener('change', () => { type = panel.querySelector('#topicType').value; page = 1; loadTopics(true); });
    panel.querySelector('[data-action="topic-refresh"]')?.addEventListener('click', () => loadTopics(true));
    loadTopics(true);
  };

  const loadTopics = async (replace = false) => {
    if (loading) return;
    loading = true;
    const feed = panel.querySelector('#topicFeed');
    const more = panel.querySelector('#topicMore');
    if (!feed) { loading = false; return; }
    if (replace) feed.innerHTML = loadingBlock('正在加载话题圈');
    const query = sort === 2
      ? { page, pagesize: 30, sorttype: 1, ordertype: 1 }
      : { page, pagesize: 15, sorttype: 0, ordertype: 2 };
    if (type !== '') query.topictype = type;
    const res = await api.proxy('api-200763488', query).catch((err) => ({ ok: false, error: err.message }));
    loading = false;
    if (!feed.isConnected) return;
    if (!res.ok) { feed.innerHTML = errorState(res.error || '话题圈数据暂时不可用'); return; }
    let list = Array.isArray(res.data?.List) ? res.data.List : [];
    if (sort === 1) list = [...list].sort((a, b) => String(b.AddTime || '').localeCompare(String(a.AddTime || '')));
    if (sort === 2) list = [...list].sort((a, b) => (Number(b.LikeCount) || 0) - (Number(a.LikeCount) || 0));
    if (replace) topicCache.clear();
    list.forEach((item) => topicCache.set(String(item.TopicID), item));
    total = Math.max(1, Math.ceil((Number(res.data?.RecordCount) || 0) / (query.pagesize || 15)));
    if (replace) feed.innerHTML = list.length ? '' : emptyState('话题圈还没有内容', '发布第一条帖子吧。', session.authenticated ? `<button class="btn btn--primary btn--sm" data-action="topic-compose">${icon('plus')}发布帖子</button>` : `<a class="btn btn--primary btn--sm" href="#/login" data-nav="login">登录</a>`, 'chat');
    if (list.length) {
      const html = list.map((item) => topicCard(item, session)).join('');
      if (replace) feed.innerHTML = `<div class="feed">${html}</div>`;
      else feed.querySelector('.feed')?.insertAdjacentHTML('beforeend', html);
      bindTopics();
    }
    if (more) {
      more.innerHTML = page < total ? `<button class="btn btn--soft" data-action="topic-more">${icon('chevron-down')}加载更多</button>` : `<span class="fs-11 faint">已经到底了 · 共 ${num(res.data?.RecordCount || 0)} 条</span>`;
      more.querySelector('[data-action="topic-more"]')?.addEventListener('click', () => { page += 1; loadTopics(false); });
    }
  };

  const bindTopics = () => {
    panel.querySelectorAll('[data-action="topic-like"]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', async () => {
        if (!ctx.requireLogin('点赞需要先登录')) return;
        const liked = btn.dataset.liked === '1';
        try {
          await api.call('api-200763658', { topicId: btn.dataset.id });
          btn.dataset.liked = liked ? '0' : '1';
          btn.classList.toggle('liked', !liked);
          const span = btn.querySelector('span');
          if (span) span.textContent = num(Math.max(0, Number(span.textContent.replace(/,/g, '')) + (liked ? -1 : 1)));
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    panel.querySelectorAll('[data-action="topic-delete"]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '删除帖子', message: '删除后无法恢复，确认删除这条帖子？', confirmText: '删除', danger: true });
        if (!ok) return;
        try {
          await api.call('api-200764333', { topicId: btn.dataset.id });
          toast('帖子已删除', 'success');
          loadTopics(true);
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    panel.querySelectorAll('[data-action="topic-reply"]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => openReply(btn.dataset.id, ctx, () => loadTopics(true)));
    });
    panel.querySelectorAll('[data-action="topic-photo"]').forEach((el) => {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openModal({ title: '帖子图片', size: 'wide', content: `<img src="${esc(el.dataset.url)}" alt="" style="width:100%;border-radius:10px" referrerpolicy="no-referrer">` });
      });
    });
    panel.querySelectorAll('[data-topic-open]').forEach((card) => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', (event) => {
        if (event.target.closest('button, a, input, textarea')) return;
        const item = topicCache.get(card.dataset.topicOpen);
        if (item) openTopicModal(item, ctx, () => loadTopics(true));
      });
    });
    const compose = panel.querySelector('[data-action="topic-compose"]');
    if (compose && !compose.dataset.bound) {
      compose.dataset.bound = '1';
      compose.addEventListener('click', () => openComposer(ctx, () => loadTopics(true)));
    }
  };

  const renderWorld = () => {
    document.documentElement.classList.remove('world-chat-active');
    document.body.classList.remove('world-chat-active');
    panel.innerHTML = `<div class="world-panel">
      <div class="world-head">
        <div class="world-head__top">
          <div class="world-title-row">
            <div class="section-title" style="font-size:15px">${icon('globe')}舞立方世界频道</div>
            <span class="badge badge--lime">${icon('users')}公开频道</span>
            <button class="world-online" id="worldOnline" type="button" title="查看在线用户"></button>
            <button class="world-settings" id="worldSettings" type="button" title="世界频道设置">${icon('settings')}</button>
          </div>
          <div class="section-sub">所有玩家都可以发言 · 仅保留最近 30 天、最多 10000 条记录</div>
        </div>
      </div>
      <div id="worldChat" class="world-chat">${loadingBlock('正在连接世界频道')}</div>
      <div class="world-footer">
        <div id="worldReplyPreview" class="world-reply-preview" hidden></div>
        <div id="worldUploadStatus" class="fs-11 faint"></div>
        ${session.authenticated ? `<form id="worldForm" class="world-composer">
          <label class="world-image-btn" title="发送图片">${icon('image')}<input type="file" id="worldImage" accept="image/*" hidden></label>
          <input class="input" id="worldText" maxlength="500" placeholder="在世界频道说点什么…" autocomplete="off">
          <button class="btn btn--primary btn--sm" type="submit">${icon('send')}发送</button>
        </form>` : `<div class="world-login">${icon('lock')}登录后即可在世界频道发言 <a class="link-btn" href="#/login" data-nav="login">去登录</a></div>`}
      </div>
    </div>`;

    const chat = panel.querySelector('#worldChat');
    const form = panel.querySelector('#worldForm');
    let worldImageUrl = '';
    let uploading = false;
    let messages = [];
    let onlineUsers = [];
    let replyTarget = null;
    let showNames = localStorage.getItem('ly_world_show_names') === '1';
    let suppressChatClick = false;
    let longPressTimer = null;
    let worldInitialScrollDone = false;
    const panelEl = panel.querySelector('.world-panel');
    const tabsEl = view.querySelector('.tabs');
    const layoutTimers = new Set();
    let layoutRaf = 0;

    /**
     * 把世界频道面板钉在「可视视口」上（而不是布局视口）。
     * 键盘弹出时 WebView 只会缩小 visualViewport，布局视口可能完全不变；
     * 以可视视口高度为准计算面板底边，输入框就始终停在键盘上方。
     */
    const layoutWorldPanel = () => {
      if (!panelEl || !panelEl.isConnected) return;
      const viewport = window.visualViewport;
      const visibleBottom = Math.max(0, Math.round((viewport ? viewport.height : window.innerHeight) - 6));

      // 底部导航只有在可视区域内时才给它让位；被键盘挡住时不再预留空隙
      let navGap = 0;
      const nav = document.querySelector('.bottom-nav');
      if (nav && getComputedStyle(nav).display !== 'none') {
        const navRect = nav.getBoundingClientRect();
        if (navRect.height > 0 && navRect.bottom <= visibleBottom + 8) navGap = Math.round(navRect.height);
      }
      const panelBottom = Math.max(0, visibleBottom - navGap);

      const anchorEl = tabsEl && tabsEl.isConnected ? tabsEl : (panelEl.parentElement || view);
      const anchor = anchorEl.getBoundingClientRect();
      const left = Math.round(anchor.left);
      const width = Math.max(0, Math.round(anchor.width));
      let top = Math.round(anchor.bottom) + 8;
      if (top > panelBottom - 120) top = Math.max(0, panelBottom - 120);
      const height = Math.max(0, Math.min(Math.max(120, panelBottom - top), panelBottom));

      panelEl.style.position = 'fixed';
      panelEl.style.left = `${left}px`;
      panelEl.style.width = `${width}px`;
      panelEl.style.top = `${top}px`;
      panelEl.style.height = `${height}px`;
      panelEl.style.bottom = 'auto';
      panelEl.style.zIndex = '45';
      if (chat) {
        const stickToBottom = !worldInitialScrollDone || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
        if (stickToBottom) chat.scrollTop = chat.scrollHeight;
      }
    };

    const scrollChatToBottom = () => {
      if (!chat || !chat.isConnected) return;
      chat.scrollTop = chat.scrollHeight;
    };

    /**
     * 首次进入世界频道时，面板高度/键盘布局可能分几帧才稳定。
     * 在多帧里重复贴底，保证用户一进来看到的就是最后一条消息。
     */
    const forceInitialScroll = () => {
      if (!chat || worldInitialScrollDone) return;
      worldInitialScrollDone = true;
      scrollChatToBottom();
      requestAnimationFrame(scrollChatToBottom);
      for (const delay of [0, 60, 160, 320, 600, 1000]) {
        const timer = setTimeout(() => {
          layoutTimers.delete(timer);
          scrollChatToBottom();
        }, delay);
        layoutTimers.add(timer);
      }
    };

    const scheduleLayout = () => {
      if (layoutRaf) cancelAnimationFrame(layoutRaf);
      layoutRaf = requestAnimationFrame(() => { layoutRaf = 0; layoutWorldPanel(); });
    };

    // 键盘弹出/收起是分几帧完成的，多补几次布局，避免某些 WebView 上报视口尺寸偏晚
    const settleLayout = () => {
      scheduleLayout();
      for (const delay of [80, 240, 480]) {
        const timer = setTimeout(() => {
          layoutTimers.delete(timer);
          scheduleLayout();
        }, delay);
        layoutTimers.add(timer);
      }
    };

    const onViewportChange = () => settleLayout();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('scroll', onViewportChange);
    panel.addEventListener('focusin', onViewportChange);
    panel.addEventListener('focusout', onViewportChange);
    worldLayoutCleanup = () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('scroll', onViewportChange);
      panel.removeEventListener('focusin', onViewportChange);
      panel.removeEventListener('focusout', onViewportChange);
      for (const timer of layoutTimers) clearTimeout(timer);
      layoutTimers.clear();
      if (layoutRaf) cancelAnimationFrame(layoutRaf);
      layoutRaf = 0;
    };
    scheduleLayout();

    const renderOnline = () => {
      const box = panel.querySelector('#worldOnline');
      if (!box) return;
      const shown = onlineUsers.slice(0, 5);
      box.innerHTML = `<span class="world-online__dot"></span><span class="world-online__count">${onlineUsers.length} 在线</span>
        <span class="world-online__avatars">${shown.map((item) => `<span class="world-online__avatar">${avatar(item.avatar, item.name, 'sm')}</span>`).join('')}</span>
        ${onlineUsers.length > 5 ? `<span class="world-online__more">+${onlineUsers.length - 5}</span>` : ''}`;
      box.onclick = () => {
        openModal({
          title: '世界频道在线用户',
          subtitle: `当前在线 ${onlineUsers.length} 人`,
          size: 'wide',
          content: onlineUsers.length ? `<div class="world-online-list">${onlineUsers.map((item) => `<a class="world-online-user" href="#/player?userId=${encodeURIComponent(item.userId)}" data-nav="player">
            ${avatar(item.avatar, item.name, 'sm')}
            <span><b>${esc(item.name || '玩家')}</b><small>UID ${esc(item.userId)}</small></span>
          </a>`).join('')}</div>` : emptyState('当前没有用户在线', '打开世界频道后会显示在线状态。', '', 'users'),
        });
      };
    };

    const renderReplyPreview = () => {
      const box = panel.querySelector('#worldReplyPreview');
      if (!box) return;
      if (!replyTarget) {
        box.hidden = true;
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      const excerpt = replyTarget.content || (replyTarget.imageUrl ? '[图片]' : '消息');
      box.hidden = false;
      box.style.display = 'flex';
      box.innerHTML = `<span>${icon('message')}引用：${esc(String(excerpt).slice(0, 70))}</span><button type="button" data-action="world-reply-cancel">${icon('x')}</button>`;
      box.querySelector('[data-action="world-reply-cancel"]')?.addEventListener('click', () => {
        replyTarget = null;
        renderReplyPreview();
      });
    };

    panel.querySelector('#worldSettings')?.addEventListener('click', () => {
      const modal = openModal({
        title: '世界频道设置',
        subtitle: '只影响自己的显示',
        content: `<label class="check world-setting-check"><input type="checkbox" id="worldShowNames" ${showNames ? 'checked' : ''}> 在消息中显示用户名</label>`,
        footer: '<button class="btn btn--soft" data-modal-close>关闭</button>',
      });
      modal.body.querySelector('#worldShowNames')?.addEventListener('change', (event) => {
        showNames = event.currentTarget.checked;
        localStorage.setItem('ly_world_show_names', showNames ? '1' : '0');
        renderMessages();
        toast(showNames ? '已显示用户名' : '已隐藏用户名', 'success');
      });
    });

    let worldActionPopover = null;
    let worldActionCleanup = null;

    const closeWorldActions = () => {
      if (worldActionCleanup) worldActionCleanup();
      worldActionCleanup = null;
      worldActionPopover?.remove();
      worldActionPopover = null;
    };

    const showWorldActions = (id, anchor) => {
      if (!session.authenticated) { toast('登录后可操作消息', 'warn'); return; }
      const item = messages.find((message) => String(message.id) === String(id));
      if (!item || !anchor) return;
      closeWorldActions();
      const own = String(item.userId) === String(session.user?.id);
      const canModify = own && !item.recalled && Date.now() - Number(item.createdAt) <= 60 * 1000;
      const popover = document.createElement('div');
      popover.className = 'world-action-popover';
      popover.innerHTML = `<button data-world-action="quote">${icon('message')}<span>引用</span></button>
        ${canModify ? `<button data-world-action="edit">${icon('edit')}<span>编辑</span></button>
        <button class="world-action-danger" data-world-action="recall">${icon('trash')}<span>撤回</span></button>` : ''}`;
      document.body.appendChild(popover);
      worldActionPopover = popover;
      const rect = anchor.getBoundingClientRect();
      const popRect = popover.getBoundingClientRect();
      let left = rect.left + rect.width / 2 - popRect.width / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - popRect.width - 8));
      let top = rect.top - popRect.height - 7;
      if (top < 8) top = rect.bottom + 7;
      popover.style.left = `${left}px`;
      popover.style.top = `${top}px`;

      const onOutside = (event) => {
        if (!popover.contains(event.target)) closeWorldActions();
      };
      const onScroll = () => closeWorldActions();
      const timer = setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
      window.addEventListener('scroll', onScroll, true);
      worldActionCleanup = () => {
        clearTimeout(timer);
        document.removeEventListener('pointerdown', onOutside, true);
        window.removeEventListener('scroll', onScroll, true);
      };

      popover.querySelector('[data-world-action="quote"]')?.addEventListener('click', () => {
        closeWorldActions();
        replyTarget = item;
        renderReplyPreview();
        panel.querySelector('#worldText')?.focus();
      });
      popover.querySelector('[data-world-action="edit"]')?.addEventListener('click', () => {
        closeWorldActions();
        const editModal = openModal({
          title: '重新编辑消息',
          content: `<textarea class="textarea" id="worldEditText" rows="4" maxlength="500">${esc(item.content || '')}</textarea>`,
          footer: '<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-world-edit-save>保存</button>',
        });
        editModal.footer.querySelector('[data-world-edit-save]')?.addEventListener('click', async () => {
          const content = editModal.body.querySelector('#worldEditText')?.value.trim() || '';
          if (!content) { toast('消息不能为空', 'warn'); return; }
          try {
            const res = await fetch('/api/world/messages/edit', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, content }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '编辑失败');
            messages = Array.isArray(data.messages) ? data.messages : messages;
            editModal.close();
            renderMessages();
            if (data.recalled) toast(data.warning?.content || '内容包含违规词，消息已自动撤回并警告', 'warn', 6000);
          } catch (err) { toast(err.message, 'error'); }
        });
      });
      popover.querySelector('[data-world-action="recall"]')?.addEventListener('click', async () => {
        closeWorldActions();
        const ok = await confirmDialog({ title: '撤回消息', message: '撤回后消息内容会被移除，确认撤回？', confirmText: '撤回', danger: true });
        if (!ok) return;
        try {
          const res = await fetch('/api/world/messages/recall', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || '撤回失败');
          messages = Array.isArray(data.messages) ? data.messages : messages;
          renderMessages();
        } catch (err) { toast(err.message, 'error'); }
      });
    };

    const clearLongPress = () => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
    };
    chat?.addEventListener('pointerdown', (event) => {
      if (event.target.closest('a')) return;
      const el = event.target.closest('.world-msg');
      if (!el) return;
      clearLongPress();
      const startX = event.clientX;
      const startY = event.clientY;
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        suppressChatClick = true;
        showWorldActions(el.dataset.worldId, el);
      }, 600);
      const cancelMove = (moveEvent) => {
        if (Math.abs(moveEvent.clientX - startX) > 8 || Math.abs(moveEvent.clientY - startY) > 8) clearLongPress();
      };
      chat.addEventListener('pointermove', cancelMove, { once: true });
    });
    chat?.addEventListener('pointerup', clearLongPress);
    chat?.addEventListener('pointercancel', clearLongPress);
    chat?.addEventListener('contextmenu', (event) => {
      const el = event.target.closest('.world-msg');
      if (!el) return;
      event.preventDefault();
      clearLongPress();
      showWorldActions(el.dataset.worldId, el);
    });

    const renderMessages = () => {
      closeWorldActions();
      if (!chat) return;
      const previousScrollTop = chat.scrollTop;
      const wasAtBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 100;
      const visibleMessages = messages.filter((item) => !item.recalled);
      if (!visibleMessages.length) {
        chat.innerHTML = emptyState('世界频道还没有消息', '发一条消息，和全国玩家打个招呼吧。', '', 'globe');
        return;
      }
      const nearBottom = wasAtBottom;
      const timeLabel = (timestamp) => {
        const date = new Date(Number(timestamp));
        if (Number.isNaN(date.getTime())) return '';
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startOfThatDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
        const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
        if (startOfThatDay === startOfToday) return clock;
        if (startOfThatDay === startOfToday - 86400000) return `昨天 ${clock}`;
        if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日 ${clock}`;
        return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${clock}`;
      };
      chat.innerHTML = visibleMessages.map((item, index) => {
        const own = String(item.userId) === String(session.user?.id);
        const previous = visibleMessages[index - 1];
        const showTime = !previous || Number(item.createdAt) - Number(previous.createdAt) >= 5 * 60 * 1000;
        const quote = item.replyTo;
        const excerpt = quote ? (quote.content || (quote.imageUrl ? '[图片]' : '') || '消息') : '';
        if (item.system) {
          const systemType = ['warning', 'notice', 'punishment'].includes(item.systemType) ? item.systemType : 'notice';
          const systemLabel = { warning: '警告', notice: '通知', punishment: '处罚' }[systemType];
          return `${showTime ? `<div class="world-time">${esc(timeLabel(item.createdAt))}</div>` : ''}<div class="world-system world-system--${systemType}" data-system-type="${systemType}" title="系统${systemLabel}">${esc(item.content || '').replace(/\n/g, '<br>')}</div>`;
        }
        return `${showTime ? `<div class="world-time">${esc(timeLabel(item.createdAt))}</div>` : ''}<div class="world-msg ${own ? 'world-msg--own' : ''}" data-world-id="${esc(item.id)}">
          <a class="world-avatar" href="#/player?userId=${encodeURIComponent(item.userId || '')}" data-nav="player" title="查看资料">${avatar(item.avatar, item.name, 'sm')}</a>
          <div class="world-msg__body">
            ${showNames && !item.recalled ? `<div class="world-msg__meta"><b>${esc(item.name || '玩家')}</b></div>` : ''}
            ${quote ? `<div class="world-quote"><span>${esc(excerpt.slice(0, 80))}</span></div>` : ''}
            ${item.recalled ? `<div class="world-recalled">${icon('refresh')}消息已撤回</div>` : `${item.content ? `<div class="world-msg__text">${esc(item.content).replace(/\n/g, '<br>')}</div>` : ''}
            ${item.imageUrl ? `<img class="world-msg__image" src="${esc(item.imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-world-image="${esc(item.imageUrl)}">` : ''}
            ${item.editedAt ? '<div class="world-edited">已编辑</div>' : ''}`}
          </div>
        </div>`;
      }).join('');
      chat.querySelectorAll('[data-world-image]').forEach((img) => img.addEventListener('click', () => {
        if (suppressChatClick) { suppressChatClick = false; return; }
        openModal({ title: '频道图片', size: 'wide', content: `<img src="${esc(img.dataset.worldImage)}" alt="" style="width:100%;border-radius:10px" referrerpolicy="no-referrer">` });
      }));
      if (nearBottom || !chat.dataset.ready) {
        chat.scrollTop = chat.scrollHeight;
        chat.dataset.ready = '1';
      } else {
        chat.scrollTop = previousScrollTop;
      }
      if (!worldInitialScrollDone) forceInitialScroll();
    };

    const load = async () => {
      if (!view.isConnected) { stopWorldTimer(); return; }
      try {
        const res = await fetch('/api/world/messages', { cache: 'no-store' });
        if (!res.ok) throw new Error('世界频道暂时不可用');
        const data = await res.json();
        const nextMessages = Array.isArray(data.messages) ? data.messages : [];
        const changed = JSON.stringify(nextMessages) !== JSON.stringify(messages);
        messages = nextMessages;
        onlineUsers = Array.isArray(data.online) ? data.online : [];
        if (changed) renderMessages();
        renderOnline();
      } catch {
        if (!chat.querySelector('.world-msg')) chat.innerHTML = errorState('世界频道暂时不可用');
      }
    };

    const uploadImage = (file) => new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/community/upload');
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.upload.onprogress = (event) => {
          if (!event.lengthComputable) return;
          const pct = Math.round(event.loaded / event.total * 100);
          const status = panel.querySelector('#worldUploadStatus');
          if (status) status.textContent = `图片上传中 ${pct}%`;
        };
        xhr.onload = () => {
          try {
            const result = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300 && result.url) {
              worldImageUrl = result.url;
              const status = panel.querySelector('#worldUploadStatus');
              if (status) status.textContent = '图片已上传，点击发送';
            } else {
              toast(result.error || '图片上传失败', 'error');
            }
          } catch { toast('图片上传失败', 'error'); }
          uploading = false;
          resolve();
        };
        xhr.onerror = () => { uploading = false; toast('图片上传失败', 'error'); resolve(); };
        xhr.send(JSON.stringify({ name: file.name, type: file.type, data: reader.result }));
      };
      reader.onerror = () => { uploading = false; resolve(); };
      reader.readAsDataURL(file);
    });

    panel.querySelector('#worldImage')?.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { toast('图片不能超过 8MB', 'warn'); return; }
      uploading = true;
      const status = panel.querySelector('#worldUploadStatus');
      if (status) status.textContent = '准备上传图片…';
      await uploadImage(file);
      event.target.value = '';
    });

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = panel.querySelector('#worldText')?.value.trim() || '';
      if (!text && !worldImageUrl) { toast('请输入内容或选择图片', 'warn'); return; }
      if (uploading) { toast('图片还在上传，请稍候', 'warn'); return; }
      try {
        const res = await fetch('/api/world/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: text, imageUrl: worldImageUrl, replyToId: replyTarget?.id || null }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '发送失败');
        panel.querySelector('#worldText').value = '';
        worldImageUrl = '';
        replyTarget = null;
        renderReplyPreview();
        const status = panel.querySelector('#worldUploadStatus');
        if (status) status.textContent = '';
        messages = Array.isArray(data.messages) ? data.messages : messages;
        onlineUsers = Array.isArray(data.online) ? data.online : onlineUsers;
        renderMessages();
        renderOnline();
        chat.scrollTop = chat.scrollHeight;
        if (data.recalled) toast(data.warning?.content || '消息包含违规词，已自动撤回并警告', 'warn', 6000);
      } catch (err) { toast(err.message, 'error'); }
    });

    panel.querySelector('#worldText')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form?.requestSubmit(); }
    });

    // 输入框本身就固定在可视区域内，禁止 scrollIntoView：那会让 WebView 把整页往上顶
    panel.querySelector('#worldText')?.addEventListener('focus', () => settleLayout());

    // 注意：这里不能再调用 stopWorldTimer()，否则会把刚注册的视口/键盘监听一起清掉，
    // 导致键盘弹出后面板不会再重新布局（1.0.8 的输入框被遮挡就是这么来的）。
    document.documentElement.classList.add('world-chat-active');
    document.body.classList.add('world-chat-active');
    if (window.scrollY) window.scrollTo(0, 0);
    settleLayout();
    load();
    if ('EventSource' in window) {
      worldEventSource = new EventSource('/api/world/stream');
      worldEventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data || '{}');
          if (Array.isArray(data.online)) {
            onlineUsers = data.online;
            renderOnline();
          }
          if (Array.isArray(data.messages)) {
            const changed = JSON.stringify(data.messages) !== JSON.stringify(messages);
            messages = data.messages;
            if (changed) renderMessages();
          }
        } catch { /* ignore malformed stream frame */ }
      };
      worldEventSource.onerror = () => {
        if (!worldTimer) worldTimer = setInterval(load, 5000);
      };
    } else {
      worldTimer = setInterval(load, 5000);
    }
  };

  const renderSearch = () => {
    panel.innerHTML = `<div class="card card--pad">
      <div class="row row--between"><div><div class="section-title" style="font-size:14px">${icon('search')}搜索玩家 / 战队</div><div class="section-sub">玩家仅支持数字 ID，战队可输入名称</div></div>${session.authenticated ? '' : badge('需要登录', 'amber', 'lock')}</div>
      <div class="chart-toolbar" style="margin:16px 0 0">
        <div class="search-field">${icon('search')}<input class="input" id="searchKeyword" placeholder="输入玩家 ID 或战队名" autocomplete="off"></div>
        <select class="select" id="searchType" style="width:130px"><option value="1">玩家</option><option value="2">战队</option><option value="0">不限</option></select>
        <button class="btn btn--primary btn--sm" data-action="search-go">${icon('search')}搜索</button>
      </div>
      <div id="searchResults" style="margin-top:16px">${session.authenticated ? emptyState('输入关键词开始搜索', '玩家请直接输入数字 ID；战队可以输入名称。', '', 'search') : emptyState('登录后才能搜索', '登录后可以按 ID 精确查找玩家与战队。', `<a class="btn btn--primary btn--sm" href="#/login" data-nav="login">登录</a>`, 'lock')}</div>
    </div>`;
    if (!session.authenticated) return;
    const load = async () => {
      const keyword = panel.querySelector('#searchKeyword').value.trim();
      const typeVal = panel.querySelector('#searchType').value;
      if (!keyword) { toast('请输入搜索关键词', 'warn'); return; }
      const box = panel.querySelector('#searchResults');
      box.innerHTML = loadingBlock('正在搜索');
      const res = await api.proxy('api-200735855', { keyword, type: typeVal, page: 1, pagesize: 30 }).catch((err) => ({ ok: false, error: err.message }));
      if (!box.isConnected) return;
      if (!res.ok) { box.innerHTML = errorState(res.error); return; }
      const list = Array.isArray(res.data?.List) ? res.data.List : [];
      if (!list.length) { box.innerHTML = emptyState('没有找到匹配结果', '换一个关键词试试。', '', 'search'); return; }
      const playerIds = list.filter((item) => Number(item.Type) !== 2).map((item) => String(item.ID));
      box.innerHTML = `<div class="section-grid grid-2">${list.map((item) => {
        const isTeam = Number(item.Type) === 2;
        const href = isTeam ? `#/team?teamId=${encodeURIComponent(item.ID)}` : `#/player?userId=${encodeURIComponent(item.ID)}`;
        if (isTeam) {
          return `<a class="card card--pad card--hover" href="${href}" data-nav="team" style="display:flex;align-items:center;gap:12px">
            ${avatar(item.HeadimgURL, item.Name, 'md')}
            <div style="min-width:0;flex:1">
              <div class="row" style="gap:6px"><span style="font-weight:800;font-size:13px">${esc(item.Name)}</span>${badge('战队', 'violet', 'shield')}</div>
              <div class="fs-11 muted">战队 ${item.Region ? `· ${esc(item.Region)}` : ''}</div>
            </div>
            ${icon('chevron-right', '', 16)}
          </a>`;
        }
        return `<div class="card card--pad card--hover search-player-card">
          <a class="search-player-card__main" href="${href}" data-nav="player">
            ${avatar(item.HeadimgURL, item.Name, 'md')}
            <div style="min-width:0;flex:1">
              <div class="row" style="gap:6px"><span style="font-weight:800;font-size:13px">${esc(item.Name)}</span>${badge('玩家', 'lime', 'user')}</div>
              <div class="fs-11 muted">ID ${esc(item.ID)} ${item.Region ? `· ${esc(item.Region)}` : ''}</div>
              <div class="search-player-card__meta">
                ${item.Sex ? badge(item.Sex === 1 ? '男' : '女', '', 'user') : ''}
                ${item.TeamName ? badge(item.TeamName, 'cyan', 'shield') : ''}
              </div>
            </div>
          </a>
          ${String(item.ID) === String(session.user?.id) ? '' : `<div class="search-player-card__actions">
            ${followButtonHtml(item.ID, { name: item.Name, avatar: item.HeadimgURL, xs: true })}
            ${dmButtonHtml(item.ID, { xs: true })}
          </div>`}
        </div>`;
      }).join('')}</div>`;
      bindSocialButtons(box, { requireLogin: ctx.requireLogin });
      applyFollowStates(box, playerIds);
    };
    panel.querySelector('[data-action="search-go"]')?.addEventListener('click', load);
    panel.querySelector('#searchKeyword')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
  };

  const emitDmUnread = (unread) => {
    if (!unread || typeof unread !== 'object') return;
    window.dispatchEvent(new CustomEvent('dm:unread', {
      detail: { total: Number(unread.total) || 0, byPeer: unread.byPeer || {} },
    }));
  };

  const dmRelative = (ts) => {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '—';
    return relativeTime(new Date(n).toISOString());
  };
  const dmDay = (ts) => dateText(Number(ts));
  const dmClock = (ts) => {
    const text = dateText(Number(ts), true);
    return text && text !== '—' ? text.slice(-5) : '';
  };

  const renderDm = () => {
    stopDm();
    if (!session.authenticated) {
      panel.innerHTML = emptyState(
        '私信需要登录',
        '登录后即可和其他玩家私信；互相关注可以无限发送。',
        `<a class="btn btn--primary btn--sm" href="#/login" data-nav="login">${icon('key')}去登录</a>`,
        'lock',
      );
      return;
    }
    if (dmPeerId) renderDmChat(dmPeerId);
    else renderDmList();
  };

  const renderDmList = () => {
    panel.innerHTML = `<div class="dm-panel">
      <div class="dm-head">
        <div>
          <div class="section-title" style="font-size:15px">${icon('message')}私信</div>
          <div class="section-sub">互相关注可无限发送；未互关时，对方回复后可继续发送。</div>
        </div>
        <div class="dm-head__bar">
          <button class="btn btn--soft btn--sm" data-action="dm-refresh">${icon('refresh')}刷新</button>
        </div>
      </div>
      <div id="dmList">${loadingBlock('正在读取私信')}</div>
    </div>`;
    const box = panel.querySelector('#dmList');
    const load = async () => {
      box.innerHTML = loadingBlock('正在读取私信');
      const data = await api.dmThreads().catch((err) => ({ ok: false, error: err.message }));
      if (!box.isConnected) return;
      if (!data.ok) {
        box.innerHTML = errorState(data.error, '重新加载', 'dm-retry');
        box.querySelector('[data-action="dm-retry"]')?.addEventListener('click', load);
        return;
      }
      emitDmUnread(data.unread);
      const list = Array.isArray(data.threads) ? data.threads : [];
      if (!list.length) {
        box.innerHTML = emptyState(
          '还没有私信',
          '在玩家搜索结果或资料卡片上点击「私信」开始聊天。',
          `<button class="btn btn--primary btn--sm" data-action="dm-goto-search">${icon('search')}去找玩家</button>`,
          'message',
        );
        box.querySelector('[data-action="dm-goto-search"]')?.addEventListener('click', () => setTab('search'));
        return;
      }
      box.innerHTML = `<div class="dm-list">${list.map((item) => {
        const user = item.user || {};
        const name = user.name || `玩家 ${item.peerId}`;
        const last = item.lastMessage || {};
        const own = String(last.from) === String(session.user?.id);
        const preview = `${own ? '我：' : ''}${last.content || ''}`;
        const stateBadge = item.relation?.mutual
          ? badge('互关', 'lime', 'users')
          : item.permission?.allowed
            ? badge(item.permission.reason === 'replied' ? '已回复' : '可发送', 'cyan', 'message')
            : badge('等待回复', 'amber', 'clock');
        return `<button type="button" class="dm-thread" data-dm-peer="${esc(item.peerId)}">
          ${avatar(user.avatar, name, 'md')}
          <span class="dm-thread__main">
            <span class="dm-thread__top">
              <span class="dm-thread__name">${esc(name)}</span>
              <span class="dm-thread__time">${esc(dmRelative(last.createdAt))}</span>
            </span>
            <span class="dm-thread__preview">${esc(preview.slice(0, 90))}</span>
            <span class="dm-thread__foot">${stateBadge}<span class="fs-11 faint">${num(item.count)} 条</span></span>
          </span>
          ${item.unread ? `<span class="dm-unread">${item.unread > 99 ? '99+' : num(item.unread)}</span>` : ''}
        </button>`;
      }).join('')}</div>`;
      box.querySelectorAll('[data-dm-peer]').forEach((button) => {
        button.addEventListener('click', () => {
          dmPeerId = String(button.dataset.dmPeer || '');
          const url = new URL(location.href);
          url.hash = `#/community?tab=dm&peerId=${encodeURIComponent(dmPeerId)}`;
          history.replaceState(null, '', url);
          renderDm();
        });
      });
    };
    panel.querySelector('[data-action="dm-refresh"]')?.addEventListener('click', load);
    let refreshTimer = null;
    const onDmEvent = (event) => {
      const data = event.detail || {};
      if (!['message', 'relation', 'read', 'init'].includes(data.type)) return;
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (box.isConnected) load();
      }, 300);
    };
    window.addEventListener('dm:event', onDmEvent);
    dmEventCleanup = () => {
      window.removeEventListener('dm:event', onDmEvent);
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = null;
    };
    load();
  };

  const renderDmChat = (peerId) => {
    dmMessages = [];
    dmRelation = null;
    dmPermission = null;
    panel.innerHTML = `<div class="dm-panel">
      <div class="dm-chat">
        <div class="dm-chat__head">
          <button class="dm-chat__back" type="button" data-action="dm-back" title="返回私信列表">${icon('arrow-right')}</button>
          <span class="dm-chat__peer" id="dmPeerHead"><b>玩家 ${esc(peerId)}</b><small>正在读取资料…</small></span>
          <span class="dm-chat__actions" id="dmPeerActions"></span>
        </div>
        <div class="dm-chat__messages" id="dmMessages">${loadingBlock('正在读取私信')}</div>
        <div id="dmPermission"></div>
        <form class="dm-composer" id="dmForm">
          <textarea class="input" id="dmText" rows="1" maxlength="1000" placeholder="输入私信…" autocomplete="off"></textarea>
          <button class="btn btn--primary btn--sm" id="dmSendBtn" type="submit" disabled>${icon('send')}发送</button>
        </form>
      </div>
    </div>`;

    const messagesBox = panel.querySelector('#dmMessages');
    const form = panel.querySelector('#dmForm');
    const input = panel.querySelector('#dmText');
    const sendBtn = panel.querySelector('#dmSendBtn');
    const head = panel.querySelector('#dmPeerHead');
    const actions = panel.querySelector('#dmPeerActions');
    const permissionBox = panel.querySelector('#dmPermission');
    let peer = { id: peerId, name: '', avatar: '' };
    let lastPeerSig = '';
    let lastPermissionSig = '';

    const autoSize = () => {
      if (!input) return;
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight || 38, 96)}px`;
    };

    const resolvePeer = async (raw) => {
      if (peer.name) return peer;
      if (raw?.name) return { id: peerId, name: raw.name, avatar: raw.avatar || '' };
      try {
        const profile = await api.call('api-200731379', { userId: peerId, getNationRank: true });
        return {
          id: peerId,
          name: profile?.UserName || `玩家 ${peerId}`,
          avatar: profile?.HeadimgURL || '',
        };
      } catch {
        return { id: peerId, name: `玩家 ${peerId}`, avatar: '' };
      }
    };

    const renderPeer = () => {
      const relation = dmRelation || {};
      const sig = `${peer.name}|${peer.avatar}|${relation.following}|${relation.followedBy}|${relation.mutual}`;
      if (sig === lastPeerSig) return;
      lastPeerSig = sig;
      head.innerHTML = `<b>${esc(peer.name || `玩家 ${peerId}`)}</b>
        <small>UID ${esc(peerId)}${relation.mutual ? ' · 互相关注' : relation.following ? ' · 已关注' : relation.followedBy ? ' · 对方关注你' : ''}</small>`;
      actions.innerHTML = `<a class="btn btn--ghost btn--xs" href="#/player?userId=${encodeURIComponent(peerId)}" data-nav="player">${icon('user')}资料</a>
        ${followButtonHtml(peerId, { following: Boolean(relation.following), name: peer.name, avatar: peer.avatar, xs: true })}`;
      bindSocialButtons(actions, {
        requireLogin: ctx.requireLogin,
        onChanged: () => { loadMessages(false); },
      });
    };

    const renderMessages = () => {
      if (!messagesBox) return;
      if (!dmMessages.length) {
        messagesBox.innerHTML = emptyState('还没有私信', '发一条消息，和对方打个招呼吧。', '', 'message');
        return;
      }
      let lastDay = '';
      messagesBox.innerHTML = dmMessages.map((item) => {
        const own = String(item.from) === String(session.user?.id);
        const day = dmDay(item.createdAt);
        const separator = day !== lastDay ? `<div class="dm-time">${esc(day)}</div>` : '';
        lastDay = day;
        return `${separator}<div class="dm-msg ${own ? 'dm-msg--own' : ''}" data-dm-id="${esc(item.id)}">
          ${avatar(own ? session.user?.avatar : peer.avatar, own ? session.user?.name : peer.name, 'sm')}
          <div class="dm-msg__body">
            ${own ? '' : `<div class="dm-msg__name">${esc(peer.name || '玩家')}</div>`}
            <div class="dm-msg__text">${esc(item.content).replace(/\n/g, '<br>')}</div>
            <div class="dm-msg__time">${esc(dmClock(item.createdAt))}</div>
          </div>
        </div>`;
      }).join('');
      messagesBox.scrollTop = messagesBox.scrollHeight;
    };

    const renderPermission = () => {
      if (!permissionBox) return;
      const permission = dmPermission || { allowed: false, message: '正在读取发送权限…' };
      const sig = `${permission.allowed}|${permission.unlimited}|${permission.reason}|${permission.message}`;
      if (sig !== lastPermissionSig) {
        lastPermissionSig = sig;
        if (permission.unlimited) {
          permissionBox.innerHTML = `<div class="dm-permission">${icon('user-check')}互相关注，可无限发送私信</div>`;
        } else if (!permission.allowed) {
          permissionBox.innerHTML = `<div class="dm-permission dm-permission--warn">${icon('clock')}${esc(permission.message || '对方回复后才能继续发送')}</div>`;
        } else {
          permissionBox.innerHTML = `<div class="dm-permission">${icon('message')}${esc(permission.message || '未互关：对方回复前只能发送一条')}</div>`;
        }
      }
      sendBtn.disabled = !permission.allowed;
      input.placeholder = permission.allowed ? '输入私信…' : '等待对方回复…';
    };

    const loadMessages = async (initial = false) => {
      const token = ++dmLoadToken;
      if (initial && messagesBox) messagesBox.innerHTML = loadingBlock('正在读取私信');
      const data = await api.dmMessages(peerId).catch((err) => ({ ok: false, error: err.message }));
      if (token !== dmLoadToken || !panel.isConnected) return;
      if (!data.ok) {
        if (initial && messagesBox) {
          messagesBox.innerHTML = errorState(data.error, '重新加载', 'dm-retry');
          messagesBox.querySelector('[data-action="dm-retry"]')?.addEventListener('click', () => loadMessages(true));
        }
        return;
      }
      emitDmUnread(data.unread);
      dmRelation = data.relation || dmRelation;
      dmPermission = data.permission || dmPermission;
      peer = await resolvePeer(data.peer);
      if (token !== dmLoadToken || !panel.isConnected) return;
      renderPeer();
      const changed = data.messages.length !== dmMessages.length
        || (data.messages.length && data.messages[data.messages.length - 1]?.id !== dmMessages[dmMessages.length - 1]?.id);
      dmMessages = Array.isArray(data.messages) ? data.messages : [];
      if (initial || changed) renderMessages();
      renderPermission();
    };

    const onDmEvent = (event) => {
      const data = event.detail || {};
      if (!panel.isConnected) return;
      if (data.type === 'init') {
        loadMessages(false);
        return;
      }
      if (data.type === 'read') {
        if (data.unread && String(data.peerId) === String(peerId)) emitDmUnread(data.unread);
        return;
      }
      if (data.type === 'relation') {
        if (String(data.peerId) !== String(peerId)) return;
        if (data.relation) dmRelation = data.relation;
        if (data.unread) emitDmUnread(data.unread);
        loadMessages(false);
        return;
      }
      if (data.type !== 'message' || !data.message) return;
      const msg = data.message;
      const mine = String(msg.from) === String(session.user?.id);
      const belongs = (String(msg.from) === String(peerId) && String(msg.to) === String(session.user?.id))
        || (mine && String(msg.to) === String(peerId));
      if (!belongs) return;
      if (data.peer?.name && !peer.name) {
        peer = { ...peer, ...data.peer };
      }
      if (!dmMessages.some((item) => String(item.id) === String(msg.id))) {
        dmMessages = dmMessages.concat(msg).sort((a, b) => Number(a.createdAt) - Number(b.createdAt));
        renderMessages();
      }
      if (data.relation) dmRelation = data.relation;
      if (data.permission) dmPermission = data.permission;
      renderPeer();
      renderPermission();
      if (!mine) {
        api.dmRead(peerId)
          .then((res) => { if (res?.unread) emitDmUnread(res.unread); })
          .catch(() => { /* 忽略已读回执失败 */ });
      }
    };
    window.addEventListener('dm:event', onDmEvent);
    dmEventCleanup = () => window.removeEventListener('dm:event', onDmEvent);

    panel.querySelector('[data-action="dm-back"]')?.addEventListener('click', () => {
      stopDm();
      dmPeerId = '';
      const url = new URL(location.href);
      url.hash = '#/community?tab=dm';
      history.replaceState(null, '', url);
      renderDm();
    });

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!dmPermission?.allowed) {
        toast(dmPermission?.message || '对方回复后才能继续发送', 'warn');
        return;
      }
      const text = input.value.trim();
      if (!text) { toast('请输入私信内容', 'warn'); return; }
      dmLoadToken += 1;
      setButtonLoading(sendBtn, true, '发送中');
      try {
        const data = await api.dmSend(peerId, text, { name: peer.name, avatar: peer.avatar });
        if (!data.ok) throw new Error(data.error || '发送失败');
        input.value = '';
        autoSize();
        dmPermission = data.permission || dmPermission;
        if (data.message) dmMessages = dmMessages.concat(data.message);
        renderMessages();
        renderPermission();
        if (data.peer?.name) {
          peer = { ...peer, ...data.peer };
          renderPeer();
        }
        emitDmUnread(data.unread);
      } catch (err) {
        toast(err.message || '发送失败', 'error');
        if (err.code === 'DM_LIMIT') loadMessages(false);
      } finally {
        setButtonLoading(sendBtn, false);
        renderPermission();
      }
    });

    input?.addEventListener('input', autoSize);
    input?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form?.requestSubmit();
      }
    });

    loadMessages(true);
    dmPollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') loadMessages(false);
    }, 30000);
  };

  const renderMatch = () => {
    panel.innerHTML = `<div class="tabs" style="margin-bottom:14px">
      <button class="tab active" data-match-tab="quanmin">${icon('star')}全民星</button>
      <button class="tab" data-match-tab="teamMatch">${icon('shield')}战队赛</button>
      <button class="tab" data-match-tab="place">${icon('pin')}线下赛</button>
    </div>
    <div id="matchPanel"></div>`;
    const matchPanel = panel.querySelector('#matchPanel');
    const show = (which) => {
      panel.querySelectorAll('[data-match-tab]').forEach((b) => b.classList.toggle('active', b.dataset.matchTab === which));
      if (which === 'quanmin') renderQuanMin(matchPanel);
      else if (which === 'teamMatch') renderTeamMatch(matchPanel);
      else renderPlace(matchPanel);
    };
    panel.querySelectorAll('[data-match-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.matchTab)));
    show('quanmin');
  };

  const renderQuanMin = async (box) => {
    if (!session.authenticated) { box.innerHTML = emptyState('全民星记录需要登录', '登录后可以查看你参与过的赛季。', `<a class="btn btn--primary btn--sm" href="#/login" data-nav="login">登录</a>`, 'lock'); return; }
    box.innerHTML = loadingBlock('正在加载全民星记录');
    const res = await api.proxy('api-200763373').catch((err) => ({ ok: false, error: err.message }));
    if (!box.isConnected) return;
    if (!res.ok) { box.innerHTML = errorState(res.error); return; }
    const list = Array.isArray(res.data) ? res.data : [];
    if (!list.length) { box.innerHTML = emptyState('暂无全民星记录', '参加全民星赛季后会出现在这里。', '', 'star'); return; }
    box.innerHTML = `<div class="section-grid grid-2">${list.map((item) => `<div class="card card--pad">
      <div class="row row--between"><div style="font-weight:800">${esc(item.MatchName || '全民星赛季')}</div><div class="row" style="gap:4px">${item.IsCurrent ? badge('当前', 'lime', 'wifi') : ''}${item.IsLast ? badge('上赛季', 'cyan', 'clock') : ''}${item.IsTopest ? badge('最高', 'amber', 'trophy') : ''}</div></div>
      <div class="fs-11 muted" style="margin-top:4px">${esc(item.MatchTimeText || `${dateText(item.StartTime)} - ${dateText(item.StopTime)}`)}</div>
      <div class="row" style="margin-top:12px;gap:16px">
        <div><div class="fs-11 faint">等级</div><div class="mono" style="font-size:22px;font-weight:800;color:var(--lime)">${esc(item.LevelGrade ?? '—')}</div></div>
        <div><div class="fs-11 faint">积分</div><div class="mono" style="font-size:22px;font-weight:800">${num(item.LevelPoint)}</div></div>
      </div>
    </div>`).join('')}</div>`;
  };

  const renderTeamMatch = (box) => {
    box.innerHTML = `<div class="card card--pad">
      <div class="chart-toolbar" style="margin-bottom:12px">
        <input class="input" id="teamMatchUser" placeholder="玩家 ID（留空为自己）" value="${esc(session.user?.id || '')}" style="width:190px">
        <select class="select" id="teamMatchType" style="width:160px"><option value="2">战队赛</option><option value="1">旧版全民星对战</option></select>
        <button class="btn btn--primary btn--sm" data-action="team-match-load">${icon('search')}查询</button>
      </div>
      <div id="teamMatchBody">${emptyState('输入玩家 ID 查询战队赛记录', '查看你参与过的战队赛事。', '', 'shield')}</div>
    </div>`;
    const load = async () => {
      const body = box.querySelector('#teamMatchBody');
      const userId = box.querySelector('#teamMatchUser').value.trim();
      const matchDefineID = box.querySelector('#teamMatchType').value;
      body.innerHTML = loadingBlock('正在加载战队赛记录');
      const query = { matchDefineID, page: 1, pageSize: 20 };
      if (userId) query.userId = userId;
      const res = await api.proxy('api-251417513', query).catch((err) => ({ ok: false, error: err.message }));
      if (!body.isConnected) return;
      if (!res.ok) { body.innerHTML = errorState(res.error); return; }
      body.innerHTML = matchLoose(res.data);
    };
    box.querySelector('[data-action="team-match-load"]')?.addEventListener('click', load);
  };

  const renderPlace = async (box) => {
    if (!session.authenticated) { box.innerHTML = emptyState('线下赛事需要登录', '登录后可以查看附近场地比赛。', `<a class="btn btn--primary btn--sm" href="#/login" data-nav="login">登录</a>`, 'lock'); return; }
    box.innerHTML = `<div class="chart-toolbar">
      <select class="select" id="placeStatus" style="width:140px"><option value="3">未开始</option><option value="5">进行中</option><option value="7">已结束</option></select>
      <input class="input" id="placeProvince" placeholder="省份（可选）" style="width:140px">
      <input class="input" id="placeCity" placeholder="城市（可选）" style="width:140px">
      <button class="btn btn--primary btn--sm" data-action="place-load">${icon('search')}查询</button>
    </div>
    <div id="placeList">${loadingBlock('正在加载线下赛事')}</div>`;
    const load = async () => {
      const list = box.querySelector('#placeList');
      const query = { status: box.querySelector('#placeStatus').value, page: 1, pagesize: 20 };
      const province = box.querySelector('#placeProvince').value.trim();
      const city = box.querySelector('#placeCity').value.trim();
      if (province) query.province = province;
      if (city) query.city = city;
      list.innerHTML = loadingBlock('正在加载线下赛事');
      const res = await api.proxy('api-200777783', query).catch((err) => ({ ok: false, error: err.message }));
      if (!list.isConnected) return;
      if (!res.ok) { list.innerHTML = errorState(res.error); return; }
      const rows = Array.isArray(res.data?.List) ? res.data.List : [];
      if (!rows.length) { list.innerHTML = emptyState('暂无符合条件的线下赛事', '换一个状态或城市。', '', 'pin'); return; }
      list.innerHTML = `<div class="section-grid grid-2">${rows.map((item) => {
        const statusText = ({ 3: '未开始', 5: '进行中', 7: '已结束' })[Number(item.Status)] || '未知';
        const tone = Number(item.Status) === 5 ? 'lime' : Number(item.Status) === 3 ? 'amber' : '';
        return `<div class="card card--pad">
          <div class="row row--between"><div style="font-weight:800">${esc(item.PlaceName || '场地比赛')}</div>${badge(statusText, tone, 'pin')}</div>
          <div class="fs-11 muted" style="margin-top:4px">${esc(item.ProvinceAndCity || '')} ${esc(item.Address || '')}</div>
          <div class="row" style="margin-top:12px;gap:14px">
            <span class="fs-11">${icon('calendar', '', 12)} ${esc(dateText(item.BeginTime, true))}</span>
            <span class="fs-11">${icon('user', '', 12)} ${esc(item.UserName || '主办方')}</span>
            ${item.Gold ? `<span class="fs-11 amber">${num(item.Gold)} 金币</span>` : ''}
          </div>
          <div class="row" style="margin-top:10px;gap:5px">${badge(`选手类型 ${esc(item.PlayerType ?? '—')}`, '', 'users')}${item.HasEnrolled ? badge('已报名', 'lime', 'check') : ''}${item.IsAwarded ? badge('已发奖', 'violet', 'gift') : ''}</div>
        </div>`;
      }).join('')}</div>`;
    };
    box.querySelector('[data-action="place-load"]')?.addEventListener('click', load);
    load();
  };

  renderTab();
  return () => { stopWorldTimer(); };
}

function openComposer(ctx, onDone) {
  if (!ctx.requireLogin('发布帖子需要先登录')) return;
  const modal = openModal({
    title: '发布话题',
    subtitle: '分享你的战绩、攻略或日常',
    size: 'wide',
    content: `<div class="stack">
      <div class="field"><label class="field__label">内容 <span class="req">*</span></label><textarea class="textarea" id="composeText" rows="5" maxlength="2000" placeholder="分享你的战绩、攻略或日常…"></textarea></div>
      <div class="form-grid">
        <div class="field"><label class="field__label">图片 <span class="faint">（可多选）</span></label><input class="input" type="file" id="composeImages" accept="image/*" multiple style="padding:8px;height:auto"><div id="composeImagePreview" class="compose-preview"></div></div>
        <div class="field"><label class="field__label">B站视频链接</label><input class="input" id="composeVideo" placeholder="粘贴 bilibili.com / b23.tv 分享链接"></div>
      </div>
      ${notice('图片会随帖子内容一起提交；B站链接会以视频入口形式附在帖子中。请遵守社区规范。', '', 'info')}
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="compose-submit">${icon('send')}发布</button>`,
  });
  const fileInput = modal.body.querySelector('#composeImages');
  const preview = modal.body.querySelector('#composeImagePreview');
  let uploadFiles = [];
  let uploadStates = [];
  let uploadPromises = [];
  let previewUrls = [];

  const fileToDataUrl = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });

  const compressImage = async (file) => {
    const raw = await fileToDataUrl(file);
    if (!raw) return raw;
    try {
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = raw;
      });
      const max = 1600;
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      if (scale >= 1 && file.size < 900 * 1024) return raw;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.82);
    } catch {
      return raw;
    }
  };

  const renderUploadPreview = () => {
    preview.innerHTML = uploadFiles.map((file, index) => {
      const state = uploadStates[index] || {};
      return `<div class="compose-upload-item">
        <img src="${previewUrls[index]}" alt="">
        <div class="compose-upload-meta"><span>${esc(state.status || '等待上传')}</span><span>${Number(state.progress) || 0}%</span></div>
        <div class="compose-upload-track"><span style="width:${Number(state.progress) || 0}%"></span></div>
      </div>`;
    }).join('');
  };

  const uploadOne = (file, index) => new Promise((resolve) => {
    uploadStates[index] = { progress: 0, status: '准备上传', url: '', error: '' };
    renderUploadPreview();
    compressImage(file).then((dataUrl) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/community/upload');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        uploadStates[index].progress = Math.round((event.loaded / event.total) * 100);
        uploadStates[index].status = '上传中';
        renderUploadPreview();
      };
      xhr.onload = () => {
        try {
          const result = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && result.url && result.userFileID) {
            uploadStates[index] = { progress: 100, status: '已上传', url: result.url, userFileID: result.userFileID, error: '' };
          } else {
            uploadStates[index] = { progress: 0, status: '上传失败', url: '', userFileID: '', error: result.error || '上传失败' };
          }
        } catch {
          uploadStates[index] = { progress: 0, status: '上传失败', url: '', error: '上传响应异常' };
        }
        renderUploadPreview();
        resolve(uploadStates[index]);
      };
      xhr.onerror = () => {
        uploadStates[index] = { progress: 0, status: '上传失败', url: '', error: '网络错误' };
        renderUploadPreview();
        resolve(uploadStates[index]);
      };
      xhr.send(JSON.stringify({ name: file.name, type: file.type, data: dataUrl }));
    }).catch(() => {
      uploadStates[index] = { progress: 0, status: '读取失败', url: '', error: '图片读取失败' };
      renderUploadPreview();
      resolve(uploadStates[index]);
    });
  });

  fileInput?.addEventListener('change', () => {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    uploadFiles = [...fileInput.files].slice(0, 6);
    uploadStates = uploadFiles.map(() => ({}));
    previewUrls = uploadFiles.map((file) => URL.createObjectURL(file));
    uploadPromises = uploadFiles.map((file, index) => uploadOne(file, index));
    renderUploadPreview();
  });

  modal.footer.querySelector('[data-action="compose-submit"]')?.addEventListener('click', async (event) => {
    const text = modal.body.querySelector('#composeText').value.trim();
    const video = modal.body.querySelector('#composeVideo').value.trim();
    if (!text && !uploadFiles.length) { toast('请填写内容或选择图片', 'warn'); return; }
    if (video && !/^https?:\/\/([a-z0-9-]+\.)?(bilibili\.com|b23\.tv)\//i.test(video)) {
      toast('请填写有效的 B 站视频链接', 'warn');
      return;
    }
    setButtonLoading(event.currentTarget, true, uploadPromises.length ? '上传图片' : '发布中');
    try {
      if (uploadPromises.length) await Promise.all(uploadPromises);
      if (uploadStates.some((state) => !state.userFileID)) {
        throw new Error('有图片上传失败，请重新选择图片');
      }
      let content = `<p>${esc(text).replace(/\n/g, '<br>')}</p>`;
      if (video) content += `<p><a href="${esc(video)}" target="_blank" rel="noopener">▶ B站视频</a></p>`;
      await api.call('api-200764051', {}, {
        Content: content,
        ParentID: 0,
        RefID: 0,
        UserFileIDs: uploadStates.map((state) => String(state.userFileID || '')).filter(Boolean),
      });
      toast('发布成功', 'success');
      modal.close();
      onDone?.();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(event.currentTarget, false);
    }
  });
}

function openTopicModal(item, ctx, onDone) {
  const photos = Array.isArray(item.PhotoList) ? item.PhotoList.filter((p) => p.Url) : [];
  const inlinePhotos = contentImages(item.Content).filter((url) => !photos.some((p) => p.Url === url));
  const allPhotos = photos.concat(inlinePhotos.map((Url) => ({ Url })));
  const modal = openModal({
    title: item.UserName ? `${item.UserName} 的帖子` : '帖子详情',
    subtitle: `#${item.TopicID} · ${item.AddTimeText || ''}`,
    size: 'wide',
    className: 'topic-modal',
    content: `<article class="topic-detail">
      <div class="post-card__head">${avatar(item.HeadimgURL, item.UserName, 'sm')}
        <div style="min-width:0;flex:1"><div class="post-card__name">${esc(item.UserName || '玩家')}</div><div class="post-card__time">${esc(item.AddTimeText || '')}</div></div>
        ${item.IsTop ? badge('置顶', 'lime', 'pin') : ''}
      </div>
      <div class="topic-detail__content">${esc(htmlText(item.Content)).replace(/\n/g, '<br>')}</div>
      ${allPhotos.length ? `<div class="topic-detail__photos">${allPhotos.map((p) => `<img class="topic-detail__photo" src="${esc(p.Url)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-url="${esc(p.Url)}">`).join('')}</div>` : ''}
      <div class="post-card__foot"><button class="post-action ${item.IsLiked ? 'liked' : ''}" id="topicModalLike">${icon('heart')}<span>${num(item.LikeCount)}</span></button><span class="post-action">${icon('message')}${num(item.ReplyCount)} 条回复</span><span class="post-action">${icon('eye')}${num(item.VisitCount)}</span></div>
      <div class="topic-replies-head">${icon('message')}回复 <span>${num(item.ReplyCount)}</span></div>
      <div id="topicReplyList" class="topic-replies">${loadingBlock('正在加载回复')}</div>
      ${ctx.session().authenticated ? `<form id="topicDetailReply" class="topic-reply-form">
        <textarea class="textarea" id="topicDetailReplyText" rows="3" placeholder="写下你的评论…" maxlength="1000"></textarea>
        <button class="btn btn--primary btn--sm" type="submit">${icon('send')}发表评论</button>
      </form>` : `<div class="notice">${icon('lock')}<div>登录后可以评论这条帖子。</div></div>`}
    </article>`,
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
  });
  modal.body.querySelectorAll('.topic-detail__photo').forEach((img) => {
    img.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openModal({
        title: '帖子图片',
        size: 'wide',
        content: `<img src="${esc(img.dataset.url)}" alt="" style="width:100%;border-radius:10px" referrerpolicy="no-referrer">`,
      });
    });
  });
  (async () => {
    const box = modal.body.querySelector('#topicReplyList');
    if (!box) return;
    let replies = [];
    for (let page = 1; page <= 10; page += 1) {
      const res = await api.proxy('api-topic-replies', { topicId: item.TopicID, page, pagesize: 50 }).catch(() => null);
      if (!res?.ok || !Array.isArray(res.data) || !res.data.length) break;
      replies = replies.concat(res.data);
      if (res.data.length < 50) break;
    }
    if (!modal.body.isConnected) return;
    if (!replies.length) { box.innerHTML = `<div class="topic-reply-empty">还没有回复</div>`; return; }
    box.innerHTML = replies.map((reply) => `<div class="topic-reply">
      ${avatar(reply.HeadimgURL, reply.UserName, 'sm')}
      <div class="topic-reply__main">
        <div class="topic-reply__head"><span class="topic-reply__name">${esc(reply.UserName || '玩家')}</span>${reply.IsAuthor || reply.IsLZ ? badge('楼主', 'lime', 'user') : ''}<span class="topic-reply__time">${esc(reply.AddTimeText || '')}</span></div>
        <div class="topic-reply__content">${esc(htmlText(reply.Content)).replace(/\n/g, '<br>')}</div>
      </div>
    </div>`).join('');
  })();
  modal.body.querySelector('#topicModalLike')?.addEventListener('click', async (event) => {
    if (!ctx.requireLogin('点赞需要先登录')) return;
    const btn = event.currentTarget;
    const liked = item.IsLiked;
    try {
      await api.call('api-200763658', { topicId: item.TopicID });
      item.IsLiked = !liked;
      item.LikeCount = Math.max(0, Number(item.LikeCount || 0) + (item.IsLiked ? 1 : -1));
      btn.classList.toggle('liked', item.IsLiked);
      btn.querySelector('span').textContent = num(item.LikeCount);
    } catch (err) { toast(err.message, 'error'); }
  });
  modal.body.querySelector('#topicDetailReply')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = modal.body.querySelector('#topicDetailReplyText').value.trim();
    if (!text) { toast('请填写评论内容', 'warn'); return; }
    const btn = event.submitter;
    setButtonLoading(btn, true, '发送中');
    try {
      await api.call('api-200764051', {}, { Content: `<p>${esc(text).replace(/\n/g, '<br>')}</p>`, ParentID: Number(item.TopicID), RefID: 0, UserFileIDs: [] });
      toast('评论成功', 'success');
      modal.close();
      onDone?.();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(btn, false);
    }
  });
}

function openReply(topicId, ctx, onDone) {
  if (!ctx.requireLogin('回复需要先登录')) return;
  const modal = openModal({
    title: `回复帖子 #${topicId}`,
    subtitle: '友善交流，理性讨论',
    content: `<div class="field"><label class="field__label">回复内容</label><textarea class="textarea" id="replyText" rows="4" maxlength="1000" placeholder="友善交流，理性讨论"></textarea></div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="reply-submit">${icon('send')}回复</button>`,
  });
  modal.footer.querySelector('[data-action="reply-submit"]')?.addEventListener('click', async (event) => {
    const text = modal.body.querySelector('#replyText').value.trim();
    if (!text) { toast('请填写回复内容', 'warn'); return; }
    setButtonLoading(event.currentTarget, true, '发送中');
    try {
      await api.call('api-200764051', {}, {
        Content: `<p>${esc(text).replace(/\n/g, '<br>')}</p>`,
        ParentID: Number(topicId),
        RefID: 0,
        UserFileIDs: [],
      });
      toast('回复成功', 'success');
      modal.close();
      onDone?.();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(event.currentTarget, false);
    }
  });
}



