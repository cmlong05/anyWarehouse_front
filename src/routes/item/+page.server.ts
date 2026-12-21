// 加载物料列表数据
// 被依赖：无
import { serverFetch } from '$lib/server/apiFetch';
import { error } from '@sveltejs/kit';
import { config } from '$lib/config';
import type { BaseItem } from '$lib/index';

// 定义 ServerLoad 类型
interface ServerLoad {
    request: Request;
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    url: URL;
}

interface PaginatedItems {
    count: number;
    results: BaseItem[];
}

/**
 * 加载商品数据的服务端函数
 * @param loadEvent - 包含 fetch 和 url 的对象
 * @returns 包含商品数据与分页信息的对象
 */
export async function load({ fetch, url, request }: ServerLoad): Promise<{
    items: BaseItem[];
    searchQuery: string;
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
}> {
    const searchQuery = url.searchParams.get('search') || '';
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const pageSize = 20;

    const apiUrl = new URL(`${config.API_BASE_URL}/product/item/`);
    if (searchQuery) {
        apiUrl.searchParams.append('search', searchQuery);
    }
    apiUrl.searchParams.append('page', String(page));
    apiUrl.searchParams.append('page_size', String(pageSize));

    const res: Response = await serverFetch(request, apiUrl.toString());

    if (!res.ok) {
        throw error(res.status, 'Failed to fetch items');
    }

    const data: PaginatedItems = await res.json();
    const totalCount = data.count ?? 0;

    return {
        items: data.results ?? [],
        searchQuery,
        page,
        pageSize,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    };
}
