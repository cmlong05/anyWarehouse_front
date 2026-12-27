<!-- 电商平台商品看板（速卖通 / eBay 共用） -->
<!--
被依赖：
- `routes/ecommerce/aliexpress/+page.svelte`
- `routes/ecommerce/ebay/+page.svelte`
-->
<script lang="ts">
    import { onMount, untrack } from 'svelte';
    import { goto } from '$app/navigation';
    import { page } from '$app/state';
    import { ecommerceAPI, type EcommerceRefreshStatus } from '$lib/api';
    import type {
        EcommerceSummary,
        PlatformLinkStatus,
        PlatformListing,
        PlatformListingItemLink,
        PlatformSku,
    } from '$lib';
    import { logger } from '$lib/logger';
    import { getErrorMessage } from '$lib/utils';
    import { toggleSortKey, type SortDirection } from '$lib/utils/sort';
    import { showAlert } from '$lib/stores/dialog.svelte';
    import { PageContainer, PageHeader } from '$lib/components/layout';

    let {
        platform,
        title,
        nameEn,
    }: {
        platform: 'aliexpress' | 'ebay';
        title: string;
        nameEn: string;
    } = $props();

    const platformPath = $derived(`/ecommerce/${platform}`);

    const STATUS_META: Record<PlatformLinkStatus, { label: string; className: string }> = {
        valid: { label: '有效', className: 'bg-green-100 text-green-700' },
        out_of_stock: { label: '缺货', className: 'bg-amber-100 text-amber-700' },
        invalid: { label: '失效', className: 'bg-red-100 text-red-700' },
        unknown: { label: '未知', className: 'bg-gray-100 text-gray-600' },
    };

    function getInitialStatus(): PlatformLinkStatus | '' {
        const status = page.url.searchParams.get('status');
        if (status === 'valid' || status === 'out_of_stock' || status === 'invalid' || status === 'unknown') {
            return status;
        }
        return '';
    }

    let summary = $state<EcommerceSummary>({
        total: 0,
        valid: 0,
        out_of_stock: 0,
        invalid: 0,
        unknown: 0,
    });
    let listings = $state<PlatformListing[]>([]);
    let loading = $state(true);
    let loadingMore = $state(false);
    let hasMore = $state(true);
    let nextPage = $state(1);
    let error = $state('');
    let searchQuery = $state('');
    let statusFilter = $state<PlatformLinkStatus | ''>(untrack(() => getInitialStatus()));
    let sortKey = $state('');
    let sortDirection = $state<SortDirection>('asc');
    let refreshing = $state(false);
    let progressChecked = $state(0);
    let progressTotal = $state(0);
    let refreshStatus = $state<EcommerceRefreshStatus | null>(null);
    let refreshResult = $state<{
        variant: 'success' | 'warning' | 'error';
        title: string;
        message: string;
        details?: string;
    } | null>(null);

    const RESULT_STYLES: Record<
        'success' | 'warning' | 'error',
        { card: string; icon: string; symbol: string }
    > = {
        success: {
            card: 'border-green-200 bg-green-50 text-green-800',
            icon: 'bg-green-600 text-white',
            symbol: '✓',
        },
        warning: {
            card: 'border-amber-200 bg-amber-50 text-amber-800',
            icon: 'bg-amber-500 text-white',
            symbol: '!',
        },
        error: {
            card: 'border-red-200 bg-red-50 text-red-800',
            icon: 'bg-red-600 text-white',
            symbol: '×',
        },
    };

    const progressPercent = $derived(
        refreshStatus && refreshStatus.total > 0
            ? Math.min(100, Math.round((refreshStatus.checked / refreshStatus.total) * 100))
            : 0,
    );

    const refreshStageText = $derived.by(() => {
        const status = refreshStatus;
        if (!status) return '';
        if (status.checked === 0) return '正在获取卖家后台数据（首批可能需要 20–60 秒）';
        if (status.checked < status.total) return '正在检查平台商品并写入本地（每批约 10 条）';
        return '正在保存结果并收尾…';
    });

    const currentResultStyle = $derived(
        refreshResult ? RESULT_STYLES[refreshResult.variant] : RESULT_STYLES.success,
    );

    const POLL_INTERVAL_MS = 2000;
    const MAX_POLL_FAILURES = 3;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshSession = 0;

    interface PlatformTableRow {
        key: string;
        item: PlatformListing;
        link: PlatformListingItemLink | null;
        sku: PlatformSku | null;
        stock: number | null;
        recentSales: number | null;
        rowSpan: number;
        isFirst: boolean;
    }

    function getSkuLabel(sku: PlatformSku): string {
        return sku.sku_code || sku.sku_id || '—';
    }

    function getSkuTitle(sku: PlatformSku): string {
        const base = '平台 SKU，未匹配本地物品';
        return sku.sku_info ? `${base}：${sku.sku_info}` : base;
    }

    function compareNullable(
        a: number | null,
        b: number | null,
        direction: SortDirection,
        indexA: number,
        indexB: number,
    ): number {
        if (a === null && b === null) return indexA - indexB;
        if (a === null) return 1;
        if (b === null) return -1;
        if (a !== b) return (a - b) * (direction === 'asc' ? 1 : -1);
        return indexA - indexB;
    }

    const tableRows: PlatformTableRow[] = $derived.by(() => {
        const rows: PlatformTableRow[] = [];
        for (const item of listings) {
            const links = item.item_links ?? [];
            const skus = item.skus ?? [];
            if (skus.length > 0) {
                const entries = skus.map((sku, index) => {
                    const skuCode = String(sku.sku_code ?? '');
                    const link = links.find((candidate) => String(candidate.sku ?? '') === skuCode) ?? null;
                    let sortValue: number | null = null;
                    if (sortKey === 'stock') sortValue = sku.stock;
                    else if (sortKey === 'recent_sales') sortValue = sku.recent_sales;
                    else if (sortKey === 'local_stock') sortValue = link ? link.total_storage : null;
                    return { sku, link, index, sortValue };
                });
                if (sortKey === 'stock' || sortKey === 'recent_sales' || sortKey === 'local_stock') {
                    entries.sort((a, b) =>
                        compareNullable(a.sortValue, b.sortValue, sortDirection, a.index, b.index),
                    );
                }
                entries.forEach((entry, rowIndex) => {
                    rows.push({
                        key: `${item.id}:sku:${entry.sku.sku_id || entry.index}`,
                        item,
                        link: entry.link,
                        sku: entry.sku,
                        stock: entry.sku.stock,
                        recentSales: entry.sku.recent_sales,
                        rowSpan: entries.length,
                        isFirst: rowIndex === 0,
                    });
                });
                continue;
            }
            if (links.length === 0) {
                rows.push({
                    key: `${item.id}:item:none`,
                    item,
                    link: null,
                    sku: null,
                    stock: item.stock,
                    recentSales: item.recent_sales,
                    rowSpan: 1,
                    isFirst: true,
                });
                continue;
            }
            const linkEntries = links.map((link, index) => ({
                link,
                index,
                sortValue: typeof link.total_storage === 'number' ? link.total_storage : null,
            }));
            if (sortKey === 'local_stock') {
                linkEntries.sort((a, b) =>
                    compareNullable(a.sortValue, b.sortValue, sortDirection, a.index, b.index),
                );
            }
            linkEntries.forEach((entry, rowIndex) => {
                rows.push({
                    key: `${item.id}:item:${entry.link.id}`,
                    item,
                    link: entry.link,
                    sku: null,
                    stock: item.stock,
                    recentSales: item.recent_sales,
                    rowSpan: linkEntries.length,
                    isFirst: rowIndex === 0,
                });
            });
        }
        return rows;
    });

    const summaryCards = $derived([
        { key: '' as const, label: '链接数', value: summary.total },
        { key: 'valid' as const, label: '有效', value: summary.valid },
        { key: 'invalid' as const, label: '失效', value: summary.invalid },
        { key: 'out_of_stock' as const, label: '缺货', value: summary.out_of_stock },
    ]);

    // 请求序号：只采纳最后一次搜索/筛选/翻页的响应
    let loadToken = 0;
    let summaryToken = 0;
    let searchDebounce: ReturnType<typeof setTimeout> | null = null;

    function observeSentinel(node: HTMLElement) {
        const observer = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting) loadMore();
        }, { rootMargin: '200px' });
        observer.observe(node);
        return {
            destroy() {
                observer.disconnect();
            },
        };
    }

    async function loadSummary() {
        const token = ++summaryToken;
        try {
            const result = await ecommerceAPI.summary(platform);
            if (token !== summaryToken) return;
            summary = result;
        } catch (err) {
            if (token !== summaryToken) return;
            logger.error('加载平台商品统计失败:', err);
        }
    }

    async function loadListings() {
        const token = ++loadToken;
        loading = true;
        loadingMore = false;
        error = '';
        listings = [];
        nextPage = 1;
        hasMore = true;
        try {
            const response = await ecommerceAPI.listListings({
                platform,
                link_status: statusFilter || undefined,
                search: searchQuery || undefined,
                ordering: sortKey ? (sortDirection === 'desc' ? '-' : '') + sortKey : undefined,
                page: 1,
                page_size: 20,
            });
            if (token !== loadToken) return;
            listings = response.results || [];
            hasMore = Boolean(response.next) && listings.length > 0;
            nextPage = 2;
        } catch (err) {
            if (token !== loadToken) return;
            error = getErrorMessage(err, '加载平台商品失败');
            logger.error('Load listings error:', err);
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
            const response = await ecommerceAPI.listListings({
                platform,
                link_status: statusFilter || undefined,
                search: searchQuery || undefined,
                ordering: sortKey ? (sortDirection === 'desc' ? '-' : '') + sortKey : undefined,
                page: nextPage,
                page_size: 20,
            });
            if (token !== loadToken) return;
            const results = response.results || [];
            if (results.length === 0) {
                hasMore = false;
                return;
            }
            listings = [...listings, ...results];
            hasMore = Boolean(response.next);
            nextPage += 1;
        } catch (err) {
            if (token !== loadToken) return;
            error = getErrorMessage(err, '加载平台商品失败');
            logger.error('Load more error:', err);
            hasMore = false;
        } finally {
            if (token === loadToken) loadingMore = false;
        }
    }

    function handleSearchInput() {
        if (searchDebounce) clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => {
            loadListings();
        }, 300);
    }

    function selectStatus(status: PlatformLinkStatus | '') {
        statusFilter = status;
        if (status) {
            goto(`?status=${status}`, { replaceState: true, noScroll: true, keepFocus: true });
        } else {
            goto(platformPath, { replaceState: true, noScroll: true, keepFocus: true });
        }
        loadListings();
    }

    function handleReset() {
        if (searchDebounce) clearTimeout(searchDebounce);
        searchQuery = '';
        if (statusFilter) {
            statusFilter = '';
            goto(platformPath, { replaceState: true, noScroll: true, keepFocus: true });
        }
        loadListings();
    }

    function retryLoad() {
        loadSummary();
        loadListings();
    }

    function toggleSort(key: string) {
        const next = toggleSortKey(sortKey, sortDirection, key);
        sortKey = next.sortKey;
        sortDirection = next.sortDirection;
        loadListings();
    }

    function stopPoll() {
        if (pollTimer !== null) {
            clearTimeout(pollTimer);
            pollTimer = null;
        }
    }

    function resetRefreshState() {
        refreshSession += 1;
        stopPoll();
        refreshing = false;
        progressChecked = 0;
        progressTotal = 0;
        refreshStatus = null;
        refreshResult = null;
    }

    function applyRefreshStatus(status: EcommerceRefreshStatus) {
        refreshStatus = status;
        progressChecked = status.checked ?? 0;
        progressTotal = status.total ?? 0;
    }

    function dismissRefreshResult() {
        refreshResult = null;
        refreshStatus = null;
    }

    function formatClockTime(value: string | null): string {
        if (!value) return '—';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '—';
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        const seconds = String(date.getSeconds()).padStart(2, '0');
        return `${hours}:${minutes}:${seconds}`;
    }

    function formatRefreshDuration(status: EcommerceRefreshStatus): string {
        if (!status.started_at || !status.finished_at) return '';
        const start = new Date(status.started_at).getTime();
        const end = new Date(status.finished_at).getTime();
        if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '';
        return `${Math.round((end - start) / 1000)} 秒`;
    }

    function schedulePoll(session: number, platformName: string, failures: number) {
        stopPoll();
        pollTimer = setTimeout(() => {
            pollTimer = null;
            void pollRefreshStatus(session, platformName, failures);
        }, POLL_INTERVAL_MS);
    }

    async function finishRefresh(session: number, status: EcommerceRefreshStatus) {
        refreshStatus = status;
        try {
            await Promise.all([loadSummary(), loadListings()]);
            if (session !== refreshSession) return;
            let alertTitle = '';
            let alertMessage = '';
            let alertVariant: 'success' | 'warning' | 'error' = 'success';
            const summaryText = `共 ${status.total} 条，已检查 ${status.checked} 条，已更新 ${status.updated} 条`;
            if (status.skipped) {
                const message = '数据接口未配置，请先在系统设置中填写电商平台数据接口。';
                refreshResult = { variant: 'warning', title: '未执行检查', message };
                alertTitle = '未执行检查';
                alertMessage = message;
                alertVariant = 'warning';
            } else if (status.error) {
                refreshResult = {
                    variant: 'warning',
                    title: '检查完成但存在错误',
                    message: summaryText,
                    details: status.error,
                };
                alertTitle = '检查结果';
                alertMessage = `检查完成，但存在错误：${status.error}`;
                alertVariant = 'warning';
            } else {
                const duration = formatRefreshDuration(status);
                refreshResult = {
                    variant: 'success',
                    title: '检查成功',
                    message: duration ? `${summaryText}，耗时 ${duration}` : summaryText,
                };
                alertTitle = '检查结果';
                alertMessage = `检查完成：共 ${status.total} 条，更新 ${status.updated} 条`;
                alertVariant = 'success';
            }
            refreshing = false;
            progressChecked = 0;
            progressTotal = 0;
            await showAlert(alertMessage, { title: alertTitle, variant: alertVariant });
        } finally {
            if (session === refreshSession) {
                refreshing = false;
                progressChecked = 0;
                progressTotal = 0;
            }
        }
    }

    async function pollRefreshStatus(session: number, platformName: string, failures: number) {
        if (session !== refreshSession) return;
        let status: EcommerceRefreshStatus;
        try {
            status = await ecommerceAPI.refreshStatus(platformName);
        } catch (err) {
            if (session !== refreshSession) return;
            logger.error('查询检查进度失败:', err);
            const nextFailures = failures + 1;
            if (nextFailures < MAX_POLL_FAILURES) {
                schedulePoll(session, platformName, nextFailures);
                return;
            }
            stopPoll();
            refreshing = false;
            progressChecked = 0;
            progressTotal = 0;
            refreshResult = {
                variant: 'error',
                title: '检查状态查询失败',
                message: '查询检查进度失败，请稍后重试。',
            };
            await showAlert('查询检查进度失败，请稍后重试。', {
                title: '检查状态',
                variant: 'error',
            });
            return;
        }
        if (session !== refreshSession) return;
        applyRefreshStatus(status);
        if (status.running) {
            schedulePoll(session, platformName, 0);
            return;
        }
        stopPoll();
        await finishRefresh(session, status);
    }

    async function initRefreshStatus(session: number, platformName: string) {
        try {
            const status = await ecommerceAPI.refreshStatus(platformName);
            if (session !== refreshSession || !status.running) return;
            refreshing = true;
            applyRefreshStatus(status);
            schedulePoll(session, platformName, 0);
        } catch (err) {
            if (session !== refreshSession) return;
            logger.error('加载检查状态失败:', err);
            refreshResult = {
                variant: 'error',
                title: '检查状态',
                message: getErrorMessage(err, '加载检查状态失败，请稍后重试'),
            };
        }
    }

    async function handleRefresh() {
        if (refreshing) return;
        const platformName = platform;
        const session = ++refreshSession;
        stopPoll();
        refreshing = true;
        progressChecked = 0;
        progressTotal = 0;
        refreshStatus = null;
        refreshResult = null;
        try {
            const result = await ecommerceAPI.refresh(platformName);
            if (session !== refreshSession) return;
            if (result.skipped) {
                await finishRefresh(session, result);
                return;
            }
            applyRefreshStatus(result);
            if (result.running) {
                schedulePoll(session, platformName, 0);
                return;
            }
            await finishRefresh(session, result);
        } catch (err) {
            if (session !== refreshSession) return;
            const message = getErrorMessage(err, '检查失败');
            logger.error('刷新平台商品失败:', err);
            refreshing = false;
            progressChecked = 0;
            progressTotal = 0;
            refreshStatus = null;
            refreshResult = { variant: 'error', title: '检查失败', message };
            await showAlert(message, { title: '检查失败', variant: 'error' });
        }
    }

    function formatPrice(listing: PlatformListing): string {
        if (listing.price === null) return '—';
        return listing.price;
    }

    function formatLocalTime(value: string | null): string {
        if (!value) return '—';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '—';
        const year = String(date.getFullYear() % 100).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}/${month}/${day}`;
    }

    // platform 变化（组件复用时）重新初始化检查状态
    $effect(() => {
        const currentPlatform = platform;
        untrack(() => {
            sortKey = '';
            sortDirection = 'asc';
            resetRefreshState();
            void initRefreshStatus(refreshSession, currentPlatform);
        });
        return () => {
            refreshSession += 1;
            stopPoll();
        };
    });

    onMount(() => {
        loadSummary();
        loadListings();
        return () => {
            if (searchDebounce) clearTimeout(searchDebounce);
        };
    });
</script>

<svelte:head>
    <title>{title} - 平台商品看板</title>
</svelte:head>

{#snippet sortableHeader(label: string, key: string, align: 'left' | 'right')}
    <th
        class="cursor-pointer select-none px-2 py-2.5 {align === 'right'
            ? 'text-right'
            : 'text-left'} text-sm font-semibold text-gray-700 whitespace-nowrap hover:bg-gray-100"
        onclick={() => toggleSort(key)}
    >
        <span class="inline-flex items-center gap-1">
            <span>{label}</span>
            <span class="text-xs text-gray-500">
                {sortKey === key ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'}
            </span>
        </span>
    </th>
{/snippet}

<PageContainer maxWidth="xl">
    <PageHeader title={title} subtitle={`${nameEn} · 平台商品看板`} showBack>
        {#snippet actions()}
            <button
                type="button"
                onclick={handleRefresh}
                disabled={refreshing}
                class="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
                {refreshing
                    ? progressTotal > 0
                        ? `检查中... ${progressChecked}/${progressTotal}`
                        : '检查中...'
                    : '立即检查'}
            </button>
        {/snippet}
    </PageHeader>

    <div class="space-y-4">
        {#if refreshing && refreshStatus}
            <div class="rounded-lg border border-blue-200 bg-white p-4 shadow">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                        <svg class="h-4 w-4 animate-spin text-blue-600" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                        </svg>
                        <h2 class="text-sm font-semibold text-gray-900">正在检查平台商品</h2>
                    </div>
                    {#if refreshStatus.started_at}
                        <span class="text-xs text-gray-500">开始时间：{formatClockTime(refreshStatus.started_at)}</span>
                    {/if}
                </div>
                <div class="mt-3">
                    {#if refreshStatus.total > 0}
                        <!-- 进度条宽度为运行时动态计算值，Tailwind 无法表达 -->
                        <div class="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                            <div
                                class="h-2 rounded-full bg-blue-600 transition-all"
                                style="width: {progressPercent}%"
                            ></div>
                        </div>
                    {:else}
                        <div class="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                            <div class="h-2 w-1/3 animate-pulse rounded-full bg-blue-500"></div>
                        </div>
                    {/if}
                </div>
                <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-700">
                    <span>已处理 {refreshStatus.checked} / {refreshStatus.total} 条（{progressPercent}%）</span>
                    <span>已更新 {refreshStatus.updated} 条</span>
                </div>
                <p class="mt-1 text-sm text-gray-600">{refreshStageText}</p>
                {#if refreshStatus.error}
                    <p class="mt-1 text-sm text-red-600">当前错误：{refreshStatus.error}</p>
                {/if}
            </div>
        {:else if refreshResult}
            <div class="rounded-lg border p-4 shadow-sm {currentResultStyle.card}">
                <div class="flex items-start justify-between gap-3">
                    <div class="flex items-start gap-2">
                        <span
                            class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold {currentResultStyle.icon}"
                            aria-hidden="true"
                        >
                            {currentResultStyle.symbol}
                        </span>
                        <div class="min-w-0">
                            <h2 class="text-sm font-semibold">{refreshResult.title}</h2>
                            <p class="mt-0.5 text-sm whitespace-pre-wrap">{refreshResult.message}</p>
                            {#if refreshResult.details}
                                <p class="mt-1 text-sm break-words whitespace-pre-wrap">
                                    错误信息：{refreshResult.details}
                                </p>
                            {/if}
                        </div>
                    </div>
                    <button
                        type="button"
                        onclick={dismissRefreshResult}
                        aria-label="关闭提示"
                        class="shrink-0 rounded px-1.5 text-lg leading-none opacity-60 transition-opacity hover:opacity-100"
                    >
                        ×
                    </button>
                </div>
            </div>
        {/if}

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {#each summaryCards as card (card.key)}
                <button
                    type="button"
                    onclick={() => selectStatus(card.key)}
                    class="rounded-lg bg-white p-4 text-left shadow transition-all {statusFilter === card.key
                        ? 'border border-blue-500 ring-2 ring-blue-500'
                        : 'border border-gray-200 hover:border-blue-300'}"
                >
                    <div class="text-xs text-gray-500">{card.label}</div>
                    <div class="mt-1 text-2xl font-bold text-gray-900">{card.value}</div>
                </button>
            {/each}
        </div>

        <div class="flex flex-wrap items-center gap-2">
            <input
                type="search"
                bind:value={searchQuery}
                oninput={handleSearchInput}
                placeholder="搜索商品 ID / 标题 / 店铺"
                aria-label="搜索商品 ID / 标题 / 店铺"
                class="w-full max-w-md rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-300"
            />
            <button
                type="button"
                onclick={handleReset}
                class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
            >
                重置
            </button>
        </div>

        {#if error}
            <div class="rounded-lg bg-white p-8 text-center shadow">
                <p class="text-sm text-red-600">{error}</p>
                <button
                    type="button"
                    onclick={retryLoad}
                    class="mt-3 inline-flex h-9 items-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
                >
                    重试
                </button>
            </div>
        {:else if loading}
            <div class="rounded-lg bg-white p-10 text-center text-sm text-gray-400 shadow">
                加载中...
            </div>
        {:else if listings.length === 0}
            <div class="rounded-lg bg-white p-10 text-center text-sm text-gray-400 shadow">
                暂无平台商品数据
            </div>
        {:else}
            <div class="overflow-x-auto rounded-lg bg-white shadow">
                <table class="w-full min-w-[1280px] table-fixed text-sm">
                    <colgroup>
                        <col class="w-[8%]" />
                        <col class="w-[18%]" />
                        <col class="w-[8%]" />
                        <col class="w-[19%]" />
                        <col class="w-[7%]" />
                        <col class="w-[6%]" />
                        <col class="w-[6%]" />
                        <col class="w-[6%]" />
                        <col class="w-[5%]" />
                        <col class="w-[6%]" />
                        <col class="w-[11%]" />
                    </colgroup>
                    <thead class="border-b border-gray-200 bg-gray-50 text-sm text-gray-700">
                        <tr>
                            {@render sortableHeader('商品ID', 'external_id', 'left')}
                            {@render sortableHeader('标题', 'title', 'left')}
                            <th class="px-2 py-2.5 text-left text-sm font-semibold text-gray-700 whitespace-nowrap">物品SKU</th>
                            <th class="px-2 py-2.5 text-left text-sm font-semibold text-gray-700 whitespace-nowrap">物品名称</th>
                            {@render sortableHeader('售价', 'price', 'right')}
                            {@render sortableHeader('本地库存', 'local_stock', 'right')}
                            {@render sortableHeader('平台库存', 'stock', 'right')}
                            {@render sortableHeader('最近销量', 'recent_sales', 'right')}
                            {@render sortableHeader('浏览量', 'views', 'right')}
                            {@render sortableHeader('状态', 'link_status', 'left')}
                            {@render sortableHeader('最后检查', 'last_checked_at', 'left')}
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-100">
                        {#each tableRows as row (row.key)}
                            {@const item = row.item}
                            {@const itemLink = row.link}
                            {@const rowUrl = item.resolved_url || item.url}
                            {@const statusMeta = STATUS_META[item.link_status] ?? STATUS_META.unknown}
                            <tr class="hover:bg-gray-50">
                                {#if row.isFirst}
                                    <td rowspan={row.rowSpan} class="truncate px-2 py-2 font-mono text-xs text-gray-700">
                                        {#if rowUrl}
                                            <a
                                                href={rowUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                class="text-blue-600 hover:underline"
                                            >
                                                {item.external_id}
                                            </a>
                                        {:else}
                                            <span>{item.external_id}</span>
                                        {/if}
                                    </td>
                                    <td rowspan={row.rowSpan} class="px-2 py-2 text-gray-900">
                                        {#if item.title}
                                            {#if rowUrl}
                                                <a
                                                    href={rowUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    class="block truncate hover:text-blue-600 hover:underline"
                                                    title={item.title}
                                                >
                                                    {item.title}
                                                </a>
                                            {:else}
                                                <span class="block truncate" title={item.title}>{item.title}</span>
                                            {/if}
                                        {:else}
                                            <span class="text-gray-400">—</span>
                                        {/if}
                                    </td>
                                {/if}
                                {#if row.sku}
                                    {#if itemLink}
                                        <td class="truncate px-2 py-2">
                                            <a
                                                href={`/item/${itemLink.item_id}`}
                                                class="block truncate font-mono text-blue-600 hover:underline"
                                                title={itemLink.name || itemLink.sku}
                                            >
                                                {itemLink.sku}
                                            </a>
                                        </td>
                                        <td class="px-2 py-2 text-gray-900">
                                            <span class="block truncate" title={itemLink.name}>{itemLink.name || '—'}</span>
                                        </td>
                                    {:else}
                                        <td class="truncate px-2 py-2 text-gray-500">
                                            <span class="block truncate" title={getSkuTitle(row.sku)}>
                                                {getSkuLabel(row.sku)}
                                            </span>
                                        </td>
                                        <td class="truncate px-2 py-2 text-gray-400">—</td>
                                    {/if}
                                {:else if itemLink}
                                    <td class="truncate px-2 py-2">
                                        <a
                                            href={`/item/${itemLink.item_id}`}
                                            class="block truncate font-mono text-blue-600 hover:underline"
                                            title={itemLink.sku}
                                        >
                                            {itemLink.sku}
                                        </a>
                                    </td>
                                    <td class="px-2 py-2 text-gray-900">
                                        <span class="block truncate" title={itemLink.name}>{itemLink.name || '—'}</span>
                                    </td>
                                {:else}
                                    <td colspan="2" class="px-2 py-2 text-gray-400">未关联</td>
                                {/if}
                                <td class="truncate px-2 py-2 text-right text-gray-900">
                                    {formatPrice(item)}
                                </td>
                                <td class="truncate px-2 py-2 text-right text-gray-700">
                                    {itemLink ? itemLink.total_storage : '—'}
                                </td>
                                <td class="truncate px-2 py-2 text-right text-gray-700">
                                    {row.stock ?? '—'}
                                </td>
                                <td class="truncate px-2 py-2 text-right text-gray-700">
                                    {row.recentSales ?? '—'}
                                </td>
                                {#if row.isFirst}
                                    <td rowspan={row.rowSpan} class="truncate px-2 py-2 text-right text-gray-700">
                                        {item.views ?? '—'}
                                    </td>
                                    <td rowspan={row.rowSpan} class="truncate px-2 py-2 whitespace-nowrap">
                                        <span
                                            class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium {statusMeta.className}"
                                        >
                                            {statusMeta.label}
                                        </span>
                                    </td>
                                    <td rowspan={row.rowSpan} class="truncate px-2 py-2 text-gray-500">
                                        {formatLocalTime(item.last_checked_at)}
                                    </td>
                                {/if}
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {/if}

        {#if loadingMore}
            <div class="py-4 text-center text-sm text-gray-400">加载中...</div>
        {/if}
        {#if hasMore && !loading && !loadingMore}
            <div use:observeSentinel class="h-1"></div>
        {/if}
    </div>
</PageContainer>
