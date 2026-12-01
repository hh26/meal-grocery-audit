export interface QuickCommerceLink {
  id: 'blinkit' | 'zepto' | 'instamart' | 'bigbasket' | 'amazon_fresh';
  label: string;
  url: string;
}

export function getQuickCommerceLinks(query: string): QuickCommerceLink[] {
  const q = encodeURIComponent(query.trim());
  return [
    {
      id: 'blinkit',
      label: 'Blinkit',
      url: `https://blinkit.com/s/?q=${q}`,
    },
    {
      id: 'zepto',
      label: 'Zepto',
      url: `https://www.zeptonow.com/search?query=${q}`,
    },
    {
      id: 'instamart',
      label: 'Instamart',
      url: `https://www.swiggy.com/instamart/search?custom_back=true&query=${q}`,
    },
    {
      id: 'bigbasket',
      label: 'BigBasket',
      url: `https://www.bigbasket.com/ps/?q=${q}`,
    },
    {
      id: 'amazon_fresh',
      label: 'Amazon Fresh',
      url: `https://www.amazon.in/s?k=${q}&almBrandId=ctnow`,
    },
  ];
}
