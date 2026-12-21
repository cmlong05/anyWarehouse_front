// 加载容器详情数据
// 被依赖：无
import { serverFetch } from '$lib/server/apiFetch';
import { error } from '@sveltejs/kit';
import { config } from '$lib/config';
import type { ContainerResponse } from '$lib';

/** @type {import('@sveltejs/kit').ServerLoad<{ slug: string }>} */
export async function load({ params, fetch, request }): Promise<{ containerRes: ContainerResponse }> {
  // 当 slug 未提供时，设置默认值 'Office'
  const { slug } = params;
  // 使用 API_BASE_URL 构建请求 URL
  const res = await serverFetch(request, `${config.API_BASE_URL}/warehouse/container/${slug}/`);
  if (!res.ok) {
    throw error(res.status, 'Failed to fetch container');
  }
  const containerRes: ContainerResponse = await res.json();
  return { containerRes };
}