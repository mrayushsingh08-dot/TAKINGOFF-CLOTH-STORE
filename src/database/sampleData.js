'use strict';
/**
 * Demo products so the shop does not look empty on day one.
 * Delete them from the admin panel (or run `npm run clear-samples`) before going live.
 */
module.exports = [
  {
    slug: 'classic-crew-tee', name: 'Classic Crew Neck Tee', category: 'T-Shirts', shape: 'tee',
    color: '#f4f1ec', bg: '#e6dfd3', mrp: 999, price: 699, featured: true, daysAgo: 2, extraImage: true,
    description: 'A soft, everyday crew neck tee in breathable cotton. Regular fit with a clean neckline that layers well and holds its shape wash after wash.',
    stock: { S: 12, M: 15, L: 10, XL: 8, XXL: 4 },
  },
  {
    slug: 'oversized-tee-charcoal', name: 'Oversized Tee - Charcoal', category: 'T-Shirts', shape: 'tee',
    color: '#383a3e', bg: '#dcd6cc', mrp: 1299, price: 899, featured: true, daysAgo: 5,
    description: 'Relaxed, drop-shoulder fit in a heavyweight cotton. Pairs equally well with jeans or shorts. XXL is currently out of stock.',
    stock: { S: 6, M: 9, L: 9, XL: 5, XXL: 0 },
  },
  {
    slug: 'linen-blend-shirt', name: 'Linen Blend Shirt - Sand', category: 'Shirts', shape: 'shirt',
    color: '#d3c6ad', bg: '#ece6dc', mrp: 2299, price: 1599, featured: true, daysAgo: 1, extraImage: true,
    description: 'A light linen-blend shirt with a relaxed collar and chest pocket. Breathable for warm days, smart enough for dinners.',
    stock: { S: 4, M: 7, L: 7, XL: 3, XXL: 2 },
  },
  {
    slug: 'oxford-button-down', name: 'Oxford Button-Down Shirt', category: 'Shirts', shape: 'shirt',
    color: '#b3c0cd', bg: '#e9e5de', mrp: 1999, price: 1499, featured: false, daysAgo: 9,
    description: 'Classic oxford weave in a soft powder blue. Button-down collar, curved hem, easy to wear tucked or untucked.',
    stock: { S: 5, M: 8, L: 8, XL: 6, XXL: 3 },
  },
  {
    slug: 'straight-fit-jeans', name: 'Straight Fit Jeans - Indigo', category: 'Jeans & Trousers', shape: 'jeans',
    color: '#4d6280', bg: '#e3ddd2', mrp: 2499, price: 1799, featured: true, daysAgo: 12, extraImage: true,
    description: 'Mid-rise straight fit denim with a little stretch for comfort. Five-pocket styling and a clean, dark indigo wash.',
    stock: { S: 6, M: 8, L: 8, XL: 4, XXL: 0 },
  },
  {
    slug: 'relaxed-chinos', name: 'Relaxed Chinos - Camel', category: 'Jeans & Trousers', shape: 'jeans',
    color: '#bda17d', bg: '#eee8de', mrp: 2199, price: 1699, featured: false, daysAgo: 20,
    description: 'Comfortable relaxed-fit chinos in a warm camel shade. Elasticated back waist for all-day comfort. Available in S to XL.',
    stock: { S: 5, M: 6, L: 6, XL: 4 },
  },
  {
    slug: 'cotton-kurta', name: 'Everyday Cotton Kurta - Ivory', category: 'Kurtas', shape: 'kurta',
    color: '#f1ece3', accent: '#b9a98d', bg: '#ddd5c7', mrp: 1899, price: 1399, featured: false, daysAgo: 3,
    description: 'A straight-cut kurta in soft cotton with a simple button placket and mandarin collar. Easy for daily wear and festive days alike.',
    stock: { S: 5, M: 8, L: 10, XL: 6, XXL: 3 },
  },
  {
    slug: 'chikankari-kurta', name: 'Chikankari Style Kurta - White', category: 'Kurtas', shape: 'kurta',
    color: '#faf8f3', accent: '#9d8f78', bg: '#e8e1d5', mrp: 2999, price: 2199, featured: true, daysAgo: 7, extraImage: true,
    description: 'Fine tone-on-tone embroidery along the placket and hem on a light, airy fabric. A refined choice for occasions.',
    stock: { S: 3, M: 5, L: 5, XL: 3, XXL: 1 },
  },
  {
    slug: 'summer-midi-dress', name: 'Summer Midi Dress - Sage', category: 'Dresses', shape: 'dress',
    color: '#a9ae9b', bg: '#ebe6dd', mrp: 2599, price: 1899, featured: true, daysAgo: 4,
    description: 'A flowing midi dress with a fitted waist and softly flared skirt. Lightweight fabric that moves beautifully.',
    stock: { S: 4, M: 6, L: 6, XL: 3, XXL: 0 },
  },
  {
    slug: 'wrap-dress-charcoal', name: 'Wrap Dress - Charcoal', category: 'Dresses', shape: 'dress',
    color: '#3d3d40', bg: '#dfd9cf', mrp: 2999, price: 2999, featured: false, daysAgo: 15,
    description: 'An elegant, versatile wrap-style dress in deep charcoal. Flattering silhouette that works from office to evening.',
    stock: { S: 3, M: 4, L: 4, XL: 2, XXL: 0 },
  },
  {
    slug: 'zip-hoodie-grey', name: 'Zip Hoodie - Heather Grey', category: 'Jackets & Hoodies', shape: 'hoodie',
    color: '#9a9a9c', bg: '#e5dfd5', mrp: 2799, price: 1999, featured: false, daysAgo: 35,
    description: 'A cosy full-zip hoodie in brushed fleece with a roomy hood and two front pockets.',
    stock: { S: 5, M: 7, L: 7, XL: 5, XXL: 3 },
  },
  {
    slug: 'quilted-winter-jacket', name: 'Quilted Winter Jacket - Navy', category: 'Jackets & Hoodies', shape: 'hoodie', quilted: true,
    color: '#2f3b4a', bg: '#d9d4ca', mrp: 4999, price: 3499, featured: false, daysAgo: 40,
    description: 'A warm quilted jacket for cold evenings. Currently sold out in all sizes - a good example of how out-of-stock items appear.',
    stock: { S: 0, M: 0, L: 0, XL: 0, XXL: 0 },
  },
  {
    slug: 'cotton-shorts', name: 'Cotton Shorts - Stone', category: 'Shorts', shape: 'shorts',
    color: '#c7bba3', bg: '#ece6db', mrp: 1299, price: 899, featured: false, daysAgo: 6,
    description: 'Easy cotton shorts with side pockets and a drawcord waist. Knee-length, perfect for summer weekends.',
    stock: { S: 6, M: 8, L: 8, XL: 5, XXL: 2 },
  },
];
