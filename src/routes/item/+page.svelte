<!-- 物料列表页 -->
<!--
被依赖：无
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import { goto } from '$app/navigation';
    import type { BaseItem } from '$lib';
    import { itemAPI } from '$lib/api';
    import { DataTable, FormInput } from '$lib/components/ui';
    import { PageContainer, PageHeader } from '$lib/components/layout';
    import { Alert } from '$lib/components';
    import { showAlert } from '$lib/stores/dialog.svelte';
    import { logger } from '$lib/logger';
    import { getErrorMessage } from '$lib/utils';

    let items = $state<BaseItem[]>([]);
    let loading = $state(true);
    let loadingMore = $state(false);
    let hasMore = $state(true);
    let nextPage = $state(1);
    let totalCount = $state(0);
    let error = $state('');
    let searchQuery = $state('');
    let selectedItems = $state<Set<number>>(new Set());
    let searchDebounce: ReturnType<typeof setTimeout> | null = null;
    let lastSearchQuery = '';
    // 请求序号：只采纳最后一次搜索/加载的响应
    let loadToken = 0;

    onMount(() => {
        loadItems();
    });

    function observeSentinel(node: HTMLElement) {
        const observer = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting) loadMore();
        }, { rootMargin: '200px' });
        observer.observe(node);
        return {
            destroy() {
                observer.disconnect();
            }
        };
    }

    async function loadItems() {
        const token = ++loadToken;
        loading = true;
        loadingMore = false;
        error = '';
        items = [];
        totalCount = 0;
        nextPage = 1;
        hasMore = true;
        try {
            const response = await itemAPI.list({
                search: searchQuery.trim() || undefined,
                page: 1,
                page_size: 20,
            });
            if (token !== loadToken) return;
            items = response.results || [];
            totalCount = response.count ?? items.length;
            hasMore = Boolean(response.next) && items.length > 0;
            nextPage = 2;
        } catch (err) {
            if (token !== loadToken) return;
            error = getErrorMessage(err, '加载品项失败');
            logger.error('加载品项失败:', err);
            hasMore = false;
        } finally {
            if (token === loadToken) loading = false;
        }
    }

    async function loadMore() {
        if (loading || loadingMore || !hasMore) return;
        const token = loadToken;
        loadingMore = true;
        try {
            const response = await itemAPI.list({
                search: searchQuery.trim() || undefined,
                page: nextPage,
                page_size: 20,
            });
            if (token !== loadToken) return;
            const results = response.results || [];
            if (results.length === 0) {
                hasMore = false;
                return;
            }
            items = [...items, ...results];
            hasMore = Boolean(response.next);
            nextPage += 1;
        } catch (err) {
            if (token !== loadToken) return;
            error = getErrorMessage(err, '加载品项失败');
            logger.error('加载更多品项失败:', err);
            hasMore = false;
        } finally {
            if (token === loadToken) loadingMore = false;
        }
    }

    const currentPageIds = $derived(items.map((item: BaseItem) => item.id));
    const allCurrentSelected = $derived(
        items.length > 0 && items.every((item: BaseItem) => selectedItems.has(item.id))
    );

    // table column definitions
    const columns = [
        { key: 'checkbox', title: '', width: '40px' },
        { key: 'SKU', title: 'SKU', width: '120px' },
        { key: 'name', title: '品项名称' },
    ];

    function handleSearch() {
        if (searchDebounce) clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => {
            const nextQuery = searchQuery.trim();
            // 搜索条件变化时清空选择，加载更多时保留跨页选择
            if (nextQuery !== lastSearchQuery) {
                lastSearchQuery = nextQuery;
                selectedItems = new Set();
            }
            loadItems();
        }, 300);
    }

    function clearSearch() {
        if (searchDebounce) clearTimeout(searchDebounce);
        searchQuery = '';
        lastSearchQuery = '';
        selectedItems = new Set();
        loadItems();
    }

    function viewDetail(item: BaseItem) {
        goto(`/item/${item.id}`, { noScroll: true });
    }

    // toggle selection for item with given ID
    function toggleSelection(itemId: number, event: Event) {
        event.stopPropagation();
        const newSet = new Set(selectedItems);
        if (newSet.has(itemId)) {
            newSet.delete(itemId);
        } else {
            newSet.add(itemId);
        }
        selectedItems = newSet;
    }

    // toggle select all/deselect all for the loaded items
    function toggleSelectAll(event: Event) {
        event.stopPropagation();
        const next = new Set(selectedItems);
        if (allCurrentSelected) {
            currentPageIds.forEach((id) => next.delete(id));
        } else {
            currentPageIds.forEach((id) => next.add(id));
        }
        selectedItems = next;
    }

    // jump to customer quotation page
    async function goToCustomerQuotation() {
        if (selectedItems.size === 0) {
            await showAlert('请先选择至少一个物品', { title: '尚未选择物品', variant: 'warning' });
            return;
        }
        const itemIds = Array.from(selectedItems).join(',');
        goto(`/customer/quotation/add?item_ids=${itemIds}`);
    }

    // jump to supplier quotation page
    async function goToSupplierQuotation() {
        if (selectedItems.size === 0) {
            await showAlert('请先选择至少一个物品', { title: '尚未选择物品', variant: 'warning' });
            return;
        }
        const itemIds = Array.from(selectedItems).join(',');
        goto(`/supplier/quotation/add?item_ids=${itemIds}`);
    }

    // clear selection
    function clearSelection() {
        selectedItems = new Set();
    }
</script>

<svelte:head>
    <title>所有品项</title>
</svelte:head>

<PageContainer>
    <PageHeader title="所有品项">
        {#snippet actions()}
            <div class="flex gap-2">
                {#if selectedItems.size > 0}
                    <button
                        class="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                        onclick={goToCustomerQuotation}
                    >
                        客户报价 ({selectedItems.size})
                    </button>
                    <button
                        class="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors"
                        onclick={goToSupplierQuotation}
                    >
                        供应商报价 ({selectedItems.size})
                    </button>
                    <button
                        class="inline-flex items-center px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg transition-colors"
                        onclick={clearSelection}
                    >
                        清空
                    </button>
                {/if}
            </div>
        {/snippet}
    </PageHeader>

    {#if error}
        <Alert error={{ message: error }} />
    {/if}

    <!-- search box -->
    <div class="relative mb-4">
        <FormInput
            label=""
            name="search"
            value={searchQuery}
            placeholder="搜索 SKU 或品项名称..."
            oninput={(v) => { searchQuery = v; handleSearch(); }}
        />
        {#if searchQuery}
            <button
                class="absolute right-2 top-1/2 -translate-y-1/2 bg-transparent border-none text-gray-400 hover:text-gray-600 p-1 text-base leading-none"
                onclick={clearSearch}
            >
                ✕
            </button>
        {/if}
    </div>

    <!-- result statistics box -->
    <div class="mb-4 text-gray-500 text-sm">
        共 {totalCount} 个品项
        {#if selectedItems.size > 0}
            <span class="text-blue-600 font-medium">，已选择 {selectedItems.size} 个</span>
        {/if}
        {#if searchQuery}
            <span class="text-blue-500">（搜索: "{searchQuery}"）</span>
        {/if}
    </div>

    <DataTable
        data={items}
        {columns}
        loading={loading}
        clickable={true}
        onRowClick={viewDetail}
        emptyText={searchQuery ? '没有找到匹配的品项' : '暂无品项'}
    >
        {#snippet cellRender({ column, value, item })}
            {#if column.key === 'checkbox'}
                <input
                    type="checkbox"
                    checked={selectedItems.has(item.id)}
                    onchange={(e) => toggleSelection(item.id, e)}
                    onclick={(e) => e.stopPropagation()}
                    class="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
            {:else if column.key === 'SKU'}
                <a href="/item/{item.id}" class="font-mono font-semibold text-blue-500 bg-blue-50 px-2 py-1 rounded hover:underline">{value}</a>
            {:else}
                {value}
            {/if}
        {/snippet}

        {#snippet headerCellRender({ column })}
            {#if column.key === 'checkbox'}
                <input
                    type="checkbox"
                    checked={allCurrentSelected}
                    indeterminate={!allCurrentSelected && items.some((item: BaseItem) => selectedItems.has(item.id))}
                    onchange={toggleSelectAll}
                    class="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
            {:else}
                {column.title}
            {/if}
        {/snippet}
    </DataTable>

    {#if loadingMore}
        <div class="py-4 text-center text-sm text-gray-400">加载中...</div>
    {/if}
    {#if hasMore}
        <div use:observeSentinel class="h-1"></div>
    {/if}
</PageContainer>
