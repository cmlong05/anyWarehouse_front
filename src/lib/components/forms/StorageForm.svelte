<!-- 库存表单 -->
<!--
被依赖：
- `routes/storage/+page.svelte`
- `routes/storage/[slug]/+page.svelte`
- `routes/storage/add/[slug]/+page.svelte`
-->
<script lang="ts">
    import { getErrorMessage } from '$lib/utils/errors';
    import { showAlert, showConfirm } from '$lib/stores/dialog.svelte';
    import { buildContainerRelationSearchOptions, resetSvelecteScrollOnInput } from '$lib/utils';
    import type { ContainerBriefID } from '$lib';
    import { apiClient } from '$lib/api';
    import Svelecte from 'svelecte';
    import { goto } from '$app/navigation';
    import { FormInput, NumberStepper } from '$lib/components/ui';
    import { buildStorageMutationData } from '$lib/utils/storageForm';

    interface Props {
        mode: 'add' | 'edit';
        initialData?: {
            id?: number;
            item: string | number;
            itemSKU?: string;
            container: string | number;
            quantity: string | number;
            text: string;
            sample: boolean;
            is_locked?: boolean;
        };
        containers: ContainerBriefID[];
        itemId?: string;
        itemSKU?: string;
        onCancel?: () => void;
        onDelete?: (storageId: number) => Promise<void>;
    }

    let { mode, initialData, containers, itemId, itemSKU, onCancel, onDelete }: Props = $props();
    
    const selectItems = $derived(buildContainerRelationSearchOptions(containers));

    let formData = $state({
        item: '',
        container: '',
        quantity: '',
        text: '',
        sample: false,
        is_locked: false
    });
    
    // 当 initialData 或 itemId/itemSKU 变化时更新表单数据
    $effect(() => {
        formData.item = String(initialData?.item || itemId || '');
        formData.container = String(initialData?.container || '');
        formData.quantity = String(initialData?.quantity || '');
        formData.text = initialData?.text || '';
        formData.sample = initialData?.sample || false;
        formData.is_locked = initialData?.is_locked || false;
    });

    const displayItem = $derived(mode === 'edit' 
        ? (initialData?.itemSKU || initialData?.item || '') 
        : (itemSKU || itemId || ''));

    async function handleSubmit(event: Event) {
        event.preventDefault();

        if (!formData.item || Number(formData.item) <= 0) {
            await showAlert('缺少关联物品，无法创建存储记录。请从物品详情页新增库存。', {
                title: '无法保存',
                variant: 'warning',
            });
            return;
        }
        if (!formData.container) {
            await showAlert('请选择存储位置', { title: '请填写必填项', variant: 'warning' });
            return;
        }
        const rawQuantity = formData.quantity.trim();
        const quantity = rawQuantity === '' ? 0 : Number(rawQuantity);
        if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity < 0) {
            await showAlert('数量必须大于等于 0', { title: '请填写必填项', variant: 'warning' });
            return;
        }
        formData.quantity = String(quantity);

        const submitData = buildStorageMutationData(formData);

        try {
            if (mode === 'add') {
                await apiClient.post('/warehouse/storage/', submitData);
            } else {
                await apiClient.patch(`/warehouse/storage/${initialData?.id}/`, submitData);
            }
            await goto(`/item/${submitData.item}`);
        } catch (error) {
            await showAlert(`${mode === 'add' ? '创建' : '更新'}存储失败: ${getErrorMessage(error, '未知错误')}`, {
                title: '保存失败',
                variant: 'error',
            });
        }
    }

    function handleCancel() {
        onCancel ? onCancel() : window.history.back();
    }

    async function handleDeleteClick() {
        if (!initialData?.id || !onDelete) return;
        if (!(await showConfirm('确定要删除这个存储记录吗？这个操作不可撤销。', {
            title: '确认删除存储记录',
            variant: 'danger',
        }))) return;
        try {
            await onDelete(initialData.id);
        } catch (e) {
            await showAlert('删除失败：' + (e instanceof Error ? e.message : '未知错误'), {
                title: '删除失败',
                variant: 'error',
            });
        }
    }
</script>

<form onsubmit={handleSubmit} class="max-w-xl mx-auto">
    {#if mode === 'edit' && initialData?.id}
        <div class="bg-gray-100 p-2 rounded-md mb-4 font-bold text-gray-500">存储ID: {initialData.id}</div>
    {/if}

    <div class="mb-4">
        <label for="storage-item" class="block mb-1 font-bold text-gray-700">物品</label>
        <input id="storage-item" type="text" value={displayItem} disabled class="w-full p-2 border border-gray-300 rounded-md bg-gray-100 text-gray-500 box-border" />
        <input type="hidden" name="item" value={formData.item} />
    </div>

    <div class="mb-4">
        <label for="storage-container" class="block mb-1 font-bold text-gray-700">存储位置 <span class="text-red-600">*</span></label>
        <div class="contents" use:resetSvelecteScrollOnInput>
            <Svelecte
                inputId="storage-container"
                name="container"
                options={selectItems}
                bind:value={formData.container}
                searchProps={{ fields: ['label', 'searchText'] }}
                required
            />
        </div>
    </div>

    <div class="mb-4">
        <label for="quantity" class="block mb-1 font-bold text-gray-700">数量</label>
        <NumberStepper
            id="quantity"
            class="stepper-fluid"
            value={formData.quantity === '' ? undefined : Number(formData.quantity)}
            min={0}
            step={1}
            decimalPlaces={0}
            onchange={(v) => formData.quantity = v === null || v === undefined ? '' : String(v)}
        />
    </div>

    <FormInput
        label="备注"
        name="text"
        value={formData.text}
        placeholder="可选"
        oninput={(v) => formData.text = v}
    />

    <div class="flex flex-col gap-3 mb-4 sm:flex-row sm:gap-8">
        <label class="flex items-center gap-2 cursor-pointer font-normal">
            <input type="checkbox" name="sample" bind:checked={formData.sample} class="w-5 h-5" />
            <span>样品（不计入库存）</span>
        </label>
        <label class="flex items-center gap-2 cursor-pointer font-normal">
            <input type="checkbox" name="is_locked" bind:checked={formData.is_locked} class="w-5 h-5" />
            <span>锁定（禁止出库）</span>
        </label>
    </div>

    <div class="flex flex-col md:flex-row gap-4 mt-8 flex-wrap">
        <button type="submit" class="px-6 py-3 rounded-md cursor-pointer text-base font-medium transition-opacity duration-150 bg-blue-600 text-white hover:opacity-90 w-full md:w-auto">{mode === 'add' ? '添加存储' : '保存修改'}</button>
        <button type="button" class="px-6 py-3 rounded-md cursor-pointer text-base font-medium transition-opacity duration-150 bg-gray-500 text-white hover:opacity-90 w-full md:w-auto" onclick={handleCancel}>取消</button>
        {#if mode === 'edit' && onDelete}
            <button
                type="button"
                class="px-6 py-3 rounded-md text-base font-medium transition-opacity duration-150 bg-red-600 text-white hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600 w-full md:w-auto"
                onclick={handleDeleteClick}
                disabled={formData.is_locked}
                title={formData.is_locked ? '已锁定，请先解锁后再删除' : ''}
            >
                删除存储
            </button>
        {/if}
    </div>
</form>
