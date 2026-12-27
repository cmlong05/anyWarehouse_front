<!-- 物料详情页 -->
<!--
被依赖：无
-->
<script lang="ts">
    import { logger } from '$lib/logger';
    import { goto } from '$app/navigation';
    import type { ItemSet, QuotationBrief, StorageContainer } from '$lib';
    import type { ItemVariantInfo } from '$lib/types/variant';
    import { untrack } from 'svelte';
    import { resolveItemDisplayPrice } from '$lib/utils';
    import { getErrorMessage } from '$lib/utils/errors';
    import { apiClient, inventoryMovementAPI, itemBOMAPI } from '$lib/api';
    import { useOutboundFlow } from '$lib/composables/useOutboundFlow.svelte';
    import { useInventoryCheck } from '$lib/composables/useInventoryCheck.svelte';
    import { ItemComponentManager } from '$lib/components';
    import { ItemVariantManager } from '$lib/components';
    import { ItemExternalLinksTab } from '$lib/components';
    import { ItemAssociationsTab } from '$lib/components';
    import { ItemQuotationsTab } from '$lib/components';
    import OutboundConfirmModal from '$lib/components/item/OutboundConfirmModal.svelte';
    import TransferConfirmModal from '$lib/components/item/TransferConfirmModal.svelte';
    import ItemDescriptionCard from '$lib/components/item/ItemDescriptionCard.svelte';
    import ItemTabsNav, { type ItemDetailTab } from '$lib/components/item/ItemTabsNav.svelte';
    import ItemInventoryTab from '$lib/components/item/ItemInventoryTab.svelte';
    import ItemHeaderCard from '$lib/components/item/ItemHeaderCard.svelte';
    import ItemSidebar from '$lib/components/item/ItemSidebar.svelte';
    import AssemblyModal from '$lib/components/item/AssemblyModal.svelte';
    import DisassemblyModal from '$lib/components/item/DisassemblyModal.svelte';

    let { data }: {
        data: {
            itemDetail: ItemSet;
            quotations: QuotationBrief[];
            bestPrice: { price: string; supplier: string; quotation_id: number } | null;
            variantInfo: ItemVariantInfo | null;
            aliexpressBaseUrl?: string;
            aliexpressUrlSuffix?: string;
            ebayBaseUrl?: string;
            ebayUrlSuffix?: string;
        }
    } = $props();

    let platformLinkCount = $state(untrack(() =>
        (data.itemDetail.item.platform_listings?.length ?? 0) + (data.itemDetail.item.reference_links?.length ?? 0)
    ));
    let associationCount = $state(untrack(() => data.itemDetail.item.associated_items?.length ?? 0));

    const isVariantTemplate = $derived(data.itemDetail.item.is_variant_template === true);

    // 默认标签：母版显示变体，普通Item显示库存
    let activeTab = $state<ItemDetailTab>(
        untrack(() => data.itemDetail.item.is_variant_template === true) ? 'variants' : 'overview'
    );

    // 库存数据独立管理，避免通过 data 传播触发整页刷新
    let currentStorages = $state<StorageContainer[]>(untrack(() => [...data.itemDetail.storages]));
    let currentTotalStorage = $state(untrack(() => data.itemDetail.item.total_storage ?? 0));

    const outbound = useOutboundFlow({
        getStorages: () => currentStorages,
        onChange: () => {
            // 样品库存不计入 total_storage（与后端信号口径一致）
            currentTotalStorage = currentStorages
                .filter((storage) => !storage.sample)
                .reduce((sum, storage) => sum + (storage.quantity ?? 0), 0);
        },
    });

    const inventoryCheck = useInventoryCheck({
        getItemId: () => data.itemDetail.item.id,
        onSuccess: (updated) => {
            data = {
                ...data,
                itemDetail: {
                    ...data.itemDetail,
                    item: {
                        ...data.itemDetail.item,
                        inventory_checked_at: updated.inventory_checked_at,
                    },
                },
            };
        },
    });

    type TransferPending = {
        fromStorageId: number;
        toStorageId: number;
        fromContainerId: number;
        toContainerId: number;
        fromContainerCode: string;
        toContainerCode: string;
        fromQuantity: number;
        toQuantity: number;
    } | null;

    let transferPending = $state<TransferPending>(null);
    let transferProcessing = $state(false);
    let transferError = $state('');
    let showAssembly = $state(false);
    let assemblyPreview = $state<any>(null);
    let assemblyLoading = $state(false);
    let showDisassembly = $state(false);
    let disassemblyPreview = $state<any>(null);
    let disassemblyLoading = $state(false);
    let transferFlash = $state<Record<number, number>>({});
    let bomVersion = $state(0);

    // 当路由切换到新物品时重置本地状态
    let _itemId = $state(untrack(() => data.itemDetail.item.id));
    $effect(() => {
        const newId = data.itemDetail.item.id;
        if (newId !== _itemId) {
            _itemId = newId;
            currentStorages = [...data.itemDetail.storages];
            currentTotalStorage = data.itemDetail.item.total_storage ?? 0;
            platformLinkCount = (data.itemDetail.item.platform_listings?.length ?? 0) + (data.itemDetail.item.reference_links?.length ?? 0);
            associationCount = data.itemDetail.item.associated_items?.length ?? 0;
            activeTab = data.itemDetail.item.is_variant_template === true ? 'variants' : 'overview';
            transferFlash = {};
            bomVersion = 0;
            showAssembly = false;
            assemblyPreview = null;
            showDisassembly = false;
            disassemblyPreview = null;
            transferPending = null;
            transferError = '';
            outbound.reset();
        }
    });

    function requestTransferByDrop(fromStorageId: number, toStorageId: number) {
        const source = currentStorages.find((s: StorageContainer) => s.id === fromStorageId);
        const target = currentStorages.find((s: StorageContainer) => s.id === toStorageId);
        if (!source || !target || source.id === target.id || source.quantity <= 0) return;
        if (source.is_locked) {
            transferError = '当前存储已锁定，请先解锁后再移库';
            return;
        }
        transferError = '';
        transferPending = {
            fromStorageId: source.id,
            toStorageId: target.id,
            fromContainerId: source.container_id,
            toContainerId: target.container_id,
            fromContainerCode: source.container_fastCode,
            toContainerCode: target.container_fastCode,
            fromQuantity: source.quantity,
            toQuantity: target.quantity,
        };
    }

    function cancelTransfer() {
        transferPending = null;
        transferError = '';
    }

    async function refreshItemDetail() {
        const itemDetail: ItemSet = await apiClient.get<ItemSet>(`/product/item/${data.itemDetail.item.id}/`);
        data = { ...data, itemDetail };
        // 同步库存状态
        currentStorages = [...itemDetail.storages];
        currentTotalStorage = itemDetail.item.total_storage ?? 0;
    }

    async function refreshInventory() {
        const refreshed: ItemSet = await apiClient.get<ItemSet>(`/product/item/${data.itemDetail.item.id}/`);
        currentStorages = [...refreshed.storages];
        currentTotalStorage = refreshed.item.total_storage ?? 0;
    }

    async function confirmTransfer(quantity: number) {
        if (!transferPending || transferProcessing) return;
        transferProcessing = true;
        transferError = '';
        const fromId = transferPending.fromStorageId;
        const toId = transferPending.toStorageId;
        try {
            await inventoryMovementAPI.create({
                movement_type: 'transfer',
                item: data.itemDetail.item.id,
                quantity,
                from_container: transferPending.fromContainerId,
                to_container: transferPending.toContainerId,
            });
            transferPending = null;
            // 先触发动画，动画结束后再刷新数量
            outbound.quantityDelta[fromId] = quantity;
            outbound.quantityFlash[fromId] = true;
            transferFlash[toId] = quantity;
            setTimeout(async () => {
                outbound.quantityFlash[fromId] = false;
                delete transferFlash[toId];
                delete outbound.quantityDelta[fromId];
                await refreshItemDetail();
            }, 1500);
        } catch (err) {
            const detail = (err && typeof err === 'object' && 'detail' in err)
                ? (err as { detail?: unknown }).detail
                : undefined;
            transferError = detail !== undefined ? JSON.stringify(detail) : getErrorMessage(err, '移库失败');
        } finally {
            transferProcessing = false;
        }
    }

    // 计算显示价格：首选供应商报价 > item字段价格 > 供应商最高报价
    const displayPrice = $derived.by(() =>
        resolveItemDisplayPrice(data.quotations, data.itemDetail.item)
    );

    // 刷新变体数据
    async function refreshVariantInfo() {
        try {
            const variantInfo = await apiClient.get<ItemVariantInfo>(
                `/product/item/${data.itemDetail.item.id}/variants/`
            );
            data = { ...data, variantInfo };
        } catch (e) {
            logger.error('刷新变体数据失败:', e);
        }
    }

    $effect(() => {
        if (currentStorages.length > 0) {
            outbound.ensureQuantityValues(currentStorages);
        }
    });
</script>

<svelte:head>
    <title>{data.itemDetail.item.name}{data.itemDetail.item.name_en ? ` / ${data.itemDetail.item.name_en}` : ''} | 物品详情</title>
</svelte:head>

<OutboundConfirmModal
    pending={outbound.pending ? { qty: outbound.pending.qty, newQty: outbound.pending.newQty } : null}
    processing={outbound.processing}
    onCancel={outbound.cancel}
    onConfirm={outbound.confirm}
/>

<TransferConfirmModal
    pending={transferPending}
    processing={transferProcessing}
    error={transferError}
    onCancel={cancelTransfer}
    onConfirm={confirmTransfer}
/>

<AssemblyModal
    itemId={data.itemDetail.item.id}
    itemSKU={data.itemDetail.item.SKU}
    itemName={data.itemDetail.item.name}
    show={showAssembly}
    initialPreview={assemblyPreview}
    isLoading={assemblyLoading}
    existingContainerId={currentStorages?.[0]?.container_id ?? null}
    onClose={() => { showAssembly = false; assemblyPreview = null; }}
    onSuccess={async () => {
        showAssembly = false;
        assemblyPreview = null;
        await refreshInventory();
        bomVersion++;
    }}
/>

<DisassemblyModal
    itemId={data.itemDetail.item.id}
    itemSKU={data.itemDetail.item.SKU}
    itemName={data.itemDetail.item.name}
    show={showDisassembly}
    initialPreview={disassemblyPreview}
    isLoading={disassemblyLoading}
    existingSourceContainerId={currentStorages?.[0]?.container_id ?? null}
    onClose={() => { showDisassembly = false; disassemblyPreview = null; }}
    onSuccess={async () => {
        showDisassembly = false;
        disassemblyPreview = null;
        await refreshInventory();
        bomVersion++;
    }}
/>

<div class="max-w-7xl mx-auto px-4 pt-3 pb-6">
    <!-- 面包屑导航 -->
    <div class="mb-3 space-y-1">
        {#each data.itemDetail.categories as category, catIndex}
            <nav class="flex items-center gap-2 text-sm text-gray-500 flex-wrap">
                <a href="/item/category" class="hover:text-blue-600 transition-colors">主分类</a>
                <span>/</span>
                {#each category.ancestors as ancestor}
                    <a href="/item/category/{ancestor.id}" class="hover:text-blue-600 transition-colors">{ancestor.name}</a>
                    <span>/</span>
                {/each}
                <a href="/item/category/{category.category.id}" class="hover:text-blue-600 transition-colors">{category.category.name}</a>
                <span>/</span>
                {#if catIndex === data.itemDetail.categories.length - 1}
                    <span class="text-gray-900 font-medium font-mono">{data.itemDetail.item.id}</span>
                {/if}
            </nav>
        {/each}
    </div>

    <!-- 主布局：左侧内容 + 右侧边栏 -->
    <div class="flex flex-col lg:flex-row gap-2">
        <!-- 左侧主内容区 -->
        <div class="flex-1 min-w-0">
            <ItemHeaderCard
                item={data.itemDetail.item}
                {isVariantTemplate}
                variantInfo={data.variantInfo}
                {displayPrice}
                totalStock={currentTotalStorage}
            />

            <ItemDescriptionCard description={data.itemDetail.item.description} />

            <!-- 标签页内容 -->
            <div class="bg-white rounded-xl shadow-sm border border-gray-200">
                <ItemTabsNav
                    {activeTab}
                    {isVariantTemplate}
                    hasVariantTab={isVariantTemplate || Boolean(data.variantInfo?.is_variant)}
                    variantCount={data.variantInfo?.variants?.length ?? 0}
                    {platformLinkCount}
                    {associationCount}
                    onChange={(tab) => { activeTab = tab; }}
                />

                <div class="bg-white px-5 pb-2 pt-2">
                    {#if activeTab === 'overview'}
                        <ItemInventoryTab
                            {isVariantTemplate}
                            inventoryCheckedAt={data.itemDetail.item.inventory_checked_at}
                            inventoryCheckedFlash={inventoryCheck.flash}
                            isInventoryChecking={inventoryCheck.isChecking}
                            storages={currentStorages}
                            quantityValues={outbound.quantityValues}
                            quantityFlash={outbound.quantityFlash}
                            quantityDelta={outbound.quantityDelta}
                            removingIds={outbound.removingIds}
                            {transferFlash}
                            onInventoryCheck={inventoryCheck.check}
                            onInbound={() => { goto(`/storage/add/${data.itemDetail.item.id}`, { noScroll: true }); }}
                            onOutbound={outbound.request}
                            onQuantityChange={outbound.setQuantity}
                            onTransferDrop={requestTransferByDrop}
                        />
                    {/if}

                    {#if activeTab === 'quotations'}
                        <ItemQuotationsTab
                            quotations={data.quotations}
                            bestPrice={data.bestPrice}
                            itemId={data.itemDetail.item.id}
                            itemSKU={data.itemDetail.item.SKU}
                        />
                    {/if}

                    {#if activeTab === 'bom'}
                        <ItemComponentManager
                            itemId={data.itemDetail.item.id}
                            itemSKU={data.itemDetail.item.SKU}
                            itemName={data.itemDetail.item.name}
                            {bomVersion}
                            onAssembly={async () => {
                                assemblyLoading = true;
                                try {
                                    assemblyPreview = await itemBOMAPI.getAssemblyPreview(data.itemDetail.item.id, 1);
                                } catch {
                                    return;
                                }
                                // Turn off loading before showing modal — prevents loading flash
                                assemblyLoading = false;
                                showAssembly = true;
                            }}
                            onDisassembly={async () => {
                                disassemblyLoading = true;
                                try {
                                    disassemblyPreview = await itemBOMAPI.getDisassemblyPreview(data.itemDetail.item.id, 1);
                                } catch { return; }
                                disassemblyLoading = false;
                                showDisassembly = true;
                            }}
                        />
                    {/if}

                    {#if activeTab === 'variants'}
                        <ItemVariantManager
                            itemId={data.itemDetail.item.id}
                            itemSku={data.itemDetail.item.SKU}
                            itemName={data.itemDetail.item.name}
                            variantInfo={data.variantInfo}
                            onRefresh={refreshVariantInfo}
                        />
                    {/if}

                    {#if activeTab === 'platforms'}
                        <ItemExternalLinksTab
                            itemId={data.itemDetail.item.id}
                            aliexpressBaseUrl={data.aliexpressBaseUrl}
                            aliexpressUrlSuffix={data.aliexpressUrlSuffix}
                            ebayBaseUrl={data.ebayBaseUrl}
                            ebayUrlSuffix={data.ebayUrlSuffix}
                            initialPlatformListings={data.itemDetail.item.platform_listings ?? []}
                            initialReferenceLinks={data.itemDetail.item.reference_links ?? []}
                            bind:count={platformLinkCount}
                        />
                    {/if}

                    {#if activeTab === 'associations'}
                        <ItemAssociationsTab
                            itemId={data.itemDetail.item.id}
                            initialItems={data.itemDetail.item.associated_items ?? []}
                            bind:count={associationCount}
                        />
                    {/if}
                </div>
            </div>
        </div>

        <ItemSidebar categories={data.itemDetail.categories} currentSKU={data.itemDetail.item.SKU} />
    </div>
</div>
