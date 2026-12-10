// Free photos under the Unsplash License. Credits are shown in the app footer.
const u = (id: string, w = 900) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;

type DishMeta = { photo: string; minutes: number; level: 'Easy' | 'Medium'; taste: string; credit: string; healthy?: string };

const DISHES: Record<string, DishMeta> = {
  'Tomato and Egg Stir-Fry': { photo: u('photo-1634843466433-98d3aa48767e'), minutes: 15, level: 'Easy', taste: 'Sweet & tangy', credit: 'Ft. Talebi', healthy: 'Eggs for protein, tomatoes for vegetables' },
  'Garlic Tofu and Broccoli': { photo: u('photo-1764674963000-0d113663bc0d'), minutes: 25, level: 'Easy', taste: 'Savory', credit: 'XinYing Lin', healthy: 'Tofu protein, half a plate of broccoli' },
  'Scallion Fried Rice': { photo: u('photo-1603133872878-684f208fb84b'), minutes: 20, level: 'Easy', taste: 'Smoky', credit: 'Christopher Alvarenga' },
};

export const HERO_PHOTO = u('photo-1764290543246-14494218102c', 1400);
export const PHOTO_CREDITS = ['Ft. Talebi', 'XinYing Lin', 'Christopher Alvarenga', 'Thomas Avra'];

const FALLBACK: DishMeta = { photo: u('photo-1764290543246-14494218102c'), minutes: 30, level: 'Medium', taste: 'Home style', credit: 'Thomas Avra' };

export function dishMeta(title: string): DishMeta {
  return DISHES[title] ?? FALLBACK;
}
