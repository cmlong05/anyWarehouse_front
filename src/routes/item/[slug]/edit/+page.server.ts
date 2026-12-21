// 加载物料编辑数据
// 被依赖：无
import { serverFetch } from '$lib/server/apiFetch';
import { error, isHttpError } from '@sveltejs/kit';
import { config } from '$lib/config';
import type { Category, ItemSet } from '$lib/index';

export async function load({ params, fetch, request }) {
    const { slug } = params;
    
    try {
        // 获取商品详细信息
        const itemRes = await serverFetch(request, `${config.API_BASE_URL}/product/item/${slug}/`);
        if (!itemRes.ok) {
            throw error(itemRes.status, 'Failed to fetch item');
        }
        const itemData: ItemSet = await itemRes.json();

        // 获取所有分类
        const categoriesRes = await serverFetch(request, `${config.API_BASE_URL}/product/category/`);
        if (!categoriesRes.ok) {
            throw error(categoriesRes.status, 'Failed to fetch categories');
        }
        const categories: Category[] = await categoriesRes.json();

        return {
            itemData,
            categories
        };
    } catch (err) {
        if (isHttpError(err)) throw err;
        throw error(500, 'Failed to load data');
    }
}