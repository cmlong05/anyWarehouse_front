<!-- 分类新增/编辑共用表单：负责收集分类信息、提交到分类 API，并在成功后跳转到分类详情页。 -->
<!--
被依赖：
- `routes/item/category/[slug]/edit/+page.svelte`
- `routes/item/category/add/+page.svelte`
-->
<script lang="ts">
    import { getErrorMessage } from '$lib/utils/errors';
    import { showAlert, showConfirm } from '$lib/stores/dialog.svelte';
    import { buildCategoryRelationSearchOptions } from '$lib/utils';
    import type { Category } from '$lib';
    import { apiClient } from '$lib/api';
    import Svelecte from 'svelecte';
    import { goto } from '$app/navigation';
    import { FormInput } from '$lib/components/ui';

    interface Props {
        mode: 'add' | 'edit';
        initialData?: {
            id?: number;
            name: string;
            parent?: number | null;
            top_category?: boolean;
        };
        categories?: Category[];
        onCancel?: () => void;
        onDelete?: (categoryId: number) => Promise<void>;
        emptyCheckData?: {
            is_empty: boolean;
            item_count: number;
            children_count: number;
        } | null;
    }

    let {
        mode,
        initialData = { name: '', parent: null, top_category: false },
        categories = [],
        onCancel,
        onDelete,
        emptyCheckData = null
    }: Props = $props();

    const canDelete = $derived(mode === 'edit' && !!onDelete && !!initialData.id && !!emptyCheckData?.is_empty);
    const deleteHint = $derived.by(() => {
        if (emptyCheckData === null) return '正在检查分类是否可删除';
        if (emptyCheckData.is_empty) return '该分类为空，可删除';
        return `无法删除：包含 ${emptyCheckData.item_count} 个物品，${emptyCheckData.children_count} 个子分类`;
    });

    // 编辑时不能把自身或其后代设为父分类，否则会形成环
    function collectDescendantIds(rootId: number, all: Category[]): Set<number> {
        const byParent = new Map<number, number[]>();
        for (const category of all) {
            if (!category.parent) continue;
            const children = byParent.get(category.parent) ?? [];
            children.push(category.id);
            byParent.set(category.parent, children);
        }
        const descendants = new Set<number>();
        const stack = [...(byParent.get(rootId) ?? [])];
        while (stack.length > 0) {
            const id = stack.pop()!;
            if (descendants.has(id)) continue;
            descendants.add(id);
            stack.push(...(byParent.get(id) ?? []));
        }
        return descendants;
    }

    const selectItems = $derived.by(() => {
        const excluded = mode === 'edit' && initialData.id
            ? new Set([initialData.id, ...collectDescendantIds(initialData.id, categories)])
            : new Set<number>();
        return buildCategoryRelationSearchOptions(
            categories.filter((item: Category) => !excluded.has(item.id))
        );
    });

    let formData = $state({
        name: '',
        parent: null as number | null,
        top_category: false
    });
    let submitting = $state(false);
    
    // 当 initialData 变化时更新表单数据
    $effect(() => {
        formData.name = initialData?.name || '';
        formData.parent = initialData?.parent || null;
        formData.top_category = initialData?.top_category || false;
    });

    async function handleSubmit(event: Event) {
        event.preventDefault();
        if (submitting) return;
        if (!formData.name.trim()) {
            await showAlert('请输入分类名称', { title: '请填写必填项', variant: 'warning' });
            return;
        }

        submitting = true;
        const submitData = {
            name: formData.name,
            parent: formData.parent ? Number(formData.parent) : null,
            top_category: formData.top_category
        };

        try {
            let result: Category;
            if (mode === 'add') {
                result = await apiClient.post<Category>('/product/category/', submitData);
            } else {
                result = await apiClient.patch<Category>(`/product/category/${initialData?.id}/`, submitData);
            }

            // 添加/编辑成功后跳转到分类详情页
            await goto(`/item/category/${result.id}`);
        } catch (error) {
            await showAlert(`${mode === 'add' ? '创建' : '更新'}分类失败: ${getErrorMessage(error, '未知错误')}`, {
                title: '保存失败',
                variant: 'error',
            });
        } finally {
            submitting = false;
        }
    }

    function handleCancel() {
        onCancel ? onCancel() : window.history.back();
    }

    async function handleDelete() {
        if (!initialData.id || !onDelete) return;
        if (!canDelete) {
            await showAlert(deleteHint, { title: '无法删除分类', variant: 'warning' });
            return;
        }
        if (!(await showConfirm('确定要删除这个空分类吗？', {
            title: '确认删除分类',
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
    {#if mode === 'edit' && initialData.id}
        <div class="bg-gray-100 p-2 rounded-md mb-4 font-bold text-gray-500">分类ID: {initialData.id}</div>
    {/if}
    
    <FormInput
        label="分类名称"
        name="name"
        value={formData.name}
        placeholder="输入分类名称"
        required
        oninput={(v) => formData.name = v}
    />

    {#if categories.length > 0}
        <div class="mb-4">
            <label for="parent-category" class="block mb-1 font-bold text-gray-700">父分类</label>
            <Svelecte
                inputId="parent-category"
                options={selectItems}
                bind:value={formData.parent}
                placeholder="选择父分类（可选）"
                clearable
                searchable={true}
                searchProps={{ fields: ['label', 'searchText'] }}
                class="svelecte-control"
            />
        </div>
    {/if}

    <div class="flex items-center gap-2 mb-4">
        <label class="flex items-center gap-2 cursor-pointer font-normal">
            <input type="checkbox" bind:checked={formData.top_category} class="w-5 h-5" />
            <span>顶级分类</span>
        </label>
    </div>

    <div class="flex flex-col md:flex-row gap-4 mt-8 flex-wrap">
        <button type="submit" disabled={submitting} class="px-6 py-3 rounded-md cursor-pointer text-base font-medium transition-opacity duration-150 bg-blue-600 text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed w-full md:w-auto">{submitting ? '保存中...' : (mode === 'add' ? '添加分类' : '保存修改')}</button>
        <button type="button" disabled={submitting} class="px-6 py-3 rounded-md cursor-pointer text-base font-medium transition-opacity duration-150 bg-gray-500 text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed w-full md:w-auto" onclick={handleCancel}>取消</button>
        {#if mode === 'edit' && onDelete}
            <button type="button" class="px-6 py-3 rounded-md text-base font-medium transition-opacity duration-150 bg-red-600 text-white w-full md:w-auto disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer enabled:hover:opacity-90" onclick={handleDelete} disabled={!canDelete} title={deleteHint}>删除分类</button>
        {/if}
    </div>
</form>
