import { api } from './api.js';
import { esc, icon, setButtonLoading, toast } from './ui.js';

export function followButtonHtml(userId, { following = false, name = '', avatar = '', xs = false } = {}) {
  const size = xs ? 'btn--xs' : 'btn--sm';
  return `<button class="btn ${following ? 'btn--soft' : 'btn--primary'} ${size}" type="button"
    data-action="social-follow" data-user-id="${esc(userId)}" data-name="${esc(name || '')}"
    data-avatar="${esc(avatar || '')}" data-following="${following ? '1' : '0'}">
    ${icon(following ? 'user-check' : 'plus')}${following ? '已关注' : '关注'}
  </button>`;
}

export function dmButtonHtml(userId, { xs = false } = {}) {
  const size = xs ? 'btn--xs' : 'btn--sm';
  return `<button class="btn btn--soft ${size}" type="button" data-action="social-dm" data-user-id="${esc(userId)}">
    ${icon('message')}私信
  </button>`;
}

export function setFollowState(button, following) {
  if (!button) return;
  button.dataset.following = following ? '1' : '0';
  button.classList.toggle('btn--primary', !following);
  button.classList.toggle('btn--soft', following);
  button.innerHTML = `${icon(following ? 'user-check' : 'plus')}${following ? '已关注' : '关注'}`;
}

export async function relation(userId) {
  const payload = await api.socialRelation(userId);
  return payload.relation;
}

export async function toggleFollow(userId, meta = {}) {
  const rel = await relation(userId);
  const payload = rel.following
    ? await api.unfollow(userId)
    : await api.follow(userId, meta);
  return payload.relation;
}

export function openDm(userId) {
  const params = new URLSearchParams({ tab: 'dm', peerId: String(userId) });
  location.hash = `#/community?${params.toString()}`;
}

/**
 * 在指定容器上绑定关注 / 私信按钮。
 * 只应在按钮所在的「新容器」上调用，避免重复监听。
 */
export function bindSocialButtons(root, { requireLogin, onChanged } = {}) {
  if (!root || root.dataset.socialBound === '1') return;
  root.dataset.socialBound = '1';
  root.addEventListener('click', async (event) => {
    const follow = event.target.closest('[data-action="social-follow"]');
    if (follow) {
      event.preventDefault();
      event.stopPropagation();
      if (requireLogin && !requireLogin('关注需要先登录')) return;
      const userId = follow.dataset.userId;
      follow.dataset.socialTouched = '1';
      setButtonLoading(follow, true, '处理中');
      try {
        const rel = await toggleFollow(userId, {
          name: follow.dataset.name || '',
          avatar: follow.dataset.avatar || '',
        });
        setButtonLoading(follow, false);
        setFollowState(follow, Boolean(rel.following));
        toast(rel.following ? '已关注' : '已取消关注', 'success');
        onChanged?.(userId, rel);
      } catch (err) {
        setButtonLoading(follow, false);
        toast(err.message || '关注操作失败', 'error');
      }
      return;
    }

    const dm = event.target.closest('[data-action="social-dm"]');
    if (dm) {
      event.preventDefault();
      event.stopPropagation();
      if (requireLogin && !requireLogin('私信需要先登录')) return;
      openDm(dm.dataset.userId);
    }
  });
}

/**
 * 批量把搜索卡片里的关注按钮更新为已关注状态。
 */
export async function applyFollowStates(root, userIds) {
  if (!root || !userIds?.length) return;
  const payload = await api.socialRelations(userIds).catch(() => null);
  if (!payload?.relations) return;
  root.querySelectorAll('[data-action="social-follow"]').forEach((button) => {
    if (button.dataset.socialTouched === '1') return;
    const rel = payload.relations[button.dataset.userId];
    if (rel) setFollowState(button, Boolean(rel.following));
  });
}
