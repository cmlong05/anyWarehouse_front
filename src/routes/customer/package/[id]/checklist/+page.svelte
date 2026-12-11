<!-- 包装清单页 — 移动端逐项核查包裹商品 -->
<!--
被依赖：ChecklistItemCard, ChecklistProgress, ChecklistToolbar
-->
<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { beforeNavigate, goto } from '$app/navigation';
    import { page } from '$app/state';
    import { packageAPI } from '$lib/api';
    import { getErrorMessage } from '$lib/utils';
    import type { PackageChecklistItem, ChecklistSummary, Package, PackageChecklistAllocation } from '$lib/shipmentTypes';
    import { Alert, Loading } from '$lib/components';
    import ChecklistProgress from './ChecklistProgress.svelte';
    import ChecklistToolbar from './ChecklistToolbar.svelte';
    import ChecklistItemCard from './ChecklistItemCard.svelte';

    let pkg = $state<Package | null>(null);
    let items = $state<PackageChecklistItem[]>([]);
    let loading = $state(true);
    let error = $state('');

    let pkgId = $derived(parseInt(page.params.id || '0'));

    let summary = $derived<ChecklistSummary>({
        total: items.length,
        checked: items.filter(i => {
            const allocs = i.allocations ?? [];
            return allocs.length > 0
                ? allocs.every(a => a.checked)
                : i.checked;
        }).length,
        // 口径与卡片/封箱校验一致：行级实点 = 各库位实点之和（无库位时取行实点）
        discrepancy_count: items.filter(i => {
            const allocs = i.allocations ?? [];
            const actual = allocs.length > 0
                ? allocs.reduce((sum, a) => sum + (a.actual_quantity ?? a.planned_quantity), 0)
                : i.actual_quantity;
            return actual === null || actual !== i.planned_quantity;
        }).length,
    });

    let readonly = $derived(pkg?.status === 'sealed');

    let pendingSaves = new Map<number, Partial<PackageChecklistItem>>();
    let pendingAllocSaves = new Map<number, Partial<PackageChecklistAllocation>>();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let allocDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    // 串行化保存：上一轮请求完成后再发下一轮，避免旧请求晚于新请求落库
    let itemFlushInFlight: Promise<boolean> | null = null;
    let allocFlushInFlight: Promise<boolean> | null = null;

    async function flushSaves(keepalive = false): Promise<boolean> {
        if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
        while (itemFlushInFlight) {
            await itemFlushInFlight.catch(() => false);
        }
        const run = doFlushSaves(keepalive);
        itemFlushInFlight = run;
        try {
            return await run;
        } finally {
            if (itemFlushInFlight === run) itemFlushInFlight = null;
        }
    }

    async function doFlushSaves(keepalive: boolean): Promise<boolean> {
        const entries = Array.from(pendingSaves.entries());
        pendingSaves.clear();
        if (entries.length === 0) return true;

        const results = await Promise.allSettled(
            entries.map(([itemId, data]) => packageAPI.updateChecklistItem(pkgId, itemId, data, keepalive))
        );
        let ok = true;
        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                ok = false;
                // 保存失败时放回队列，避免静默丢失；等待期间的新编辑优先于失败快照
                const [itemId, data] = entries[index];
                pendingSaves.set(itemId, { ...data, ...(pendingSaves.get(itemId) || {}) });
            }
        });
        if (!ok) error = '部分核查结果保存失败，请检查网络后重试';
        return ok;
    }

    async function flushAllocSaves(keepalive = false): Promise<boolean> {
        if (allocDebounceTimer) { clearTimeout(allocDebounceTimer); allocDebounceTimer = null; }
        while (allocFlushInFlight) {
            await allocFlushInFlight.catch(() => false);
        }
        const run = doFlushAllocSaves(keepalive);
        allocFlushInFlight = run;
        try {
            return await run;
        } finally {
            if (allocFlushInFlight === run) allocFlushInFlight = null;
        }
    }

    async function doFlushAllocSaves(keepalive: boolean): Promise<boolean> {
        const entries = Array.from(pendingAllocSaves.entries());
        pendingAllocSaves.clear();
        if (entries.length === 0) return true;

        const jobs: Array<{ allocId: number; data: Partial<PackageChecklistAllocation>; promise: Promise<unknown> }> = [];
        for (const [allocId, data] of entries) {
            // Find which checklist item this allocation belongs to
            let matched = false;
            for (const item of items) {
                const alloc = item.allocations?.find(a => a.id === allocId);
                if (alloc) {
                    jobs.push({
                        allocId,
                        data,
                        promise: packageAPI.updateChecklistAllocation(pkgId, item.id, allocId, data, keepalive),
                    });
                    matched = true;
                    break;
                }
            }
            if (!matched) {
                pendingAllocSaves.set(allocId, { ...data, ...(pendingAllocSaves.get(allocId) || {}) });
            }
        }

        const results = await Promise.allSettled(jobs.map(job => job.promise));
        let ok = true;
        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                ok = false;
                const { allocId, data } = jobs[index];
                // 等待期间的新编辑优先于失败快照
                pendingAllocSaves.set(allocId, { ...data, ...(pendingAllocSaves.get(allocId) || {}) });
            }
        });
        if (!ok) error = '部分库位核查结果保存失败，请检查网络后重试';
        return ok;
    }

    function hasPendingSaves(): boolean {
        return pendingSaves.size > 0 || pendingAllocSaves.size > 0;
    }

    // 队列已取空但请求仍在途时也算未保存完成
    function hasUnsavedWork(): boolean {
        return hasPendingSaves() || itemFlushInFlight !== null || allocFlushInFlight !== null;
    }

    async function flushAllSaves(keepalive = false): Promise<boolean> {
        // 等待网络期间用户可能继续编辑，循环直到队列清空；上限防止持续输入导致无法离开
        for (let round = 0; round < 5; round++) {
            const itemOk = await flushSaves(keepalive);
            const allocOk = await flushAllocSaves(keepalive);
            if (!itemOk || !allocOk) return false;
            // 队列可能已被并发的 debounce flush 清空，需连同在途请求一起等待
            if (!hasUnsavedWork()) return true;
        }
        error = '仍有未保存的核查结果，请稍后重试';
        return false;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
        if (!hasUnsavedWork()) return;
        event.preventDefault();
        event.returnValue = '';
        // keepalive 让请求在页面卸载后仍有机会完成
        void flushSaves(true);
        void flushAllocSaves(true);
    }

    // 客户端导航前先把未完成的保存落库，失败则取消导航
    let flushingForNavigation = false;
    beforeNavigate(({ cancel, to, type, delta, willUnload }) => {
        if (willUnload || flushingForNavigation || !hasUnsavedWork() || !to) return;
        cancel();
        flushingForNavigation = true;
        void (async () => {
            try {
                if (!(await flushAllSaves())) return;
                if (type === 'popstate' && delta) {
                    // 后退/前进被取消后历史指针已复原，保存完再重放同一跳转，避免多压一条历史记录
                    history.go(delta);
                    return;
                }
                await goto(to.url.href);
            } finally {
                flushingForNavigation = false;
            }
        })();
    });

    function scheduleSave(itemId: number, data: Partial<PackageChecklistItem>) {
        pendingSaves.set(itemId, { ...(pendingSaves.get(itemId) || {}), ...data });
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => { void flushSaves(true); }, 500);
    }

    function handleItemChange(item: PackageChecklistItem) {
        items = items.map(i => i.id === item.id ? item : i);
        scheduleSave(item.id, {
            checked: item.checked,
            actual_quantity: item.actual_quantity,
            notes: item.notes,
        });
    }

    function handleAllocChange(alloc: PackageChecklistAllocation) {
        // Update the allocation in-place within the items array
        items = items.map(i => {
            const allocs = i.allocations;
            if (!allocs) return i;
            const updated = allocs.map(a => a.id === alloc.id ? alloc : a);
            return { ...i, allocations: updated };
        });
        pendingAllocSaves.set(alloc.id, {
            checked: alloc.checked,
            actual_quantity: alloc.actual_quantity,
        });
        if (allocDebounceTimer) clearTimeout(allocDebounceTimer);
        allocDebounceTimer = setTimeout(() => { void flushAllocSaves(true); }, 500);
    }

    async function handleCheckAll() {
        if (readonly) return;
        const updated = items.map(i => {
            const allocs = (i.allocations ?? []).map(a => ({
                ...a, checked: true, actual_quantity: a.planned_quantity
            }));
            return { ...i, checked: true, allocations: allocs };
        });
        items = updated;
        for (const item of updated) {
            scheduleSave(item.id, { checked: true });
            for (const alloc of (item.allocations ?? [])) {
                pendingAllocSaves.set(alloc.id, { checked: true, actual_quantity: alloc.planned_quantity });
            }
        }
        void flushSaves(true);
        void flushAllocSaves(true);
    }

    async function handleUncheckAll() {
        if (readonly) return;
        const updated = items.map(i => {
            const allocs = (i.allocations ?? []).map(a => ({ ...a, checked: false }));
            return { ...i, checked: false, allocations: allocs };
        });
        items = updated;
        for (const item of updated) {
            scheduleSave(item.id, { checked: false });
            for (const alloc of (item.allocations ?? [])) {
                pendingAllocSaves.set(alloc.id, { checked: false });
            }
        }
        void flushSaves(true);
        void flushAllocSaves(true);
    }

    async function loadChecklist() {
        try {
            error = '';
            pkg = await packageAPI.get(pkgId);
            const data = await packageAPI.initChecklist(pkgId);
            items = data;
        } catch (e) {
            error = getErrorMessage(e, '加载核查清单失败');
        } finally {
            loading = false;
        }
    }

    onMount(() => {
        loadChecklist();
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    });

    onDestroy(() => {
        void flushSaves();
        void flushAllocSaves();
    });
</script>

<svelte:head>
    <title>包装清单 - {pkg?.package_no || '加载中...'} - AnyWarehouse</title>
</svelte:head>

<div class="flex h-dvh flex-col bg-gray-50">
    <!-- Fixed header -->
    <div class="flex-shrink-0 border-b border-gray-200 bg-white">
        <div class="flex items-center gap-3 px-4 h-14">
            <button
                class="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-md border border-gray-300 bg-white px-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                onclick={() => goto(`/customer/package/${pkgId}`)}
            >
                ← 返回
            </button>
            <h1 class="text-lg font-bold text-gray-900 truncate">
                包裹 {pkg?.package_no ?? '...'}
            </h1>
            {#if readonly}
                <span class="ml-auto rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">只读</span>
            {/if}
        </div>
        <ChecklistProgress {summary} />
    </div>

    <!-- Messages -->
    {#if error}
        <div class="flex-shrink-0 px-4 pt-3">
            <Alert error={{ message: error }} />
        </div>
    {/if}

    <!-- Scrollable item list -->
    <div class="flex-1 overflow-y-auto px-4 py-3">
        {#if loading}
            <Loading />
        {:else if items.length === 0}
            <div class="flex items-center justify-center py-16 text-gray-400">
                <p>暂无商品</p>
            </div>
        {:else}
            <div class="flex flex-col gap-3 pb-4">
                {#each items as item (item.id)}
                    <ChecklistItemCard {item} {readonly} onchange={handleItemChange} onallocchange={handleAllocChange} />
                {/each}
            </div>
        {/if}
    </div>

    <!-- Fixed bottom toolbar -->
    {#if !loading && items.length > 0}
        <div class="flex-shrink-0">
            <ChecklistToolbar {summary} oncheckall={handleCheckAll} onuncheckall={handleUncheckAll} />
        </div>
    {/if}
</div>
