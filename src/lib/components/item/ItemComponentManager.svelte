<!-- 物料组件管理 -->
<!--
被依赖：
- `routes/item/[slug]/+page.svelte`
-->
<script lang="ts">
    import { useBOMManager, BOMRefreshError, type ComponentFormData } from '$lib/composables/useBOMManager.svelte';
    import { BOMTabs, ComponentList, BOMTreeView, TotalComponents, WhereUsed, AddComponentForm } from '$lib/components/bom';
    import { getErrorMessage } from '$lib/utils/errors';
    import { showAlert, showConfirm } from '$lib/stores/dialog.svelte';
    import type { BaseItem } from '$lib';

    interface Props {
        itemId: number;
        itemSKU: string;
        itemName: string;
        onAssembly?: () => void;
        onDisassembly?: () => void;
        /** 递增以触发 BOM 数据刷新（组装/拆分后） */
        bomVersion?: number;
    }

    let { itemId, itemSKU, itemName, onAssembly, onDisassembly, bomVersion = 0 }: Props = $props();

    // 使用BOM管理逻辑 - 使用 $derived 包裹以响应 props 变化
    const bom = $derived(useBOMManager(itemId, itemSKU));

    // 本地状态
    let activeTab = $state<'components' | 'tree' | 'total' | 'whereUsed'>('components');
    let showAddForm = $state(false);

    // 处理添加组件
    async function handleAdd(childItemId: number, data: ComponentFormData) {
        try {
            await bom.addComponent(childItemId, data);
            showAddForm = false;
        } catch (err) {
            if (err instanceof BOMRefreshError) {
                showAddForm = false;
                return;
            }
            await showAlert(getErrorMessage(err), { title: '添加组件失败', variant: 'error' });
        }
    }

    // 处理更新组件
    async function handleUpdate(id: number, data: ComponentFormData) {
        try {
            await bom.updateComponent(id, data);
        } catch (err) {
            if (err instanceof BOMRefreshError) return;
            await showAlert(getErrorMessage(err), { title: '更新组件失败', variant: 'error' });
        }
    }

    // 处理删除组件
    async function handleDelete(id: number) {
        if (!(await showConfirm('确定要删除这个组件关系吗？', {
            title: '确认删除组件关系',
            variant: 'danger',
        }))) return;
        try {
            await bom.deleteComponent(id);
        } catch (err) {
            if (err instanceof BOMRefreshError) return;
            await showAlert(getErrorMessage(err), { title: '删除组件失败', variant: 'error' });
        }
    }

    // 处理搜索结果过滤
    function handleFilter(json: unknown) {
        const results = Array.isArray(json) ? json : ((json as { results?: BaseItem[] })?.results || []);
        return bom.filterSearchResults(results);
    }

    // 监听 itemId 或 bomVersion 变化，自动重新加载数据
    $effect(() => {
        // 引用 bomVersion 以建立依赖
        void bomVersion;
        if (itemId) {
            bom.loadData();
        }
    });
</script>

<div class="pb-6">
    {#if bom.error}
        <div class="bg-red-50 text-red-800 p-3 rounded mb-4 flex items-center justify-between gap-3">
            <span>{bom.error}</span>
            <button
                type="button"
                class="px-3 py-1 text-sm bg-white border border-red-300 text-red-700 rounded hover:bg-red-100 disabled:opacity-50"
                disabled={bom.loading}
                onclick={() => void bom.loadData()}
            >
                {bom.loading ? '重试中...' : '重试'}
            </button>
        </div>
    {/if}

    <!-- 标签页 -->
    <BOMTabs
        {activeTab}
        componentsCount={bom.components.length}
        whereUsedCount={bom.whereUsed.length}
        onChange={(tab) => activeTab = tab}
    >
        {#snippet actions()}
            <button
                type="button"
                class="px-3 py-1.5 text-sm bg-blue-600 text-white rounded transition-all duration-200 hover:bg-blue-700"
                onclick={() => showAddForm = !showAddForm}
            >
                {showAddForm ? '取消' : '添加组件'}
            </button>
            {#if onAssembly}
                <button
                    type="button"
                    class="px-3 py-1.5 text-sm bg-purple-600 text-white rounded transition-all duration-200 hover:bg-purple-700"
                    onclick={onAssembly}
                >
                    组装成品
                </button>
            {/if}
            {#if onDisassembly}
                <button
                    type="button"
                    class="px-3 py-1.5 text-sm bg-amber-600 text-white rounded transition-all duration-200 hover:bg-amber-700"
                    onclick={onDisassembly}
                >
                    拆分
                </button>
            {/if}
        {/snippet}
    </BOMTabs>

    <AddComponentForm
        {itemId}
        {itemSKU}
        show={showAddForm}
        showToggle={false}
        loading={false}
        onAdd={handleAdd}
        onToggle={() => showAddForm = !showAddForm}
        onFilter={handleFilter}
    />

    <!-- 标签页内容 -->
    <div class="min-h-[200px]">
        {#if bom.loading}
            <div class="text-center p-8 text-gray-500">加载中...</div>
        {:else}
            {#if activeTab === 'components'}
                <ComponentList
                    components={bom.sortedComponents}
                    onUpdate={handleUpdate}
                    onDelete={handleDelete}
                />
            {/if}

            {#if activeTab === 'tree'}
                <BOMTreeView
                    nodes={bom.bomTree}
                    {itemSKU}
                    calculating={bom.calculatingMax}
                    result={bom.maxProducibleResult}
                    onCalculate={bom.calculateMaxProducible}
                />
            {/if}

            {#if activeTab === 'total'}
                <TotalComponents items={bom.totalComponents} parentSKU={itemSKU} />
            {/if}

            {#if activeTab === 'whereUsed'}
                <WhereUsed items={bom.whereUsed} />
            {/if}
        {/if}
    </div>
</div>
