/**
 * 添加容器页面的服务器端处理
 */
import { serverFetch } from '$lib/server/apiFetch';
import { config } from '$lib/config';
import { logger } from '$lib/logger';
import type { Container, ContainerBriefID, ContainerResponse } from '$lib';

export async function load({ url, fetch, request }): Promise<{ containers: ContainerBriefID[]; parentContainer?: Container }> {
    // 获取所有容器列表用于父容器选择
    const containersRes = await serverFetch(request, `${config.API_BASE_URL}/warehouse/container-brief/`);
    let containers: ContainerBriefID[] = [];
    if (containersRes.ok) {
        containers = await containersRes.json();
    }
    
    // 检查是否有父容器参数
    const parentSlug = url.searchParams.get('parent');
    let parentContainer: Container | undefined;
    
    if (parentSlug) {
        try {
            const containerRes = await serverFetch(request, `${config.API_BASE_URL}/warehouse/container/${parentSlug}/`);
            if (containerRes.ok) {
                const containerData: ContainerResponse = await containerRes.json();
                parentContainer = containerData.container;
            }
        } catch (err) {
            // 如果获取父容器失败，继续执行但不设置父容器
            logger.warn('Failed to fetch parent container:', { err });
        }
    }
    
    return { 
        containers,
        parentContainer
    };
}