<!-- 供应商列表页 -->
<!--
被依赖：无
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import { goto } from '$app/navigation';
    import { supplierAPI } from '$lib/api';
    import type { Supplier } from '$lib';
    import { DataTable, FormInput } from '$lib/components/ui';
    import { sortByKey, toggleSortKey } from '$lib/utils/sort';
    import { Alert } from '$lib/components';
    import { PageContainer, PageHeader } from '$lib/components/layout';
    
    let suppliers = $state<Supplier[]>([]);
    let loading = $state(true);
    let error = $state('');
    let searchQuery = $state('');
    let truncated = $state(false);
    let loadToken = 0;
    let sortKey = $state<keyof Supplier>('code');
    let sortDirection = $state<'asc' | 'desc'>('asc');
    
    // 表格列定义
    const columns = [
        { key: 'code', title: '编号', width: '100px', sortable: true },
        { key: 'name', title: '供应商名称', sortable: true },
        { key: 'contact', title: '联系人', sortable: true },
    ];

    const sortedSuppliers = $derived.by(() => {
        return sortByKey(suppliers, sortKey, sortDirection);
    });
    
    async function loadSuppliers() {
        const token = ++loadToken;
        loading = true;
        error = '';
        truncated = false;
        try {
            // 后端按 20 条分页；客户端需要全量排序/计数，因此取完所有分页（上限 20 页防御）
            const all: Supplier[] = [];
            let pageNumber = 1;
            let hasMore = false;
            while (pageNumber <= 20) {
                const result = await supplierAPI.list({
                    ...(searchQuery ? { search: searchQuery } : {}),
                    page: pageNumber,
                    page_size: 100,
                });
                // 期间用户改了搜索条件，丢弃旧结果
                if (token !== loadToken) return;
                all.push(...(result.results ?? []));
                hasMore = Boolean(result.next);
                if (!hasMore) break;
                pageNumber += 1;
            }
            truncated = hasMore;
            suppliers = all;
        } catch (err) {
            if (token !== loadToken) return;
            error = err instanceof Error ? err.message : '加载供应商列表失败';
        } finally {
            if (token === loadToken) loading = false;
        }
    }
    
    function viewDetail(supplier: Supplier) {
        goto(`/supplier/${supplier.id}`);
    }

    function toggleSort(key: keyof Supplier) {
        const next = toggleSortKey(sortKey, sortDirection, key);
        sortKey = next.sortKey;
        sortDirection = next.sortDirection;
    }
    
    onMount(() => {
        loadSuppliers();
    });
</script>

<svelte:head>
    <title>供应商管理</title>
</svelte:head>

<PageContainer maxWidth="lg" padding="md" py="md">
    <PageHeader title="供应商管理">
        {#snippet actions()}
            <a href="/supplier/add" class="inline-flex items-center px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg shadow-md hover:bg-blue-700 transition-colors">添加供应商</a>
        {/snippet}
    </PageHeader>
    
    {#if error}
        <Alert {error} onDismiss={() => error = ''} />
    {/if}
    
    <!-- 搜索 -->
    <div class="relative mb-6">
        <FormInput
            label=""
            name="search"
            value={searchQuery}
            placeholder="搜索供应商..."
            onchange={(v) => { searchQuery = v; loadSuppliers(); }}
        />
        {#if searchQuery}
            <button class="absolute right-2 top-1/2 -translate-y-1/2 bg-transparent border-none text-gray-500 cursor-pointer p-1" onclick={() => { searchQuery = ''; loadSuppliers(); }}>
                ✕
            </button>
        {/if}
    </div>
    
    {#if !loading && suppliers.length === 0}
        <div class="text-center py-12 text-gray-500">
            <p class="mb-4">{searchQuery ? '没有找到匹配的供应商' : '暂无供应商'}</p>
            {#if !searchQuery}
                <a href="/supplier/add" class="inline-flex items-center px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg shadow-md hover:bg-blue-700 transition-colors">添加第一个供应商</a>
            {:else}
                <button class="px-4 py-2 bg-gray-500 text-white rounded-md hover:bg-gray-600 transition-colors" onclick={() => { searchQuery = ''; loadSuppliers(); }}>
                    清除搜索
                </button>
            {/if}
        </div>
    {:else}
        <DataTable
            data={sortedSuppliers}
            {columns}
            {loading}
            clickable={true}
            onRowClick={viewDetail}
            onHeaderClick={(key) => toggleSort(key as keyof Supplier)}
            sortKey={sortKey as string}
            {sortDirection}
            emptyText={searchQuery ? '没有找到匹配的供应商' : '暂无供应商'}
        >
            {#snippet cellRender({ item, column, value }: { item: Supplier; column: { key: string }; value: unknown })}
                {#if column.key === 'code'}
                    <span class="font-mono text-sm text-gray-500 bg-gray-100 px-2 py-1 rounded">{value}</span>
                {:else if column.key === 'name'}
                    <a href="/supplier/{item.id}" class="text-gray-900 hover:text-blue-600 hover:underline">{value}</a>
                {:else}
                    {value || '-'}
                {/if}
            {/snippet}
        </DataTable>
        
        <div class="mt-4 text-gray-500 text-sm">
            共 {sortedSuppliers.length} 个供应商
        </div>
        {#if truncated}
            <p class="mt-2 text-sm text-amber-600">
                供应商数量超过单次加载上限（2000 条），仅显示前 2000 条，请使用搜索缩小范围。
            </p>
        {/if}
    {/if}
</PageContainer>