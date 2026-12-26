<!-- 描述：用于将已有包裹关联到发货单的模态对话框组件。 -->
<!--
被依赖：
- `lib/components/shipment/index.ts`
- `routes/customer/shipment/[id]/+page.svelte`
-->
<script lang="ts">
    import type { Package } from '$lib/shipmentTypes';
    import { hasChangedFields, formatDateOnly } from '$lib/utils';
    import { BaseModal } from '$lib/components/modal';
    import { showConfirm } from '$lib/stores/dialog.svelte';

    interface Props {
        show: boolean;
        packages: Package[];
        selectedId: number | null;
        linking: boolean;
        showAllCustomerPackages: boolean;
        showAllCustomersRecent: boolean;
        onClose: () => void;
        onLink: () => Promise<boolean> | boolean;
        onSelect: (id: number) => void;
        onToggleAllCustomerPackages: () => void;
        onToggleAllCustomersRecent: () => void;
    }

    let {
        show,
        packages,
        selectedId,
        linking,
        showAllCustomerPackages,
        showAllCustomersRecent,
        onClose,
        onLink,
        onSelect,
        onToggleAllCustomerPackages,
        onToggleAllCustomersRecent
    }: Props = $props();
    let initialSelectedId = $state<number | null>(null);
    let hasCapturedSnapshot = $state(false);

    const isPristine = $derived(
        !hasChangedFields(
           { selectedId },
           { selectedId: initialSelectedId },
           ['selectedId']
        )
    );

    $effect(() => {
        if (!show) {
           hasCapturedSnapshot = false;
           return;
        }

        if (!hasCapturedSnapshot) {
           initialSelectedId = selectedId;
            hasCapturedSnapshot = true;
        }
    });

    async function handleLink() {
        const success = await onLink();
        if (success) {
           initialSelectedId = selectedId;
        }
    }

    async function requestClose() {
        if (linking) {
            return;
        }
        if (!isPristine) {
            const confirmed = await showConfirm('当前有未提交的修改，确定关闭吗？', {
                title: '放弃修改',
                variant: 'warning',
            });
            if (!confirmed) {
                return;
            }
        }
        onClose();
    }
</script>

<BaseModal
    open={show}
    title="关联已有包裹"
    size="lg"
    busy={linking}
    onClose={requestClose}
>
            <div class="p-6">
            <div class="flex flex-col gap-3 mb-4 sm:flex-row sm:gap-8">
                <label class="flex items-center gap-2 cursor-pointer font-normal text-sm text-gray-700">
                    <input
                        type="checkbox"
                        class="w-5 h-5"
                        checked={showAllCustomerPackages}
                        onchange={onToggleAllCustomerPackages}
                    />
                    <span>显示该客户所有包裹</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer font-normal text-sm text-gray-700">
                    <input
                        type="checkbox"
                        class="w-5 h-5"
                        checked={showAllCustomersRecent}
                        onchange={onToggleAllCustomersRecent}
                    />
                    <span>显示所有客户近7天包裹</span>
                </label>
            </div>
            {#if packages.length === 0}
                <div class="text-center py-8 text-gray-500">
                    <p>没有可关联的包裹</p>
                    <p class="text-sm mt-2">当前仅显示该客户近7天的包裹，可勾选上方选项查看更多</p>
                </div>
            {:else}
                <p class="text-sm text-gray-500 mb-4">选择要关联到当前发货单的包裹：</p>
                <div class="space-y-2">
                    {#each packages as pkg}
                        <label class="flex items-center p-3 border rounded-lg cursor-pointer hover:bg-gray-50"
                               class:bg-blue-50={selectedId === pkg.id}
                               class:border-blue-500={selectedId === pkg.id}>
                            <input 
                                type="radio" 
                                name="selectedPackage"
                                class="w-5 h-5 rounded-full border-2 border-gray-300 cursor-pointer checked:border-blue-600 checked:bg-blue-600 mr-3"
                                checked={selectedId === pkg.id}
                                onchange={() => onSelect(pkg.id)}
                            />
                            <div class="flex-1">
                                <div class="flex justify-between items-baseline gap-2">
                                    <span class="font-medium">{pkg.package_no}</span>
                                    <span class="text-xs text-gray-400 whitespace-nowrap">{formatDateOnly(pkg.created_at)}</span>
                                </div>
                                <div class="text-sm text-gray-500">
                                    {#if pkg.final_tracking_no}
                                        {pkg.final_carrier_name ? pkg.final_carrier_name + ' - ' : ''}{pkg.final_tracking_no}
                                    {:else}
                                        未关联快递单号
                                    {/if}
                                    {#if pkg.shipments && pkg.shipments.length > 0}
                                        <span class="ml-2 text-orange-500">(已关联 {pkg.shipments.length} 个发货单)</span>
                                    {:else}
                                        <span class="ml-2 text-green-500">(未关联)</span>
                                    {/if}
                                </div>
                            </div>
                        </label>
                    {/each}
                </div>
            {/if}
            </div>

    {#snippet footer()}
            <div class="flex justify-end gap-3 px-6 py-4">
                <button
                    class="px-4 py-2 rounded text-sm font-medium cursor-pointer transition-all duration-150 ease-in-out bg-transparent text-gray-600 hover:bg-gray-100 disabled:opacity-60 disabled:cursor-not-allowed"
                    onclick={() => void requestClose()}
                    disabled={linking}
                >
                    取消
                </button>
                <button 
                    class="px-4 py-2 rounded text-sm font-medium cursor-pointer transition-all duration-150 ease-in-out bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed" 
                    onclick={() => void handleLink()} 
                    disabled={linking || !selectedId || packages.length === 0}
                >
                    {linking ? '关联中...' : '关联到发货单'}
                </button>
            </div>
    {/snippet}
</BaseModal>
