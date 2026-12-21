// Several records describe the same building or square. Reuse its archive photo.
const sharedPhotos: Record<string, string> = {
  'inside-009': 'inside-005',
  'inside-122': 'inside-005',
  'inside-123': 'outside-090',
};

export function archiveImageUrl(source: string, id: number, preview = false) {
  const key = `${source}-${String(id).padStart(3, '0')}`;
  const name = sharedPhotos[key] ?? key;
  return preview ? `previews/${name}.webp` : `images/${name.split('-')[0]}/${name}.jpg`;
}
