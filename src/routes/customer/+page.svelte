<!-- 客户列表页 -->
<!--
被依赖：无
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import { goto } from '$app/navigation';
    import { customerAPI } from '$lib/api';
    import { config } from '$lib/config';
    import type { Customer } from '$lib/schemas';
    import { DataTable, FilterPanel, Pagination } from '$lib/components/ui';
    import FormField from '$lib/components/ui/FormField.svelte';
    import Svelecte from 'svelecte';
    import { sortByKey, toggleSortKey } from '$lib/utils/sort';
    import { Alert } from '$lib/components';
    import { PageContainer, PageHeader } from '$lib/components/layout';
    import Plus from 'lucide-svelte/icons/plus';
    
    let customers = $state<Customer[]>([]);
    let loading = $state(true);
    let error = $state('');
    let selectedCustomerId = $state<number | null>(null);
    // 等级筛选：多选，默认不选中"临时客户"
    let levelFilter = $state<any[]>(['VIP', 'NORMAL']);
    let statusFilter = $state<any[]>(['ACTIVE']);
    let sortKey = $state<keyof Customer>('code');
    let sortDirection = $state<'asc' | 'desc'>('asc');
    let currentPage = $state(1);
    let totalCount = $state(0);
    let totalPages = $state(1);
    const pageSize = 20;
    
    const levelOptions = [
        { value: 'VIP', label: 'VIP客户' },
        { value: 'NORMAL', label: '普通客户' },
        { value: 'TEMP', label: '临时客户' }
    ];
    
    const statusOptions = [
        { value: 'ACTIVE', label: '活跃' },
        { value: 'INACTIVE', label: '停用' }
    ];
    
    // 表格列定义
    const columns = [
        { key: 'code', title: '客户编号', width: '120px', sortable: true },
        { key: 'name', title: '客户名称', sortable: true },
        { key: 'contact_name', title: '联系人', sortable: true },
        { key: 'phone', title: '电话', sortable: true },
        { key: 'level', title: '等级', width: '100px', sortable: true },
        { key: 'status', title: '状态', width: '100px', sortable: true },
    ];

    const sortedCustomers = $derived.by(() => {
        return sortByKey(customers, sortKey, sortDirection);
    });

    const levelFilterActive = $derived(
        levelFilter.length > 0 && levelFilter.length < levelOptions.length
    );
    const statusFilterActive = $derived(
        statusFilter.length > 0 && statusFilter.length < statusOptions.length
    );

    const customerSearchUrl = $derived(
        `${config.API_BASE_URL}/customer/customer/?search=[query]&page_size=20`
    );

    function toCustomerOptions(json: unknown): { value: number; label: string }[] {
        const payload = json as Customer[] | { results?: Customer[] };
        const rows = Array.isArray(payload) ? payload : payload?.results ?? [];
        return rows.map((customer) => ({
            value: customer.id,
            label: customer.code ? `${customer.code} · ${customer.name}` : customer.name
        }));
    }
    
    // 等级徽章样式
    function getLevelClass(level: string): string {
        const classes: Record<string, string> = {
            VIP: 'bg-yellow-100 text-yellow-700',
            NORMAL: 'bg-blue-100 text-blue-700',
            TEMP: 'bg-gray-100 text-gray-600',
        };
        return classes[level] || 'bg-gray-100 text-gray-600';
    }
    
    async function loadCustomers() {
        loading = true;
        error = '';
        try {
            const params: {
                ids?: string;
                level?: string;
                status?: string;
                page: number;
                page_size: number;
            } = {
                page: currentPage,
                page_size: pageSize,
            };
            if (selectedCustomerId !== null) params.ids = String(selectedCustomerId);
            if (levelFilter.length > 0 && levelFilter.length < levelOptions.length) {
                const levels = levelFilter.map(v => typeof v === 'string' ? v : (v && v.value) ? v.value : undefined).filter(Boolean);
                if (levels.length) params.level = levels.join(',');
            }
            if (statusFilter.length > 0 && statusFilter.length < statusOptions.length) {
                const statuses = statusFilter.map(v => typeof v === 'string' ? v : (v && v.value) ? v.value : undefined).filter(Boolean);
                if (statuses.length) params.status = statuses.join(',');
            }
            
            const result = await customerAPI.list(params) as
                | Customer[]
                | { results: Customer[]; count?: number };
            if (Array.isArray(result)) {
                customers = result;
                totalCount = result.length;
                totalPages = 1;
            } else {
                customers = result.results;
                totalCount = result.count ?? customers.length;
                totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
            }
        } catch (err) {
            error = err instanceof Error ? err.message : '加载客户列表失败';
        } finally {
            loading = false;
        }
    }
    
    function viewDetail(customer: Customer) {
        goto(`/customer/${customer.id}`);
    }
    
    function resetFilters() {
        selectedCustomerId = null;
        levelFilter = ['VIP', 'NORMAL'];
        statusFilter = ['ACTIVE'];
        currentPage = 1;
        loadCustomers();
    }

    function applyFilters() {
        currentPage = 1;
        loadCustomers();
    }

    function toggleSort(key: keyof Customer) {
        const next = toggleSortKey(sortKey, sortDirection, key);
        sortKey = next.sortKey;
        sortDirection = next.sortDirection;
    }
    
    onMount(() => {
        loadCustomers();
    });
</script>

<svelte:head>
    <title>客户管理 - AnyWarehouse</title>
</svelte:head>

<PageContainer>
    <PageHeader title="客户管理">
        {#snippet actions()}
            <button
                type="button"
                class="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg shadow-md hover:bg-blue-700 hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                onclick={() => goto('/customer/add')}
            >
                <Plus class="h-5 w-5" />
                添加
            </button>
        {/snippet}
    </PageHeader>
    
    {#if error}
        <Alert {error} onDismiss={() => error = ''} />
    {/if}
    
    <!-- 筛选区域 -->
    <FilterPanel onReset={resetFilters}>
        <FormField label="搜索" for="customer-search">
            <div class="min-w-[240px]">
                <Svelecte
                    inputId="customer-search"
                    bind:value={selectedCustomerId}
                    valueAsObject={false}
                    emitValues={true}
                    valueField="value"
                    labelField="label"
                    placeholder="搜索客户编号、名称、联系人..."
                    searchable={true}
                    clearable={true}
                    minQuery={1}
                    fetch={customerSearchUrl}
                    fetchCallback={toCustomerOptions}
                    onChange={applyFilters}
                />
            </div>
        </FormField>
        
        <FormField label="等级" for="level-filter">
            <div class="min-w-[180px]">
                <Svelecte
                    options={levelOptions}
                    bind:value={levelFilter}
                    multiple={true}
                    emitValues={true}
                    closeAfterSelect={false}
                    keepSelectionInList={false}
                    collapseSelection={null}
                    valueField="value"
                    labelField="label"
                    placeholder="选择等级"
                    onChange={applyFilters}
                />
            </div>
        </FormField>
        
        <FormField label="状态" for="status-filter">
            <div class="min-w-[180px]">
                <Svelecte
                    options={statusOptions}
                    bind:value={statusFilter}
                    multiple={true}
                    emitValues={true}
                    closeAfterSelect={false}
                    keepSelectionInList={false}
                    collapseSelection={null}
                    valueField="value"
                    labelField="label"
                    placeholder="选择状态"
                    onChange={applyFilters}
                />
            </div>
        </FormField>
    </FilterPanel>
    
    {#if !loading && customers.length === 0}
        <div class="text-center py-12 bg-white rounded-lg shadow">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-16 w-16 mx-auto mb-4 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <p class="text-gray-500 mb-4">{selectedCustomerId !== null || levelFilterActive || statusFilterActive ? '没有找到匹配的客户' : '暂无客户'}</p>
            {#if selectedCustomerId === null && !levelFilterActive && !statusFilterActive}
                <button
                    type="button"
                    class="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    onclick={() => goto('/customer/add')}
                >
                    添加第一个客户
                </button>
            {:else}
                <button
                    type="button"
                    class="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors"
                    onclick={resetFilters}
                >
                    清除筛选
                </button>
            {/if}
        </div>
    {:else}
        <DataTable
            data={sortedCustomers}
            {columns}
            {loading}
            clickable={true}
            onRowClick={viewDetail}
            onHeaderClick={(key) => toggleSort(key as keyof Customer)}
            sortKey={sortKey as string}
            {sortDirection}
            emptyText={selectedCustomerId !== null || levelFilterActive || statusFilter ? '没有找到匹配的客户' : '暂无客户'}
        >
            {#snippet cellRender({ item, column, value }: { item: Customer; column: { key: string }; value: unknown })}
                {#if column.key === 'code'}
                    <span class="font-mono text-sm text-gray-600 bg-gray-100 px-2 py-0.5 rounded">{value}</span>
                {:else if column.key === 'level'}
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium {getLevelClass(value as string)}">
                        {levelOptions.find(o => o.value === value)?.label || value}
                    </span>
                {:else if column.key === 'status'}
                    {#if value === 'ACTIVE'}
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">活跃</span>
                    {:else}
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">停用</span>
                    {/if}
                {:else if column.key === 'contact_name' || column.key === 'phone'}
                    <span class="text-gray-500">{value || '-'}</span>
                {:else if column.key === 'name'}
                    <a href="/customer/{item.id}" class="text-gray-900 hover:text-blue-600 hover:underline">{value}</a>
                {:else}
                    <span class="text-gray-900">{value}</span>
                {/if}
            {/snippet}
        </DataTable>
        
        <div class="mt-4 text-sm text-gray-500">
            共 {totalCount} 个客户
        </div>
        <Pagination
            page={currentPage}
            {totalCount}
            {totalPages}
            disabled={loading}
            showInfo={false}
            onPageChange={(p) => { currentPage = p; loadCustomers(); }}
        />
    {/if}
</PageContainer>
