// 加载库存模块布局数据
// 被依赖：无
import { serverFetch } from '$lib/server/apiFetch';
import { logger } from '$lib/logger';
import { config } from '$lib/config';
import type { ContainerBriefID } from '$lib';

export async function load({ fetch, request }) {
    try {
        const containerRes = await serverFetch(request, `${config.API_BASE_URL}/warehouse/container-brief/`);
        if (!containerRes.ok) {
            logger.error('Failed to fetch containers:', containerRes.status);
            return {
                containers: []
            };
        }
        const containers: ContainerBriefID[] = await containerRes.json();
        
        return {
            containers
        };
    } catch (err) {
        logger.error('Layout load error:', err);
        // 返回空数组而不是抛出错误，让页面能够正常加载
        return {
            containers: []
        };
    }
}