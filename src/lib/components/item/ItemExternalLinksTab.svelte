<!-- 物料销售平台标签页 -->
<!--
被依赖：
- `routes/item/[slug]/+page.svelte`
-->
<script lang="ts">
    import { untrack } from 'svelte';
    import { logger } from '$lib/logger';
    import type { ItemPlatformListing, ItemReferenceLink } from '$lib';
    import { itemPlatformListingAPI, referenceLinkAPI } from '$lib/api';
    import { hasChangedFields } from '$lib/utils';
    import { showAlert, showConfirm } from '$lib/stores/dialog.svelte';
    import { BaseModal } from '$lib/components/modal';
    import { DeleteConfirmModal } from '$lib/components/shipment';
    import Plus from 'lucide-svelte/icons/plus';
    import Svelecte from 'svelecte';

    const REFERENCE_PLATFORM_OPTIONS = [
        { value: 'aliexpress', label: 'AliExpress' },
        { value: 'ebay', label: 'eBay' },
        { value: 'amazon', label: 'Amazon' },
        { value: 'taobao', label: 'Taobao' },
        { value: 'tmall', label: 'Tmall' },
        { value: 'jd', label: 'JD' },
        { value: 'other', label: 'Other' },
    ];
    const REFERENCE_LINK_TYPE_OPTIONS = [
        { value: 'own', label: '自家店铺' },
        { value: 'reference', label: '参考链接' },
        { value: 'competitor', label: '竞品' },
    ];
    const LINK_TYPE_COLORS: Record<string, string> = {
        own: 'border-orange-300 bg-orange-50 text-orange-700',
        reference: 'border-gray-200 bg-gray-50 text-gray-700',
        competitor: 'border-rose-200 bg-rose-50 text-rose-700',
    };

    const ECOMMERCE_PLATFORM_OPTIONS = [
        { value: 'aliexpress', label: '速卖通' },
        { value: 'ebay', label: 'eBay' },
    ];
    const ECOMMERCE_LINK_TYPE_OPTIONS = [
        { value: 'own', label: '自有' },
        { value: 'reference', label: '参考' },
        { value: 'competitor', label: '竞品' },
    ];

    function getEcommercePlatformLabel(platform: string): string {
        if (platform === 'aliexpress') return '速卖通 / AliExpress';
        if (platform === 'ebay') return 'eBay';
        return platform;
    }

    function getEcommerceLinkTypeLabel(linkType: string): string {
        return ECOMMERCE_LINK_TYPE_OPTIONS.find((o) => o.value === linkType)?.label ?? linkType;
    }

    let {
        itemId,
        aliexpressBaseUrl = '',
        aliexpressUrlSuffix = '',
        ebayBaseUrl = '',
        ebayUrlSuffix = '',
        initialPlatformListings = [],
        initialReferenceLinks = [],
        count = $bindable(0),
    }: {
        itemId: number;
        aliexpressBaseUrl?: string;
        aliexpressUrlSuffix?: string;
        ebayBaseUrl?: string;
        ebayUrlSuffix?: string;
        initialPlatformListings?: ItemPlatformListing[];
        initialReferenceLinks?: ItemReferenceLink[];
        count?: number;
    } = $props();

    // ========== 电商平台商品 ==========
    let platformListings = $state<ItemPlatformListing[]>(untrack(() => initialPlatformListings));
    let newPlatformLink = $state({
        platform: 'aliexpress',
        link_type: 'own',
        external_id: '',
        url: '',
        label: '',
    });
    let initialNewPlatformLink = $state({
        platform: 'aliexpress',
        link_type: 'own',
        external_id: '',
        url: '',
        label: '',
    });
    const platformFormFields = ['platform', 'link_type', 'external_id', 'url', 'label'] as const;
    let addingPlatformLink = $state(false);
    let showAddPlatformForm = $state(false);
    let showDeletePlatformConfirm = $state(false);
    let deletingPlatformLink = $state(false);
    let platformLinkToDelete = $state<ItemPlatformListing | null>(null);

    const isPlatformAddFormDirty = $derived(
        hasChangedFields(newPlatformLink, initialNewPlatformLink, platformFormFields)
    );

    function resetNewPlatformLink() {
        newPlatformLink = { platform: 'aliexpress', link_type: 'own', external_id: '', url: '', label: '' };
        initialNewPlatformLink = { ...newPlatformLink };
    }

    function openAddPlatformForm() {
        resetNewPlatformLink();
        showAddPlatformForm = true;
    }

    function closeAddPlatformForm() {
        showAddPlatformForm = false;
        resetNewPlatformLink();
    }

    async function requestCloseAddPlatformForm() {
        if (addingPlatformLink) {
            return;
        }
        if (isPlatformAddFormDirty) {
            const confirmed = await showConfirm('当前有未提交的修改，确定关闭吗？', {
                title: '放弃修改',
                variant: 'warning',
            });
            if (!confirmed) {
                return;
            }
        }
        closeAddPlatformForm();
    }

    async function handleAddPlatformLink() {
        if (!newPlatformLink.external_id.trim()) return;
        addingPlatformLink = true;
        try {
            const created = await itemPlatformListingAPI.create({
                item: itemId,
                platform: newPlatformLink.platform,
                external_id: newPlatformLink.external_id.trim(),
                url: newPlatformLink.url.trim(),
                link_type: newPlatformLink.link_type,
                label: newPlatformLink.label.trim(),
                sort_order: platformListings.length,
            });
            platformListings = [...platformListings, created];
            closeAddPlatformForm();
        } catch (e) {
            logger.error('添加电商平台商品失败:', e);
            await showAlert('添加失败，请检查填写内容', { title: '添加失败', variant: 'error' });
        } finally {
            addingPlatformLink = false;
        }
    }

    function handleDeletePlatformLink(id: number) {
        const link = platformListings.find((l) => l.id === id);
        if (!link) return;
        platformLinkToDelete = link;
        showDeletePlatformConfirm = true;
    }

    async function confirmDeletePlatformLink() {
        if (!platformLinkToDelete) return;
        deletingPlatformLink = true;
        try {
            await itemPlatformListingAPI.delete(platformLinkToDelete.id);
            platformListings = platformListings.filter((l) => l.id !== platformLinkToDelete!.id);
            showDeletePlatformConfirm = false;
            platformLinkToDelete = null;
        } catch (e) {
            logger.error('删除电商平台商品关联失败:', e);
            await showAlert('删除失败，请稍后重试', { title: '删除失败', variant: 'error' });
        } finally {
            deletingPlatformLink = false;
        }
    }

    function cancelDeletePlatformLink() {
        showDeletePlatformConfirm = false;
        platformLinkToDelete = null;
    }

    // ========== 参考/竞品链接 ==========
    let referenceLinks = $state<ItemReferenceLink[]>(untrack(() => initialReferenceLinks));
    let newReferenceLink = $state({
        platform: 'aliexpress',
        link_type: 'own',
        external_id: '',
        url: '',
        label: '',
    });
    let initialNewReferenceLink = $state({
        platform: 'aliexpress',
        link_type: 'own',
        external_id: '',
        url: '',
        label: '',
    });
    const referenceFormFields = ['platform', 'link_type', 'external_id', 'url', 'label'] as const;
    let addingReferenceLink = $state(false);
    let showAddReferenceForm = $state(false);
    let showDeleteReferenceConfirm = $state(false);
    let deletingReferenceLink = $state(false);
    let referenceLinkToDelete = $state<ItemReferenceLink | null>(null);

    const isReferenceAddFormDirty = $derived(
        hasChangedFields(newReferenceLink, initialNewReferenceLink, referenceFormFields)
    );

    function resetNewReferenceLink() {
        newReferenceLink = { platform: 'aliexpress', link_type: 'own', external_id: '', url: '', label: '' };
        initialNewReferenceLink = { ...newReferenceLink };
    }

    function openAddReferenceForm() {
        resetNewReferenceLink();
        showAddReferenceForm = true;
    }

    function closeAddReferenceForm() {
        showAddReferenceForm = false;
        resetNewReferenceLink();
    }

    async function requestCloseAddReferenceForm() {
        if (addingReferenceLink) {
            return;
        }
        if (isReferenceAddFormDirty) {
            const confirmed = await showConfirm('当前有未提交的修改，确定关闭吗？', {
                title: '放弃修改',
                variant: 'warning',
            });
            if (!confirmed) {
                return;
            }
        }
        closeAddReferenceForm();
    }

    $effect(() => {
        count = platformListings.length + referenceLinks.length;
    });

    function getPlatformLinkUrl(link: { platform: string; external_id: string; url: string }): string {
        if (link.url) return link.url;
        if (link.platform === 'aliexpress' && link.external_id) {
            const base = aliexpressBaseUrl.trim();
            if (!base) return '#';
            const normalizedBase = base.endsWith('/') ? base : `${base}/`;
            return `${normalizedBase}${link.external_id}${aliexpressUrlSuffix}`;
        }
        if (link.platform === 'ebay' && link.external_id) {
            const base = ebayBaseUrl.trim();
            if (!base) return '#';
            const normalizedBase = base.endsWith('/') ? base : `${base}/`;
            return `${normalizedBase}${link.external_id}${ebayUrlSuffix}`;
        }
        return '#';
    }

    async function handleAddReferenceLink() {
        if (!newReferenceLink.external_id && !newReferenceLink.url) return;
        addingReferenceLink = true;
        try {
            const created = await referenceLinkAPI.create({
                item: itemId,
                platform: newReferenceLink.platform,
                link_type: newReferenceLink.link_type,
                external_id: newReferenceLink.external_id.trim(),
                url: newReferenceLink.url.trim(),
                label: newReferenceLink.label.trim(),
                sort_order: referenceLinks.length,
            });
            referenceLinks = [...referenceLinks, created];
            closeAddReferenceForm();
        } catch (e) {
            logger.error('添加参考/竞品链接失败:', e);
            await showAlert('添加失败，请检查填写内容', { title: '添加失败', variant: 'error' });
        } finally {
            addingReferenceLink = false;
        }
    }

    function handleDeleteReferenceLink(id: number) {
        const link = referenceLinks.find((l) => l.id === id);
        if (!link) return;
        referenceLinkToDelete = link;
        showDeleteReferenceConfirm = true;
    }

    async function confirmDeleteReferenceLink() {
        if (!referenceLinkToDelete) return;
        deletingReferenceLink = true;
        try {
            await referenceLinkAPI.delete(referenceLinkToDelete.id);
            referenceLinks = referenceLinks.filter((l) => l.id !== referenceLinkToDelete!.id);
            showDeleteReferenceConfirm = false;
            referenceLinkToDelete = null;
        } catch (e) {
            logger.error('删除参考/竞品链接失败:', e);
            await showAlert('删除失败，请稍后重试', { title: '删除失败', variant: 'error' });
        } finally {
            deletingReferenceLink = false;
        }
    }

    function cancelDeleteReferenceLink() {
        showDeleteReferenceConfirm = false;
        referenceLinkToDelete = null;
    }
</script>

<div class="space-y-8">
    <!-- 电商平台商品 -->
    <div class="space-y-5">
        <div class="flex items-center justify-between">
            <h2 class="text-lg font-semibold text-gray-900">电商平台商品</h2>
            <button
                type="button"
                onclick={openAddPlatformForm}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
            >
                <Plus class="h-4 w-4" />
                添加商品
            </button>
        </div>

        {#if platformListings.length > 0}
            <div class="space-y-2">
                {#each platformListings as link (link.id)}
                    {@const linkUrl = getPlatformLinkUrl(link)}
                    {@const colorClass = LINK_TYPE_COLORS[link.link_type] ?? 'border-gray-200 bg-gray-50 text-gray-700'}
                    <div class="flex items-center gap-2 rounded-lg border px-3 py-2 {colorClass}">
                        <div class="flex-1 min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-xs font-medium uppercase tracking-wide opacity-60">{getEcommercePlatformLabel(link.platform)}</span>
                                <span class="text-xs opacity-50">·</span>
                                <span class="text-xs opacity-60">{getEcommerceLinkTypeLabel(link.link_type)}</span>
                                {#if link.label}
                                    <span class="text-xs opacity-80">{link.label}</span>
                                {/if}
                            </div>
                            <div class="mt-0.5 text-sm font-medium truncate">
                                {#if linkUrl !== '#'}
                                    <a href={linkUrl} target="_blank" rel="noopener noreferrer" class="hover:underline">
                                        {link.external_id || link.url} ↗
                                    </a>
                                {:else}
                                    <span>{link.external_id || link.url}</span>
                                {/if}
                            </div>
                        </div>
                        <button
                            type="button"
                            onclick={() => handleDeletePlatformLink(link.id)}
                            class="shrink-0 p-1 text-current opacity-40 hover:opacity-80 transition-opacity"
                            aria-label="删除"
                        >
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                {/each}
            </div>
        {:else}
            <div class="text-center py-8 bg-gray-50 rounded-lg text-gray-400 text-sm">
                暂无电商平台商品，点击右上角"添加商品"
            </div>
        {/if}
    </div>

    <!-- 参考/竞品链接 -->
    <div class="space-y-5">
        <div class="flex items-center justify-between">
            <h2 class="text-lg font-semibold text-gray-900">参考/竞品链接</h2>
            <button
                type="button"
                onclick={openAddReferenceForm}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
            >
                <Plus class="h-4 w-4" />
                添加链接
            </button>
        </div>

        {#if referenceLinks.length > 0}
            <div class="space-y-2">
                {#each referenceLinks as link (link.id)}
                    {@const linkUrl = getPlatformLinkUrl(link)}
                    {@const colorClass = LINK_TYPE_COLORS[link.link_type] ?? 'border-gray-200 bg-gray-50 text-gray-700'}
                    <div class="flex items-center gap-2 rounded-lg border px-3 py-2 {colorClass}">
                        <div class="flex-1 min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-xs font-medium uppercase tracking-wide opacity-60">{link.platform}</span>
                                <span class="text-xs opacity-50">·</span>
                                <span class="text-xs opacity-60">{REFERENCE_LINK_TYPE_OPTIONS.find(o => o.value === link.link_type)?.label ?? link.link_type}</span>
                                {#if link.label}
                                    <span class="text-xs opacity-80">{link.label}</span>
                                {/if}
                            </div>
                            <div class="mt-0.5 text-sm font-medium truncate">
                                {#if linkUrl !== '#'}
                                    <a href={linkUrl} target="_blank" rel="noopener noreferrer" class="hover:underline">
                                        {link.external_id || link.url} ↗
                                    </a>
                                {:else}
                                    <span>{link.external_id || link.url}</span>
                                {/if}
                            </div>
                        </div>
                        <button
                            type="button"
                            onclick={() => handleDeleteReferenceLink(link.id)}
                            class="shrink-0 p-1 text-current opacity-40 hover:opacity-80 transition-opacity"
                            aria-label="删除"
                        >
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                {/each}
            </div>
        {:else}
            <div class="text-center py-8 bg-gray-50 rounded-lg text-gray-400 text-sm">
                暂无参考/竞品链接，点击右上角"添加链接"
            </div>
        {/if}
    </div>
</div>

<BaseModal
    open={showAddPlatformForm}
    title="添加电商平台商品"
    size="md"
    busy={addingPlatformLink}
    onClose={requestCloseAddPlatformForm}
>
    <div class="px-5 py-4 space-y-4">
        <div class="grid grid-cols-2 gap-3">
            <div>
                <label for="new-platform-link-type" class="block text-xs font-medium text-gray-600 mb-1">类型</label>
                <Svelecte
                    inputId="new-platform-link-type"
                    options={ECOMMERCE_LINK_TYPE_OPTIONS}
                    bind:value={newPlatformLink.link_type}
                    valueField="value"
                    labelField="label"
                    searchable={false}
                />
            </div>
            <div>
                <label for="new-platform-link-platform" class="block text-xs font-medium text-gray-600 mb-1">平台</label>
                <Svelecte
                    inputId="new-platform-link-platform"
                    options={ECOMMERCE_PLATFORM_OPTIONS}
                    bind:value={newPlatformLink.platform}
                    valueField="value"
                    labelField="label"
                    searchable={false}
                />
            </div>
        </div>
        <div>
            <label for="new-platform-link-eid" class="block text-xs font-medium text-gray-600 mb-1">商品 ID（必填）</label>
            <input
                id="new-platform-link-eid"
                type="text"
                bind:value={newPlatformLink.external_id}
                placeholder="如 1005001234567890"
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-400"
            />
        </div>
        <div>
            <label for="new-platform-link-url" class="block text-xs font-medium text-gray-600 mb-1">完整 URL（选填）</label>
            <input
                id="new-platform-link-url"
                type="url"
                bind:value={newPlatformLink.url}
                placeholder="https://..."
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-400"
            />
        </div>
        <div>
            <label for="new-platform-link-label" class="block text-xs font-medium text-gray-600 mb-1">备注（选填）</label>
            <input
                id="new-platform-link-label"
                type="text"
                bind:value={newPlatformLink.label}
                placeholder="店铺名、备注等"
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-400"
            />
        </div>
    </div>

    {#snippet footer()}
        <div class="flex justify-end gap-2 px-5 py-4">
            <button
                type="button"
                onclick={() => void requestCloseAddPlatformForm()}
                disabled={addingPlatformLink}
                class="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >取消</button>
            <button
                type="button"
                onclick={handleAddPlatformLink}
                disabled={addingPlatformLink || !newPlatformLink.external_id.trim()}
                class="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >{addingPlatformLink ? '保存中...' : '保存'}</button>
        </div>
    {/snippet}
</BaseModal>

<BaseModal
    open={showAddReferenceForm}
    title="添加参考/竞品链接"
    size="md"
    busy={addingReferenceLink}
    onClose={requestCloseAddReferenceForm}
>
    <div class="px-5 py-4 space-y-4">
        <div class="grid grid-cols-2 gap-3">
            <div>
                <label for="new-link-type" class="block text-xs font-medium text-gray-600 mb-1">类型</label>
                <Svelecte
                    inputId="new-link-type"
                    options={REFERENCE_LINK_TYPE_OPTIONS}
                    bind:value={newReferenceLink.link_type}
                    valueField="value"
                    labelField="label"
                    searchable={false}
                />
            </div>
            <div>
                <label for="new-link-platform" class="block text-xs font-medium text-gray-600 mb-1">平台</label>
                <Svelecte
                    inputId="new-link-platform"
                    options={REFERENCE_PLATFORM_OPTIONS}
                    bind:value={newReferenceLink.platform}
                    valueField="value"
                    labelField="label"
                    searchable={false}
                />
            </div>
        </div>
        <div>
            <label for="new-link-eid" class="block text-xs font-medium text-gray-600 mb-1">外部 ID（例如 AliExpress 商品号）</label>
            <input
                id="new-link-eid"
                type="text"
                bind:value={newReferenceLink.external_id}
                placeholder="如 1005001234567890"
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-400"
            />
        </div>
        <div>
            <label for="new-link-url" class="block text-xs font-medium text-gray-600 mb-1">完整 URL（可选，无需填 ID 时直接填链接）</label>
            <input
                id="new-link-url"
                type="url"
                bind:value={newReferenceLink.url}
                placeholder="https://..."
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-400"
            />
        </div>
        <div>
            <label for="new-link-label" class="block text-xs font-medium text-gray-600 mb-1">备注（选填）</label>
            <input
                id="new-link-label"
                type="text"
                bind:value={newReferenceLink.label}
                placeholder="店铺名、竞品品牌等"
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-400"
            />
        </div>
    </div>

    {#snippet footer()}
        <div class="flex justify-end gap-2 px-5 py-4">
            <button
                type="button"
                onclick={() => void requestCloseAddReferenceForm()}
                disabled={addingReferenceLink}
                class="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >取消</button>
            <button
                type="button"
                onclick={handleAddReferenceLink}
                disabled={addingReferenceLink || (!newReferenceLink.external_id && !newReferenceLink.url)}
                class="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >{addingReferenceLink ? '保存中...' : '保存'}</button>
        </div>
    {/snippet}
</BaseModal>

<DeleteConfirmModal
    show={showDeletePlatformConfirm}
    title="确认删除电商平台商品关联"
    itemName={platformLinkToDelete?.external_id || platformLinkToDelete?.url || ''}
    deleting={deletingPlatformLink}
    onCancel={cancelDeletePlatformLink}
    onConfirm={confirmDeletePlatformLink}
/>

<DeleteConfirmModal
    show={showDeleteReferenceConfirm}
    title="确认删除参考/竞品链接"
    itemName={referenceLinkToDelete?.external_id || referenceLinkToDelete?.url || ''}
    deleting={deletingReferenceLink}
    onCancel={cancelDeleteReferenceLink}
    onConfirm={confirmDeleteReferenceLink}
/>
