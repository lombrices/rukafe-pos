// Fotos de la galería inicial. Se sirven junto a la app desde /photos.
// El dueño agrega las suyas desde el teléfono y rotan igual por etiqueta.

import type { Photo, PhotoTag } from '@rukafe/domain/types';

const seed: [string, string, PhotoTag, number?][] = [
  ['ph-puerta', 'Abrimos hoy', 'apertura', -3],
  ['ph-bosque', 'Bosque de Neltume', 'apertura', -2],
  ['ph-granos', 'Granos recién tostados', 'apertura', -1],
  ['ph-capu', 'Capuccino con corazón', 'producto', -2],
  ['ph-choco', 'Chocolate caliente 60% cacao', 'producto', -4],
  ['ph-cheese', 'Cheesecake de arándano', 'producto', -1],
  ['ph-helado', 'Helado artesanal', 'producto', -5],
  ['ph-kuchen', 'Kuchen de frutos rojos', 'producto'],
  ['ph-pie', 'Pie de limón', 'producto', -7],
  ['ph-pizza', 'Pizza napolitana', 'producto', -6],
  ['ph-barra', 'La barra', 'ambiente', -3],
  ['ph-filtrado', 'Café de filtrado', 'ambiente', -6],
  ['ph-mesa', 'Un café junto a la ventana', 'ambiente'],
  ['ph-promo', 'Promo del día', 'promo', -8],
];

export const seedPhotos = (today: (offset: number) => string): Photo[] =>
  seed.map(([id, title, tag, used]) => ({
    id,
    title,
    tag,
    src: `/photos/${id}.jpg`,
    lastUsed: used === undefined ? undefined : today(used),
  }));
