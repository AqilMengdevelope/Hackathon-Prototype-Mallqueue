// Public booth-flow reference catalog, explicitly SAMPLE, never launch inventory.
// Counts are a fixed reference snapshot; no vendor feed or stock reservation is implied.
export type StockStatus = "ok" | "low" | "out" | "partial";
export type ShelfItem = { name: string; left: number; total: number; status: StockStatus };
export type ShelfVendor = { category: number; booth: string; vendor: string; items: ShelfItem[]; sample: boolean; status: StockStatus };
export type ShelfCategory = { name: string; color: string };
export const sampleCategories: ShelfCategory[] = [
  { name: "Beverages", color: "#2fa3c4" },
  { name: "Fashion & Apparel", color: "#d9708a" },
  { name: "Beauty & Skincare", color: "#b36bd1" },
  { name: "Kids & Toys", color: "#c9981a" },
  { name: "Handicrafts & Gifts", color: "#6a9a2e" },
  { name: "Home & Living", color: "#8a7560" },
  { name: "Gadgets & Accessories", color: "#4a6fd1" },
  { name: "Food & Snacks", color: "#e08a2e" },
];
export function itemStatus(left: number, total: number): StockStatus {
  return left <= 0 ? "out" : left <= total * 0.15 ? "low" : "ok";
}
export function vendorStatus(items: ShelfItem[]): StockStatus {
  if (items.length === 0 || items.every((i) => i.status === "out")) return "out";
  if (items.some((i) => i.status === "out")) return "partial";
  return items.some((i) => i.status === "low") ? "low" : "ok";
}
export function statusWord(status: StockStatus): string {
  return status === "out" ? "Sold out" : status === "low" ? "Running low" : status === "partial" ? "Some sold out" : "In stock";
}
export function clockLabel(minutes: number): string {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  return `${h % 12 || 12}:${String(t % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
type Seed = [number, string, string, [string, number, number][]];
const seeds: Seed[] = [
  [0,"BV1","Kopi & Co.",[["Iced latte",26,40],["Iced Americano",18,30],["Bottled water",44,60]]],
  [0,"BV2","Teh Tarik Corner",[["Teh tarik",31,45],["Kopi o",12,20],["Coca-Cola",19,24]]],
  [0,"BV3","Juice Lab",[["Orange juice",22,36],["Watermelon juice",14,30],["Avocado smoothie",9,25]]],
  [0,"BV4","Cold Brew Bar",[["Cold brew",16,34],["Espresso",11,20],["Cold brew, large",5,18]]],
  [1,"FA1","Tote & Thread",[["Tote bag, large",12,24],["Tote bag, small",4,18],["Canvas pouch",21,30]]],
  [1,"FA2","Linen Loft",[["Linen shirt",21,30],["Linen trousers",9,22],["Linen scarf",12,16]]],
  [1,"FA3","Batik Bloom",[["Batik blouse",15,24],["Batik sarong",8,20],["Batik tote",11,18]]],
  [1,"FA4","Denim Days",[["Denim jeans",14,28],["Denim jacket",7,20],["Denim skirt",3,16]]],
  [1,"FA5","Raya Ready",[["Raya dress",17,26],["Raya blouse",12,22],["Baju kurung, kids",9,18]]],
  [1,"FA6","Scarf Studio",[["Silk scarf",6,14],["Wool shawl",8,16],["Cotton scarf",15,20]]],
  [2,"BS1","Glow Lab",[["Face serum",11,20],["Vitamin C cream",13,24],["Clay mask",7,18]]],
  [2,"BS2","Serum Society",[["Serum, night",8,16],["Serum, day",10,18],["Eye cream",6,22]]],
  [2,"BS3","Mask Bar",[["Sheet mask",6,48],["Sheet mask, gold",2,12],["Nose strip",21,30]]],
  [2,"BS4","Spa Ritual",[["Body scrub",13,20],["Bath bomb",24,32],["Hand cream",18,26]]],
  [2,"BS5","Clean Slate",[["Cleanser",15,22],["Toner",17,24],["Sunscreen",9,20]]],
  [2,"BS6","Lip Lab",[["Lip balm",30,36],["Tinted balm",14,24],["Lip gloss",19,28]]],
  [3,"KT1","Toy Chest",[["Plush bear",13,25],["Plush bunny",16,22],["Plush keychain",34,40]]],
  [3,"KT2","Brick & Build",[["Building set",7,18],["Building set, castle",4,12],["Mini bricks",22,30]]],
  [3,"KT3","Sticker Shop",[["Sticker pack",41,60],["Sticker sheet",33,45],["Washi tape",18,24]]],
  [3,"KT4","Plush Corner",[["Plush dinosaur",8,20],["Plush panda",11,18],["Slime kit",12,26]]],
  [4,"HG1","Weave Works",[["Woven basket, small",9,16],["Woven basket, large",5,12],["Woven placemat",14,20]]],
  [4,"HG2","Candle House",[["Candle, small",22,30],["Candle, large",8,18],["Scented candle",13,22]]],
  [4,"HG3","Gift Wrap Co.",[["Gift card set",5,24],["Gift wrapping set",18,30],["Card, blank",27,40]]],
  [4,"HG4","Clay & Co.",[["Clay mug",7,16],["Clay bowl",5,14],["Clay planter",9,12]]],
  [5,"HL1","Mug Life",[["Ceramic mug",17,28],["Ceramic plate",11,20],["Mug, set of 2",6,14]]],
  [5,"HL2","Home Linen",[["Tea towel set",14,22],["Tea towel, floral",12,18],["Table runner",5,12]]],
  [6,"GA1","Case Studio",[["Phone case, clear",25,40],["Phone case, leather",11,22],["Phone pouch",7,16]]],
  [6,"GA2","Cable Guy",[["Cable, 2 m",9,30],["Cable, 1 m",24,35],["Cable, 3 m",6,18]]],
  [6,"GA3","Power Point",[["Power bank, 10k",3,14],["Power bank, 20k",5,10],["Charge cable",12,20]]],
  [6,"GA4","Gadget Fix",[["Phone holder",9,18],["Car charger",7,16],["Screen cleaner",19,24]]],
  [6,"GA5","Audio Bay",[["Earbuds, basic",6,16],["Earbuds, noise cancelling",3,12],["Headphones",8,14]]],
  [6,"GA6","Screen Guard",[["Screen protector",31,50],["Screen protector, privacy",12,20],["Lens cloth",20,26]]],
  [7,"FS1","Satay Street",[["Chicken skewer",52,80],["Satay, beef",24,40],["Satay, lamb",11,36]]],
  [7,"FS2","Nasi Corner",[["Nasi lemak",18,60],["Nasi goreng",29,50],["Nasi, special",9,30]]],
  [7,"FS3","Iced Tea Bar",[["Iced tea",71,100],["Iced lemon tea",40,60],["Iced tea, large",12,40]]],
  [7,"FS4","Kuih Kitchen",[["Kuih, lotus",15,24],["Kuih, seri muka",6,20],["Kuih, ketayap",11,18]]],
  [7,"FS5","Roti Canai",[["Roti canai",44,70],["Roti canai, cheese",15,40],["Roti tissue",21,30]]],
  [7,"FS6","Fried & Crispy",[["Fried chicken",23,50],["Chicken nuggets",27,36],["French fries",19,45]]],
  [7,"FS7","Dessert Bar",[["Dessert, chocolate",12,30],["Dessert, fruit",18,26],["Dessert, set",5,16]]],
  [7,"FS8","Popcorn Cart",[["Popcorn, salted",52,80],["Popcorn, caramel",27,50],["Popcorn, cheese",14,40]]],
];
export const sampleVendors: ShelfVendor[] = seeds.map(([category, booth, vendor, products]) => {
  const items = products.map(([name, left, total]) => ({ name, left, total, status: itemStatus(left, total) }));
  return { category, booth, vendor, items, sample: true, status: vendorStatus(items) };
});
export function filterVendors(rows: ShelfVendor[], categories: ShelfCategory[], category: string, vendor: string, search: string): ShelfVendor[] {
  const q = search.trim().toLowerCase();
  const rank = (s: StockStatus) => s === "ok" ? 0 : s === "out" ? 2 : 1;
  return rows.filter((r) => (category === "" || r.category === Number(category)) && (!vendor || r.booth === vendor))
    .filter((r) => !q || [r.vendor, r.booth, categories[r.category]?.name, ...r.items.map((i) => i.name)].some((name) => name?.toLowerCase().includes(q)))
    .sort((a, b) => a.category - b.category || rank(a.status) - rank(b.status) || a.booth.localeCompare(b.booth));
}
export function visibleItems(row: ShelfVendor, vendor: string, search: string): ShelfItem[] {
  const q = search.trim().toLowerCase();
  const hits = vendor && q ? row.items.filter((i) => i.name.toLowerCase().includes(q)) : [];
  return (hits.length ? hits : row.items).slice().sort((a, b) => Number(a.status === "out") - Number(b.status === "out"));
}
