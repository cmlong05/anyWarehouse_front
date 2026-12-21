// 客户详情数据加载器
// 被依赖：
// - `routes/customer/[id]/+page.server.ts`
// - `routes/customer/[id]/edit/+page.server.ts`
import { error } from '@sveltejs/kit';
import { serverFetch } from '$lib/server/apiFetch';

export async function fetchCustomerById(customerIdParam: string, request: Request) {
    const id = parseInt(customerIdParam, 10);

    if (isNaN(id)) {
        throw error(404, '客户ID无效');
    }

    try {
        const response = await serverFetch(request, `/customer/customer/${id}/`);

        if (!response.ok) {
            if (response.status === 404) {
                throw error(404, '客户不存在');
            }

            throw error(response.status, '获取客户信息失败');
        }

        return await response.json();
    } catch (err) {
        if (err instanceof Error && 'status' in err) {
            throw err;
        }

        throw error(500, '服务器错误');
    }
}