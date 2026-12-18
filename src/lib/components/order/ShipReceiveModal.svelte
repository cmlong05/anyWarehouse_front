<!-- 描述：发货/收货数量确认的模态组件，发货支持容器分配，收货默认计入收货区。 -->
<!--
被依赖：
- `lib/components/order/OrderForm.svelte`
- `lib/components/order/index.ts`
-->
<script lang="ts">
    import { Alert } from '$lib/components';
    import { BaseModal } from '$lib/components/modal';
    import { formatNumber, hasChangedFields } from '$lib/utils';
    import { NumberStepper, PercentageSegments } from '$lib/components/ui';
    import { showConfirm } from '$lib/stores/dialog.svelte';
    import type { ContainerBriefID } from '$lib';

    interface Item {
        id: number;
        sku: string;
        item_name: string;
        quantity: string | number;
        quantity_processed?: string | number;
        quantity_pending?: string | number;
    }

    interface AvailableStorage {
        container_id: number;
        container_code?: string;
        container_mark?: string;
        quantity?: number;
    }

    interface AvailableStoragesRecord {
        storages?: AvailableStorage[];
    }

    interface Props {
        show: boolean;
        title: string;
        items: Item[];
        quantities: Record<number, number>;
        containers?: Record<number, number | null>;
        onContainerChange?: (itemId: number, containerId: number | null) => void;
        availableStorages?: Record<number, AvailableStoragesRecord | undefined>;
        notes: string;
        updating: boolean;
        error: string | null;
        type: 'ship' | 'receive';
        allContainers?: ContainerBriefID[];
        onClose: () => void;
        onConfirm: () => void;
        onNotesChange: (value: string) => void;
    }

    let {
        show,
        title,
        items,
        quantities,
        containers = {},
        notes,
        updating,
        error,
        type,
        onClose,
        onConfirm,
        onNotesChange,
    }: Props = $props();

    let initialModalState = $state({
        notes: '',
        quantities: {} as Record<number, number>,
        containers: {} as Record<number, number | null>,
        editableItemIds: [] as number[],
    });
    let hasCapturedSnapshot = $state(false);

    const editableItems = $derived(items.filter((item) => getPendingQty(item) > 0));
    const editableItemIds = $derived(editableItems.map((item) => item.id));

    const isPristine = $derived(
        !hasChangedFields(
            {
                notes,
                quantities,
                containers,
                editableItemIds,
            },
            initialModalState,
            ['notes', 'quantities', 'containers', 'editableItemIds'],
            (currentValue, initialValue, field) => {
                switch (field) {
                    case 'notes':
                        return Object.is(currentValue, initialValue);
                    case 'quantities': {
                        const currentQuantities = currentValue as Record<number, number>;
                        const initialQuantities = initialValue as Record<number, number>;
                        return editableItemIds.every(
                            (itemId) => Number(currentQuantities[itemId] ?? 0) === Number(initialQuantities[itemId] ?? 0)
                        );
                    }
                    case 'containers': {
                        const currentContainers = currentValue as Record<number, number | null>;
                        const initialContainers = initialValue as Record<number, number | null>;
                        return editableItemIds.every(
                            (itemId) => (currentContainers[itemId] ?? null) === (initialContainers[itemId] ?? null)
                        );
                    }
                    case 'editableItemIds': {
                        const currentIds = currentValue as number[];
                        const initialIds = initialValue as number[];
                        return currentIds.length === initialIds.length && currentIds.every((value, index) => value === initialIds[index]);
                    }
                }
            }
        )
    );

    const canDismiss = $derived(isPristine);

    function getProcessedQty(item: Item): number {
        return Number(item.quantity_processed || 0);
    }

    function getPendingQty(item: Item): number {
        return Number(item.quantity_pending || 0);
    }

    function getTotalQuantity(): number {
        return Object.values(quantities).reduce((sum, qty) => sum + qty, 0);
    }

    function fillAllPending() {
        for (const item of editableItems) {
            quantities[item.id] = getPendingQty(item);
        }
    }

    $effect(() => {
        if (!show) {
            hasCapturedSnapshot = false;
            return;
        }

        if (!hasCapturedSnapshot) {
            initialModalState = {
                notes,
                quantities: { ...quantities },
                containers: { ...containers },
                editableItemIds: [...editableItems.map((item) => item.id)],
            };
            hasCapturedSnapshot = true;
        }
    });

    // 错误提示允许关闭；父级 error 变化后重新显示
    let dismissedError = $state<string | null>(null);
    $effect(() => {
        if (!error) dismissedError = null;
    });

    async function requestCloseModal() {
        if (canDismiss) {
            onClose();
            return;
        }
        const confirmed = await showConfirm('当前有未提交的修改，确定关闭吗？', {
            title: '放弃修改',
            variant: 'warning',
        });
        if (confirmed) onClose();
    }

</script>

<BaseModal
    open={show}
    {title}
    size="lg"
    busy={updating}
    onClose={() => requestCloseModal()}
>
            <div class="p-6">
                {#if error && error !== dismissedError}
                    <Alert error={{message: error}} onDismiss={() => dismissedError = error} />
                {/if}

                {#if type === 'receive'}
                    <Alert
                        variant="info"
                        error="本次收货将计入默认收货区，可在「待上架」页面移库到具体库位。"
                    />
                    {#if editableItems.length > 0}
                        <div class="mt-3 mb-2 flex justify-end">
                            <button
                                type="button"
                                class="px-2 py-1 rounded text-xs font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                disabled={updating}
                                aria-label="一键载入全部待收数量"
                                onclick={fillAllPending}
                            >
                                全收
                            </button>
                        </div>
                    {/if}
                {/if}

                <div>
                    <table class="w-full border-collapse text-sm">
                        <thead>
                            <tr>
                                <th class="p-3 text-left border-b border-gray-100 bg-gray-50 font-semibold">SKU</th>
                                <th class="p-3 text-left border-b border-gray-100 bg-gray-50 font-semibold">物品名称</th>
                                <th class="p-3 text-right border-b border-gray-100 bg-gray-50 font-semibold">订购数量</th>
                                <th class="p-3 text-right border-b border-gray-100 bg-gray-50 font-semibold">{type === 'ship' ? '已发货' : '已收货'}</th>
                                <th class="p-3 text-right border-b border-gray-100 bg-gray-50 font-semibold">本次{type === 'ship' ? '发货' : '收货'}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {#each items.filter(i => getPendingQty(i) > 0) as item}
                                <tr>
                                    <td class="p-3 text-left border-b border-gray-100 font-mono">{item.sku}</td>
                                    <td class="p-3 text-left border-b border-gray-100 break-words">{item.item_name}</td>
                                    <td class="p-3 text-right border-b border-gray-100">{formatNumber(item.quantity)}</td>
                                    <td class="p-3 text-right border-b border-gray-100">{formatNumber(getProcessedQty(item))}</td>
                                    <td class="p-3 text-right border-b border-gray-100">
                                        <div class={type === 'receive' ? 'ml-auto flex w-32 flex-col items-end gap-1' : ''}>
                                            <div class="flex items-center justify-end gap-1">
                                                <NumberStepper
                                                    value={quantities[item.id] ?? 0}
                                                    min={0}
                                                    max={getPendingQty(item)}
                                                    step={1}
                                                    decimalPlaces={0}
                                                    size="sm"
                                                    onchange={(v) => quantities[item.id] = v ?? 0}
                                                />
                                                {#if type === 'receive'}
                                                    <button
                                                        type="button"
                                                        class="px-1 py-0.5 rounded text-xs font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                        disabled={updating}
                                                        aria-label={`载入全部待收数量（SKU ${item.sku}）`}
                                                        onclick={() => quantities[item.id] = getPendingQty(item)}
                                                    >
                                                        全量
                                                    </button>
                                                {/if}
                                            </div>
                                            {#if type === 'receive'}
                                                <PercentageSegments
                                                    value={quantities[item.id] ?? 0}
                                                    max={getPendingQty(item)}
                                                    onchange={(v) => quantities[item.id] = v}
                                                    disabled={updating}
                                                    ariaLabel={`本次收货数量比例（SKU ${item.sku}）`}
                                                    class="w-full"
                                                />
                                            {/if}
                                        </div>
                                    </td>
                                </tr>
                            {/each}
                        </tbody>
                    </table>

                    <div class="mt-4 p-3 bg-blue-50 rounded text-right">
                        <span>本次{type === 'ship' ? '发货' : '收货'}总量: <strong>{getTotalQuantity()}</strong></span>
                    </div>

                    <div class="mt-4">
                        <label for="ship-notes" class="block text-sm text-gray-500 mb-1.5">{type === 'ship' ? '发货' : '收货'}备注</label>
                        <textarea
                            id="ship-notes"
                            value={notes}
                            oninput={(e) => onNotesChange(e.currentTarget.value)}
                            placeholder="输入备注（可选）"
                            rows="2"
                            class="w-full p-2 border border-gray-300 rounded text-sm resize-y"
                        ></textarea>
                    </div>

            </div>
            </div>

    {#snippet footer()}
                    <div class="flex justify-end gap-3 px-6 py-4">
                        <button class="px-4 py-2 rounded text-sm font-medium cursor-pointer transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed bg-gray-500 text-white hover:bg-gray-600" onclick={() => requestCloseModal()} disabled={updating}>取消</button>
                        <button class="px-4 py-2 rounded text-sm font-medium cursor-pointer transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed bg-blue-600 text-white hover:bg-blue-700" onclick={onConfirm} disabled={updating || getTotalQuantity() === 0}>
                            {updating ? '处理中...' : `确认${type === 'ship' ? '发货' : '收货'}`}
                        </button>
                    </div>
    {/snippet}
</BaseModal>
