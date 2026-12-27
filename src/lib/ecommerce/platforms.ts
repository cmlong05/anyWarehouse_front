export interface EcommercePlatform {
  key: 'aliexpress' | 'ebay';
  name: string;
  nameEn: string;
  description: string;
}

export const ECOMMERCE_PLATFORMS: EcommercePlatform[] = [
  { key: 'aliexpress', name: '速卖通', nameEn: 'AliExpress', description: 'AliExpress 平台店铺、商品与订单管理' },
  { key: 'ebay', name: 'eBay', nameEn: 'eBay', description: 'eBay 平台店铺、商品与订单管理' }
];
