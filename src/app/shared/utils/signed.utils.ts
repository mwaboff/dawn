/** A modifier with its sign, such as "+2" and "−1". */
export function signed(modifier: number): string {
  return modifier < 0 ? `−${-modifier}` : `+${modifier}`;
}
