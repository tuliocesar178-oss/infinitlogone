/** Keep the truck horizontally centered and below the midpoint of the free map. */
export function navigationPadding(height: number, top: number, bottom: number, following = false) {
  const topInset = Math.min(height * .32, top + 16);
  const bottomInset = Math.min(height * .45, bottom + 16);
  const free = Math.max(0, height - topInset - bottomInset);
  return { top: topInset + (following ? free * .28 : 0), bottom: bottomInset, left: 24, right: 24 };
}