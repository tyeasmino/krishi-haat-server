import { cropCollection, type Crop } from "./crop.model.ts";

const loadAllCrops = async (): Promise<Crop[]> => {
  const cursor = cropCollection.find();

  return cursor.toArray();
};

export default {
  loadAllCrops,
};

export const fakeCrops: Crop[] = [
  {
    name: "Himsagar Mango",
    category: "Fruit",
    image: "https://images.unsplash.com/photo-1553279768-865429fa0078?w=600",
    season: "May to July",
    description: "Sweet, aromatic mango from Rajshahi. Best eaten ripe.",
    isActive: true,
    createdAt: new Date("2026-05-10"),
  },
  {
    name: "Boro Rice",
    category: "Rice & Grain",
    image: "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600",
    season: "November to April",
    description: "Long-grain winter rice grown in the delta region.",
    isActive: true,
    createdAt: new Date("2026-06-02"),
  },
  {
    name: "Sundarbans Honey",
    category: "Honey & Dairy",
    image: "https://images.unsplash.com/photo-1587049352851-8d4e89133924?w=600",
    season: "October to December",
    description: "Raw forest honey collected from the Sundarbans.",
    isActive: false, // inactive → naya batch-e use hobe na
    createdAt: new Date("2026-06-18"),
  },
];
