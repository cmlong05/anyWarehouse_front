<!-- 仓储设置页 -->
<!--
被依赖：无
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import Svelecte from 'svelecte';
    import { warehouseSettingAPI, getContainerBriefs } from '$lib/api';
    import { Alert, Loading } from '$lib/components';
    import { buildContainerRelationSearchOptions, resetSvelecteScrollOnInput, safeParseInt } from '$lib/utils';
    import type { ContainerBriefID } from '$lib';

    let loading = $state(true);
    let loaded = $state(false);
    let loadFailed = $state(false);
    let saving = $state(false);
    let error = $state<string | null>(null);
    let success = $state<string | null>(null);

    let containers = $state<ContainerBriefID[]>([]);
    let selectedContainer = $state<number | null>(null);

    const containerOptions = $derived(buildContainerRelationSearchOptions(containers));

    onMount(async () => {
        await loadSettings();
    });

    async function loadSettings() {
        loading = true;
        loaded = false;
        loadFailed = false;
        error = null;
        try {
            const [setting, containerList] = await Promise.all([
                warehouseSettingAPI.get(),
                getContainerBriefs(),
            ]);
            selectedContainer = setting.default_receiving_container ?? null;
            containers = containerList ?? [];
            loaded = true;
        } catch (err) {
            loadFailed = true;
            error = err instanceof Error ? err.message : '加载仓储设置失败';
        } finally {
            loading = false;
        }
    }

    function handleContainerChange(value: unknown) {
        if (value === null || value === undefined || value === '') {
            selectedContainer = null;
            return;
        }
        const candidate = typeof value === 'object'
            ? (value as { value?: unknown }).value
            : value;
        if (candidate === null || candidate === undefined || candidate === '') {
            selectedContainer = null;
            return;
        }
        const parsed = safeParseInt(candidate as string | number, -1);
        selectedContainer = parsed > 0 ? parsed : null;
    }

    async function saveSettings() {
        if (!loaded || saving) return;
        saving = true;
        error = null;
        success = null;
        try {
            const updated = await warehouseSettingAPI.update({
                default_receiving_container: selectedContainer,
            });
            selectedContainer = updated.default_receiving_container ?? null;
            success = '仓储设置已保存';
            setTimeout(() => {
                success = null;
            }, 2500);
        } catch (err) {
            error = err instanceof Error ? err.message : '保存失败，请确认账号有管理员权限';
        } finally {
            saving = false;
        }
    }
</script>

<svelte:head>
    <title>仓储设置</title>
</svelte:head>

<div class="max-w-4xl mx-auto p-4 sm:p-6">
    <div class="mb-6">
        <h1 class="text-2xl font-bold text-gray-900">仓储设置</h1>
        <p class="text-sm text-gray-600 mt-1">该容器用于采购收货暂存，收货后库存会先进入此区域，再在「待上架」页面移库到具体库位。</p>
    </div>

    {#if loading}
        <Loading />
    {:else}
        {#if error}
            <Alert {error} onDismiss={() => (error = null)} />
        {/if}

        {#if loadFailed}
            <div class="mb-4">
                <button
                    type="button"
                    class="px-4 py-2 rounded border border-gray-300 bg-white text-gray-700 text-sm hover:bg-gray-50 transition-colors"
                    onclick={loadSettings}
                >
                    重试
                </button>
            </div>
        {/if}

        {#if success}
            <div class="mb-4 rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                {success}
            </div>
        {/if}

        <div class="rounded-lg bg-white shadow p-4 sm:p-6 space-y-4">
            <div>
                <label for="defaultReceivingContainer" class="block text-sm font-medium text-gray-700 mb-1">默认收货区</label>
                <div class="contents" use:resetSvelecteScrollOnInput>
                    <Svelecte
                        inputId="defaultReceivingContainer"
                        options={containerOptions}
                        value={selectedContainer}
                        valueAsObject={false}
                        emitValues={true}
                        valueField="value"
                        labelField="label"
                        searchProps={{ fields: ['label', 'searchText'] }}
                        searchable={true}
                        clearable={loaded && !saving}
                        disabled={!loaded || saving}
                        placeholder="请选择默认收货区容器（可清空）"
                        class="svelecte-control"
                        onChange={handleContainerChange}
                    />
                </div>
                <p class="text-xs text-gray-500 mt-1">留空时，首次收货会自动创建并使用根容器 RECEIVING（mark 收货区）；也可在此指定其他容器。</p>
            </div>

            <div class="flex items-center justify-end pt-2 border-t border-gray-100">
                <button
                    type="button"
                    class="px-4 py-2 rounded bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-60 transition-colors"
                    disabled={saving || !loaded}
                    onclick={saveSettings}
                >
                    {saving ? '保存中...' : '保存'}
                </button>
            </div>
        </div>
    {/if}
</div>
