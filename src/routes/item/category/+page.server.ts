// 加载物料分类列表数据
// 被依赖：无
import { serverFetch } from '$lib/server/apiFetch';
import { error, isHttpError } from '@sveltejs/kit';
import { config } from '$lib/config';
import type { Category } from '$lib/index';

export async function load({ fetch, request }) {
    try {
        const response = await serverFetch(request, `${config.API_BASE_URL}/product/category/`);
        if (!response.ok) {
            throw error(response.status, 'Failed to fetch categories');
        }
        const categories: Category[] = await response.json();
        
        return {
            categories
        };
    } catch (err) {
        if (isHttpError(err)) throw err;
        throw error(500, 'Failed to load categories');
    }
}