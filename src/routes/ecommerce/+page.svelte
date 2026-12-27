<!-- 电商平台 -->
<!--
被依赖：无
-->
<script lang="ts">
  import { PageContainer, PageHeader } from '$lib/components/layout';
  import { ECOMMERCE_PLATFORMS } from '$lib/ecommerce/platforms';

  const platformColors: Record<string, string> = {
    aliexpress: 'bg-orange-100 text-orange-600',
    ebay: 'bg-blue-100 text-blue-600'
  };

  function getInitial(nameEn: string) {
    return nameEn.charAt(0).toUpperCase();
  }
</script>

<PageContainer maxWidth="xl">
  <PageHeader
    title="电商平台"
    subtitle="跨境电商平台模块，统一管理各平台的店铺、商品与订单。"
  />

  <div class="grid gap-4 sm:grid-cols-2">
    {#each ECOMMERCE_PLATFORMS as platform (platform.key)}
      {@const badgeColor = platformColors[platform.key]}
      <div class="rounded-lg bg-white shadow p-5">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-lg font-bold {badgeColor}">
              {getInitial(platform.nameEn)}
            </div>
            <div>
              <div class="text-lg font-bold text-gray-900">{platform.name}</div>
              <div class="text-xs text-gray-500">{platform.nameEn}</div>
            </div>
          </div>
          <span class="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">待接入</span>
        </div>
        <p class="mt-4 text-sm text-gray-600">{platform.description}</p>
        <a
          href="/ecommerce/{platform.key}"
          class="mt-5 block w-full rounded-md bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700 transition-colors"
        >
          进入平台
        </a>
      </div>
    {/each}
  </div>
</PageContainer>
