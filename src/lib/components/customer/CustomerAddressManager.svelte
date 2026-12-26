<!-- 客户地址管理 -->
<!--
被依赖：
- `routes/customer/[id]/+page.svelte`
-->
<script lang="ts">
    import { getErrorMessage } from '$lib/utils/errors';
    import type { CustomerAddress, CustomerAddressFormData } from '$lib';
    import { customerAddressSchema } from '$lib/schemas';
    import { customerAddressAPI } from '$lib/api';
    import { showConfirm } from '$lib/stores/dialog.svelte';
    import AddressCard from '$lib/components/customer/AddressCard.svelte';
    import { BaseModal } from '$lib/components/modal';

    interface Props {
        customerId: number;
        addresses?: CustomerAddress[];
        onRefresh?: () => void;
    }

    let { customerId, addresses = $bindable([]), onRefresh }: Props = $props();

    let showModal = $state(false);
    let editingId = $state<number | null>(null);
    let saving = $state(false);
    let error = $state('');
    let fieldErrors = $state<Partial<Record<keyof CustomerAddressFormData, string>>>({});
    let refreshFailed = $state(false);
    let retrying = $state(false);

    const emptyForm = (): CustomerAddressFormData => ({
        company: '',
        tax_number: '',
        contact_name: '',
        phone: '',
        mobile: '',
        email: '',
        country: '',
        province: '',
        city: '',
        district: '',
        postal_code: '',
        detail_address: '',
        detail_address2: '',
        is_default: false,
        status: 'ACTIVE',
        remark: '',
    });

    let formData = $state<CustomerAddressFormData>(emptyForm());
    let initialFormData = $state<CustomerAddressFormData>(emptyForm());
    const formFieldKeys = Object.keys(emptyForm()) as (keyof CustomerAddressFormData)[];

    const isFormDirty = $derived.by(() =>
        formFieldKeys.some((key) => formData[key] !== initialFormData[key])
    );

    function fieldClass(hasError: boolean): string {
        return `w-full border rounded px-3 py-1.5 text-sm focus:outline-none ${hasError ? 'border-red-400 focus:border-red-500' : 'border-gray-300 focus:border-blue-400'}`;
    }

    function startAdd() {
        formData = emptyForm();
        initialFormData = { ...formData };
        editingId = null;
        showModal = true;
        error = '';
        fieldErrors = {};
        refreshFailed = false;
    }

    function startEdit(addr: CustomerAddress) {
        formData = {
            company: addr.company || '',
            tax_number: addr.tax_number || '',
            contact_name: addr.contact_name || '',
            phone: addr.phone || '',
            mobile: addr.mobile || '',
            email: addr.email || '',
            country: addr.country || '',
            province: addr.province || '',
            city: addr.city || '',
            district: addr.district || '',
            postal_code: addr.postal_code || '',
            detail_address: addr.detail_address || '',
            detail_address2: addr.detail_address2 || '',
            is_default: addr.is_default,
            status: addr.status,
            remark: addr.remark || '',
        };
        initialFormData = { ...formData };
        editingId = addr.id;
        showModal = true;
        error = '';
        fieldErrors = {};
        refreshFailed = false;
    }

    function closeModal() {
        showModal = false;
        editingId = null;
        fieldErrors = {};
        if (!refreshFailed) error = '';
    }

    async function requestCloseModal() {
        if (saving) {
            return;
        }
        if (isFormDirty) {
            const confirmed = await showConfirm('当前有未提交的修改，确定关闭吗？', {
                title: '放弃修改',
                variant: 'warning',
            });
            if (!confirmed) {
                return;
            }
        }
        closeModal();
    }

    function validateForm(): boolean {
        const result = customerAddressSchema.safeParse(formData);
        if (result.success) {
            fieldErrors = {};
            return true;
        }

        const nextErrors: Partial<Record<keyof CustomerAddressFormData, string>> = {};
        for (const issue of result.error.issues) {
            const key = issue.path[0];
            if (typeof key === 'string' && !nextErrors[key as keyof CustomerAddressFormData]) {
                nextErrors[key as keyof CustomerAddressFormData] = issue.message;
            }
        }
        fieldErrors = nextErrors;
        error = '请检查表单填写';
        return false;
    }

    async function handleSave() {
        if (saving || refreshFailed) return;
        if (!validateForm()) return;

        saving = true;
        error = '';
        try {
            if (editingId !== null) {
                await customerAddressAPI.update(editingId, { ...formData, customer: customerId });
            } else {
                await customerAddressAPI.create({ ...formData, customer: customerId });
            }
            initialFormData = { ...formData };
            const refreshed = await reload();
            if (!refreshed) {
                refreshFailed = true;
                error = `保存成功，但刷新地址列表失败：${error || '请重试'}`;
                return;
            }
            closeModal();
        } catch (err) {
            error = getErrorMessage(err, '保存失败');
        } finally {
            saving = false;
        }
    }

    async function handleDelete(id: number) {
        if (!(await showConfirm('确认删除该地址？', {
            title: '确认删除地址',
            variant: 'danger',
        }))) return;
        try {
            await customerAddressAPI.delete(id);
            const refreshed = await reload();
            if (!refreshed) {
                refreshFailed = true;
                error = `删除成功，但刷新地址列表失败：${error || '请重试'}`;
            }
        } catch (err) {
            error = getErrorMessage(err, '删除失败');
        }
    }

    async function handleSetDefault(addr: CustomerAddress) {
        if (addr.is_default) return;
        try {
            await customerAddressAPI.update(addr.id, { ...addr, is_default: true, customer: customerId });
            const refreshed = await reload();
            if (!refreshed) {
                refreshFailed = true;
                error = `设置默认成功，但刷新地址列表失败：${error || '请重试'}`;
            }
        } catch (err) {
            error = getErrorMessage(err, '设置默认失败');
        }
    }

    async function handleRetryReload() {
        if (retrying) return;
        retrying = true;
        error = '';
        try {
            const refreshed = await reload();
            if (refreshed) {
                refreshFailed = false;
                if (showModal) closeModal();
            } else {
                error = `刷新地址列表失败：${error || '请重试'}`;
            }
        } finally {
            retrying = false;
        }
    }

    async function reload(): Promise<boolean> {
        try {
            addresses = await customerAddressAPI.listAddresses({ customer_id: customerId });
            onRefresh?.();
            error = '';
            return true;
        } catch (err) {
            error = getErrorMessage(err, '加载失败');
            return false;
        }
    }

</script>

<!-- 地址信息标题 + 新增按钮 -->
<div class="flex items-center justify-between mb-3">
    <h3 class="text-base font-semibold text-gray-700">地址信息</h3>
    <button onclick={startAdd} class="text-sm text-blue-600 hover:text-blue-800 font-medium">+ 新增</button>
</div>

{#if error}
    <div class="mb-3 px-3 py-2 bg-red-50 border border-red-200 text-red-700 rounded text-xs flex items-center justify-between gap-3">
        <span>{error}</span>
        {#if refreshFailed}
            <button
                type="button"
                onclick={() => void handleRetryReload()}
                disabled={retrying}
                class="px-2 py-1 bg-white border border-red-300 text-red-700 rounded hover:bg-red-100 disabled:opacity-50 shrink-0"
            >
                {retrying ? '重试中...' : '重试'}
            </button>
        {/if}
    </div>
{/if}

<!-- 地址卡片列表 -->
{#if addresses.length === 0}
    <div class="text-center py-6 text-gray-400 text-sm bg-gray-50 rounded-lg border border-dashed border-gray-200">
        暂无地址，点击「+ 新增」添加
    </div>
{:else}
    <div class="space-y-2">
        {#each addresses as addr (addr.id)}
            <AddressCard
                {addr}
                onSetDefault={handleSetDefault}
                onEdit={startEdit}
                onDelete={handleDelete}
            />
        {/each}
    </div>
{/if}

<!-- 新增/编辑弹窗 -->
<BaseModal
    open={showModal}
    title={editingId !== null ? '编辑地址' : '新增地址'}
    size="lg"
    busy={saving}
    onClose={() => requestCloseModal()}
>
            <div class="px-6 py-4">
                {#if error}
                    <div class="mb-3 px-3 py-2 bg-red-50 border border-red-200 text-red-700 rounded text-sm">{error}</div>
                {/if}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label for="addr-company" class="block text-sm text-gray-600 mb-1">公司名称</label>
                        <input id="addr-company" bind:value={formData.company} placeholder="公司或单位名称" class={fieldClass(Boolean(fieldErrors.company))} />
                        {#if fieldErrors.company}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.company}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-contact" class="block text-sm text-gray-600 mb-1">收件人</label>
                        <input id="addr-contact" bind:value={formData.contact_name} placeholder="收件人姓名" class={fieldClass(Boolean(fieldErrors.contact_name))} />
                        {#if fieldErrors.contact_name}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.contact_name}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-tax-number" class="block text-sm text-gray-600 mb-1">税号</label>
                        <input id="addr-tax-number" bind:value={formData.tax_number} placeholder="纳税人识别号（可选）" class={fieldClass(Boolean(fieldErrors.tax_number))} />
                        {#if fieldErrors.tax_number}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.tax_number}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-phone" class="block text-sm text-gray-600 mb-1">电话</label>
                        <input id="addr-phone" bind:value={formData.phone} placeholder="联系电话" class={fieldClass(Boolean(fieldErrors.phone))} />
                        {#if fieldErrors.phone}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-mobile" class="block text-sm text-gray-600 mb-1">手机</label>
                        <input id="addr-mobile" bind:value={formData.mobile} placeholder="手机号码" class={fieldClass(Boolean(fieldErrors.mobile))} />
                        {#if fieldErrors.mobile}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.mobile}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-email" class="block text-sm text-gray-600 mb-1">邮箱</label>
                        <input id="addr-email" bind:value={formData.email} type="email" placeholder="电子邮箱" class={fieldClass(Boolean(fieldErrors.email))} />
                        {#if fieldErrors.email}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-country" class="block text-sm text-gray-600 mb-1">国家</label>
                        <input id="addr-country" bind:value={formData.country} placeholder="国家" class={fieldClass(Boolean(fieldErrors.country))} />
                        {#if fieldErrors.country}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.country}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-province" class="block text-sm text-gray-600 mb-1">州/省</label>
                        <input id="addr-province" bind:value={formData.province} placeholder="州/省" class={fieldClass(Boolean(fieldErrors.province))} />
                        {#if fieldErrors.province}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.province}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-city" class="block text-sm text-gray-600 mb-1">城市</label>
                        <input id="addr-city" bind:value={formData.city} placeholder="城市" class={fieldClass(Boolean(fieldErrors.city))} />
                        {#if fieldErrors.city}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.city}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-district" class="block text-sm text-gray-600 mb-1">区/县</label>
                        <input id="addr-district" bind:value={formData.district} placeholder="区/县" class={fieldClass(Boolean(fieldErrors.district))} />
                        {#if fieldErrors.district}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.district}</p>
                        {/if}
                    </div>
                    <div>
                        <label for="addr-postal" class="block text-sm text-gray-600 mb-1">邮编</label>
                        <input id="addr-postal" bind:value={formData.postal_code} placeholder="邮政编码" class={fieldClass(Boolean(fieldErrors.postal_code))} />
                        {#if fieldErrors.postal_code}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.postal_code}</p>
                        {/if}
                    </div>
                    <div class="sm:col-span-2">
                        <label for="addr-line1" class="block text-sm text-gray-600 mb-1">地址1</label>
                        <input id="addr-line1" bind:value={formData.detail_address} placeholder="街道地址（可选）" class={fieldClass(Boolean(fieldErrors.detail_address))} />
                        {#if fieldErrors.detail_address}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.detail_address}</p>
                        {/if}
                    </div>
                    <div class="sm:col-span-2">
                        <label for="addr-line2" class="block text-sm text-gray-600 mb-1">地址2</label>
                        <input id="addr-line2" bind:value={formData.detail_address2} placeholder="楼层、单元等（可选）" class={fieldClass(Boolean(fieldErrors.detail_address2))} />
                        {#if fieldErrors.detail_address2}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.detail_address2}</p>
                        {/if}
                    </div>
                    <div class="sm:col-span-2">
                        <label for="addr-remark" class="block text-sm text-gray-600 mb-1">备注</label>
                        <input id="addr-remark" bind:value={formData.remark} placeholder="备注（可选）" class={fieldClass(Boolean(fieldErrors.remark))} />
                        {#if fieldErrors.remark}
                            <p class="mt-1 text-xs text-red-600">{fieldErrors.remark}</p>
                        {/if}
                    </div>
                    <div class="sm:col-span-2">
                        <label class="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                            <input type="checkbox" bind:checked={formData.is_default} class="accent-blue-500" />
                            设为默认地址
                        </label>
                    </div>
                </div>
            </div>
    {#snippet footer()}
            <div class="flex justify-end gap-3 px-6 py-4">
                <button type="button" onclick={() => requestCloseModal()} disabled={saving} class="px-4 py-2 text-gray-600 hover:text-gray-800 text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">取消</button>
                {#if refreshFailed}
                    <button type="button" onclick={() => void handleRetryReload()} disabled={retrying} class="px-4 py-2 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                        {retrying ? '重新加载中...' : '重新加载列表'}
                    </button>
                {:else}
                    <button type="button" onclick={() => void handleSave()} disabled={saving} class="px-4 py-2 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                        {saving ? '保存中...' : '保存'}
                    </button>
                {/if}
            </div>
    {/snippet}
</BaseModal>
