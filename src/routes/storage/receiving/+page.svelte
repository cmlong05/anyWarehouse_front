<!-- 待上架页 -->
<!--
被依赖：无
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import Svelecte from 'svelecte';
    import {
        inventoryMovementAPI,
        getContainerBriefs,
        getPendingPutaway,
        type PendingPutawayReceivingArea,
        type PendingPutawayRow,
    } from '$lib/api';
    import { Alert, Loading } from '$lib/components';
    import { NumberStepper, PercentageSegments } from '$lib/components/ui';
    import { buildContainerRelationSearchOptions, formatNumber, getErrorMessage, resetSvelecteScrollOnInput, safeParseInt } from '$lib/utils';
    import type { ContainerBriefID } from '$lib';

    let loading = $state(true);
    let loaded = $state(false);
    let loadError = $state<string | null>(null);
    let success = $state<string | null>(null);

    let receivingArea = $state<PendingPutawayReceivingArea | null>(null);
    let rows = $state<PendingPutawayRow[]>([]);
    let containers = $state<ContainerBriefID[]>([]);

    let targetByRow = $state<Record<string, number | null>>({});
    let quantityByRow = $state<Record<string, number>>({});
    let loadingByRow = $state<Record<string, boolean>>({});
    let rowErrors = $state<Record<string, string | null>>({});
    let loadSeq = 0;

    function rowKey(row: PendingPutawayRow): string {
        return `${row.container_id}-${row.item_id}-${row.date_added ?? ''}`;
    }

    const targetContainerOptions = $derived.by(() => {
        const areaId = receivingArea?.id;
        if (areaId == null) {
            return buildContainerRelationSearchOptions(containers);
        }

        const childrenByParent = new Map<number, number[]>();
        for (const container of containers) {
            const parentId = container.parent ?? null;
            if (parentId == null) continue;
            const children = childrenByParent.get(parentId) ?? [];
            children.push(container.id);
            childrenByParent.set(parentId, children);
        }

        const excluded = new Set<number>([areaId]);
        const stack = [areaId];
        while (stack.length > 0) {
            const current = stack.pop();
            if (current === undefined) continue;
            for (const childId of childrenByParent.get(current) ?? []) {
                if (excluded.has(childId)) continue;
                excluded.add(childId);
                stack.push(childId);
            }
        }

        return buildContainerRelationSearchOptions(
            containers.filter((container) => !excluded.has(container.id))
        );
    });

    onMount(() => {
        loadData();
    });

    async function loadData(): Promise<boolean> {
        const seq = ++loadSeq;
        loading = true;
        loadError = null;
        try {
            const [putaway, containerList] = await Promise.all([
                getPendingPutaway(),
                getContainerBriefs(),
            ]);
            if (seq !== loadSeq) return true;
            receivingArea = putaway.receiving_area ?? null;
            rows = putaway.rows ?? [];
            containers = containerList ?? [];
            loaded = true;

            const nextQuantities: Record<string, number> = {};
            const nextTargets: Record<string, number | null> = {};
            for (const row of rows) {
                const key = rowKey(row);
                const serverQuantity = safeParseInt(row.quantity, 0);
                const currentQuantity = quantityByRow[key];
                nextQuantities[key] = currentQuantity === undefined
                    ? serverQuantity
                    : Math.max(1, Math.min(safeParseInt(currentQuantity, serverQuantity), serverQuantity));
                nextTargets[key] = targetByRow[key] ?? null;
            }
            quantityByRow = nextQuantities;
            targetByRow = nextTargets;
            return true;
        } catch (err) {
            if (seq !== loadSeq) return true;
            loadError = getErrorMessage(err, '加载待上架列表失败');
            return false;
        } finally {
            if (seq === loadSeq) loading = false;
        }
    }

    function parseContainerId(value: unknown): number | null {
        if (value === null || value === undefined || value === '') return null;
        const candidate = typeof value === 'object'
            ? (value as { value?: unknown }).value
            : value;
        if (candidate === null || candidate === undefined || candidate === '') return null;
        const parsed = safeParseInt(candidate as string | number, -1);
        return parsed > 0 ? parsed : null;
    }

    function handleTargetChange(key: string, value: unknown) {
        targetByRow = { ...targetByRow, [key]: parseContainerId(value) };
    }

    function setRowError(key: string, message: string | null) {
        rowErrors = { ...rowErrors, [key]: message };
    }

    async function moveRow(row: PendingPutawayRow) {
        const key = rowKey(row);
        if (loadingByRow[key]) return;

        const target = targetByRow[key] ?? null;
        if (target == null) {
            setRowError(key, '请选择目标容器');
            return;
        }

        const quantity = safeParseInt(quantityByRow[key], 0);
        const maxQuantity = safeParseInt(row.quantity, 0);
        if (quantity < 1 || quantity > maxQuantity) {
            setRowError(key, `移库数量必须在 1 到 ${maxQuantity} 之间`);
            return;
        }

        loadingByRow = { ...loadingByRow, [key]: true };
        setRowError(key, null);
        try {
            await inventoryMovementAPI.create({
                movement_type: 'transfer',
                item: row.item_id,
                quantity,
                from_container: row.container_id,
                to_container: target,
                reason: `采购上架 ${row.container_code}`,
            });
            success = `${row.item_sku} 已移库 ${quantity}`;
            targetByRow = { ...targetByRow, [key]: null };
            const remaining = maxQuantity - quantity;
            rows = remaining <= 0
                ? rows.filter((r) => rowKey(r) !== key)
                : rows.map((r) => (rowKey(r) === key ? { ...r, quantity: remaining } : r));
            const refreshed = await loadData();
            if (!refreshed) {
                success = null;
                loadError = '已移库成功，但列表刷新失败，请手动刷新确认';
            }
        } catch (err) {
            setRowError(key, getErrorMessage(err, '移库失败'));
        } finally {
            loadingByRow = { ...loadingByRow, [key]: false };
        }
    }
</script>

<svelte:head>
    <title>待上架</title>
</svelte:head>

<div class="p-6 max-w-[1400px] mx-auto">
    <header class="mb-4">
        <h1 class="text-2xl font-bold text-gray-900">待上架</h1>
        {#if receivingArea}
            <p class="text-sm text-gray-600 mt-1">
                默认收货区：{receivingArea.fastCode}{receivingArea.mark ? ` · ${receivingArea.mark}` : ''}
            </p>
        {/if}
    </header>

    {#if loadError && loaded}
        <Alert error={loadError} onDismiss={() => (loadError = null)} />
    {/if}
    {#if success}
        <Alert variant="info" error={success} onDismiss={() => (success = null)} />
    {/if}

    {#if loading}
        <Loading />
    {:else if !loaded}
        {#if loadError}
            <Alert error={loadError} />
        {/if}
        <div class="mt-2">
            <button
                type="button"
                class="px-3 py-1.5 rounded-md text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                onclick={() => loadData()}
            >
                重试
            </button>
        </div>
    {:else if !receivingArea}
        <Alert
            variant="warning"
            error="尚未配置默认收货区；直接收货会自动创建 RECEIVING 收货区，也可先到「仓储设置」指定自定义收货区。"
        />
        <div class="mt-2">
            <a href="/settings/warehouse" class="text-sm text-blue-600 hover:text-blue-800 hover:underline">
                前往仓储设置
            </a>
        </div>
    {:else if rows.length === 0}
        <p class="text-center py-8 text-gray-500">暂无待上架库存</p>
    {:else}
        <div class="bg-white border border-gray-200 rounded-lg">
            <table class="w-full table-fixed border-collapse">
                <thead>
                    <tr>
                        <th class="w-[14%] px-2.5 py-2 text-left text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">收货容器</th>
                        <th class="w-[10%] px-2.5 py-2 text-left text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">SKU</th>
                        <th class="w-[17%] px-2.5 py-2 text-left text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">物品名称</th>
                        <th class="w-[8%] px-2.5 py-2 text-right text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">数量</th>
                        <th class="w-[22%] px-2.5 py-2 text-left text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">目标容器</th>
                        <th class="w-[17%] px-2.5 py-2 text-left text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">本次移库数量</th>
                        <th class="w-[12%] px-2.5 py-2 text-left text-sm font-semibold text-gray-700 bg-gray-50 border-b border-gray-100">操作</th>
                    </tr>
                </thead>
                <tbody>
                    {#each rows as row (rowKey(row))}
                        {@const key = rowKey(row)}
                        {@const maxQuantity = safeParseInt(row.quantity, 0)}
                        <tr class="hover:bg-gray-50 transition-colors">
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle">
                                <div class="flex flex-col gap-0.5 min-w-0">
                                    <a href={`/container/${row.container_code}`} class="font-semibold text-blue-600 hover:text-blue-800 transition-colors break-all">
                                        {row.container_code}
                                    </a>
                                    {#if row.container_mark}
                                        <span class="text-xs text-gray-500 break-all">{row.container_mark}</span>
                                    {/if}
                                    {#if row.container_path}
                                        <span class="text-xs text-gray-400 break-all">{row.container_path}</span>
                                    {/if}
                                </div>
                            </td>
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle">
                                <a href={`/item/${row.item_id}`} class="font-semibold text-blue-600 hover:text-blue-800 transition-colors font-mono break-all">
                                    {row.item_sku}
                                </a>
                            </td>
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle break-words">{row.item_name}</td>
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle text-right tabular-nums">{formatNumber(row.quantity)}</td>
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle">
                                <div class="contents" use:resetSvelecteScrollOnInput>
                                    <Svelecte
                                        options={targetContainerOptions}
                                        value={targetByRow[key] ?? null}
                                        valueAsObject={false}
                                        emitValues={true}
                                        valueField="value"
                                        labelField="label"
                                        dropdownClass="!left-auto !right-0"
                                        searchProps={{ fields: ['label', 'searchText'] }}
                                        searchable={true}
                                        clearable={true}
                                        placeholder="选择目标容器"
                                        i18n={{ aria_label: `目标容器（SKU ${row.item_sku}）` }}
                                        class="svelecte-control w-full"
                                        onChange={(value: unknown) => handleTargetChange(key, value)}
                                    />
                                </div>
                            </td>
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle">
                                <div class="flex flex-col items-start gap-1">
                                    <div class="flex items-center gap-1">
                                        <NumberStepper
                                            value={quantityByRow[key] ?? maxQuantity}
                                            min={1}
                                            max={maxQuantity}
                                            step={1}
                                            decimalPlaces={0}
                                            size="sm"
                                            disabled={loadingByRow[key] ?? false}
                                            ariaLabel={`本次移库数量（SKU ${row.item_sku}）`}
                                            onchange={(v) => quantityByRow = { ...quantityByRow, [key]: v ?? 1 }}
                                        />
                                        <button
                                            type="button"
                                            class="px-1 py-0.5 rounded text-xs font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                                            disabled={loadingByRow[key] ?? false}
                                            aria-label={`载入全部待移库数量（SKU ${row.item_sku}）`}
                                            onclick={() => quantityByRow = { ...quantityByRow, [key]: maxQuantity }}
                                        >
                                            全量
                                        </button>
                                    </div>
                                    <PercentageSegments
                                        value={quantityByRow[key] ?? maxQuantity}
                                        max={maxQuantity}
                                        onchange={(v) => quantityByRow = { ...quantityByRow, [key]: v }}
                                        disabled={loadingByRow[key] ?? false}
                                        ariaLabel={`本次移库数量比例（SKU ${row.item_sku}）`}
                                        class="w-full"
                                    />
                                </div>
                            </td>
                            <td class="px-2.5 py-2 text-sm border-b border-gray-100 align-middle">
                                <div class="flex flex-col items-start gap-1">
                                    <button
                                        type="button"
                                        class="px-2.5 py-1.5 rounded-md text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                                        disabled={loadingByRow[key] ?? false}
                                        aria-label={`移库 SKU ${row.item_sku}`}
                                        onclick={() => moveRow(row)}
                                    >
                                        {loadingByRow[key] ? '移库中...' : '移库'}
                                    </button>
                                    {#if rowErrors[key]}
                                        <span class="text-xs text-red-600" role="alert">{rowErrors[key]}</span>
                                    {/if}
                                </div>
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {/if}
</div>
